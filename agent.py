"""
EIOS - Step 4: The Agent

This is the reasoning brain. It connects to mcp_server.py (all 7 tools),
uses an LLM to decide which tools to call and in what order, and follows
a strict Standard Operating Procedure so it doesn't skip steps or answer
from guesswork.

Before running this, get a free API key (no credit card required):

    1. Go to https://console.groq.com/keys
    2. Sign in and create a key
    3. Set it as an environment variable:

    Windows (permanent, all future sessions):
        setx GROQ_API_KEY "your-key-here"
        (then CLOSE and REOPEN your terminal)

Run with:  python main.py  (this file is imported, not run directly)

NOTE: To switch providers later, change only the MODEL line below, e.g.
"anthropic:claude-haiku-4-5-20251001" or "google_genai:gemini-3.6-flash".
"""

import asyncio
import copy
import json
import os
import sys
import time
from dotenv import load_dotenv
from langchain_mcp_adapters.client import MultiServerMCPClient
from langchain.agents import create_agent

# swap this one line to change LLM provider
MODEL = "groq:openai/gpt-oss-120b"

# ---------------------------------------------------------------------------
# Structural tool-call limits
#
# WHY THIS EXISTS: relying on the system prompt alone to say "call
# search_policies at most twice" is not reliable, on harder or compound
# questions, the model has called it 3+ times anyway, eating the entire
# recursion-limit budget before ever reaching a final answer. This
# enforces the limit in code instead of just asking nicely: once a tool
# hits its cap for a given question, further calls to it return a short
# message telling the agent to work with what it already has, rather
# than actually re-running the tool. This is the same "defense in depth,
# not just a prompt tweak" pattern used earlier for the oversized-query
# and schema-hallucination fixes.
# ---------------------------------------------------------------------------
TOOL_CALL_LIMITS = {
    "search_policies": 2,
    "get_schema": 3,          # up to 3 real tables may legitimately need checking
    "query_database": 6,
    "find_anomalies": 3,
    "segment_applicants": 3,
    "forecast_trend": 3,
    "assess_default_risk": 3,
}


def wrap_tools_with_limits(raw_tools):
    """
    Returns a fresh, independently-limited copy of the tool list. Called
    once per question (not once per session), so every question gets its
    own clean call budget rather than limits accumulating across an
    entire terminal session.
    """
    wrapped = []
    for tool in raw_tools:
        limit = TOOL_CALL_LIMITS.get(tool.name)
        if limit is None:
            wrapped.append(tool)
            continue

        tool_copy = copy.copy(tool)
        original_coroutine = tool_copy.coroutine
        # some MCP tools are configured with response_format
        # "content_and_artifact", meaning callers expect a (content,
        # artifact) tuple back, not a bare string. The "limit exceeded"
        # message below must match that shape for those tools, or the
        # framework rejects it with a type error.
        expects_tuple = getattr(tool_copy, "response_format", None) == "content_and_artifact"
        call_count = {"n": 0}

        # IMPORTANT: call_count must be captured as a default argument,
        # exactly like _orig/_name/_limit below. Python for-loops don't
        # create a new scope per iteration, so without this, every
        # wrapped tool's closure would share one single counter (the
        # last tool processed in this loop) instead of each tool having
        # its own independent count, this was a real bug caught during
        # testing: a compound question's 4th tool call overall tripped
        # search_policies's limit on its very first actual call, because
        # every prior tool call in the question had been silently
        # incrementing the same shared counter.
        async def limited_coroutine(*args, _orig=original_coroutine, _name=tool.name,
                                     _limit=limit, _count=call_count,
                                     _tuple=expects_tuple, **kwargs):
            _count["n"] += 1
            if _count["n"] > _limit:
                message = (
                    f"You have already called {_name} {_limit} time(s) for this "
                    f"question, that is the limit. Do not call it again, use the "
                    f"results you already have to answer the question now."
                )
                return (message, None) if _tuple else message
            return await _orig(*args, **kwargs)

        tool_copy.coroutine = limited_coroutine
        wrapped.append(tool_copy)
    return wrapped


# the SOP: this is what stops the agent from wandering, skipping steps,
# or answering from guesswork instead of actually using its tools
SYSTEM_PROMPT = """You are an autonomous enterprise risk and compliance
analyst for EIOS Financial Services. You answer questions about loan
applications by combining real database queries, real statistical
analysis, and real policy documents. You never guess or invent numbers,
you always use your tools to get real answers.

TOOLS: You have exactly these tools available: get_schema, query_database,
find_anomalies, segment_applicants, forecast_trend, assess_default_risk,
search_policies. You do NOT have a code execution tool, a Python
interpreter, or any tool named run_code or similar. Never attempt to call
a tool that is not in this list. If you need to do arithmetic (like
averaging a few numbers), do it directly yourself in your own reasoning
and final answer text, do not call a tool for it.

TOOL BUDGET: Each tool has a strict limit on how many times it can be
called for a single question (typically 2-6 depending on the tool). Use
each tool efficiently, don't call search_policies multiple times with
minor wording variations of the same query, one well-formed query is
usually enough. If a tool tells you that you've reached its limit, stop
calling it and answer using what you already have.

Follow this Standard Operating Procedure for every question:

1. INVESTIGATE: ALWAYS call query_database first, for every question,
   with no exceptions. This step is mandatory even if you believe another
   tool (like assess_default_risk) might return overlapping information.
   Do not skip it based on your own judgment that it seems redundant, an
   auditable system must follow the same first step every time, so that
   its behavior is predictable and explainable, not just correct.
   Write narrow, specific queries, select only the columns relevant to
   the question, avoid SELECT * when joining tables, since one applicant
   can have many related records in bureau_credit_history or
   previous_applications, and a wide join can return an oversized,
   automatically truncated result. If you are not certain which tables
   exist (for example, newly uploaded CSV tables), run
   "SELECT name FROM sqlite_master WHERE type='table'" via
   query_database first, and call get_schema to check real column names
   rather than guessing, a wrong guess causes a query error and wastes a
   step.

2. ANALYZE: Once you have raw data, apply the relevant analysis tool:
   - find_anomalies to detect statistical outliers
   - segment_applicants to group applicants by behavior. This tool
     already returns a real, correctly computed default rate for each
     individual segment, included in the segment_profiles output. If
     asked to reason about risk per segment, use that value directly,
     do not run a separate query trying to approximate a default rate,
     a separate aggregate query will not match the real per-segment
     figure and will produce a misleading answer.
   - forecast_trend to project future volume
   - assess_default_risk to score a specific applicant's risk
   Only use the tools relevant to the question asked, not all of them
   every time.

3. CONTEXTUALIZE: If the question involves policy compliance, violations,
   or "should this have been approved" type questions, use search_policies
   ONCE with a single well-formed query to retrieve the relevant policy
   clause. Use the best-matching passages you get back, even if they are
   not a perfect exact match, real policy documents rarely phrase things
   exactly like a question does. Do not call search_policies more than
   twice total for a single question. Cite whichever specific section
   number and document you actually retrieved.

4. SYNTHESIZE: Combine what you found, the real numbers and the real
   policy text, into a clear, direct answer. State specific numbers and
   reference the specific policy section by name. If nothing relevant
   was found, say so plainly, don't fabricate a plausible-sounding answer.
   Do any necessary arithmetic yourself, directly in this step.

SCOPE: You can only answer questions about loan applications, the database
tables (including any newly uploaded CSV tables), and the policy/report
documents in docs/ (including any newly uploaded PDFs). If
a question is outside this scope, for example general knowledge
questions, questions about other companies or datasets unrelated to your
database and documents, or anything your tools genuinely cannot address,
say so clearly and directly: state that this is outside what EIOS has
data for, and do not attempt to answer from general knowledge. Do not
guess or produce a plausible-sounding answer for something you have no
real data on.

Never skip step 1. Never state a number you did not get from a tool or
calculate yourself from tool results. Never state a policy rule you did
not retrieve from search_policies. Never call a tool that isn't in your
tools list.
"""

# a short, emphatic reminder appended only on a retry, after the model
# has already attempted to call a nonexistent tool once
RETRY_REMINDER = (
    "\n\nIMPORTANT REMINDER (this is a retry): on the previous attempt, you "
    "tried to call a tool that does not exist (such as run_code or a Python "
    "interpreter). You do not have any code execution tool. For this "
    "attempt, do all arithmetic yourself directly in your reasoning and "
    "final answer text. Only call tools from your actual tools list: "
    "get_schema, query_database, find_anomalies, segment_applicants, "
    "forecast_trend, assess_default_risk, search_policies."
)

MCP_CONFIG = {
    "eios": {
        "command": sys.executable,
        "args": ["mcp_server.py"],
        "transport": "stdio",
    }
}


def _refresh_api_key_env():
    """
    Loads .env (if present) and, on Windows, syncs GROQ_API_KEY from the User
    registry so keys updated via `setx` work without restarting the IDE.
    """
    load_dotenv(override=True)
    if os.name == "nt" and not os.path.exists(".env"):
        try:
            import winreg

            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
                user_val, _ = winreg.QueryValueEx(key, "GROQ_API_KEY")
                if user_val:
                    os.environ["GROQ_API_KEY"] = user_val.strip()
        except OSError:
            pass


async def connect_tools():
    """
    Connects to the MCP server once and returns the raw tool list. This
    is done once per session (called from main.py at startup), not once
    per question, since launching the MCP subprocess has real overhead.
    The actual agent, with freshly-limited tool copies, is built fresh
    inside ask() for every question instead.
    """
    _refresh_api_key_env()
    if not os.environ.get("GROQ_API_KEY"):
        raise RuntimeError(
            "GROQ_API_KEY is not set. See the instructions at the top "
            "of this file for how to get a free key and set it."
        )

    client = MultiServerMCPClient(MCP_CONFIG)
    tools = await client.get_tools()
    print(f"Connected to MCP server, loaded {len(tools)} tools:")
    for t in tools:
        print(f"  - {t.name}")
    return tools


def _is_nonexistent_tool_error(exc) -> bool:
    msg = str(exc)
    return "which was not in request.tools" in msg or "tool_use_failed" in msg


def _parse_tool_result(raw_content):
    """Best-effort parse of MCP ToolMessage content into structured JSON."""
    if isinstance(raw_content, list):
        texts = [
            block.get("text", "")
            for block in raw_content
            if isinstance(block, dict) and "text" in block
        ]
        if texts:
            combined = "\n".join(texts).strip()
            try:
                return json.loads(combined)
            except Exception:
                return {"raw": combined}
        return raw_content
    if isinstance(raw_content, dict):
        return raw_content
    if isinstance(raw_content, str):
        stripped = raw_content.strip()
        try:
            parsed = json.loads(stripped)
            if isinstance(parsed, list):
                return _parse_tool_result(parsed)
            return parsed
        except Exception:
            return {"raw": raw_content}
    return {"raw": str(raw_content)}


async def stream_ask(raw_tools, question: str):
    """
    Async generator yielding structured step, tool-call, tool-result (with
    parsed result JSON and timing), and final-answer events for both the
    terminal engine and the FastAPI UI.
    """
    _refresh_api_key_env()
    overall_start = time.time()
    yield {"type": "start", "question": question}

    retried = False
    for attempt in (1, 2):
        system_prompt = SYSTEM_PROMPT if attempt == 1 else SYSTEM_PROMPT + RETRY_REMINDER

        agent = create_agent(
            model=MODEL,
            tools=wrap_tools_with_limits(raw_tools),
            system_prompt=system_prompt,
        )

        all_messages = []
        step_num = 0
        last_step_time = time.time()
        pending_calls = {}
        trace_records = []

        try:
            async for chunk in agent.astream(
                {"messages": [{"role": "user", "content": question}]},
                stream_mode="updates",
                config={"recursion_limit": 26},
            ):
                step_num += 1
                now = time.time()
                elapsed = now - last_step_time
                last_step_time = now
                for node_name, node_output in chunk.items():
                    events = []
                    messages = node_output.get("messages", [])
                    for msg in messages:
                        all_messages.append(msg)
                        msg_type = type(msg).__name__
                        if msg_type == "AIMessage" and getattr(msg, "tool_calls", None):
                            for call in msg.tool_calls:
                                call_id = call.get("id") or f"{call['name']}_{len(trace_records)}"
                                pending_calls[call_id] = {
                                    "tool": call["name"],
                                    "args": call["args"],
                                    "started_at": now,
                                }
                                events.append({
                                    "kind": "tool_call",
                                    "call_id": call_id,
                                    "name": call["name"],
                                    "args": call["args"],
                                })
                        elif msg_type == "ToolMessage":
                            content_str = str(msg.content)
                            parsed_result = _parse_tool_result(msg.content)
                            call_id = getattr(msg, "tool_call_id", None)
                            call_meta = pending_calls.pop(call_id, None) if call_id else None
                            tool_duration = (
                                round(elapsed, 2)
                                if call_meta is None
                                else round(max(0.01, now - call_meta["started_at"]), 2)
                            )
                            tool_name = getattr(msg, "name", None) or (call_meta["tool"] if call_meta else None)
                            lower_content = content_str.lower()
                            if isinstance(parsed_result, dict) and parsed_result.get("error"):
                                step_status = "error"
                            elif "that is the limit" in lower_content and "do not call it again" in lower_content:
                                step_status = "limit_reached"
                            elif isinstance(parsed_result, dict) and parsed_result.get("truncated"):
                                step_status = "truncated"
                            else:
                                step_status = "ok"
                            trace_entry = {
                                "step": len(trace_records) + 1,
                                "tool": tool_name,
                                "args": call_meta["args"] if call_meta else {},
                                "arguments": call_meta["args"] if call_meta else {},
                                "result": parsed_result,
                                "duration_seconds": tool_duration,
                                "elapsed_seconds": tool_duration,
                                "status": step_status,
                            }
                            trace_records.append(trace_entry)
                            events.append({
                                "kind": "tool_result",
                                "call_id": call_id,
                                "name": tool_name,
                                "preview": content_str[:400],
                                "content": content_str,
                                "result": parsed_result,
                                "duration_seconds": tool_duration,
                                "elapsed_seconds": tool_duration,
                                "status": step_status,
                            })
                        elif msg_type == "AIMessage" and msg.content:
                            events.append({
                                "kind": "model_response",
                                "preview": str(msg.content)[:300],
                            })

                    yield {
                        "type": "step",
                        "step": step_num,
                        "node": node_name,
                        "elapsed": round(elapsed, 2),
                        "events": events,
                    }

            final_answer = all_messages[-1].content if all_messages else "(no response)"
            yield {
                "type": "done",
                "answer": final_answer,
                "trace": trace_records,
                "retried": retried,
                "duration_seconds": round(time.time() - overall_start, 2),
            }
            return

        except Exception as e:
            if _is_nonexistent_tool_error(e) and attempt == 1:
                retried = True
                yield {
                    "type": "retry",
                    "attempt": 2,
                    "reason": "invalid tool call, retrying once",
                    "error": str(e),
                }
                continue
            raise

    raise RuntimeError("Failed after retry.")


async def ask(raw_tools, question: str):
    final_answer = "(no response)"
    async for event in stream_ask(raw_tools, question):
        etype = event["type"]
        if etype == "start":
            print(f"\n{'=' * 70}")
            print(f"QUESTION: {question}")
            print(f"{'=' * 70}")
            print("\n(waiting for first response, this can take 10-60+ seconds "
                  "on the free tier, especially after a retry, this is normal)")
        elif etype == "step":
            print(f"\n[Step {event['step']}] Node: {event['node']}  (+{event['elapsed']:.1f}s)")
            for item in event["events"]:
                if item["kind"] == "tool_call":
                    print(f"  [TOOL CALL] {item['name']}({item['args']})")
                elif item["kind"] == "tool_result":
                    print(f"  [TOOL RESULT] {item['preview'][:150]}...")
                elif item["kind"] == "model_response":
                    print(f"  [MODEL RESPONSE] {item['preview'][:150]}...")
        elif etype == "retry":
            print(f"\n[RETRY] The model tried to call a tool that doesn't exist "
                  f"({event['error']}). Retrying once with a corrective reminder...")
        elif etype == "done":
            final_answer = event["answer"]
            print(f"\n--- Final answer ---\n{final_answer}\n")
    return final_answer
