import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Database, Loader2, TrendingUp } from 'lucide-react';
import { api } from '../api';

export default function PortfolioTab({ overview }) {
  const [periods, setPeriods] = useState(6);
  const [forecastData, setForecastData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadForecast(p) {
    setLoading(true);
    setError('');
    try {
      const res = await api.forecast(p);
      setForecastData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .forecast(6)
      .then((res) => {
        if (active) setForecastData(res);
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

  const chartData = [];
  if (forecastData) {
    const historyEntries = Object.entries(forecastData.history || {});
    const forecastEntries = Object.entries(forecastData.forecast || {});
    historyEntries.forEach(([date, count], idx) => {
      const isLastHistory = idx === historyEntries.length - 1;
      chartData.push({
        date: date.slice(0, 7),
        actual: count,
        forecast: isLastHistory ? count : null,
      });
    });
    for (const [date, count] of forecastEntries) {
      chartData.push({ date: date.slice(0, 7), actual: null, forecast: count });
    }
  }

  const tables = overview?.tables || {};
  const portfolio = overview?.portfolio || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Portfolio Overview & ARIMA Forecast</h1>
          <p>
            Database summary across all three Home Credit tables and monthly volume projections
            computed with ARIMA(1,1,1).
          </p>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 16 }}>
        <div className="kpi-card">
          <div className="kpi-label">
            Loan Applications <Database size={14} />
          </div>
          <div className="kpi-value">
            {tables.loan_applications ? tables.loan_applications.toLocaleString() : '—'}
          </div>
          <div className="kpi-sub">
            Default rate: {portfolio.default_rate_pct ?? '—'}% (
            {portfolio.total_defaults?.toLocaleString() ?? '—'} defaults)
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Bureau Credit Records</div>
          <div className="kpi-value">
            {tables.bureau_credit_history ? tables.bureau_credit_history.toLocaleString() : '—'}
          </div>
          <div className="kpi-sub">Linked via SK_ID_CURR</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Previous Applications</div>
          <div className="kpi-value">
            {tables.previous_applications ? tables.previous_applications.toLocaleString() : '—'}
          </div>
          <div className="kpi-sub">Source for ARIMA timeline</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Average Loan Credit</div>
          <div className="kpi-value">
            {portfolio.avg_credit ? Number(portfolio.avg_credit).toLocaleString() : '—'}
          </div>
          <div className="kpi-sub">
            Avg income: {portfolio.avg_income ? Number(portfolio.avg_income).toLocaleString() : '—'}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={16} /> Monthly Application Volume (History + ARIMA Forecast)
          </span>
          <div className="input-row">
            <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Horizon (months):
            </label>
            <select
              className="select-input"
              value={periods}
              onChange={(e) => {
                const next = Number(e.target.value);
                setPeriods(next);
                loadForecast(next);
              }}
            >
              {[3, 6, 9, 12].map((n) => (
                <option key={n} value={n}>
                  {n} months
                </option>
              ))}
            </select>
            {loading && <Loader2 size={15} className="spin" />}
          </div>
        </div>

        {error && <div className="alert-err">{error}</div>}

        {chartData.length === 0 ? (
          <div style={{ height: 340, display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
            {loading ? 'Computing ARIMA forecast...' : 'No forecast data available.'}
          </div>
        ) : (
          <div style={{ width: '100%', height: 340, minWidth: 0 }}>
            <ResponsiveContainer width="100%" height={340}>
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#26334a" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    borderColor: '#344663',
                    borderRadius: 8,
                    color: '#f8fafc',
                  }}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Historical Volume"
                  stroke="#3b82f6"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="ARIMA Forecast"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={{ r: 4 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
