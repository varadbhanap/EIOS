import { useEffect, useState } from 'react';
import { Loader2, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../api';

function fmtCurrency(val) {
  if (val === null || val === undefined) return '—';
  return Number(val).toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function getPolicyChecks(data) {
  const m = data.policy_metrics || {};
  const b = data.bureau_summary || {};
  const checks = [];

  if (m.annuity_to_income_pct != null) {
    const status =
      m.annuity_to_income_pct > 65
        ? 'fail'
        : m.annuity_to_income_pct > 50
          ? 'warn'
          : 'pass';
    checks.push({
      rule: 'Section 1: Income-to-Obligation Ratio',
      value: `${m.annuity_to_income_pct}%`,
      limit: '≤ 50% std / ≤ 65% max',
      status,
    });
  }

  if (m.credit_to_income_ratio != null) {
    checks.push({
      rule: 'Section 2: Credit-to-Income Ratio',
      value: `${m.credit_to_income_ratio}x`,
      limit: '≤ 6.0x std',
      status: m.credit_to_income_ratio > 6 ? 'warn' : 'pass',
    });
  }

  if (m.credit_to_goods_pct != null) {
    checks.push({
      rule: 'Section 3: Goods Financing Ratio',
      value: `${m.credit_to_goods_pct}%`,
      limit: '≤ 95%',
      status: m.credit_to_goods_pct > 95 ? 'warn' : 'pass',
    });
  }

  if (m.ext_score_avg != null) {
    const status =
      m.ext_score_avg < 0.15 ? 'fail' : m.ext_score_avg < 0.3 ? 'warn' : 'pass';
    checks.push({
      rule: 'Section 4: External Bureau Score Avg',
      value: String(m.ext_score_avg),
      limit: '≥ 0.30 std / ≥ 0.15 min',
      status,
    });
  }

  checks.push({
    rule: 'Section 5: Employment Stability',
    value: m.employed_days != null ? `${m.employed_days} days` : 'Unverified / Placeholder',
    limit: '≥ 90 days',
    status: m.employed_days == null || m.employed_days < 90 ? 'warn' : 'pass',
  });

  if (m.age_years != null) {
    const status = m.age_years < 21 ? 'fail' : m.age_years > 65 ? 'warn' : 'pass';
    checks.push({
      rule: 'Section 6: Applicant Age',
      value: `${m.age_years} yrs`,
      limit: '21–65 yrs std',
      status,
    });
  }

  if (b.overdue_records != null) {
    checks.push({
      rule: 'Section 9: Overdue Bureau Obligations',
      value: `${b.overdue_records} overdue`,
      limit: '0 overdue',
      status: b.overdue_records > 0 ? 'warn' : 'pass',
    });
  }

  return checks;
}

export default function RiskScorerTab({ sampleApplicants = [] }) {
  const [skId, setSkId] = useState('100002');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  async function lookup(targetId) {
    const id = String(targetId ?? skId).trim();
    if (!id) return;
    setSkId(id);
    setLoading(true);
    setError('');
    try {
      const res = await api.risk(id);
      setData(res);
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .risk('100002')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const riskCategory = (data?.risk?.risk_category || 'Low').toLowerCase();
  const policyChecks = data ? getPolicyChecks(data) : [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Applicant Risk Scorer</h1>
          <p>
            Run the trained LightGBM default-risk model and cross-check applicant metrics against
            EIOS Credit Risk Policy thresholds.
          </p>
        </div>
      </div>

      <div className="card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookup();
          }}
        >
          <div className="input-row">
            <input
              type="number"
              className="text-input"
              style={{ width: 220 }}
              value={skId}
              onChange={(e) => setSkId(e.target.value)}
              placeholder="Enter SK_ID_CURR..."
            />
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
              Assess Risk
            </button>
          </div>
        </form>

        {sampleApplicants.length > 0 && (
          <div className="chip-row">
            {sampleApplicants.map((row) => (
              <button
                key={row.SK_ID_CURR}
                type="button"
                className="chip"
                onClick={() => lookup(row.SK_ID_CURR)}
              >
                #{row.SK_ID_CURR} ({row.TARGET === 1 ? 'Defaulted' : 'Repaid'})
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="alert-err">{error}</div>}

      {data && (
        <>
          <div className="grid-4" style={{ marginBottom: 16 }}>
            <div className="kpi-card">
              <div className="kpi-label">
                Predicted Risk Score
                <span className={`badge ${riskCategory}`}>{data.risk.risk_category}</span>
              </div>
              <div className="kpi-value">{(data.risk.default_risk_score * 100).toFixed(2)}%</div>
              <div className="kpi-sub">
                Actual historical label: {data.applicant.TARGET === 1 ? 'Default (1)' : 'No Default (0)'}
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Annual Income</div>
              <div className="kpi-value">{fmtCurrency(data.applicant.AMT_INCOME_TOTAL)}</div>
              <div className="kpi-sub">{data.applicant.NAME_INCOME_TYPE || 'N/A'}</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Credit Requested</div>
              <div className="kpi-value">{fmtCurrency(data.applicant.AMT_CREDIT)}</div>
              <div className="kpi-sub">Annuity: {fmtCurrency(data.applicant.AMT_ANNUITY)}</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">History Records</div>
              <div className="kpi-value">
                {data.bureau_summary?.bureau_records ?? 0} / {data.previous_summary?.previous_count ?? 0}
              </div>
              <div className="kpi-sub">Bureau / Previous Apps</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-title">
                <span>Policy Threshold Checks</span>
                {data.risk.risk_category === 'High' ? (
                  <span className="badge high">
                    <ShieldAlert size={12} /> Secondary Escalation Required
                  </span>
                ) : (
                  <span className="badge low">
                    <ShieldCheck size={12} /> Evaluated
                  </span>
                )}
              </div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Policy Rule</th>
                      <th>Observed</th>
                      <th>Threshold</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policyChecks.map((c) => (
                      <tr key={c.rule}>
                        <td>{c.rule}</td>
                        <td>{c.value}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{c.limit}</td>
                        <td>
                          <span className={`badge ${c.status}`}>{c.status.toUpperCase()}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-title">Applicant & Bureau Summary</div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <tbody>
                    <tr>
                      <th>SK_ID_CURR</th>
                      <td>{data.applicant.SK_ID_CURR}</td>
                    </tr>
                    <tr>
                      <th>Contract Type</th>
                      <td>{data.applicant.NAME_CONTRACT_TYPE}</td>
                    </tr>
                    <tr>
                      <th>Education / Occupation</th>
                      <td>
                        {data.applicant.NAME_EDUCATION_TYPE || '—'} /{' '}
                        {data.applicant.OCCUPATION_TYPE || '—'}
                      </td>
                    </tr>
                    <tr>
                      <th>Region Risk Rating</th>
                      <td>{data.applicant.REGION_RATING_CLIENT} (1=low, 3=high)</td>
                    </tr>
                    <tr>
                      <th>External Sources (1 / 2 / 3)</th>
                      <td>
                        {[
                          data.applicant.EXT_SOURCE_1,
                          data.applicant.EXT_SOURCE_2,
                          data.applicant.EXT_SOURCE_3,
                        ]
                          .map((v) => (v != null ? v.toFixed(3) : '—'))
                          .join(' / ')}
                      </td>
                    </tr>
                    <tr>
                      <th>Bureau Active / Debt</th>
                      <td>
                        {data.bureau_summary?.active_credits ?? 0} active · Debt{' '}
                        {fmtCurrency(data.bureau_summary?.total_bureau_debt)}
                      </td>
                    </tr>
                    <tr>
                      <th>Prior Approvals / Refusals</th>
                      <td>
                        {data.previous_summary?.approved_count ?? 0} approved ·{' '}
                        {data.previous_summary?.refused_count ?? 0} refused
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
