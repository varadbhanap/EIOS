import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileText,
  Info,
  Loader2,
  PanelRightOpen,
  Pencil,
  RefreshCw,
  Send,
  Square,
} from 'lucide-react';
import { api, streamAskQuestion } from '../api';
import {
  buildEvidenceItems,
  downloadBlob,
  downloadJson,
  extractDatasetsUsed,
  svgElementToPngDataUrl,
} from '../utils/exportUtils';
import FormattedAnswer from './FormattedAnswer';
import ToolVisuals from './ToolVisuals';

export default function ChatView({
  examples = [],
  subtitle = 'Credit Risk & Compliance',
  mcpConnected,
  backendReachable,
  history,
  setHistory,
  selectedId,
  setSelectedId,
  liveSteps,
  setLiveSteps,
  running,
  setRunning,
  onSelectEvidence,
  onOpenCaseFile,
  onToast,
  question,
  setQuestion,
}) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [pdfBusyId, setPdfBusyId] = useState(null);
  const [sessionPdfBusy, setSessionPdfBusy] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const abortRef = useRef(null);
  const activeRunIdRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [history.length, liveSteps.length]);

  async function askQuestion(overrideText) {
    const q = (overrideText ?? question).trim();
    if (!q || running) return;

    if (overrideText === undefined) setQuestion('');
    setElapsedSec(0);
    setRunning(true);
    setLiveSteps([]);
    setError('');
    setLiveAnnouncement('Started investigating your question.');

    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    activeRunIdRef.current = runId;

    const controller = new AbortController();
    abortRef.current = controller;

    let finalPayload = null;
    let retried = false;
    const collectedTrace = [];

    try {
      await streamAskQuestion(
        q,
        runId,
        (evt) => {
          if (evt.type === 'step') {
            setLiveSteps((prev) => [...prev, evt]);
            for (const item of evt.events || []) {
              if (item.kind === 'tool_call') {
                setLiveAnnouncement(`Step ${evt.step}: running ${item.name}.`);
              } else if (item.kind === 'tool_result') {
                setLiveAnnouncement(
                  `Step ${evt.step}: ${item.name} completed in ${item.elapsed_seconds ?? item.duration_seconds} seconds.`
                );
                collectedTrace.push({
                  step: collectedTrace.length + 1,
                  tool: item.name,
                  args: {},
                  result: item.result,
                  duration_seconds: item.duration_seconds,
                  elapsed_seconds: item.elapsed_seconds ?? item.duration_seconds,
                  status: item.status || 'ok',
                });
              }
            }
          } else if (evt.type === 'retry') {
            retried = true;
            setLiveSteps((prev) => [...prev, evt]);
            setLiveAnnouncement('Model attempted an invalid tool call; retrying once.');
          } else if (evt.type === 'done') {
            finalPayload = evt;
            setLiveAnnouncement('Analysis complete. Answer is ready.');
          } else if (evt.type === 'cancelled') {
            setLiveAnnouncement('Question cancelled.');
          } else if (evt.type === 'error') {
            setError(evt.message || 'The AI provider is busy, try again shortly.');
            setLiveAnnouncement(evt.message || 'An error occurred.');
          }
        },
        controller.signal
      );

      if (finalPayload) {
        const entry = {
          id: finalPayload.run_id || runId,
          timestamp: new Date().toISOString(),
          displayTime: new Date().toLocaleTimeString(),
          question: q,
          answer: finalPayload.answer || '',
          trace: finalPayload.trace || collectedTrace,
          retried: Boolean(finalPayload.retried || retried),
          duration_seconds: finalPayload.duration_seconds,
          out_of_scope: Boolean(finalPayload.out_of_scope),
        };
        setHistory((prev) => [...prev, entry]);
        setSelectedId(entry.id);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError(err.message || 'The AI provider is busy, try again shortly.');
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
      activeRunIdRef.current = null;
    }
  }

  async function handleStop() {
    const runId = activeRunIdRef.current;
    if (abortRef.current) abortRef.current.abort();
    setRunning(false);
    if (runId) {
      api.cancelRun(runId).catch(() => {});
    }
    onToast?.('Question cancelled.');
  }

  function handleKeyDown(e) {
    // CH1: Enter to send, Shift+Enter for new line
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (question.trim() && !running && backendReachable && mcpConnected) {
        askQuestion();
      }
    }
  }

  async function handleCopy(entry) {
    try {
      await navigator.clipboard.writeText(entry.answer);
      setCopiedId(entry.id);
      onToast?.('Answer copied to clipboard.');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onToast?.('Could not copy answer.', 'warn');
    }
  }

  function handleEditAndResend(text) {
    setQuestion(text);
    inputRef.current?.focus();
    onToast?.('Loaded question into composer for editing.');
  }

  async function handleDownloadPdf(entry) {
    setPdfBusyId(entry.id);
    try {
      const container = document.getElementById(`answer-card-${entry.id}`);
      const chartImages = [];
      if (container) {
        const chartDivs = container.querySelectorAll('[data-chart-title]');
        for (const div of chartDivs) {
          const svg = div.querySelector('svg');
          const dataUrl = await svgElementToPngDataUrl(svg);
          if (dataUrl) {
            chartImages.push({
              title: div.getAttribute('data-chart-title') || 'Chart',
              dataUrl,
            });
          }
        }
      }
      const evidence = buildEvidenceItems(entry.trace || []).filter((e) => e.kind === 'policy');
      const datasetsUsed = extractDatasetsUsed(entry.trace || []);
      const blob = await api.downloadReportPdf({
        question: entry.question,
        answer: entry.answer,
        duration_seconds: entry.duration_seconds,
        trace: entry.trace || [],
        evidence,
        datasets_used: datasetsUsed,
        chart_images: chartImages,
      });
      downloadBlob(blob, `EIOS_Report_${entry.id}.pdf`);
      onToast?.('Downloaded audit report PDF.');
    } catch (err) {
      setError(err.message || 'Failed to generate PDF report.');
    } finally {
      setPdfBusyId(null);
    }
  }

  async function handleExportSessionPdf() {
    if (!history.length) return;
    setSessionPdfBusy(true);
    try {
      const payload = history.map((entry) => ({
        question: entry.question,
        answer: entry.answer,
        duration_seconds: entry.duration_seconds,
        trace: entry.trace || [],
      }));
      const blob = await api.downloadSessionPdf(payload);
      downloadBlob(blob, `EIOS_Session_${Date.now()}.pdf`);
      onToast?.('Exported session transcript PDF.');
    } catch (err) {
      setError(err.message || 'Failed to export session PDF.');
    } finally {
      setSessionPdfBusy(false);
    }
  }

  const canSend = Boolean(question.trim()) && !running && backendReachable && mcpConnected;

  return (
    <div className="chat-layout">
      {/* Screen reader live region (NFR / AT8) */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <div className="chat-scroll">
        <div className="chat-inner">
          {/* CH9: Independent question notice */}
          <div className="notice-bar">
            <Info size={15} style={{ flexShrink: 0 }} />
            <span>
              Each question is answered independently for auditability—include full IDs and context
              (such as applicant ID) in every question.
            </span>
            {history.length > 0 && (
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => downloadJson(history, 'eios_session_history.json')}
                >
                  <Download size={12} /> Session JSON
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={handleExportSessionPdf}
                  disabled={sessionPdfBusy}
                >
                  {sessionPdfBusy ? <Loader2 size={12} className="spin" /> : <FileText size={12} />}
                  Session PDF
                </button>
              </div>
            )}
          </div>

          {/* CH4: Empty state with example chips */}
          {history.length === 0 && !running && (
            <section className="chat-empty">
              <h1>Ask EIOS</h1>
              <p>
                Ask plain-language questions about <strong>{subtitle}</strong>. Every answer combines
                real SQL queries, statistical/ML tools, and cited policy text—visible in the{' '}
                <strong>Case File</strong> panel.
              </p>
              {examples.length > 0 && (
                <>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      color: 'var(--slate)',
                      marginBottom: 9,
                    }}
                  >
                    Example questions
                  </div>
                  <div className="example-grid">
                    {examples.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        className="example-chip"
                        disabled={!backendReachable || !mcpConnected}
                        onClick={() => askQuestion(ex)}
                      >
                        <span>{ex}</span>
                        <ArrowUpRight size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* Conversation messages */}
          {history.map((entry) => {
            const isSelected = selectedId === entry.id;
            const evidenceItems = entry.out_of_scope ? [] : buildEvidenceItems(entry.trace || []);
            const failedSteps = (entry.trace || []).filter((t) => t.status === 'error');

            return (
              <div key={entry.id} className="message-pair">
                {/* User bubble (Ink #1B2430) */}
                <div>
                  <div className="user-bubble-row">
                    <div className="user-bubble">{entry.question}</div>
                  </div>
                  <div className="user-bubble-meta">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => handleEditAndResend(entry.question)}
                    >
                      <Pencil size={11} /> Edit & resend
                    </button>
                  </div>
                </div>

                {/* Assistant card (Paper Card #F7F8F5) */}
                <article
                  id={`answer-card-${entry.id}`}
                  className={`assistant-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedId(entry.id)}
                >
                  <div className="assistant-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--ink)' }}>
                        EIOS Analysis
                      </span>
                      {entry.duration_seconds != null && (
                        <span className="chip mono">{entry.duration_seconds}s</span>
                      )}
                      {(entry.trace || []).length > 0 && (
                        <span className="chip mono">{entry.trace.length} steps</span>
                      )}
                      {entry.retried && (
                        <span className="chip ochre">Retried after invalid tool call</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedId(entry.id);
                        onOpenCaseFile?.('trace');
                      }}
                    >
                      <PanelRightOpen size={12} />
                      {isSelected ? 'In Case File' : 'Open Case File'}
                    </button>
                  </div>

                  {/* ER4: Notice if any tool step errored */}
                  {failedSteps.length > 0 && (
                    <div className="alert-ochre" style={{ marginBottom: 10, fontSize: 12.5 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                        One or more tool steps encountered an error ({failedSteps.map((f) => f.tool).join(', ')}). Inspect the Case File Trace for details.
                      </span>
                    </div>
                  )}

                  {/* CH5: Distinct neutral refusal style with NO evidence section */}
                  {entry.out_of_scope ? (
                    <div className="refusal-card">
                      <div className="refusal-label">
                        <Info size={13} /> Outside available data
                      </div>
                      <FormattedAnswer text={entry.answer} />
                    </div>
                  ) : (
                    <>
                      <FormattedAnswer text={entry.answer} />

                      {/* EV3: Clickable evidence tags linked to Case File Evidence cards */}
                      {evidenceItems.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                          {evidenceItems.map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              className="evidence-tag"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(entry.id);
                                onSelectEvidence?.(ev.id);
                              }}
                              title={`Jump to evidence card: ${ev.source}`}
                            >
                              <Check size={12} />
                              <span className={ev.kind === 'tool' ? 'mono' : ''}>{ev.tag}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Section 6.4: Answer text first, followed by visual */}
                      <ToolVisuals trace={entry.trace} messageId={entry.id} />
                    </>
                  )}

                  {/* Actions row: Copy, Regenerate, PDF, Trace JSON */}
                  <div className="assistant-actions" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="btn btn-xs" onClick={() => handleCopy(entry)}>
                      {copiedId === entry.id ? <Check size={12} /> : <Copy size={12} />}
                      {copiedId === entry.id ? 'Copied' : 'Copy answer'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => askQuestion(entry.question)}
                      disabled={running || !backendReachable || !mcpConnected}
                    >
                      <RefreshCw size={12} /> Regenerate
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => handleDownloadPdf(entry)}
                      disabled={pdfBusyId === entry.id}
                    >
                      {pdfBusyId === entry.id ? (
                        <Loader2 size={12} className="spin" />
                      ) : (
                        <FileText size={12} />
                      )}
                      Download PDF
                    </button>
                    {(entry.trace || []).length > 0 && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => downloadJson(entry, `eios_trace_${entry.id}.json`)}
                      >
                        <Download size={12} /> Trace JSON
                      </button>
                    )}
                  </div>
                </article>
              </div>
            );
          })}

          {/* CH3: Live progress while question runs */}
          {running && (
            <div className="live-progress">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5 }}>
                  <Loader2 size={16} className="spin" color="#0F6B5C" />
                  Investigating your question...
                </span>
                <span className="chip teal mono">{elapsedSec}s elapsed</span>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--slate)' }}>
                Answers typically take <span className="mono">10–60s</span> as real database queries,
                analytics tools, and policy checks run.
              </p>

              {liveSteps.length > 0 && (
                <div className="live-step-list">
                  {liveSteps.map((s, idx) =>
                    s.type === 'retry' ? (
                      <div key={idx} className="live-step-item" style={{ background: 'var(--ochre-tint)', borderColor: 'var(--ochre-border)', color: 'var(--ochre-dark)' }}>
                        <span>{s.reason || 'Invalid tool call detected; retrying once...'}</span>
                      </div>
                    ) : (
                      (s.events || []).map((ev, eIdx) =>
                        ev.kind === 'tool_call' || ev.kind === 'tool_result' ? (
                          <div key={`${idx}-${eIdx}`} className="live-step-item">
                            <span className="mono" style={{ fontWeight: 600 }}>
                              Step {s.step} · {ev.name}
                            </span>
                            <span className="mono" style={{ color: ev.kind === 'tool_result' ? 'var(--teal)' : 'var(--slate)' }}>
                              {ev.kind === 'tool_result'
                                ? `${ev.status === 'ok' ? 'ok' : ev.status} (${ev.elapsed_seconds ?? ev.duration_seconds}s)`
                                : 'running...'}
                            </span>
                          </div>
                        ) : null
                      )
                    )
                  )}
                </div>
              )}
            </div>
          )}

          {/* ER2 / ER3: Friendly error banner with usable input */}
          {error && (
            <div className="alert-ochre" role="alert">
              <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 8 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </span>
              <button type="button" className="btn btn-xs" onClick={() => setError('')}>
                Dismiss
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Pinned Composer */}
      <div className="chat-composer-bar">
        <div className="chat-composer-inner">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              askQuestion();
            }}
            className="composer-row"
          >
            <label htmlFor="eios-composer" className="sr-only">
              Ask a business question
            </label>
            <textarea
              id="eios-composer"
              ref={inputRef}
              className="textarea-composer"
              rows={1}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask in plain language (e.g., Is applicant 100002 high risk, and does approving their loan violate policy?)"
            />
            {!running ? (
              <button
                type="submit"
                className="btn btn-primary"
                style={{ minHeight: 46, paddingInline: 16 }}
                disabled={!canSend}
              >
                <Send size={15} /> Ask
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-ochre"
                style={{ minHeight: 46, paddingInline: 16 }}
                onClick={handleStop}
              >
                <Square size={14} /> Stop
              </button>
            )}
          </form>
          <div className="composer-hint">
            <span>
              Press <span className="mono">Enter</span> to send · <span className="mono">Shift+Enter</span> for a new line
            </span>
            <span>Every answer cites its database queries, tool results & policy clauses</span>
          </div>
        </div>
      </div>
    </div>
  );
}
