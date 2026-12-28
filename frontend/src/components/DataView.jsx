import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import { formatBytes } from '../utils/exportUtils';
import DataTable from './DataTable';
import Modal from './Modal';

function UploadStatusChip({ status }) {
  if (status === 'uploading') {
    return (
      <span className="chip ochre">
        <Loader2 size={11} className="spin" /> Uploading
      </span>
    );
  }
  if (status === 'indexing') {
    return (
      <span className="chip ochre">
        <Loader2 size={11} className="spin" /> Indexing
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="risk-badge high" style={{ padding: '2px 8px', fontSize: 11.5 }}>
        <AlertTriangle size={11} /> Failed
      </span>
    );
  }
  return (
    <span className="chip teal">
      <CheckCircle2 size={11} /> Ready
    </span>
  );
}

export default function DataView({ onToast }) {
  const [datasets, setDatasets] = useState({
    tables: [],
    documents: [],
    limits: { max_csv_mb: 500, max_pdf_mb: 50 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // CSV state (DM1)
  const [csvDragging, setCsvDragging] = useState(false);
  const [csvFile, setCsvFile] = useState(null);
  const [csvPreview, setCsvPreview] = useState(null);
  const [tableName, setTableName] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvProgress, setCsvProgress] = useState(0);
  const [csvError, setCsvError] = useState('');

  // PDF state (DM2)
  const [pdfDragging, setPdfDragging] = useState(false);
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfRow, setPdfRow] = useState(null);
  const [pdfProgress, setPdfProgress] = useState(0);
  const [pdfError, setPdfError] = useState('');

  // Schema viewer modal (DM6)
  const [schemaModal, setSchemaModal] = useState({ open: false, loading: false, table: '', columns: [], error: '' });

  // Delete confirmation modal (DM3)
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Duplicate replace confirmation
  const [csvReplaceConfirm, setCsvReplaceConfirm] = useState(false);
  const [pdfReplaceConfirm, setPdfReplaceConfirm] = useState(false);

  async function refreshDatasets() {
    try {
      const data = await api.datasets();
      setDatasets(data);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .datasets()
      .then((data) => {
        if (active) {
          setDatasets(data);
          setError('');
        }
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

  async function processCsvFile(file) {
    if (!file) return;
    setCsvError('');
    setCsvReplaceConfirm(false);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setCsvError('Only .csv files are supported in Phase 1.');
      return;
    }
    const maxBytes = (datasets.limits?.max_csv_mb || 500) * 1024 * 1024;
    if (file.size === 0) {
      setCsvError('This CSV file is empty.');
      return;
    }
    if (file.size > maxBytes) {
      setCsvError(
        `File is ${formatBytes(file.size)}, which exceeds the ${datasets.limits?.max_csv_mb || 500} MB limit.`
      );
      return;
    }

    setCsvBusy(true);
    try {
      const preview = await api.previewCsv(file);
      setCsvFile(file);
      setCsvPreview(preview);
      setTableName(preview.suggested_table_name || 'uploaded_table');
    } catch (err) {
      setCsvError(err.message);
      setCsvFile(null);
      setCsvPreview(null);
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleConfirmCsvLoad(forceReplace = false) {
    if (!csvFile || !tableName.trim()) return;
    const clean = tableName.trim();
    const alreadyExists = datasets.tables.some((t) => t.name === clean);
    if (alreadyExists && !forceReplace) {
      setCsvReplaceConfirm(true);
      return;
    }

    setCsvReplaceConfirm(false);
    setCsvBusy(true);
    setCsvProgress(0);
    setCsvError('');
    try {
      const res = await api.uploadCsv(csvFile, clean, {
        replace: forceReplace,
        onProgress: (pct) => setCsvProgress(pct),
      });
      onToast?.(
        `Loaded ${Number(res.rows_loaded).toLocaleString()} rows into "${res.table}" (SQL queries only).`
      );
      setCsvFile(null);
      setCsvPreview(null);
      setTableName('');
      setCsvProgress(0);
      await refreshDatasets();
    } catch (err) {
      if (err.status === 409) {
        setCsvReplaceConfirm(true);
      } else {
        setCsvError(err.message);
      }
    } finally {
      setCsvBusy(false);
    }
  }

  async function processPdfFile(file, forceReplace = false) {
    if (!file) return;
    setPdfError('');
    setPdfReplaceConfirm(false);

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setPdfError('Only .pdf files are supported in Phase 1.');
      return;
    }
    const maxBytes = (datasets.limits?.max_pdf_mb || 50) * 1024 * 1024;
    if (file.size === 0) {
      setPdfError('This PDF file is empty.');
      return;
    }
    if (file.size > maxBytes) {
      setPdfError(
        `File is ${formatBytes(file.size)}, which exceeds the ${datasets.limits?.max_pdf_mb || 50} MB limit.`
      );
      return;
    }

    const alreadyExists = datasets.documents.some((d) => d.name === file.name);
    if (alreadyExists && !forceReplace) {
      setPdfFile(file);
      setPdfReplaceConfirm(true);
      return;
    }

    setPdfFile(file);
    setPdfProgress(0);
    setPdfRow({ name: file.name, size_bytes: file.size, pages: null, status: 'uploading' });

    try {
      const res = await api.uploadPdf(file, {
        replace: forceReplace,
        onProgress: (pct) => {
          setPdfProgress(pct);
          if (pct >= 100) {
            setPdfRow((prev) => (prev ? { ...prev, status: 'indexing' } : prev));
          }
        },
      });
      setPdfRow({
        name: res.name,
        size_bytes: res.size_bytes ?? file.size,
        pages: res.pages,
        status: 'ready',
      });
      onToast?.(`Uploaded "${res.name}" (${res.pages} pages). Document index rebuilt.`);
      await refreshDatasets();
    } catch (err) {
      if (err.status === 409) {
        setPdfReplaceConfirm(true);
        setPdfRow(null);
      } else {
        setPdfRow({
          name: file.name,
          size_bytes: file.size,
          pages: null,
          status: 'failed',
        });
        setPdfError(err.message);
      }
    }
  }

  async function openSchema(name) {
    setSchemaModal({ open: true, loading: true, table: name, columns: [], error: '' });
    try {
      const data = await api.tableSchema(name);
      setSchemaModal({
        open: true,
        loading: false,
        table: data.table,
        columns: data.columns || [],
        error: '',
      });
    } catch (err) {
      setSchemaModal({ open: true, loading: false, table: name, columns: [], error: err.message });
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteDataset(deleteTarget.name);
      onToast?.(`Removed "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await refreshDatasets();
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  // DM3: Unified single list of tables and documents
  const unifiedItems = [
    ...datasets.tables.map((t) => ({
      kind: 'table',
      name: t.name,
      metricLabel: `${Number(t.row_count).toLocaleString()} rows · ${t.column_count} cols`,
      capability: t.capability || (t.core ? 'Full analytics' : 'SQL queries only'),
      status: 'ready',
      core: Boolean(t.core),
    })),
    ...datasets.documents.map((d) => ({
      kind: 'document',
      name: d.name,
      metricLabel: `${d.pages != null ? `${d.pages} pages · ` : ''}${formatBytes(d.size_bytes)}`,
      capability: 'Policy citations',
      status: d.status || 'ready',
      core: Boolean(d.core),
    })),
  ];

  return (
    <div className="page-container">
      <div className="page-head">
        <div>
          <h1>Data & Policy Documents</h1>
          <p>
            Bring your own CSV tables and PDF policy documents. Supported limits:{' '}
            <span className="mono">{datasets.limits?.max_csv_mb || 500} MB</span> for CSV and{' '}
            <span className="mono">{datasets.limits?.max_pdf_mb || 50} MB</span> for PDF.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={refreshDatasets}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* DM7: Honest privacy note */}
      <div className="notice-bar" style={{ marginBottom: 18 }}>
        <Lock size={15} style={{ flexShrink: 0 }} />
        <span>
          <strong>Privacy notice:</strong> Uploaded files stay on the server you control. When you
          ask a question, the question text <strong>and the tool results the agent reads</strong>{' '}
          (such as query rows and retrieved policy passages) are sent to the configured model
          provider.
        </span>
      </div>

      {error && (
        <div className="alert-ochre" style={{ marginBottom: 16 }}>
          <span>{error}</span>
          <button type="button" className="btn btn-xs" onClick={refreshDatasets}>
            Retry
          </button>
        </div>
      )}

      {/* Upload cards */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        {/* CSV Upload (DM1) */}
        <section className="card">
          <div className="card-head">
            <span className="card-title">
              <FileSpreadsheet size={16} color="#0F6B5C" /> Upload CSV Table
            </span>
            <span className="chip mono">Max {datasets.limits?.max_csv_mb || 500} MB</span>
          </div>

          <label
            className={`dropzone ${csvDragging ? 'dragging' : ''}`}
            style={{ display: 'block' }}
            onDragOver={(e) => {
              e.preventDefault();
              setCsvDragging(true);
            }}
            onDragLeave={() => setCsvDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setCsvDragging(false);
              processCsvFile(e.dataTransfer.files?.[0]);
            }}
          >
            <Upload size={20} color="#0F6B5C" style={{ marginBottom: 6 }} />
            <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink)' }}>
              Drop a CSV file here or click to browse
            </div>
            <div style={{ fontSize: 12, color: 'var(--slate)', marginTop: 2 }}>
              Shows first 20 rows and detected column types before loading
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              disabled={csvBusy}
              onChange={(e) => {
                processCsvFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          {csvError && (
            <div className="alert-ochre" style={{ marginTop: 12, fontSize: 12.5 }}>
              <span>{csvError}</span>
              <button type="button" className="btn btn-xs" onClick={() => setCsvError('')}>
                Dismiss
              </button>
            </div>
          )}

          {csvBusy && !csvPreview && (
            <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <Loader2 size={15} className="spin" color="#0F6B5C" /> Inspecting CSV columns and preview rows...
            </div>
          )}

          {csvPreview && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                <strong style={{ fontSize: 13 }}>
                  Preview: {csvPreview.filename} ({csvPreview.preview_rows.length} of first 20 rows)
                </strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => {
                    setCsvPreview(null);
                    setCsvFile(null);
                    setCsvReplaceConfirm(false);
                  }}
                >
                  Cancel
                </button>
              </div>

              {/* Detected column types */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
                {(csvPreview.column_types || []).map((ct) => (
                  <span key={ct.name} className="chip mono" style={{ fontSize: 11 }}>
                    {ct.name}: <strong>{ct.type}</strong>
                  </span>
                ))}
              </div>

              <DataTable
                rows={csvPreview.preview_rows}
                columns={csvPreview.columns}
                filename={`preview_${csvPreview.filename}`}
                maxHeight={220}
              />

              <label htmlFor="csv-table-name" style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginTop: 12, marginBottom: 5 }}>
                Table name in database
              </label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  id="csv-table-name"
                  type="text"
                  className="input-field mono"
                  style={{ flex: 1, minWidth: 180 }}
                  value={tableName}
                  onChange={(e) => {
                    setTableName(e.target.value);
                    setCsvReplaceConfirm(false);
                  }}
                  placeholder="e.g. regional_loans_q4"
                />
                <button
                  type="button"
                  className="btn btn-teal"
                  disabled={csvBusy || !tableName.trim()}
                  onClick={() => handleConfirmCsvLoad(false)}
                >
                  {csvBusy ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  Confirm & Load
                </button>
              </div>

              {csvReplaceConfirm && (
                <div className="alert-ochre" style={{ marginTop: 10, fontSize: 12.5 }}>
                  <span>
                    A table named <strong className="mono">{tableName.trim()}</strong> already exists.
                    Replace it or enter a new name above?
                  </span>
                  <button
                    type="button"
                    className="btn btn-ochre btn-xs"
                    onClick={() => handleConfirmCsvLoad(true)}
                  >
                    Replace existing
                  </button>
                </div>
              )}

              {csvBusy && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                    <span>Uploading & loading into SQLite...</span>
                    <span className="mono">{csvProgress}%</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${csvProgress}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* PDF Upload (DM2) */}
        <section className="card">
          <div className="card-head">
            <span className="card-title">
              <FileText size={16} color="#0F6B5C" /> Upload PDF Policy or Report
            </span>
            <span className="chip mono">Max {datasets.limits?.max_pdf_mb || 50} MB</span>
          </div>

          <label
            className={`dropzone ${pdfDragging ? 'dragging' : ''}`}
            style={{ display: 'block' }}
            onDragOver={(e) => {
              e.preventDefault();
              setPdfDragging(true);
            }}
            onDragLeave={() => setPdfDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setPdfDragging(false);
              processPdfFile(e.dataTransfer.files?.[0]);
            }}
          >
            <Upload size={20} color="#0F6B5C" style={{ marginBottom: 6 }} />
            <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink)' }}>
              Drop a PDF file here or click to browse
            </div>
            <div style={{ fontSize: 12, color: 'var(--slate)', marginTop: 2 }}>
              Automatically rebuilds the search index; answers cite it once Ready
            </div>
            <input
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              onChange={(e) => {
                processPdfFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          {pdfReplaceConfirm && pdfFile && (
            <div className="alert-ochre" style={{ marginTop: 12, fontSize: 12.5 }}>
              <span>
                <strong>{pdfFile.name}</strong> already exists. Replace it or rename the file before uploading?
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ochre btn-xs"
                  onClick={() => processPdfFile(pdfFile, true)}
                >
                  Replace
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => {
                    setPdfReplaceConfirm(false);
                    setPdfFile(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {pdfRow && (
            <div className="card-white" style={{ marginTop: 12, padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{pdfRow.name}</div>
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--slate)' }}>
                    {formatBytes(pdfRow.size_bytes)}
                    {pdfRow.pages != null ? ` · ${pdfRow.pages} pages` : ''}
                  </div>
                </div>
                <UploadStatusChip status={pdfRow.status} />
              </div>
              {pdfRow.status === 'uploading' && (
                <div className="progress-track" style={{ marginTop: 8 }}>
                  <div className="progress-fill" style={{ width: `${pdfProgress}%` }} />
                </div>
              )}
              {pdfRow.status === 'failed' && pdfFile && (
                <div style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => processPdfFile(pdfFile)}
                  >
                    <RefreshCw size={12} /> Retry upload
                  </button>
                </div>
              )}
            </div>
          )}

          {pdfError && (
            <div className="alert-ochre" style={{ marginTop: 12, fontSize: 12.5 }}>
              <span>{pdfError}</span>
              <button type="button" className="btn btn-xs" onClick={() => setPdfError('')}>
                Dismiss
              </button>
            </div>
          )}
        </section>
      </div>

      {/* DM3: Single Unified Datasets & Documents List */}
      <section className="card">
        <div className="card-head">
          <span className="card-title">
            <Database size={16} /> Datasets & Documents
            <span className="chip mono">{unifiedItems.length}</span>
          </span>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="skeleton" style={{ height: 42 }} />
            ))}
          </div>
        ) : unifiedItems.length === 0 ? (
          <div style={{ color: 'var(--slate)', fontSize: 13, padding: 14 }}>
            No datasets or documents uploaded yet.
          </div>
        ) : (
          <div className="table-scroll" style={{ maxHeight: 480 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Size / Rows</th>
                  <th>Capability</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {unifiedItems.map((item) => (
                  <tr key={`${item.kind}-${item.name}`}>
                    <td>
                      <strong className={item.kind === 'table' ? 'mono' : ''}>{item.name}</strong>{' '}
                      {item.core && <span className="chip">Core</span>}
                    </td>
                    <td>{item.kind === 'table' ? 'Table' : 'Document'}</td>
                    <td className="mono">{item.metricLabel}</td>
                    <td>
                      {item.capability === 'SQL queries only' ? (
                        <span className="chip ochre">SQL queries only</span>
                      ) : (
                        <span className="chip teal">{item.capability}</span>
                      )}
                    </td>
                    <td>
                      <UploadStatusChip status={item.status} />
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {item.kind === 'table' ? (
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => openSchema(item.name)}
                          >
                            <Eye size={12} /> Schema
                          </button>
                        ) : (
                          <a
                            href={api.documentUrl(item.name)}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-xs"
                          >
                            <ExternalLink size={12} /> Open
                          </a>
                        )}
                        {item.core ? (
                          <span style={{ fontSize: 11.5, color: 'var(--slate)', alignSelf: 'center' }}>
                            Protected
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-ochre btn-xs"
                            onClick={() => setDeleteTarget(item)}
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* DM6: Schema Viewer Modal */}
      <Modal
        open={schemaModal.open}
        title={`Schema — ${schemaModal.table}`}
        onClose={() => setSchemaModal({ open: false, loading: false, table: '', columns: [], error: '' })}
      >
        {schemaModal.loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="skeleton" style={{ height: 28 }} />
            ))}
          </div>
        ) : schemaModal.error ? (
          <div className="alert-ochre">{schemaModal.error}</div>
        ) : (
          <DataTable
            rows={schemaModal.columns}
            columns={['name', 'type']}
            filename={`schema_${schemaModal.table}.csv`}
            maxHeight={460}
          />
        )}
      </Modal>

      {/* DM3: Accessible Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Confirm dataset removal"
        compact
        onClose={() => setDeleteTarget(null)}
      >
        <p style={{ marginTop: 0, fontSize: 13.5, color: 'var(--ink)' }}>
          Remove <strong className="mono">{deleteTarget?.name}</strong> from EIOS? This will delete
          the {deleteTarget?.kind === 'table' ? 'database table' : 'indexed document'} and cannot be
          undone.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" className="btn btn-sm" onClick={() => setDeleteTarget(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-ochre btn-sm"
            disabled={deleting}
            onClick={confirmDelete}
          >
            {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
            Confirm Delete
          </button>
        </div>
      </Modal>
    </div>
  );
}
