import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Layers, Loader2 } from 'lucide-react';
import { api } from '../api';

const SEGMENT_COLUMNS = [
  'AMT_INCOME_TOTAL',
  'AMT_CREDIT',
  'AMT_ANNUITY',
  'AMT_GOODS_PRICE',
  'DAYS_BIRTH',
  'CNT_CHILDREN',
];

const ANOMALY_OPTIONS = {
  loan_applications: ['AMT_CREDIT', 'AMT_INCOME_TOTAL', 'AMT_ANNUITY', 'AMT_GOODS_PRICE'],
  bureau_credit_history: ['AMT_CREDIT_SUM', 'AMT_CREDIT_SUM_DEBT', 'CREDIT_DAY_OVERDUE'],
  previous_applications: ['AMT_APPLICATION', 'AMT_CREDIT', 'AMT_ANNUITY'],
};

export default function SegmentsAnomaliesTab() {
  const [selectedCols, setSelectedCols] = useState([
    'AMT_INCOME_TOTAL',
    'AMT_CREDIT',
    'AMT_ANNUITY',
  ]);
  const [nClusters, setNClusters] = useState(4);
  const [segData, setSegData] = useState(null);
  const [segLoading, setSegLoading] = useState(true);
  const [segError, setSegError] = useState('');

  const [anomTable, setAnomTable] = useState('loan_applications');
  const [anomCol, setAnomCol] = useState('AMT_CREDIT');
  const [zThresh, setZThresh] = useState(3.0);
  const [anomData, setAnomData] = useState(null);
  const [anomLoading, setAnomLoading] = useState(true);
  const [anomError, setAnomError] = useState('');

  async function runSegmentation(cols = selectedCols, k = nClusters) {
    if (cols.length < 2) {
      setSegError('Select at least 2 numeric columns for clustering.');
      return;
    }
    setSegLoading(true);
    setSegError('');
    try {
      const res = await api.segments(cols, k);
      setSegData(res);
    } catch (err) {
      setSegError(err.message);
    } finally {
      setSegLoading(false);
    }
  }

  async function runAnomalies(table = anomTable, col = anomCol, z = zThresh) {
    setAnomLoading(true);
    setAnomError('');
    try {
      const res = await api.anomalies(table, col, z);
      setAnomData(res);
    } catch (err) {
      setAnomError(err.message);
    } finally {
      setAnomLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .segments(['AMT_INCOME_TOTAL', 'AMT_CREDIT', 'AMT_ANNUITY'], 4)
      .then((res) => {
        if (active) setSegData(res);
      })
      .catch((err) => {
        if (active) setSegError(err.message);
      })
      .finally(() => {
        if (active) setSegLoading(false);
      });
    api
      .anomalies('loan_applications', 'AMT_CREDIT', 3.0)
      .then((res) => {
        if (active) setAnomData(res);
      })
      .catch((err) => {
        if (active) setAnomError(err.message);
      })
      .finally(() => {
        if (active) setAnomLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function toggleCol(col) {
    setSelectedCols((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  }

  const segmentRows = segData
    ? Object.entries(segData.segment_profiles || {}).map(([id, profile]) => ({
        cluster: `Cluster ${id}`,
        size: segData.segment_sizes?.[id] ?? 0,
        defaultRatePct: Number(((profile.default_rate ?? 0) * 100).toFixed(2)),
        ...profile,
      }))
    : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Applicant Segmentation & Anomaly Detection</h1>
          <p>
            K-Means behavioral clustering (99th-percentile outlier capped) and Z-score anomaly
            scanning.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} /> K-Means Applicant Segments
          </span>
          <div className="input-row">
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Clusters:</label>
            <select
              className="select-input"
              value={nClusters}
              onChange={(e) => setNClusters(Number(e.target.value))}
            >
              {[2, 3, 4, 5, 6].map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => runSegmentation(selectedCols, nClusters)}
              disabled={segLoading}
            >
              {segLoading && <Loader2 size={14} className="spin" />}
              Run K-Means
            </button>
          </div>
        </div>

        <div className="chip-row" style={{ marginTop: 0, marginBottom: 14 }}>
          {SEGMENT_COLUMNS.map((col) => {
            const active = selectedCols.includes(col);
            return (
              <button
                key={col}
                type="button"
                className="chip"
                onClick={() => toggleCol(col)}
                style={
                  active
                    ? {
                        borderColor: '#3b82f6',
                        background: 'rgba(59, 130, 246, 0.2)',
                        color: '#bfdbfe',
                      }
                    : undefined
                }
              >
                {active ? '✓ ' : '+ '}
                {col}
              </button>
            );
          })}
        </div>

        {segError && <div className="alert-err">{segError}</div>}

        {!segData && segLoading && (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            Running K-Means clustering across loan applications...
          </div>
        )}

        {segData && (
          <div className="grid-2">
            <div style={{ width: '100%', height: 260, minWidth: 0 }}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={segmentRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#26334a" />
                  <XAxis dataKey="cluster" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111827',
                      borderColor: '#344663',
                      borderRadius: 8,
                    }}
                  />
                  <Bar
                    dataKey="defaultRatePct"
                    name="Default Rate (%)"
                    fill="#f59e0b"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Segment</th>
                    <th>Size</th>
                    <th>Default Rate</th>
                    {(segData.columns_used || []).map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {segmentRows.map((row) => (
                    <tr key={row.cluster}>
                      <td>
                        <strong>{row.cluster}</strong>
                      </td>
                      <td>{Number(row.size).toLocaleString()}</td>
                      <td>
                        <span className="badge warn">{row.defaultRatePct}%</span>
                      </td>
                      {(segData.columns_used || []).map((c) => (
                        <td key={c}>
                          {row[c] != null ? Number(row[c]).toLocaleString() : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} color="#f59e0b" /> Statistical Anomaly Detection (Z-Score)
          </span>
          <div className="input-row">
            <select
              className="select-input"
              value={anomTable}
              onChange={(e) => {
                const nextTable = e.target.value;
                const firstCol = ANOMALY_OPTIONS[nextTable][0];
                setAnomTable(nextTable);
                setAnomCol(firstCol);
              }}
            >
              {Object.keys(ANOMALY_OPTIONS).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              className="select-input"
              value={anomCol}
              onChange={(e) => setAnomCol(e.target.value)}
            >
              {ANOMALY_OPTIONS[anomTable].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              className="select-input"
              value={zThresh}
              onChange={(e) => setZThresh(Number(e.target.value))}
            >
              {[2.5, 3.0, 4.0, 5.0].map((z) => (
                <option key={z} value={z}>
                  |Z| &gt; {z}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => runAnomalies(anomTable, anomCol, zThresh)}
              disabled={anomLoading}
            >
              {anomLoading && <Loader2 size={14} className="spin" />}
              Scan
            </button>
          </div>
        </div>

        {anomError && <div className="alert-err">{anomError}</div>}

        {anomData && (
          <>
            <div className="chip-row" style={{ marginTop: 0, marginBottom: 12 }}>
              <span className="badge info">
                Checked: {anomData.total_rows_checked?.toLocaleString()}
              </span>
              <span className="badge warn">
                Anomalies found: {anomData.anomalies_found?.toLocaleString()}
              </span>
              <span className="badge info">
                Mean: {Number(anomData.mean).toLocaleString()} · StdDev:{' '}
                {Number(anomData.std_dev).toLocaleString()}
              </span>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SK_ID_CURR</th>
                    <th>{anomData.column}</th>
                    <th>Z-Score</th>
                  </tr>
                </thead>
                <tbody>
                  {(anomData.sample_anomalies || []).map((row, idx) => (
                    <tr key={`${row.SK_ID_CURR}-${idx}`}>
                      <td>{row.SK_ID_CURR}</td>
                      <td>{Number(row[anomData.column]).toLocaleString()}</td>
                      <td>
                        <span className="badge high">{Number(row.z_score).toFixed(2)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
