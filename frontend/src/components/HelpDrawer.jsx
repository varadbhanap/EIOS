import { useEffect } from 'react';
import { ArrowUpRight, CheckCircle2, Info, X } from 'lucide-react';

export default function HelpDrawer({ open, examples = [], subtitle, onClose, onPickExample }) {
  useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div
        className="drawer-backdrop open"
        style={{ display: 'block', zIndex: 82 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="help-drawer" role="dialog" aria-modal="true" aria-label="Help & Scope Guide">
        <div className="modal-head">
          <div style={{ fontWeight: 700, fontSize: 15 }}>Help & Scope Guide</div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close help">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card-white">
            <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} color="#0F6B5C" /> What EIOS can answer
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--slate)' }}>
              <li>Questions about <strong>{subtitle || 'configured enterprise datasets'}</strong> stored in SQLite (including uploaded CSV tables via SQL).</li>
              <li>Applicant default-risk scoring using the trained LightGBM model.</li>
              <li>Portfolio anomalies (Z-score), K-Means segmentation, and ARIMA volume forecasts.</li>
              <li>Policy thresholds and compliance rules retrieved from indexed PDF/TXT documents.</li>
            </ul>
          </div>

          <div className="card-white">
            <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Info size={15} color="#5B6472" /> Outside available data
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--slate)' }}>
              General world knowledge (weather, news, unrelated companies), multi-turn memory across
              questions, editing policy text inside the app, and image uploads are out of scope.
              Out-of-scope questions return a neutral refusal with no evidence cards.
            </p>
          </div>

          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--slate)', marginBottom: 8 }}>
              Example questions
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="example-chip"
                  onClick={() => {
                    onPickExample?.(ex);
                    onClose?.();
                  }}
                >
                  <span>{ex}</span>
                  <ArrowUpRight size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                </button>
              ))}
            </div>
          </div>

          <div className="notice-bar" style={{ fontSize: 12 }}>
            <span>
              <strong>Keyboard shortcuts:</strong> <span className="mono">Enter</span> sends a
              question · <span className="mono">Shift+Enter</span> adds a new line ·{' '}
              <span className="mono">Esc</span> closes drawers and modals.
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
