"""
EIOS FastAPI Backend Wrapper

Exposes EIOS's MCP-powered AI agent (streaming and synchronous trace),
CSV/PDF data upload & management, portfolio dashboard figures, and PDF
audit-report export to the React UI.

Run with:
    uvicorn api:app --reload --port 8000
"""

from contextlib import asynccontextmanager
from datetime import datetime
import asyncio
import base64
import glob
import io
import json
import math
import os
import re
import tempfile
import uuid
from typing import Any

from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
import lightgbm as lgb
import numpy as np
import pandas as pd
from pydantic import BaseModel, Field
import pymupdf
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

from agent import MODEL, connect_tools, stream_ask
from analytics import (
    DOCS_DIR,
    detect_anomalies,
    forecast_timeseries,
    get_connection,
    get_table_schema,
    load_csv_to_table,
    predict_default_risk,
    rebuild_document_index,
    run_query,
    search_policy_documents,
    segment_records,
)
from main import EXAMPLE_QUESTIONS, LOG_DIR, log_interaction

CORE_TABLES = {
    "loan_applications",
    "bureau_credit_history",
    "previous_applications",
}
CORE_DOCS = {
    "ANNUALREPORTFORFY2024-25.pdf",
    "EIOS_Credit_Risk_Policy.txt",
    "EIOS_Loan_Approval_Guidelines.txt",
}

MAX_CSV_BYTES = 500 * 1024 * 1024
MAX_PDF_BYTES = 50 * 1024 * 1024

_dashboard_cache: dict[str, Any] | None = None
_active_runs: dict[str, asyncio.Event] = {}


def _provider_label() -> str:
    if ":" in MODEL:
        return MODEL.split(":", 1)[0].strip().capitalize()
    return "Configured LLM"


def _sanitize_json(value: Any) -> Any:
    """Recursively convert NaN/Inf and numpy scalars into JSON-safe values."""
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


def _classify_llm_error(exc: Exception) -> dict[str, str]:
    msg = str(exc)
    lower = msg.lower()
    if "429" in lower or "rate_limit" in lower or "rate limit" in lower:
        return {
            "code": "rate_limited",
            "message": "The AI provider is busy, try again shortly.",
        }
    if "recursion" in lower or "step limit" in lower or "graphrecursionerror" in lower:
        return {
            "code": "step_limit",
            "message": "Reached the maximum number of analysis steps for this question. Try splitting it into smaller, more focused questions.",
        }
    if "401" in lower or "invalid_api_key" in lower or "authentication" in lower:
        return {
            "code": "provider_unavailable",
            "message": "The AI provider rejected the API key. Check your GROQ_API_KEY configuration and retry.",
        }
    if "connection" in lower or "timeout" in lower or "unavailable" in lower or "503" in lower:
        return {
            "code": "provider_unavailable",
            "message": "The AI provider is busy, try again shortly.",
        }
    return {
        "code": "internal",
        "message": f"Unable to complete investigation: {msg}",
    }


def _friendly_llm_error(exc: Exception) -> str:
    return _classify_llm_error(exc)["message"]


def _is_out_of_scope(answer: str) -> bool:
    lower = (answer or "").lower()
    markers = (
        "outside what eios has data for",
        "outside the scope",
        "outside my scope",
        "outside eios",
        "no data on",
    )
    return any(m in lower for m in markers)


def _start_web_session_log() -> str:
    os.makedirs(LOG_DIR, exist_ok=True)
    filename = f"web_session_{datetime.now().strftime('%Y%m%d_%H%M%S')}.jsonl"
    return os.path.join(LOG_DIR, filename)


def _compute_model_quality() -> dict[str, Any]:
    """Computes real held-out test metrics matching evaluate_risk_model.py."""
    features_path = "models/feature_config.json"
    model_path = "models/risk_model.txt"
    if not (os.path.exists(features_path) and os.path.exists(model_path)):
        return {}
    with open(features_path, "r", encoding="utf-8") as f:
        config = json.load(f)
    features = config["features"]
    medians = config["medians"]

    conn = get_connection()
    try:
        cols = ", ".join(features + ["TARGET"])
        df = pd.read_sql_query(f"SELECT {cols} FROM loan_applications", conn)
    finally:
        conn.close()

    df["DAYS_EMPLOYED"] = df["DAYS_EMPLOYED"].replace(365243, np.nan)
    for col in features:
        df[col] = df[col].fillna(medians[col])

    _, X_test, _, y_test = train_test_split(
        df[features], df["TARGET"], test_size=0.2, random_state=42, stratify=df["TARGET"]
    )
    model = lgb.Booster(model_file=model_path)
    y_proba = model.predict(X_test)
    y_pred = (y_proba >= 0.5).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_test, y_pred).ravel()
    specificity = float(tn / (tn + fp)) if (tn + fp) else 0.0
    rec = float(recall_score(y_test, y_pred))
    prec = float(precision_score(y_test, y_pred, zero_division=0))

    return {
        "roc_auc": round(float(roc_auc_score(y_test, y_proba)), 4),
        "pr_auc": round(float(average_precision_score(y_test, y_proba)), 4),
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_test, y_pred)), 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "recall_pct": round(rec * 100, 1),
        "f1": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "specificity": round(specificity, 4),
        "confusion_matrix": {
            "tn": int(tn),
            "fp": int(fp),
            "fn": int(fn),
            "tp": int(tp),
        },
        "test_set_size": int(len(y_test)),
        "explanation": (
            f"Of {int(tp + fn):,} actual defaults, the model flagged {int(tp):,} "
            f"({rec:.1%} recall); {int(fp):,} flagged non-defaults required extra manual review."
        ),
    }


def _sanitize_table_name(raw_name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", raw_name.strip())
    if not cleaned:
        raise HTTPException(status_code=400, detail="Please enter a table name.")
    if cleaned[0].isdigit():
        cleaned = f"t_{cleaned}"
    return cleaned


def _list_tables() -> list[dict[str, Any]]:
    conn = get_connection()
    tables = []
    try:
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
        ).fetchall()
        for (name,) in rows:
            count = conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
            cols = [c[1] for c in conn.execute(f'PRAGMA table_info("{name}")').fetchall()]
            tables.append({
                "name": name,
                "row_count": int(count),
                "columns": cols,
                "column_count": len(cols),
                "core": name in CORE_TABLES,
                "capability": "Full analytics" if name in CORE_TABLES else "SQL queries only",
            })
    finally:
        conn.close()
    return tables


def _list_documents() -> list[dict[str, Any]]:
    os.makedirs(DOCS_DIR, exist_ok=True)
    docs = []
    for filename in sorted(os.listdir(DOCS_DIR)):
        lower = filename.lower()
        if not (lower.endswith(".pdf") or lower.endswith(".txt")):
            continue
        path = os.path.join(DOCS_DIR, filename)
        size_bytes = os.path.getsize(path)
        pages = None
        if lower.endswith(".pdf"):
            try:
                doc = pymupdf.open(path)
                pages = len(doc)
                doc.close()
            except Exception:
                pages = None
        docs.append({
            "name": filename,
            "type": "PDF" if lower.endswith(".pdf") else "TXT",
            "pages": pages,
            "size_bytes": int(size_bytes),
            "status": "ready",
            "core": filename in CORE_DOCS,
        })
    return docs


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


app = FastAPI(title="EIOS API", version="2.0.0", lifespan=lifespan)

_extra_origins = [
    o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()
]
_allowed_origins = ["http://localhost:5173", "http://127.0.0.1:5173", *_extra_origins]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter()


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    run_id: str | None = None


class CancelRequest(BaseModel):
    run_id: str


class SegmentRequest(BaseModel):
    columns: list[str] = Field(
        default=["AMT_INCOME_TOTAL", "AMT_CREDIT", "AMT_ANNUITY"],
        min_length=2,
        max_length=6,
    )
    n_clusters: int = Field(default=4, ge=2, le=8)


class ReportPdfRequest(BaseModel):
    question: str
    answer: str
    duration_seconds: float | None = None
    trace: list[dict[str, Any]] = Field(default_factory=list)
    evidence: list[dict[str, Any]] = Field(default_factory=list)
    datasets_used: list[str] = Field(default_factory=list)
    chart_images: list[dict[str, str]] = Field(default_factory=list)


class SessionReportRequest(BaseModel):
    entries: list[ReportPdfRequest] = Field(default_factory=list)


@router.get("/config")
def get_config():
    return {
        "product_name": "EIOS",
        "subtitle": "Credit Risk & Compliance",
        "domain": "finance_credit_risk",
        "model_provider": _provider_label(),
        "model_name": MODEL,
        "example_questions": EXAMPLE_QUESTIONS,
        "dataset_labels": {
            "primary_entity": "Applicant",
            "primary_id": "SK_ID_CURR",
            "primary_table": "loan_applications",
            "core_tables": sorted(CORE_TABLES),
        },
        "limits": {
            "max_csv_mb": MAX_CSV_BYTES // (1024 * 1024),
            "max_pdf_mb": MAX_PDF_BYTES // (1024 * 1024),
        },
    }


@router.get("/health")
def health():
    tools = getattr(app.state, "tools", None)
    return {
        "status": "ok",
        "mcp_connected": tools is not None,
        "tool_names": [t.name for t in tools] if tools else [],
        "mcp_error": getattr(app.state, "mcp_error", None),
        "model_provider": _provider_label(),
        "model_name": MODEL,
    }


@router.get("/examples")
def get_examples():
    return {"questions": EXAMPLE_QUESTIONS}


@router.post("/ask")
async def ask_sync(payload: AskRequest):
    tools = getattr(app.state, "tools", None)
    if not tools:
        detail = getattr(app.state, "mcp_error", None) or "The AI backend is not connected."
        raise HTTPException(status_code=503, detail=detail)

    question = payload.question.strip()
    try:
        result_event = None
        async for event in stream_ask(tools, question):
            if event["type"] == "done":
                result_event = event
        if not result_event:
            raise HTTPException(status_code=500, detail="No answer produced.")

        log_interaction(
            app.state.log_path,
            question,
            result_event["answer"],
            result_event["duration_seconds"],
        )
        return _sanitize_json({
            "question": question,
            "answer": result_event["answer"],
            "trace": result_event.get("trace", []),
            "duration_seconds": result_event["duration_seconds"],
            "out_of_scope": _is_out_of_scope(result_event["answer"]),
        })
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=_friendly_llm_error(exc))


@router.post("/ask/cancel")
def cancel_run(payload: CancelRequest):
    ev = _active_runs.get(payload.run_id)
    if not ev:
        return {"run_id": payload.run_id, "cancelled": False, "reason": "Run not active"}
    ev.set()
    return {"run_id": payload.run_id, "cancelled": True}


@router.post("/ask/stream")
async def ask_stream(payload: AskRequest):
    tools = getattr(app.state, "tools", None)
    if not tools:
        detail = getattr(app.state, "mcp_error", None) or "The AI backend is not connected."
        raise HTTPException(status_code=503, detail=detail)

    question = payload.question.strip()
    run_id = payload.run_id or str(uuid.uuid4())
    cancel_event = asyncio.Event()
    _active_runs[run_id] = cancel_event

    def _persist_rich_log(entry_data: dict[str, Any]):
        os.makedirs(LOG_DIR, exist_ok=True)
        record = {
            "id": run_id,
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "question": question,
            "answer": entry_data["answer"],
            "duration_seconds": round(float(entry_data.get("duration_seconds") or 0), 2),
            "trace": _sanitize_json(entry_data.get("trace", [])),
            "retried": bool(entry_data.get("retried", False)),
            "out_of_scope": bool(entry_data.get("out_of_scope", False)),
        }
        with open(app.state.log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")

    async def event_generator():
        try:
            yield f"data: {json.dumps({'type': 'start', 'run_id': run_id, 'question': question})}\n\n"
            async for event in stream_ask(tools, question):
                if cancel_event.is_set():
                    yield f"data: {json.dumps({'type': 'cancelled', 'run_id': run_id})}\n\n"
                    return
                if event["type"] == "start":
                    continue
                if event["type"] == "done":
                    event["run_id"] = run_id
                    event["out_of_scope"] = _is_out_of_scope(event["answer"])
                    _persist_rich_log(event)
                safe_event = _sanitize_json(event)
                yield f"data: {json.dumps(safe_event)}\n\n"
        except Exception as exc:
            err = _classify_llm_error(exc)
            err_payload = {"type": "error", "code": err["code"], "message": err["message"]}
            yield f"data: {json.dumps(err_payload)}\n\n"
        finally:
            _active_runs.pop(run_id, None)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/dashboard")
def get_dashboard(refresh: bool = Query(default=False)):
    global _dashboard_cache
    if _dashboard_cache is not None and not refresh:
        return _dashboard_cache

    loan_stats = run_query(
        """
        SELECT
            COUNT(*) AS total_applications,
            ROUND(AVG(TARGET) * 100.0, 2) AS default_rate_pct,
            SUM(TARGET) AS total_defaults,
            ROUND(AVG(AMT_INCOME_TOTAL), 2) AS avg_income,
            ROUND(AVG(AMT_CREDIT), 2) AS avg_credit
        FROM loan_applications
        """
    )["records"][0]
    bureau_count = run_query(
        "SELECT COUNT(*) AS total FROM bureau_credit_history"
    )["records"][0]["total"]
    prev_count = run_query(
        "SELECT COUNT(*) AS total FROM previous_applications"
    )["records"][0]["total"]

    anomaly_summary = detect_anomalies("loan_applications", "AMT_CREDIT", 3.0)
    anomaly_share_pct = round(
        (anomaly_summary["anomalies_found"] / max(1, anomaly_summary["total_rows_checked"])) * 100.0,
        2,
    )

    model_quality = _compute_model_quality()
    forecast_data = forecast_timeseries(6)
    segment_data = segment_records(["AMT_INCOME_TOTAL", "AMT_CREDIT", "AMT_ANNUITY"], 4)

    _dashboard_cache = _sanitize_json({
        "as_of": datetime.now().isoformat(timespec="seconds"),
        "totals": {
            "loan_applications": loan_stats["total_applications"],
            "bureau_credit_history": bureau_count,
            "previous_applications": prev_count,
            "total_records": loan_stats["total_applications"] + bureau_count + prev_count,
            "documents_count": len(_list_documents()),
        },
        "risk": {
            "default_rate_pct": loan_stats["default_rate_pct"],
            "total_defaults": loan_stats["total_defaults"],
            "avg_income": loan_stats["avg_income"],
            "avg_credit": loan_stats["avg_credit"],
        },
        "anomalies": {
            "column": "AMT_CREDIT",
            "z_threshold": 3.0,
            "count": anomaly_summary["anomalies_found"],
            "total_checked": anomaly_summary["total_rows_checked"],
            "share_pct": anomaly_share_pct,
        },
        "model_quality": model_quality,
        "forecast": forecast_data,
        "segments": segment_data,
    })
    return _dashboard_cache


@router.get("/datasets")
def get_datasets():
    return _sanitize_json({
        "tables": _list_tables(),
        "documents": _list_documents(),
        "limits": {
            "max_csv_mb": MAX_CSV_BYTES // (1024 * 1024),
            "max_pdf_mb": MAX_PDF_BYTES // (1024 * 1024),
        },
    })


@router.get("/datasets/{name}/schema")
def get_dataset_schema(name: str):
    safe_name = os.path.basename(name)
    schema = get_table_schema(safe_name)
    if schema.get("error"):
        raise HTTPException(status_code=404, detail=schema["error"])
    return _sanitize_json(schema)


@router.get("/documents/{name}")
def get_document_file(name: str):
    safe_name = os.path.basename(name)
    path = os.path.join(DOCS_DIR, safe_name)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail=f"Document '{safe_name}' not found.")
    media = "application/pdf" if safe_name.lower().endswith(".pdf") else "text/plain; charset=utf-8"
    return FileResponse(path, media_type=media, filename=safe_name, content_disposition_type="inline")


def _detect_col_type(series: pd.Series) -> str:
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_integer_dtype(series):
        return "integer"
    if pd.api.types.is_float_dtype(series):
        return "number"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"
    return "text"


@router.post("/upload/csv/preview")
async def preview_csv(file: UploadFile = File(...)):
    filename = file.filename or ""
    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported for structured uploads.")

    raw = await file.read(MAX_CSV_BYTES + 1)
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="This CSV file is empty.")
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"CSV exceeds the {MAX_CSV_BYTES // (1024 * 1024)} MB file size limit.",
        )

    try:
        df = pd.read_csv(io.BytesIO(raw), nrows=20)
    except UnicodeDecodeError:
        try:
            df = pd.read_csv(io.BytesIO(raw), nrows=20, encoding="latin-1")
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not decode CSV file (bad encoding): {exc}")
    except pd.errors.EmptyDataError:
        raise HTTPException(status_code=400, detail="CSV file contains no data or headers.")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not read CSV file: {exc}")

    if df.columns.empty:
        raise HTTPException(status_code=400, detail="CSV file contains no columns.")

    suggested_name = re.sub(r"[^A-Za-z0-9_]", "_", os.path.splitext(filename)[0]).strip("_") or "uploaded_table"
    if suggested_name[0].isdigit():
        suggested_name = f"t_{suggested_name}"

    existing_tables = {t["name"] for t in _list_tables()}
    column_types = [{"name": str(c), "type": _detect_col_type(df[c])} for c in df.columns]

    return _sanitize_json({
        "filename": filename,
        "suggested_table_name": suggested_name,
        "exists": suggested_name in existing_tables,
        "existing_tables": sorted(existing_tables),
        "columns": [str(c) for c in df.columns],
        "column_types": column_types,
        "preview_rows": df.to_dict(orient="records"),
    })


@router.post("/upload/csv")
@router.post("/datasets/csv")
async def upload_csv(
    file: UploadFile = File(...),
    table_name: str = Form(...),
    replace: bool = Form(False),
):
    filename = file.filename or ""
    if not filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported for structured uploads.")

    clean_name = _sanitize_table_name(table_name)
    if clean_name in CORE_TABLES:
        raise HTTPException(
            status_code=400,
            detail=f"'{clean_name}' is a core system table. Please choose a different table name.",
        )

    existing_tables = {t["name"] for t in _list_tables()}
    if clean_name in existing_tables and not replace:
        raise HTTPException(
            status_code=409,
            detail=f"A table named '{clean_name}' already exists. Choose replace or rename it.",
        )

    raw = await file.read(MAX_CSV_BYTES + 1)
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="This CSV file is empty.")
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"CSV exceeds the {MAX_CSV_BYTES // (1024 * 1024)} MB file size limit.",
        )

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".csv") as tmp:
            tmp.write(raw)
            tmp_path = tmp.name
        result = load_csv_to_table(tmp_path, clean_name)
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="CSV encoding is not UTF-8. Please save as UTF-8 CSV and retry.")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to load CSV into database: {exc}")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.remove(tmp_path)

    return _sanitize_json(result)


@router.post("/upload/pdf")
@router.post("/datasets/pdf")
async def upload_pdf(
    file: UploadFile = File(...),
    replace: bool = Form(False),
):
    filename = os.path.basename(file.filename or "")
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are supported for document uploads.")

    if filename in CORE_DOCS:
        raise HTTPException(
            status_code=400,
            detail=f"'{filename}' is a core system document and cannot be overwritten.",
        )

    os.makedirs(DOCS_DIR, exist_ok=True)
    dest_path = os.path.join(DOCS_DIR, filename)
    if os.path.exists(dest_path) and not replace:
        raise HTTPException(
            status_code=409,
            detail=f"A document named '{filename}' already exists. Confirm replace or rename the file.",
        )

    raw = await file.read(MAX_PDF_BYTES + 1)
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="This PDF file is empty.")
    if len(raw) > MAX_PDF_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"PDF exceeds the {MAX_PDF_BYTES // (1024 * 1024)} MB file size limit.",
        )

    try:
        doc = pymupdf.open(stream=raw, filetype="pdf")
        page_count = len(doc)
        extracted_chars = sum(len(page.get_text().strip()) for page in doc)
        doc.close()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid or corrupted PDF file: {exc}")

    if extracted_chars == 0:
        raise HTTPException(
            status_code=400,
            detail="This PDF appears to contain scanned images with no selectable text.",
        )

    with open(dest_path, "wb") as f:
        f.write(raw)

    index_info = rebuild_document_index()
    return _sanitize_json({
        "name": filename,
        "pages": page_count,
        "size_bytes": len(raw),
        "status": "ready",
        "total_chunks": index_info["total_chunks"],
    })


@router.delete("/datasets/{name}")
def delete_dataset(name: str):
    safe_name = os.path.basename(name)
    doc_path = os.path.join(DOCS_DIR, safe_name)

    if safe_name in CORE_DOCS or safe_name in CORE_TABLES:
        raise HTTPException(
            status_code=400,
            detail=f"'{safe_name}' is a core EIOS dataset and cannot be deleted from the UI.",
        )

    if os.path.isfile(doc_path):
        os.remove(doc_path)
        rebuild_document_index()
        return {"deleted": safe_name, "kind": "document"}

    conn = get_connection()
    try:
        exists = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?",
            (safe_name,),
        ).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail=f"Dataset '{safe_name}' not found.")
        conn.execute(f'DROP TABLE "{safe_name}"')
        conn.commit()
        return {"deleted": safe_name, "kind": "table"}
    finally:
        conn.close()


@router.post("/report/pdf")
@router.post("/report")
def export_report_pdf(payload: ReportPdfRequest):
    """Generates a downloadable PDF report with question, answer, charts, evidence, datasets, and trace."""
    doc = pymupdf.open()
    page = doc.new_page()
    y = 48

    def ensure_space(needed: float):
        nonlocal page, y
        if y + needed > 760:
            page = doc.new_page()
            y = 48

    def write_block(text: str, fontsize: int = 10, color=(0.11, 0.14, 0.19)):
        nonlocal page, y
        for raw_para in (text or "").splitlines() or [""]:
            words = raw_para.split(" ")
            wrapped_lines = []
            current = ""
            max_chars = 88 if fontsize <= 10 else 72
            for w in words:
                candidate = f"{current} {w}".strip() if current else w
                if len(candidate) > max_chars and current:
                    wrapped_lines.append(current)
                    current = w
                else:
                    current = candidate
            wrapped_lines.append(current)

            for line in wrapped_lines:
                line_h = fontsize + 5
                ensure_space(line_h + 4)
                rect = pymupdf.Rect(48, y, 548, y + line_h + 6)
                page.insert_textbox(rect, line, fontsize=fontsize, fontname="helv", color=color)
                y += line_h
        y += 6

    ink = (0.11, 0.14, 0.19)
    teal = (0.06, 0.42, 0.36)
    slate = (0.36, 0.39, 0.45)

    write_block("EIOS — Enterprise Intelligence Audit Report", fontsize=16, color=ink)
    meta = f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}"
    if payload.duration_seconds is not None:
        meta += f"   |   Investigation time: {payload.duration_seconds}s"
    if payload.trace:
        tools_used = sorted({t.get("tool", "tool") for t in payload.trace if t.get("tool")})
        meta += f"   |   Steps: {len(payload.trace)} ({', '.join(tools_used)})"
    write_block(meta, fontsize=9, color=slate)

    if payload.datasets_used:
        write_block("DATASETS & DOCUMENTS USED", fontsize=10, color=teal)
        write_block(", ".join(payload.datasets_used), fontsize=9, color=ink)

    write_block("QUESTION", fontsize=11, color=teal)
    write_block(payload.question, fontsize=11, color=ink)

    write_block("ANSWER", fontsize=11, color=teal)
    write_block(payload.answer, fontsize=10, color=ink)

    for chart in payload.chart_images:
        data_url = chart.get("dataUrl", "")
        title = chart.get("title", "Chart")
        if "," not in data_url:
            continue
        try:
            img_bytes = base64.b64decode(data_url.split(",", 1)[1])
            ensure_space(230)
            write_block(title, fontsize=11, color=teal)
            img_rect = pymupdf.Rect(48, y, 530, y + 200)
            page.insert_image(img_rect, stream=img_bytes)
            y += 212
        except Exception:
            continue

    if payload.evidence:
        write_block("CITED EVIDENCE", fontsize=11, color=teal)
        for ev in payload.evidence:
            header = f"{ev.get('source', 'Evidence')} ({ev.get('section', 'Cited')})"
            if ev.get("score") is not None:
                header += f" — relevance {ev.get('score')}"
            write_block(f"{header}\n\"{str(ev.get('text', ''))[:600]}\"", fontsize=9, color=slate)

    write_block("CASE FILE — TRACE SUMMARY", fontsize=11, color=teal)
    for item in payload.trace:
        dur = item.get("elapsed_seconds", item.get("duration_seconds", 0))
        status = item.get("status", "ok")
        header = f"Step {item.get('step', '?')}: {item.get('tool', 'tool')} ({dur}s) [{status}]"
        args_txt = json.dumps(item.get("args") or item.get("arguments") or {}, default=str)
        res_txt = json.dumps(item.get("result", {}), default=str)[:900]
        write_block(f"{header}\nArgs: {args_txt}\nResult: {res_txt}", fontsize=8, color=slate)

    pdf_bytes = doc.tobytes()
    doc.close()

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="EIOS_Report_{datetime.now().strftime("%Y%m%d_%H%M%S")}.pdf"'
        },
    )


@router.post("/report/session")
def export_session_pdf(payload: SessionReportRequest):
    """Generates a single PDF covering all questions and answers in a session."""
    doc = pymupdf.open()
    page = doc.new_page()
    y = 48

    def ensure_space(needed: float):
        nonlocal page, y
        if y + needed > 760:
            page = doc.new_page()
            y = 48

    def write_block(text: str, fontsize: int = 10, color=(0.11, 0.14, 0.19)):
        nonlocal page, y
        for raw_para in (text or "").splitlines() or [""]:
            words = raw_para.split(" ")
            wrapped, current = [], ""
            max_chars = 88 if fontsize <= 10 else 72
            for w in words:
                candidate = f"{current} {w}".strip() if current else w
                if len(candidate) > max_chars and current:
                    wrapped.append(current)
                    current = w
                else:
                    current = candidate
            wrapped.append(current)
            for line in wrapped:
                line_h = fontsize + 5
                ensure_space(line_h + 4)
                rect = pymupdf.Rect(48, y, 548, y + line_h + 6)
                page.insert_textbox(rect, line, fontsize=fontsize, fontname="helv", color=color)
                y += line_h
        y += 6

    write_block("EIOS — Session Audit Transcript", fontsize=16, color=(0.11, 0.14, 0.19))
    write_block(
        f"Exported: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}  |  Questions: {len(payload.entries)}",
        fontsize=9,
        color=(0.36, 0.39, 0.45),
    )
    for i, entry in enumerate(payload.entries, start=1):
        write_block(f"Q{i}: {entry.question}", fontsize=11, color=(0.06, 0.42, 0.36))
        if entry.duration_seconds is not None:
            write_block(f"Duration: {entry.duration_seconds}s  |  Steps: {len(entry.trace)}", fontsize=8, color=(0.36, 0.39, 0.45))
        write_block(entry.answer, fontsize=9, color=(0.11, 0.14, 0.19))

    pdf_bytes = doc.tobytes()
    doc.close()
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="EIOS_Session_{datetime.now().strftime("%Y%m%d_%H%M%S")}.pdf"'
        },
    )


def _read_all_history_entries() -> list[dict[str, Any]]:
    if not os.path.isdir(LOG_DIR):
        return []
    entries = []
    for path in sorted(glob.glob(os.path.join(LOG_DIR, "*.jsonl")), reverse=True):
        session_name = os.path.basename(path)
        with open(path, "r", encoding="utf-8") as f:
            for idx, line in enumerate(f):
                line = line.strip()
                if not line:
                    continue
                try:
                    item = json.loads(line)
                    item["session"] = session_name
                    if not item.get("id"):
                        item["id"] = f"{session_name}::{idx}"
                    entries.append(item)
                except json.JSONDecodeError:
                    continue
    entries.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
    return entries


@router.get("/history")
def get_history():
    return {"entries": _read_all_history_entries()[:100]}


@router.get("/history/{entry_id:path}")
def get_history_item(entry_id: str):
    for item in _read_all_history_entries():
        if str(item.get("id")) == entry_id:
            return item
    raise HTTPException(status_code=404, detail="History entry not found.")


@router.delete("/history/{entry_id:path}")
def delete_history_item(entry_id: str):
    if not os.path.isdir(LOG_DIR):
        raise HTTPException(status_code=404, detail="History entry not found.")
    for path in glob.glob(os.path.join(LOG_DIR, "*.jsonl")):
        session_name = os.path.basename(path)
        with open(path, "r", encoding="utf-8") as f:
            lines = f.readlines()
        new_lines = []
        removed = False
        for idx, line in enumerate(lines):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                item = json.loads(stripped)
            except json.JSONDecodeError:
                new_lines.append(line)
                continue
            cur_id = str(item.get("id") or f"{session_name}::{idx}")
            if cur_id == entry_id:
                removed = True
                continue
            new_lines.append(line if line.endswith("\n") else line + "\n")
        if removed:
            with open(path, "w", encoding="utf-8") as f:
                f.writelines(new_lines)
            return {"deleted": entry_id}
    raise HTTPException(status_code=404, detail="History entry not found.")


@router.get("/logs")
def get_logs():
    return {"entries": _read_all_history_entries()[:100]}


# Mount routes under both /api (for Vite proxy) and root (matching PRD spec)
app.include_router(router, prefix="/api")
app.include_router(router)
