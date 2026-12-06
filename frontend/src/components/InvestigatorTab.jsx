import { useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  RotateCcw,
  Square,
  Terminal,
  Wrench,
} from 'lucide-react';
import { streamAskQuestion } from '../api';

export default function InvestigatorTab({ examples, mcpConnected }) {
  const [question, setQuestion] = useState('');
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState([]);
  const [answer, setAnswer] = useState('');
  const [duration, setDuration] = useState(null);
  const [retryNotice, setRetryNotice] = useState('');
  const [error, setError] = useState('');
  const [expandedTools, setExpandedTools] = useState({});
  const abortRef = useRef(null);

  async function runQuery(targetQuestion) {
    const q = (targetQuestion ?? question).trim();
    if (!q || running) return;

    if (targetQuestion !== undefined) {
      setQuestion(targetQuestion);
    }

    setRunning(true);
    setSteps([]);
    setAnswer('');
    setDuration(null);
    setRetryNotice('');
    setError('');
    setExpandedTools({});

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamAskQuestion(
        q,
        (evt) => {
          if (evt.type === 'step') {
            setSteps((prev) => [...prev, evt]);
          } else if (evt.type === 'retry') {
            setRetryNotice('Model invoked an unavailable tool — retrying with SOP reminder...');
            setSteps([]);
          } else if (evt.type === 'done') {
            setAnswer(evt.answer || '');
            setDuration(evt.duration_seconds ?? null);
          } else if (evt.type === 'error') {
            setError(evt.message || 'Agent error');
          }
        },
        controller.signal
      );
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'Failed to stream response');
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  }

  function handleStop() {
    if (abortRef.current) {
      abortRef.current.abort();
      setRunning(false);
    }
  }

  function toggleExpand(key) {
    setExpandedTools((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>AI Audit Investigator</h1>
          <p>
            Ask business or compliance questions. Every number is computed deterministically via MCP
            tools with a live step-by-step trace.
          </p>
        </div>
        {duration !== null && (
          <span className="badge info">
            <Clock size={12} /> Completed in {duration}s
          </span>
        )}
      </div>

      <div className="card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runQuery();
          }}
        >
          <div className="input-row">
            <input
              type="text"
              className="text-input grow"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask EIOS (e.g., Is applicant 100002 a high risk applicant, and does approving their loan violate policy?)"
              disabled={running}
            />
            {!running ? (
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!question.trim() || !mcpConnected}
              >
                <Play size={15} /> Investigate
              </button>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={handleStop}>
                <Square size={15} /> Stop
              </button>
            )}
          </div>
        </form>

        {!mcpConnected && (
          <div className="alert-err" style={{ marginTop: 12, marginBottom: 0 }}>
            MCP agent is offline (check GROQ_API_KEY and FastAPI startup logs). Direct analytics tabs
            still work.
          </div>
        )}

        {examples.length > 0 && (
          <div className="chip-row">
            {examples.map((ex) => (
              <button
                key={ex}
                type="button"
                className="chip"
                onClick={() => runQuery(ex)}
                disabled={running || !mcpConnected}
              >
                {ex}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="alert-err">{error}</div>}
      {retryNotice && (
        <div className="card" style={{ borderColor: 'rgba(245, 158, 11, 0.4)' }}>
          <div className="badge warn">
            <RotateCcw size={12} /> {retryNotice}
          </div>
        </div>
      )}

      {(running || steps.length > 0) && (
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Terminal size={15} /> Live MCP Execution Trace
            </span>
            {running && (
              <span className="badge info">
                <Loader2 size={12} className="spin" /> Running SOP...
              </span>
            )}
          </div>

          <div className="trace-list">
            {steps.map((s) => (
              <div className="trace-step" key={`${s.step}-${s.node}`}>
                <div className="trace-step-head">
                  <strong>
                    Step {s.step} · {s.node}
                  </strong>
                  <span>+{s.elapsed}s</span>
                </div>

                {s.events.map((item, idx) => {
                  const key = `${s.step}-${idx}`;
                  if (item.kind === 'tool_call') {
                    return (
                      <div className="trace-item" key={key}>
                        <div className="trace-item-label">
                          <Wrench size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                          TOOL CALL: {item.name}
                        </div>
                        <div className="code-block">{JSON.stringify(item.args, null, 2)}</div>
                      </div>
                    );
                  }
                  if (item.kind === 'tool_result') {
                    const isExpanded = Boolean(expandedTools[key]);
                    const displayText = isExpanded ? item.content : item.preview;
                    return (
                      <div className="trace-item" key={key}>
                        <div
                          className="trace-item-label"
                          style={{
                            color: '#34d399',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span>TOOL RESULT{item.name ? ` (${item.name})` : ''}</span>
                          {item.content && item.content.length > item.preview.length && (
                            <button
                              type="button"
                              className="chip"
                              style={{ padding: '2px 8px', fontSize: 11 }}
                              onClick={() => toggleExpand(key)}
                            >
                              {isExpanded ? 'Show less' : 'Expand full result'}
                            </button>
                          )}
                        </div>
                        <div className="code-block">{displayText}</div>
                      </div>
                    );
                  }
                  return (
                    <div className="trace-item" key={key}>
                      <div className="trace-item-label" style={{ color: '#cbd5e1' }}>
                        <Bot size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                        MODEL OUTPUT
                      </div>
                      <div className="code-block">{item.preview}</div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {answer && (
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} color="#10b981" /> Evidence-Backed Answer
            </span>
          </div>
          <div className="answer-box">{answer}</div>
        </div>
      )}
    </div>
  );
}
