import { useState } from 'react';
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
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Database,
  ImageDown,
  Maximize2,
  ShieldAlert,
  Table2,
  BarChart3,
} from 'lucide-react';
import { exportChartPng, formatNumber } from '../utils/exportUtils';
import DataTable from './DataTable';
import Modal from './Modal';

function ChartTooltipStyle() {
  return {
    contentStyle: {
      background: '#1B2430',
      border: '1px solid #364152',
      borderRadius: 7,
      color: '#F7F8F5',
      fontSize: 12,
      fontFamily: "'IBM Plex Mono', monospace",
    },
    labelStyle: { color: '#A6B0BF', marginBottom: 3 },
    itemStyle: { color: '#F7F8F5' },
  };
}

function SegmentationVisual({ result, chartId }) {
  const [showTableOnly, setShowTableOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const rows = Object.entries(result.segment_profiles || {}).map(([id, profile]) => ({
    segment: `Segment ${id}`,
    size: result.segment_sizes?.[id] ?? 0,
    default_rate_pct: Number(((profile.default_rate ?? 0) * 100).toFixed(2)),
    ...profile,
  }));

  const maxRate = Math.max(...rows.map((r) => r.default_rate_pct), -Infinity);
  const cols = ['segment', 'size', 'default_rate_pct', ...(result.columns_used || [])];

  const renderChart = (height = 240) => (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 10, right: 16, left: 6, bottom: 20 }}>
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
        <Tooltip {...ChartTooltipStyle()} formatter={(v) => [`${v}%`, 'Default Rate']} />
        <Bar dataKey="default_rate_pct" name="Default Rate (%)" radius={[5, 5, 0, 0]} isAnimationActive={false}>
          {rows.map((r) => (
            <Cell
              key={r.segment}
              fill={r.default_rate_pct === maxRate ? '#B8843A' : '#1B2430'}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div className="chart-box">
      <div className="card-head" style={{ marginBottom: 8 }}>
        <div>
          <span className="card-title">Applicant Segments & Default Rate</span>
          <div style={{ fontSize: 11.5, color: 'var(--slate)' }}>
            Highest-risk segment highlighted in ochre · Source: <span className="mono">segment_applicants</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-xs" onClick={() => setShowTableOnly((v) => !v)}>
            {showTableOnly ? <BarChart3 size={12} /> : <Table2 size={12} />}
            {showTableOnly ? 'Chart View' : 'Table Alternative'}
          </button>
          <button type="button" className="btn btn-xs" onClick={() => setExpanded(true)}>
            <Maximize2 size={12} /> Expand
          </button>
          <button type="button" className="btn btn-xs" onClick={() => exportChartPng(chartId, 'eios_segments_chart.png')}>
            <ImageDown size={12} /> PNG
          </button>
        </div>
      </div>

      {!showTableOnly && (
        <div
          id={chartId}
          data-chart-title="Applicant Segment Default Rates (%)"
          role="img"
          aria-label={`Bar chart comparing default rate percentages across ${rows.length} applicant segments. Highest segment default rate is ${maxRate}%.`}
          style={{ width: '100%', height: 240, marginBottom: 12 }}
        >
          {renderChart(240)}
        </div>
      )}

      <DataTable rows={rows} columns={cols} filename="eios_segments.csv" maxHeight={260} />

      <Modal open={expanded} title="Applicant Segments & Default Rate" onClose={() => setExpanded(false)}>
        <div style={{ width: '100%', height: 380, marginBottom: 16 }}>{renderChart(380)}</div>
        <DataTable rows={rows} columns={cols} filename="eios_segments.csv" maxHeight={340} />
      </Modal>
    </div>
  );
}

function ForecastVisual({ result, chartId }) {
  const [showTableOnly, setShowTableOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const historyEntries = Object.entries(result.history || {});
  const forecastEntries = Object.entries(result.forecast || {});
  const data = [];
  let pivotMonth = null;

  historyEntries.forEach(([date, val], idx) => {
    const month = date.slice(0, 7);
    const isLast = idx === historyEntries.length - 1;
    if (isLast) pivotMonth = month;
    data.push({
      month,
      historical: val,
      forecast: isLast ? val : null,
      kind: 'Historical',
    });
  });

  for (const [date, val] of forecastEntries) {
    data.push({
      month: date.slice(0, 7),
      historical: null,
      forecast: val,
      kind: 'Forecast',
    });
  }

  const tableRows = data.map((d) => ({
    month: d.month,
    series: d.kind,
    applications: d.kind === 'Forecast' ? d.forecast : d.historical,
  }));

  const renderChart = (height = 260) => (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 18, right: 20, left: 10, bottom: 20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#D8DBD3" />
        <XAxis
          dataKey="month"
          stroke="#5B6472"
          fontSize={12}
          label={{ value: 'Month (YYYY-MM)', position: 'insideBottom', offset: -12, fill: '#5B6472', fontSize: 11.5 }}
        />
        <YAxis
          stroke="#5B6472"
          fontSize={12}
          tickFormatter={(v) => Number(v).toLocaleString()}
          label={{ value: 'Applications (count)', angle: -90, position: 'insideLeft', offset: 2, fill: '#5B6472', fontSize: 11.5 }}
        />
        <Tooltip {...ChartTooltipStyle()} formatter={(v) => [Number(v).toLocaleString(), 'Applications']} />
        <Legend verticalAlign="top" height={28} />
        {pivotMonth && (
          <ReferenceLine
            x={pivotMonth}
            stroke="#B8843A"
            strokeDasharray="4 4"
            label={{ value: 'Forecast →', position: 'insideTopRight', fill: '#7D5620', fontSize: 11.5, fontWeight: 700 }}
          />
        )}
        <Line
          type="monotone"
          dataKey="historical"
          name="Historical (actual)"
          stroke="#1B2430"
          strokeWidth={2.5}
          dot={{ r: 3, fill: '#1B2430' }}
          isAnimationActive={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="forecast"
          name="Forecast (projected)"
          stroke="#B8843A"
          strokeWidth={2.5}
          strokeDasharray="6 4"
          dot={{ r: 4, fill: '#B8843A' }}
          isAnimationActive={false}
          connectNulls={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );

  return (
    <div className="chart-box">
      <div className="card-head" style={{ marginBottom: 8 }}>
        <div>
          <span className="card-title">Application Volume Forecast</span>
          <div style={{ fontSize: 11.5, color: 'var(--slate)' }}>
            Solid line = historical actuals · Dashed ochre = forecast · Source: <span className="mono">forecast_trend</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-xs" onClick={() => setShowTableOnly((v) => !v)}>
            {showTableOnly ? <BarChart3 size={12} /> : <Table2 size={12} />}
            {showTableOnly ? 'Chart View' : 'Table Alternative'}
          </button>
          <button type="button" className="btn btn-xs" onClick={() => setExpanded(true)}>
            <Maximize2 size={12} /> Expand
          </button>
          <button type="button" className="btn btn-xs" onClick={() => exportChartPng(chartId, 'eios_forecast_chart.png')}>
            <ImageDown size={12} /> PNG
          </button>
        </div>
      </div>

      {showTableOnly ? (
        <DataTable rows={tableRows} filename="eios_forecast.csv" maxHeight={260} />
      ) : (
        <div
          id={chartId}
          data-chart-title="Application Volume Forecast"
          role="img"
          aria-label={`Line chart showing ${historyEntries.length} months of historical application volume and ${forecastEntries.length} forecasted months.`}
          style={{ width: '100%', height: 260 }}
        >
          {renderChart(260)}
        </div>
      )}

      <Modal open={expanded} title="Application Volume Forecast" onClose={() => setExpanded(false)}>
        <div style={{ width: '100%', height: 400, marginBottom: 16 }}>{renderChart(400)}</div>
        <DataTable rows={tableRows} filename="eios_forecast.csv" maxHeight={320} />
      </Modal>
    </div>
  );
}

function SchemaCard({ result }) {
  const [open, setOpen] = useState(false); // PRD 6.4: collapsed by default
  const cols = result.columns || [];

  return (
    <div className="card-white" style={{ padding: '10px 14px' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          width: '100%',
          background: 'none',
          border: 'none',
          padding: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          color: 'var(--ink)',
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <Database size={14} color="#0F6B5C" />
          Schema: <span className="mono">{result.table}</span>
          <span className="chip mono">{cols.length} cols</span>
        </span>
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </button>

      {open && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 10 }}>
          {cols.map((c) => (
            <span
              key={c.name}
              className="mono"
              style={{
                fontSize: 11.5,
                background: 'var(--paper)',
                border: '1px solid var(--border)',
                borderRadius: 5,
                padding: '2px 7px',
              }}
            >
              <strong>{c.name}</strong> <span style={{ color: 'var(--slate)' }}>{c.type}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function QueryTableCard({ result, idx }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="chart-box">
      <div className="card-head" style={{ marginBottom: 8 }}>
        <span className="card-title">
          Query Results
          <span className="chip mono">{Number(result.row_count ?? result.records.length).toLocaleString()} rows</span>
        </span>
      </div>
      {result.truncated && (
        <div className="alert-ochre" style={{ marginBottom: 10, padding: '8px 11px', fontSize: 12.5 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            {result.note || 'Results were truncated due to size. Showing a partial subset.'}
          </span>
        </div>
      )}
      <DataTable
        rows={result.records}
        filename={`eios_query_${idx + 1}.csv`}
        onExpand={() => setExpanded(true)}
      />
      <Modal
        open={expanded}
        title={`Query Results (${Number(result.row_count ?? result.records.length).toLocaleString()} rows)`}
        onClose={() => setExpanded(false)}
      >
        <DataTable rows={result.records} filename={`eios_query_${idx + 1}.csv`} maxHeight={520} />
      </Modal>
    </div>
  );
}

function AnomaliesCard({ result }) {
  const [expanded, setExpanded] = useState(false);
  const sharePct = result.total_rows_checked
    ? ((result.anomalies_found / result.total_rows_checked) * 100).toFixed(2)
    : '0.00';

  return (
    <div className="chart-box">
      <div className="card-head" style={{ marginBottom: 10 }}>
        <div>
          <span className="card-title">
            Statistical Anomalies · <span className="mono">{result.column}</span>
          </span>
          <div style={{ fontSize: 11.5, color: 'var(--slate)' }}>
            Mean: <span className="mono">{formatNumber(result.mean, 2)}</span> · Std dev:{' '}
            <span className="mono">{formatNumber(result.std_dev, 2)}</span> · Checked:{' '}
            <span className="mono">{Number(result.total_rows_checked || 0).toLocaleString()}</span> rows
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className="risk-badge high mono">
            {Number(result.anomalies_found).toLocaleString()} flagged
          </span>
          <span className="chip ochre mono">{sharePct}% of portfolio</span>
        </div>
      </div>

      <DataTable
        rows={result.sample_anomalies || []}
        filename={`eios_anomalies_${result.column}.csv`}
        onExpand={() => setExpanded(true)}
      />
      <Modal
        open={expanded}
        title={`Flagged Anomalies — ${result.column}`}
        onClose={() => setExpanded(false)}
      >
        <DataTable
          rows={result.sample_anomalies || []}
          filename={`eios_anomalies_${result.column}.csv`}
          maxHeight={520}
        />
      </Modal>
    </div>
  );
}

export default function ToolVisuals({ trace = [], messageId }) {
  if (!trace || trace.length === 0) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
      {trace.map((item, idx) => {
        const res = item.result;
        if (!res || typeof res !== 'object') return null;

        if (item.tool === 'assess_default_risk' && res.default_risk_score !== undefined) {
          const cat = String(res.risk_category || 'Low').toLowerCase();
          return (
            <div
              key={idx}
              className="card-white"
              style={{
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontSize: 12, color: 'var(--slate)', fontWeight: 600 }}>
                  Default Risk Assessment · Source: <span className="mono">assess_default_risk</span>
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)' }}>
                  Applicant ID <span className="mono">#{Number(res.sk_id_curr).toLocaleString()}</span>
                </div>
              </div>
              <span className={`risk-badge ${cat}`}>
                <ShieldAlert size={14} />
                {res.risk_category} Risk · <span className="mono">{res.default_risk_score}</span>
              </span>
            </div>
          );
        }

        if (item.tool === 'segment_applicants' && res.segment_profiles) {
          return (
            <SegmentationVisual
              key={idx}
              result={res}
              chartId={`chart-${messageId}-seg-${idx}`}
            />
          );
        }

        if (item.tool === 'forecast_trend' && (res.history || res.forecast)) {
          return (
            <ForecastVisual
              key={idx}
              result={res}
              chartId={`chart-${messageId}-fc-${idx}`}
            />
          );
        }

        if (item.tool === 'find_anomalies' && Array.isArray(res.sample_anomalies)) {
          return <AnomaliesCard key={idx} result={res} />;
        }

        if (item.tool === 'query_database' && Array.isArray(res.records) && res.records.length > 0) {
          return <QueryTableCard key={idx} result={res} idx={idx} />;
        }

        if (item.tool === 'get_schema' && Array.isArray(res.columns)) {
          return <SchemaCard key={idx} result={res} />;
        }

        return null;
      })}
    </div>
  );
}
