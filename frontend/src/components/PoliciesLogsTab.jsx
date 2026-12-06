import { useEffect, useState } from 'react';
import { BookOpen, History, Loader2, Search } from 'lucide-react';
import { api } from '../api';

const PRESET_QUERIES = [
  'maximum loan to income ratio',
  'secondary approval triggers',
  'mandatory rejection criteria',
  'external bureau assessment score',
  'capital adequacy ratio',
];

export default function PoliciesLogsTab({ documents = [] }) {
  const [query, setQuery] = useState('maximum loan to income ratio');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');

  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  async function searchDocs(targetQuery = query) {
    const q = targetQuery.trim();
    if (q.length < 2) return;
    setQuery(q);
    setSearching(true);
    setSearchErr('');
    try {
      const res = await api.searchPolicies(q, 5);
      setResults(res);
    } catch (err) {
      setSearchErr(err.message);
    } finally {
      setSearching(false);
    }
  }

  async function loadLogs() {
    setLogsLoading(true);
    try {
      const res = await api.logs();
      setLogs(res.entries || []);
    } catch {
      setLogs([]);
    } finally {
      setLogsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .searchPolicies('maximum loan to income ratio', 5)
      .then((res) => {
        if (active) setResults(res);
      })
      .catch((err) => {
        if (active) setSearchErr(err.message);
      });
    api
      .logs()
      .then((res) => {
        if (active) setLogs(res.entries || []);
      })
      .catch(() => {
        if (active) setLogs([]);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Policy Documents & Audit Logs</h1>
          <p>
            Deterministic TF-IDF search across policy rules and reports, plus saved investigation
            history from <code>logs/*.jsonl</code>.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={16} /> Policy & Report Retrieval
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Indexed docs: {documents.length > 0 ? documents.join(', ') : 'docs/'}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            searchDocs();
          }}
        >
          <div className="input-row">
            <input
              type="text"
              className="text-input grow"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search policy clauses or report figures..."
            />
            <button type="submit" className="btn btn-primary" disabled={searching}>
              {searching ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
              Search Docs
            </button>
          </div>
        </form>

        <div className="chip-row">
          {PRESET_QUERIES.map((pq) => (
            <button
              key={pq}
              type="button"
              className="chip"
              onClick={() => searchDocs(pq)}
            >
              {pq}
            </button>
          ))}
        </div>

        {searchErr && (
          <div className="alert-err" style={{ marginTop: 12 }}>
            {searchErr}
          </div>
        )}

        {results && (
          <div className="trace-list" style={{ marginTop: 14 }}>
            {(results.passages || []).length === 0 && (
              <div style={{ color: 'var(--text-muted)' }}>No matching passages found.</div>
            )}
            {(results.passages || []).map((p, idx) => (
              <div className="trace-step" key={`${p.source}-${idx}`}>
                <div className="trace-step-head">
                  <strong>{p.source}</strong>
                  <span className="badge info">Score: {p.relevance_score}</span>
                </div>
                <div style={{ color: '#e2e8f0', lineHeight: 1.55 }}>{p.text}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <History size={16} /> Saved Investigation Audit Log
          </span>
          <button type="button" className="btn btn-secondary" onClick={loadLogs}>
            {logsLoading ? <Loader2 size={14} className="spin" /> : 'Refresh'}
          </button>
        </div>

        {logs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)' }}>
            No saved investigations yet. Ask a question in the AI Investigator tab or CLI.
          </div>
        ) : (
          <div className="trace-list">
            {logs.map((entry, idx) => (
              <div className="trace-step" key={`${entry.timestamp}-${idx}`}>
                <div className="trace-step-head">
                  <span>
                    {entry.timestamp} · <code>{entry.session}</code>
                  </span>
                  <span className="badge info">{entry.duration_seconds}s</span>
                </div>
                <div style={{ fontWeight: 600, marginBottom: 8, color: '#f8fafc' }}>
                  Q: {entry.question}
                </div>
                <div className="answer-box" style={{ padding: 12, fontSize: 13 }}>
                  {entry.answer}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
