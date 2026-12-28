import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Gauge,
  Loader2,
  Quote,
  RefreshCw,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { buildEvidenceItems, downloadJson } from '../utils/exportUtils';

function StepStatusIcon({ status }) {
  if (status === 'error') return <XCircle size={14} color="#E6B15F" aria-label="error" />;
  if (status === 'limit_reached' || status === 'truncated') {
    return <AlertTriangle size={14} color="#E6B15F" aria-label={status} />;
  }
  return <CheckCircle2 size={14} color="#58C4B1" aria-label="ok" />;
}

function summarizeResult(res) {
  if (!res || typeof res !== 'object') return String(res ?? '—');
  if (res.error) return `Error: ${res.error}`;
  if (Array.isArray(res.records)) {
    return `${res.row_count ?? res.records.length} row(s) returned${res.truncated ? ' (truncated)' : ''}.`;
  }
  if (Array.isArray(res.columns)) {
    return `Table ${res.table || ''}: ${res.columns.length} column(s).`;
  }
  if (Array.isArray(res.passages)) {
    return `Retrieved ${res.passages.length} matching passage(s).`;
  }
  if (res.default_risk_score !== undefined) {
    return `Applicant ${res.sk_id_curr}: ${res.risk_category} risk (${res.default_risk_score}).`;
  }
  if (res.anomalies_found !== undefined) {
    return `Flagged ${Number(res.anomalies_found).toLocaleString()} outliers out of ${Number(res.total_rows_checked || 0).toLocaleString()} rows.`;
  }
  if (res.segment_profiles) {
    return `Created ${Object.keys(res.segment_profiles).length} applicant segments.`;
  }
  if (res.forecast) {
    return `Forecasted ${Object.keys(res.forecast).length} future month(s).`;
  }
  if (res.raw) return String(res.raw).slice(0, 220);
  return JSON.stringify(res).slice(0, 220);
}

export default function CaseFilePanel({
  selectedEntry,
  liveSteps = [],
  isRunning,
  sessionHistory = [],
  activeTab,
  onTabChange,
  highlightedEvidenceId,
  drawerOpen,
  onCloseDrawer,
}) {
  const [expandedSteps, setExpandedSteps] = useState({});
  const [rawJsonSteps, setRawJsonSteps] = useState({});
  const evidenceRefs = useRef({});

  const trace = selectedEntry?.trace || [];
  const evidenceItems = selectedEntry?.out_of_scope ? [] : buildEvidenceItems(trace);
  const toolsUsed = Array.from(new Set(trace.map((t) => t.tool).filter(Boolean)));

  useEffect(() => {
    if (highlightedEvidenceId && activeTab === 'evidence') {
      const el = evidenceRefs.current[highlightedEvidenceId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [highlightedEvidenceId, activeTab]);

  // Compute session stats matching terminal `stats` command (PM2)
  const durations = sessionHistory
    .map((h) => Number(h.duration_seconds))
    .filter((n) => Number.isFinite(n) && n >= 0);
  const totalSessionSec = durations.reduce((a, b) => a + b, 0);
  const avgSec = durations.length ? totalSessionSec / durations.length : 0;
  const fastestSec = durations.length ? Math.min(...durations) : 0;
  const slowestSec = durations.length ? Math.max(...durations) : 0;

  function toggleStep(idx) {
    setExpandedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  function toggleRawJson(idx) {
    setRawJsonSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  return (
    <>
      <div
        className={`drawer-backdrop ${drawerOpen ? 'open' : ''}`}
        onClick={onCloseDrawer}
        aria-hidden="true"
      />
      <aside
        className={`case-file-panel ${drawerOpen ? 'drawer-open' : ''}`}
        aria-label="Case File Audit Panel"
      >
        <div className="case-file-header">
          <div>
            <div className="case-file-title">
              <FileCheck2 size={17} color="#58C4B1" />
              Case File
            </div>
            <div className="case-file-sub">Auditable trace, evidence & timing</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {trace.length > 0 && (
              <button
                type="button"
                className="cf-btn"
                onClick={() => downloadJson(selectedEntry, `eios_trace_${selectedEntry.id}.json`)}
                title="Download trace as JSON"
              >
                <Download size={12} /> JSON
              </button>
            )}
            <button
              type="button"
              className="cf-btn cf-close-btn"
              onClick={onCloseDrawer}
              aria-label="Close Case File panel"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="case-file-tabs" role="tablist" aria-label="Case File sections">
          <button
            type="button"
            role="tab"
            id="cf-tab-trace"
            aria-selected={activeTab === 'trace'}
            className={`case-tab ${activeTab === 'trace' ? 'active' : ''}`}
            onClick={() => onTabChange('trace')}
          >
            <Activity size={13} />
            Trace
            {trace.length > 0 && <span className="case-tab-count">{trace.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            id="cf-tab-evidence"
            aria-selected={activeTab === 'evidence'}
            className={`case-tab ${activeTab === 'evidence' ? 'active' : ''}`}
            onClick={() => onTabChange('evidence')}
          >
            <Quote size={13} />
            Evidence
            {evidenceItems.length > 0 && <span className="case-tab-count">{evidenceItems.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            id="cf-tab-metrics"
            aria-selected={activeTab === 'metrics'}
            className={`case-tab ${activeTab === 'metrics' ? 'active' : ''}`}
            onClick={() => onTabChange('metrics')}
          >
            <Gauge size={13} />
            Metrics
          </button>
        </div>

        <div className="case-file-body">
          {/* Selected Question Summary */}
          {selectedEntry && !isRunning && (
            <div className="cf-card">
              <div className="cf-meta-label">Active Record</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.4 }}>
                {selectedEntry.question}
              </div>
              {selectedEntry.retried && (
                <div className="cf-notice" style={{ marginTop: 8 }}>
                  <RefreshCw size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>System retried once after an invalid tool call and recovered.</span>
                </div>
              )}
            </div>
          )}

          {/* TAB 1: TRACE (TR1 - TR5) */}
          {activeTab === 'trace' && (
            <div role="tabpanel" aria-labelledby="cf-tab-trace" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {isRunning && (
                <div className="cf-card" style={{ borderColor: '#58C4B1' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
                    <Loader2 size={14} className="spin" color="#58C4B1" />
                    Streaming Live Steps
                  </div>
                  {liveSteps.length === 0 && (
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                      Connecting to MCP tool server...
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {liveSteps.map((s, idx) => (
                      <div key={idx} style={{ borderTop: idx > 0 ? '1px solid var(--ink-border)' : 'none', paddingTop: idx > 0 ? 6 : 0 }}>
                        {s.type === 'retry' ? (
                          <div className="cf-notice">
                            <RefreshCw size={12} />
                            <span>{s.reason || 'Invalid tool call detected; retrying once.'}</span>
                          </div>
                        ) : (
                          <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              <span className="mono">Step {s.step}</span>
                              <span className="mono">{s.elapsed}s</span>
                            </div>
                            {(s.events || []).map((ev, eIdx) =>
                              ev.kind === 'tool_call' ? (
                                <div key={eIdx} className="mono" style={{ fontSize: 11.5, color: '#93c5fd', marginTop: 2 }}>
                                  → {ev.name}
                                </div>
                              ) : ev.kind === 'tool_result' ? (
                                <div key={eIdx} className="mono" style={{ fontSize: 11.5, color: ev.status === 'ok' ? '#58C4B1' : '#E6B15F', marginTop: 2 }}>
                                  {ev.status === 'ok' ? '✓' : '!'} {ev.name} ({ev.elapsed_seconds ?? ev.duration_seconds}s)
                                </div>
                              ) : null
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!selectedEntry && !isRunning && (
                <div className="cf-card" style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
                  Ask a question or click any assistant answer to inspect every tool call,
                  SQL argument, elapsed timing, and status flag.
                </div>
              )}

              {selectedEntry && trace.length === 0 && !isRunning && (
                <div className="cf-card" style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
                  No tool trace was persisted for this entry. (Older session logs recorded only
                  the final answer; new questions save the full execution trace.)
                </div>
              )}

              {selectedEntry && trace.length > 0 && (
                <>
                  {/* TR4: Summary line */}
                  <div className="cf-card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Total time</span>
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {selectedEntry.duration_seconds ?? '—'}s
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Steps executed</span>
                      <span className="mono" style={{ fontWeight: 600 }}>{trace.length}</span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                      {toolsUsed.map((tool) => (
                        <span
                          key={tool}
                          className="mono"
                          style={{
                            fontSize: 10.5,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: 'var(--ink)',
                            border: '1px solid var(--ink-border)',
                            color: '#d2dae4',
                          }}
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* TR1, TR2, TR3: Ordered expandable steps */}
                  {trace.map((item, idx) => {
                    const status = item.status || (item.result?.error ? 'error' : item.result?.truncated ? 'truncated' : 'ok');
                    const isOpen = Boolean(expandedSteps[idx]);
                    const showRaw = Boolean(rawJsonSteps[idx]);
                    const stepArgs = item.args || item.arguments || {};
                    const stepElapsed = item.elapsed_seconds ?? item.duration_seconds ?? 0;

                    return (
                      <div key={idx} className={`cf-trace-row status-${status}`}>
                        <button
                          type="button"
                          className="cf-trace-head"
                          aria-expanded={isOpen}
                          onClick={() => toggleStep(idx)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <span className="cf-step-num">{item.step ?? idx + 1}</span>
                            <span className="mono" style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.tool}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                              {stepElapsed}s
                            </span>
                            <StepStatusIcon status={status} />
                            {isOpen ? <ChevronDown size={14} color="#a6b0bf" /> : <ChevronRight size={14} color="#a6b0bf" />}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="cf-trace-details">
                            {status === 'truncated' && (
                              <div className="cf-notice">
                                <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                                <span>{item.result?.note || 'Query result was truncated for size.'}</span>
                              </div>
                            )}
                            {status === 'limit_reached' && (
                              <div className="cf-notice">
                                <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                                <span>Tool call limit reached for this step; existing data was reused.</span>
                              </div>
                            )}
                            {status === 'error' && (
                              <div className="cf-notice">
                                <XCircle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                                <span>{item.result?.error || 'This tool step returned an error.'}</span>
                              </div>
                            )}

                            <div>
                              <div className="cf-meta-label">Arguments</div>
                              <pre className="cf-code">{JSON.stringify(stepArgs, null, 2)}</pre>
                            </div>

                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                <span className="cf-meta-label" style={{ margin: 0 }}>
                                  {showRaw ? 'Raw JSON Result' : 'Result Preview'}
                                </span>
                                <button
                                  type="button"
                                  className="cf-btn"
                                  style={{ padding: '2px 7px', fontSize: 10.5 }}
                                  onClick={() => toggleRawJson(idx)}
                                >
                                  {showRaw ? 'Show Preview' : 'Raw JSON'}
                                </button>
                              </div>
                              {showRaw ? (
                                <pre className="cf-code">{JSON.stringify(item.result, null, 2)}</pre>
                              ) : (
                                <div style={{ fontSize: 12, color: '#dce3ec', lineHeight: 1.45 }}>
                                  {summarizeResult(item.result)}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* TAB 2: EVIDENCE (EV1 - EV5) */}
          {activeTab === 'evidence' && (
            <div role="tabpanel" aria-labelledby="cf-tab-evidence" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {!selectedEntry && (
                <div className="cf-card" style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>
                  Policy citations and deterministic tool evidence for the selected answer will
                  appear here.
                </div>
              )}

              {selectedEntry && evidenceItems.length === 0 && (
                <div className="cf-card" style={{ color: 'var(--ink-muted)', fontSize: 12.5, textAlign: 'center', padding: 18 }}>
                  No evidence retrieved
                </div>
              )}

              {evidenceItems.map((ev) => {
                const isHighlighted = highlightedEvidenceId === ev.id;
                const isPolicy = ev.kind === 'policy';
                return (
                  <div
                    key={ev.id}
                    ref={(el) => {
                      evidenceRefs.current[ev.id] = el;
                    }}
                    className={`cf-card ${isHighlighted ? 'highlighted' : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6, marginBottom: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
                        {isPolicy ? (
                          <FileText size={13} color="#58C4B1" />
                        ) : (
                          <Wrench size={13} color="#E6B15F" />
                        )}
                        <span className={isPolicy ? '' : 'mono'}>{ev.source}</span>
                      </div>
                      {ev.score !== null && ev.score !== undefined && (
                        <span
                          className="mono"
                          style={{
                            fontSize: 10.5,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: 'rgba(15, 107, 92, 0.35)',
                            color: '#9ee6d8',
                            flexShrink: 0,
                          }}
                        >
                          {ev.score}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 11.5, fontWeight: 600, color: isPolicy ? '#84dac9' : '#f0c57e', marginBottom: 5 }}>
                      {ev.section}
                    </div>

                    <div style={{ fontSize: 12, color: '#d7dfe9', lineHeight: 1.5 }}>
                      {ev.text}
                    </div>

                    {isPolicy && (
                      <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                          Step {ev.step}
                        </span>
                        <a
                          href={api.documentUrl(ev.source)}
                          target="_blank"
                          rel="noreferrer"
                          className="cf-btn"
                          style={{ textDecoration: 'none', padding: '3px 8px', fontSize: 11 }}
                        >
                          <ExternalLink size={11} /> Open source
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: METRICS (PM1 - PM2) */}
          {activeTab === 'metrics' && (
            <div role="tabpanel" aria-labelledby="cf-tab-metrics" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="cf-card">
                <div className="cf-meta-label">Current Answer</div>
                {!selectedEntry ? (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                    Select an answer to inspect its timing and tool usage.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 6 }}>
                    <div style={{ background: 'var(--ink)', border: '1px solid var(--ink-border)', borderRadius: 7, padding: 9 }}>
                      <div className="cf-meta-label" style={{ marginBottom: 2 }}>Duration</div>
                      <div className="mono" style={{ fontSize: 18, fontWeight: 600 }}>
                        {selectedEntry.duration_seconds ?? '—'}s
                      </div>
                    </div>
                    <div style={{ background: 'var(--ink)', border: '1px solid var(--ink-border)', borderRadius: 7, padding: 9 }}>
                      <div className="cf-meta-label" style={{ marginBottom: 2 }}>Tool Steps</div>
                      <div className="mono" style={{ fontSize: 18, fontWeight: 600 }}>
                        {trace.length}
                      </div>
                    </div>
                    <div style={{ gridColumn: '1 / -1', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      Tools used:{' '}
                      <span className="mono" style={{ color: '#e6edf4' }}>
                        {toolsUsed.length ? toolsUsed.join(', ') : 'none'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="cf-card">
                <div className="cf-meta-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Clock size={12} /> Session Statistics
                </div>
                {durations.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                    No questions completed yet this session.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8, fontSize: 12.5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Questions asked</span>
                      <span className="mono" style={{ fontWeight: 600 }}>{durations.length}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Total time</span>
                      <span className="mono" style={{ fontWeight: 600 }}>{totalSessionSec.toFixed(1)}s</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Average</span>
                      <span className="mono" style={{ fontWeight: 600 }}>{avgSec.toFixed(1)}s</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Fastest</span>
                      <span className="mono" style={{ fontWeight: 600, color: '#58C4B1' }}>{fastestSec.toFixed(1)}s</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--ink-muted)' }}>Slowest</span>
                      <span className="mono" style={{ fontWeight: 600, color: '#E6B15F' }}>{slowestSec.toFixed(1)}s</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
