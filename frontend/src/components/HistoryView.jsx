import { useEffect, useState } from 'react';
import { ArrowUpRight, Clock, Download, History, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../api';
import { downloadJson } from '../utils/exportUtils';
import Modal from './Modal';

export default function HistoryView({ onReopenEntry, onToast }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  async function loadHistory() {
    setLoading(true);
    setError('');
    try {
      const data = await api.history();
      setEntries(data.entries || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .history()
      .then((data) => {
        if (active) setEntries(data.entries || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await api.deleteHistory(deleteTarget.id);
      setEntries((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      onToast?.('Deleted history entry.');
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleteTarget(null);
    }
  }

  return (
    <div className="page-container">
      <div className="page-head">
        <div>
          <h1>Investigation History</h1>
          <p>
            Past questions persisted in session logs with timestamps and durations. Click any item
            to reopen its answer, charts, and trace in Chat.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={loadHistory}>
            <RefreshCw size={13} /> Refresh
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => downloadJson(entries, 'eios_all_history.json')}
            >
              <Download size={13} /> Export All JSON
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="alert-ochre" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button type="button" className="btn btn-xs" onClick={loadHistory}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton" style={{ height: 74, borderRadius: 10 }} />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 36, color: 'var(--slate)' }}>
          <History size={24} style={{ marginBottom: 8, opacity: 0.6 }} />
          <div>No saved questions yet. Ask a question in Chat to build your audit history.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {entries.map((item) => (
            <article key={item.id} className="card" style={{ padding: '14px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)', marginBottom: 4 }}>
                    {item.question}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 11.5, color: 'var(--slate)' }}>
                    <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={11} /> {String(item.timestamp || '').replace('T', ' ')}
                    </span>
                    {item.duration_seconds != null && (
                      <span className="chip mono">{item.duration_seconds}s</span>
                    )}
                    {Array.isArray(item.trace) && item.trace.length > 0 && (
                      <span className="chip teal mono">{item.trace.length} trace steps</span>
                    )}
                    {item.session && <span className="mono">{item.session}</span>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={() => onReopenEntry?.(item)}
                  >
                    <ArrowUpRight size={12} /> Open
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => downloadJson(item, `eios_history_${String(item.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.json`)}
                  >
                    <Download size={12} /> JSON
                  </button>
                  <button
                    type="button"
                    className="btn btn-ochre btn-xs"
                    aria-label={`Delete "${item.question}"`}
                    title="Delete entry"
                    onClick={() => setDeleteTarget(item)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(deleteTarget)}
        title="Delete history entry"
        compact
        onClose={() => setDeleteTarget(null)}
      >
        <p style={{ marginTop: 0, fontSize: 13.5 }}>
          Remove this question from your saved session logs?
        </p>
        <div style={{ fontSize: 12.5, color: 'var(--slate)', marginBottom: 14 }}>
          “{deleteTarget?.question}”
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => setDeleteTarget(null)}>
            Cancel
          </button>
          <button type="button" className="btn btn-ochre btn-sm" onClick={confirmDelete}>
            Delete
          </button>
        </div>
      </Modal>
    </div>
  );
}
