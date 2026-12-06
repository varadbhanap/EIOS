"""
EIOS FastAPI Backend Wrapper

Exposes EIOS's MCP-powered AI agent (streaming step-by-step tool trace over SSE)
and deterministic analytics engine (analytics.py) to the React frontend.

Run with:
    uvicorn api:app --reload --port 8000
"""

from contextlib import asynccontextmanager
from datetime import datetime
import glob
import json
import math
import os
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from agent import connect_tools, stream_ask
from analytics import (
    detect_anomalies,
    forecast_timeseries,
    get_table_schema,
    predict_default_risk,
    run_query,
    search_policy_documents,
    segment_records,
)
from main import EXAMPLE_QUESTIONS, LOG_DIR, log_interaction

ALLOWED_TABLES = {
    "loan_applications",
    "bureau_credit_history",
    "previous_applications",
}

_overview_cache: dict[str, Any] | None = None


def _sanitize_json(value: Any) -> Any:
    """Recursively convert NaN/Inf and non-standard scalars into JSON-safe values."""
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        return value
    if isinstance(value, dict):
        return {str(k): _sanitize_json(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize_json(v) for v in value]
    if hasattr(value, "item"):
        return _sanitize_json(value.item())
    return value


def _start_web_session_log() -> str:
    os.makedirs(LOG_DIR, exist_ok=True)
    filename = f"web_session_{datetime.now().strftime('%Y%m%d_%H%M%S')}.jsonl"
    return os.path.join(LOG_DIR, filename)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.tools = None
    app.state.mcp_error = None
    app.state.log_path = _start_web_session_log()
    try:
        app.state.tools = await connect_tools()
    except Exception as exc:
        app.state.mcp_error = str(exc)
    yield


app = FastAPI(title="EIOS API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)


class SegmentRequest(BaseModel):
    columns: list[str] = Field(
        default=["AMT_INCOME_TOTAL", "AMT_CREDIT", "AMT_ANNUITY"],
        min_length=2,
        max_length=6,
    )
    n_clusters: int = Field(default=4, ge=2, le=8)


@app.get("/api/health")
def health():
    tools = getattr(app.state, "tools", None)
    return {
        "status": "ok",
        "mcp_connected": tools is not None,
        "tool_names": [t.name for t in tools] if tools else [],
        "mcp_error": getattr(app.state, "mcp_error", None),
    }


@app.get("/api/examples")
def get_examples():
    return {"questions": EXAMPLE_QUESTIONS}


@app.post("/api/ask/stream")
async def ask_stream(payload: AskRequest):
    tools = getattr(app.state, "tools", None)
    if not tools:
        detail = getattr(app.state, "mcp_error", None) or "MCP tools are not connected."
        raise HTTPException(status_code=503, detail=detail)

    question = payload.question.strip()

    async def event_generator():
        try:
            async for event in stream_ask(tools, question):
                if event["type"] == "done":
                    log_interaction(
                        app.state.log_path,
                        question,
                        event["answer"],
                        event["duration_seconds"],
                    )
                safe_event = _sanitize_json(event)
                yield f"data: {json.dumps(safe_event)}\n\n"
        except Exception as exc:
            err_payload = {"type": "error", "message": str(exc)}
            yield f"data: {json.dumps(err_payload)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/overview")
def get_overview():
    global _overview_cache
    if _overview_cache is not None:
        return _overview_cache

    loan_stats = run_query(
        """
        SELECT
            COUNT(*) AS total_applications,
            ROUND(AVG(TARGET) * 100.0, 2) AS default_rate_pct,
            SUM(TARGET) AS total_defaults,
            ROUND(AVG(AMT_INCOME_TOTAL), 2) AS avg_income,
            ROUND(AVG(AMT_CREDIT), 2) AS avg_credit,
            ROUND(AVG(AMT_ANNUITY), 2) AS avg_annuity
        FROM loan_applications
        """
    )["records"][0]
    bureau_count = run_query(
        "SELECT COUNT(*) AS total_bureau FROM bureau_credit_history"
    )["records"][0]["total_bureau"]
    prev_count = run_query(
        "SELECT COUNT(*) AS total_previous FROM previous_applications"
    )["records"][0]["total_previous"]
    sample_ids = run_query(
        "SELECT SK_ID_CURR, TARGET, AMT_CREDIT, AMT_INCOME_TOTAL "
        "FROM loan_applications LIMIT 8"
    )["records"]

    docs_files = sorted(
        f for f in os.listdir("docs") if f.lower().endswith((".pdf", ".txt"))
    ) if os.path.isdir("docs") else []

    _overview_cache = _sanitize_json({
        "tables": {
            "loan_applications": loan_stats["total_applications"],
            "bureau_credit_history": bureau_count,
            "previous_applications": prev_count,
        },
        "portfolio": loan_stats,
        "sample_applicants": sample_ids,
        "documents": docs_files,
    })
    return _overview_cache


@app.get("/api/schema/{table}")
def schema(table: str):
    if table not in ALLOWED_TABLES:
        raise HTTPException(status_code=400, detail=f"Unsupported table '{table}'.")
    return get_table_schema(table)


@app.get("/api/risk/{sk_id_curr}")
def assess_risk(sk_id_curr: int):
    risk = predict_default_risk(sk_id_curr)
    if "error" in risk:
        raise HTTPException(status_code=404, detail=risk["error"])

    applicant_res = run_query(
        f"""
        SELECT
            SK_ID_CURR, TARGET, NAME_CONTRACT_TYPE, CODE_GENDER,
            AMT_INCOME_TOTAL, AMT_CREDIT, AMT_ANNUITY, AMT_GOODS_PRICE,
            DAYS_BIRTH, DAYS_EMPLOYED, DAYS_REGISTRATION, DAYS_ID_PUBLISH,
            CNT_CHILDREN, CNT_FAM_MEMBERS, REGION_RATING_CLIENT,
            EXT_SOURCE_1, EXT_SOURCE_2, EXT_SOURCE_3,
            NAME_INCOME_TYPE, NAME_EDUCATION_TYPE, OCCUPATION_TYPE
        FROM loan_applications
        WHERE SK_ID_CURR = {int(sk_id_curr)}
        """
    )
    applicant = applicant_res["records"][0] if applicant_res["records"] else {}

    bureau_res = run_query(
        f"""
        SELECT
            COUNT(*) AS bureau_records,
            SUM(CASE WHEN CREDIT_ACTIVE = 'Active' THEN 1 ELSE 0 END) AS active_credits,
            SUM(CASE WHEN CREDIT_DAY_OVERDUE > 0 THEN 1 ELSE 0 END) AS overdue_records,
            ROUND(COALESCE(SUM(AMT_CREDIT_SUM_DEBT), 0), 2) AS total_bureau_debt
        FROM bureau_credit_history
        WHERE SK_ID_CURR = {int(sk_id_curr)}
        """
    )
    prev_res = run_query(
        f"""
        SELECT
            COUNT(*) AS previous_count,
            SUM(CASE WHEN NAME_CONTRACT_STATUS = 'Refused' THEN 1 ELSE 0 END) AS refused_count,
            SUM(CASE WHEN NAME_CONTRACT_STATUS = 'Approved' THEN 1 ELSE 0 END) AS approved_count
        FROM previous_applications
        WHERE SK_ID_CURR = {int(sk_id_curr)}
        """
    )

    income = applicant.get("AMT_INCOME_TOTAL") or 0
    annuity = applicant.get("AMT_ANNUITY") or 0
    credit = applicant.get("AMT_CREDIT") or 0
    goods = applicant.get("AMT_GOODS_PRICE") or 0
    ext_scores = [
        applicant.get(k) for k in ("EXT_SOURCE_1", "EXT_SOURCE_2", "EXT_SOURCE_3")
        if applicant.get(k) is not None and not (isinstance(applicant.get(k), float) and math.isnan(applicant.get(k)))
    ]
    days_employed = applicant.get("DAYS_EMPLOYED")
    employed_days = None if days_employed in (None, 365243) else abs(int(days_employed))
    days_birth = applicant.get("DAYS_BIRTH")
    age_years = round(abs(days_birth) / 365.25, 1) if days_birth is not None else None

    policy_metrics = {
        "annuity_to_income_pct": round((annuity / income) * 100, 2) if income > 0 else None,
        "credit_to_income_ratio": round(credit / income, 2) if income > 0 else None,
        "credit_to_goods_pct": round((credit / goods) * 100, 2) if goods > 0 else None,
        "ext_score_avg": round(sum(ext_scores) / len(ext_scores), 3) if ext_scores else None,
        "employed_days": employed_days,
        "age_years": age_years,
    }

    return _sanitize_json({
        "risk": risk,
        "applicant": applicant,
        "bureau_summary": bureau_res["records"][0] if bureau_res["records"] else {},
        "previous_summary": prev_res["records"][0] if prev_res["records"] else {},
        "policy_metrics": policy_metrics,
    })


@app.get("/api/anomalies")
def anomalies(
    table: str = Query("loan_applications"),
    column: str = Query("AMT_CREDIT"),
    z_threshold: float = Query(3.0, ge=1.0, le=10.0),
):
    if table not in ALLOWED_TABLES:
        raise HTTPException(status_code=400, detail=f"Unsupported table '{table}'.")
    schema_info = get_table_schema(table)
    valid_cols = {c["name"] for c in schema_info.get("columns", [])}
    if column not in valid_cols:
        raise HTTPException(status_code=400, detail=f"Column '{column}' not found in '{table}'.")
    return _sanitize_json(detect_anomalies(table, column, z_threshold))


@app.post("/api/segments")
def segments(payload: SegmentRequest):
    schema_info = get_table_schema("loan_applications")
    valid_cols = {c["name"] for c in schema_info.get("columns", [])}
    invalid = [c for c in payload.columns if c not in valid_cols]
    if invalid:
        raise HTTPException(status_code=400, detail=f"Invalid column(s): {', '.join(invalid)}")
    return _sanitize_json(segment_records(payload.columns, payload.n_clusters))


@app.get("/api/forecast")
def forecast(periods_ahead: int = Query(6, ge=1, le=24)):
    return _sanitize_json(forecast_timeseries(periods_ahead))


@app.get("/api/policies/search")
def policies_search(
    query: str = Query(..., min_length=2, max_length=300),
    top_k: int = Query(5, ge=1, le=10),
):
    return _sanitize_json(search_policy_documents(query, top_k))


@app.get("/api/logs")
def get_logs():
    if not os.path.isdir(LOG_DIR):
        return {"entries": []}
    entries = []
    for path in sorted(glob.glob(os.path.join(LOG_DIR, "*.jsonl")), reverse=True):
        session_name = os.path.basename(path)
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    item = json.loads(line)
                    item["session"] = session_name
                    entries.append(item)
                except json.JSONDecodeError:
                    continue
    entries.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
    return {"entries": entries[:100]}
