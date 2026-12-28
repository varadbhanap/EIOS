import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, ImageDown, Maximize2, RefreshCw, Table2 } from 'lucide-react';
import { api } from '../api';
import { exportChartPng, formatNumber } from '../utils/exportUtils';
import DataTable from './DataTable';
import Modal from './Modal';

function tooltipStyle() {
  return {
    contentStyle: {
      background: '#1B2430',
      border: '1px solid #364152',
      borderRadius: 7,
      color: '#F7F8F5',
      fontSize: 12,
      fontFamily: "'IBM Plex Mono', monospace",
    },
    labelStyle: { color: '#A6B0BF' },
  };
}

export default function DashboardView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [forecastTableMode, setForecastTableMode] = useState(false);
  const [segmentTableMode, setSegmentTableMode] = useState(false);
  const [modalChart, setModalChart] = useState(null);

  async function loadDashboard(refresh = false) {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await api.dashboard(refresh);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .dashboard(false)
      .then((res) => {
        if (active) setData(res);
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

  if (loading) {
    return (
      <div className="page-container">
        <div className="page-head">
          <div>
            <h1>Portfolio Dashboard</h1>
            <p>Loading metrics, forecasts, segments, and model evaluation...</p>
          </div>
        </div>
        <div className="grid-4" style={{ marginBottom: 18 }}>
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton" style={{ height: 108, borderRadius: 10 }} />
          ))}
        </div>
        <div className="grid-2" style={{ marginBottom: 18 }}>
          <div className="skeleton" style={{ height: 320, borderRadius: 10 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 10 }} />
        </div>
        <div className="skeleton" style={{ height: 220, borderRadius: 10 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-container">
        <div className="alert-ochre">
          <span>{error}</span>
          <button type="button" className="btn btn-xs" onClick={() => loadDashboard(false)}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Forecast data (DB2)
  const forecastData = [];
  let pivotMonth = null;
  if (data?.forecast) {
    const historyEntries = Object.entries(data.forecast.history || {});
    const forecastEntries = Object.entries(data.forecast.forecast || {});
    historyEntries.forEach(([date, val], idx) => {
      const month = date.slice(0, 7);
      const isLast = idx === historyEntries.length - 1;
      if (isLast) pivotMonth = month;
      forecastData.push({ month, historical: val, forecast: isLast ? val : null, series: 'Historical' });
    });
    for (const [date, val] of forecastEntries) {
      forecastData.push({ month: date.slice(0, 7), historical: null, forecast: val, series: 'Forecast' });
    }
  }

  const forecastRows = forecastData.map((d) => ({
    month: d.month,
    series: d.series,
    applications: d.series === 'Forecast' ? d.forecast : d.historical,
  }));

  // Segment data (DB2)
  const segmentData = data?.segments?.segment_profiles
    ? Object.entries(data.segments.segment_profiles).map(([id, profile]) => ({
        segment: `Segment ${id}`,
        default_rate_pct: Number(((profile.default_rate ?? 0) * 100).toFixed(2)),
        size: data.segments.segment_sizes?.[id] ?? 0,
        ...profile,
      }))
    : [];
  const maxSegRate = Math.max(...segmentData.map((s) => s.default_rate_pct), -Infinity);

  const mq = data?.model_quality || {};
  const cm = mq.confusion_matrix || {};

  const renderForecastChart = (height = 270) => (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={forecastData} margin={{ top: 18, right: 18, left: 8, bottom: 20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#D8DBD3" />
        <XAxis
          dataKey="month"
          stroke="#5B6472"
          fontSize={12}
          label={{ value: 'Month', position: 'insideBottom', offset: -12, fill: '#5B6472', fontSize: 11.5 }}
        />
        <YAxis
          stroke="#5B6472"
          fontSize={12}
          tickFormatter={(v) => Number(v).toLocaleString()}
          label={{ value: 'Applications', angle: -90, position: 'insideLeft', offset: 2, fill: '#5B6472', fontSize: 11.5 }}
        />
        <Tooltip {...tooltipStyle()} formatter={(v) => [Number(v).toLocaleString(), 'Applications']} />
        <Legend verticalAlign="top" height={28} />
        {pivotMonth && (
          <ReferenceLine
            x={pivotMonth}
            stroke="#B8843A"
            strokeDasharray="4 4"
            label={{ value: 'Forecast →', position: 'insideTopRight', fill: '#7D5620', fontSize: 11, fontWeight: 700 }}
          />
        )}
        <Line type="monotone" dataKey="historical" name="Historical" stroke="#1B2430" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} connectNulls={false} />
        <Line type="monotone" dataKey="forecast" name="6-mo Forecast" stroke="#B8843A" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 4 }} isAnimationActive={false} connectNulls={false} />
      </LineChart>
    </ResponsiveContainer>
  );

  const renderSegmentChart = (height = 270) => (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={segmentData} margin={{ top: 10, right: 16, left: 6, bottom: 20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#D8DBD3" />
        <XAxis
          dataKey="segment"
          stroke="#5B6472"
          fontSize={12}
          label={{ value: 'Applicant Segment', position: 'insideBottom', offset: -12, fill: '#5B6472', fontSize: 11.5 }}
        />
        <YAxis
          stroke="#5B6472"
          fontSize={12}
          unit="%"
          label={{ value: 'Default Rate (%)', angle: -90, position: 'insideLeft', offset: 6, fill: '#5B6472', fontSize: 11.5 }}
        />
        <Tooltip {...tooltipStyle()} formatter={(v) => [`${v}%`, 'Default Rate']} />
        <Bar dataKey="default_rate_pct" name="Default Rate (%)" radius={[5, 5, 0, 0]} isAnimationActive={false}>
          {segmentData.map((s) => (
            <Cell key={s.segment} fill={s.default_rate_pct === maxSegRate ? '#B8843A' : '#1B2430'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div className="page-container">
      <div className="page-head">
        <div>
          <h1>Portfolio Dashboard</h1>
          <p>
            Fixed overview computed from SQLite tables and the held-out LightGBM evaluation.{' '}
            {data.as_of && (
              <span className="mono" style={{ fontSize: 12 }}>
                As of {data.as_of.replace('T', ' ')}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          disabled={refreshing}
          onClick={() => loadDashboard(true)}
        >
          <RefreshCw size={13} className={refreshing ? 'spin' : undefined} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* DB1: Stat Cards */}
      <div className="grid-4" style={{ marginBottom: 18 }}>
        <div className="stat-card">
          <div className="stat-label">Total Applications</div>
          <div className="stat-value">{Number(data.totals.loan_applications).toLocaleString()}</div>
          <div className="stat-sub">
            <span className="mono">{Number(data.totals.total_records).toLocaleString()}</span> total rows across DB
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">High Risk / Default Rate</div>
          <div className="stat-value">{data.risk.default_rate_pct}%</div>
          <div className="stat-sub">
            <span className="mono">{Number(data.risk.total_defaults).toLocaleString()}</span> applicants in{' '}
            <span className="mono">TARGET=1</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Anomalies Flagged</div>
          <div className="stat-value">{Number(data.anomalies.count).toLocaleString()}</div>
          <div className="stat-sub">
            <span className="mono">{data.anomalies.share_pct}%</span> of portfolio (
            <span className="mono">AMT_CREDIT</span>, |Z| &gt; {data.anomalies.z_threshold})
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Risk Model ROC-AUC</div>
          <div className="stat-value">{mq.roc_auc ?? '—'}</div>
          <div className="stat-sub">
            Held-out set: <span className="mono">{Number(mq.test_set_size || 0).toLocaleString()}</span> applications
          </div>
        </div>
      </div>

      {/* DB2: Charts */}
      <div className="grid-2" style={{ marginBottom: 18 }}>
        <section className="card">
          <div className="card-head">
            <div>
              <span className="card-title">Application Volume & 6-Month Forecast</span>
              <div style={{ fontSize: 11.5, color: 'var(--slate)' }}>
                Source: <span className="mono">previous_applications.DAYS_DECISION</span> + ARIMA(1,1,1)
              </div>
            </div>
            <div style={{ display: 'flex', gap: 5 }}>
              <button type="button" className="btn btn-xs" onClick={() => setForecastTableMode((v) => !v)}>
                {forecastTableMode ? <BarChart3 size={12} /> : <Table2 size={12} />}
              </button>
              <button type="button" className="btn btn-xs" onClick={() => setModalChart('forecast')}>
                <Maximize2 size={12} />
              </button>
              <button type="button" className="btn btn-xs" onClick={() => exportChartPng('dash-forecast-svg', 'eios_forecast.png')}>
                <ImageDown size={12} />
              </button>
            </div>
          </div>
          {forecastTableMode ? (
            <DataTable rows={forecastRows} filename="dashboard_forecast.csv" maxHeight={270} />
          ) : (
            <div id="dash-forecast-svg" style={{ width: '100%', height: 270 }}>{renderForecastChart(270)}</div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <span className="card-title">Default Rate by Applicant Segment</span>
              <div style={{ fontSize: 11.5, color: 'var(--slate)' }}>
                Highest segment highlighted in ochre · Source: <span className="mono">segment_records</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 5 }}>
              <button type="button" className="btn btn-xs" onClick={() => setSegmentTableMode((v) => !v)}>
                {segmentTableMode ? <BarChart3 size={12} /> : <Table2 size={12} />}
              </button>
              <button type="button" className="btn btn-xs" onClick={() => setModalChart('segments')}>
                <Maximize2 size={12} />
              </button>
              <button type="button" className="btn btn-xs" onClick={() => exportChartPng('dash-segments-svg', 'eios_segments.png')}>
                <ImageDown size={12} />
              </button>
            </div>
          </div>
          {segmentTableMode ? (
            <DataTable rows={segmentData} filename="dashboard_segments.csv" maxHeight={270} />
          ) : (
            <div id="dash-segments-svg" style={{ width: '100%', height: 270 }}>{renderSegmentChart(270)}</div>
          )}
        </section>
      </div>

      {/* DB3: Full Model Quality Panel + Confusion Matrix */}
      <section className="card">
        <div className="card-head">
          <div>
            <span className="card-title">Risk Model Quality Panel</span>
            <div style={{ fontSize: 12, color: 'var(--slate)' }}>
              Evaluated on stratified 20% held-out test split (<span className="mono">{Number(mq.test_set_size || 0).toLocaleString()}</span> applications)
            </div>
          </div>
          <span className="chip teal mono">LightGBM</span>
        </div>

        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {[
                ['ROC AUC', mq.roc_auc],
                ['PR AUC', mq.pr_auc],
                ['Accuracy', mq.accuracy],
                ['Balanced Accuracy', mq.balanced_accuracy],
                ['Precision', mq.precision],
                ['Recall', mq.recall],
                ['F1 Score', mq.f1],
                ['Specificity', mq.specificity],
              ].map(([label, val]) => (
                <div key={label} className="card-white" style={{ padding: '10px 12px' }}>
                  <div style={{ fontSize: 11.5, color: 'var(--slate)', fontWeight: 600 }}>{label}</div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 600, color: 'var(--ink)' }}>
                    {val !== undefined ? formatNumber(val, 4) : '—'}
                  </div>
                </div>
              ))}
            </div>
            {mq.explanation && (
              <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--slate)' }}>
                {mq.explanation}
              </p>
            )}
          </div>

          <div className="card-white">
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--slate)', marginBottom: 10 }}>
              Confusion Matrix (threshold = <span className="mono">0.50</span>)
            </div>
            <div className="cm-grid">
              <div />
              <div className="cm-head">Predicted: No Default</div>
              <div className="cm-head">Predicted: Default</div>

              <div className="cm-head">Actual: No Default</div>
              <div className="cm-cell good">
                <div style={{ fontSize: 11, fontWeight: 600 }}>True Negative</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 700 }}>
                  {cm.tn !== undefined ? Number(cm.tn).toLocaleString() : '—'}
                </div>
              </div>
              <div className="cm-cell warn">
                <div style={{ fontSize: 11, fontWeight: 600 }}>False Positive</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 700 }}>
                  {cm.fp !== undefined ? Number(cm.fp).toLocaleString() : '—'}
                </div>
              </div>

              <div className="cm-head">Actual: Default</div>
              <div className="cm-cell warn">
                <div style={{ fontSize: 11, fontWeight: 600 }}>False Negative</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 700 }}>
                  {cm.fn !== undefined ? Number(cm.fn).toLocaleString() : '—'}
                </div>
              </div>
              <div className="cm-cell good">
                <div style={{ fontSize: 11, fontWeight: 600 }}>True Positive</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 700 }}>
                  {cm.tp !== undefined ? Number(cm.tp).toLocaleString() : '—'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Modal
        open={modalChart === 'forecast'}
        title="Application Volume & 6-Month Forecast"
        onClose={() => setModalChart(null)}
      >
        <div style={{ height: 390, marginBottom: 14 }}>{renderForecastChart(390)}</div>
        <DataTable rows={forecastRows} filename="dashboard_forecast.csv" maxHeight={280} />
      </Modal>

      <Modal
        open={modalChart === 'segments'}
        title="Default Rate by Applicant Segment"
        onClose={() => setModalChart(null)}
      >
        <div style={{ height: 390, marginBottom: 14 }}>{renderSegmentChart(390)}</div>
        <DataTable rows={segmentData} filename="dashboard_segments.csv" maxHeight={280} />
      </Modal>
    </div>
  );
}
