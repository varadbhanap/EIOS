import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { api } from './api';
import InvestigatorTab from './components/InvestigatorTab';
import PortfolioTab from './components/PortfolioTab';
import PoliciesLogsTab from './components/PoliciesLogsTab';
import RiskScorerTab from './components/RiskScorerTab';
import SegmentsAnomaliesTab from './components/SegmentsAnomaliesTab';

const TABS = [
  { id: 'investigator', label: 'AI Investigator', icon: Bot },
  { id: 'risk', label: 'Applicant Risk Scorer', icon: ShieldCheck },
  { id: 'portfolio', label: 'Portfolio & Forecast', icon: BarChart3 },
  { id: 'segments', label: 'Segments & Anomalies', icon: Layers },
  { id: 'policies', label: 'Policies & Audit Log', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('investigator');
  const [health, setHealth] = useState({ mcp_connected: false, tool_names: [] });
  const [examples, setExamples] = useState([]);
  const [overview, setOverview] = useState(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
    api.examples().then((d) => setExamples(d.questions || [])).catch(() => {});
    api.overview().then(setOverview).catch(() => {});
  }, []);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Activity size={20} />
          </div>
          <div>
            <div className="brand-title">EIOS</div>
            <div className="brand-sub">Enterprise Intelligence OS</div>
          </div>
        </div>

        <nav className="nav-list">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={17} />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="status-panel">
          <div className="status-row">
            <span className={`dot ${health.mcp_connected ? 'ok' : 'err'}`} />
            <span>
              {health.mcp_connected
                ? `MCP Connected (${health.tool_names.length} tools)`
                : 'MCP Disconnected'}
            </span>
          </div>
          <div style={{ color: 'var(--text-dim)', fontSize: 11.5 }}>
            Backend: FastAPI · Model: LightGBM + Groq
          </div>
          {health.tool_names.length > 0 && (
            <div className="tool-pills">
              {health.tool_names.map((name) => (
                <span key={name} className="tool-pill">
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>
      </aside>

      <main className="main-area">
        {activeTab === 'investigator' && (
          <InvestigatorTab examples={examples} mcpConnected={health.mcp_connected} />
        )}
        {activeTab === 'risk' && (
          <RiskScorerTab sampleApplicants={overview?.sample_applicants || []} />
        )}
        {activeTab === 'portfolio' && <PortfolioTab overview={overview} />}
        {activeTab === 'segments' && <SegmentsAnomaliesTab />}
        {activeTab === 'policies' && (
          <PoliciesLogsTab documents={overview?.documents || []} />
        )}
      </main>
    </div>
  );
}
