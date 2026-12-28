import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  HelpCircle,
  History,
  LayoutDashboard,
  MessageSquare,
  PanelRightOpen,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { api } from './api';
import CaseFilePanel from './components/CaseFilePanel';
import ChatView from './components/ChatView';
import DashboardView from './components/DashboardView';
import DataView from './components/DataView';
import HelpDrawer from './components/HelpDrawer';
import HistoryView from './components/HistoryView';
import LandingPage from './components/LandingPage';

const NAV_ITEMS = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'data', label: 'Data', icon: Database },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'history', label: 'History', icon: History },
];

export default function App() {
  const [screen, setScreen] = useState('home');
  const [config, setConfig] = useState({
    product_name: 'EIOS',
    subtitle: 'Enterprise Intelligence',
    example_questions: [],
    model_provider: 'Groq',
  });
  const [health, setHealth] = useState({ mcp_connected: false, tool_names: [], model_provider: '' });
  const [backendReachable, setBackendReachable] = useState(true);
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Shared chat/case-file state so History and Help can interact directly with Chat + Case File
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [liveSteps, setLiveSteps] = useState([]);
  const [running, setRunning] = useState(false);
  const [caseFileTab, setCaseFileTab] = useState('trace');
  const [highlightedEvidenceId, setHighlightedEvidenceId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, tone = 'teal') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const checkBackend = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const [healthRes, cfgRes] = await Promise.all([
        api.health(),
        api.config().catch(() => null),
      ]);
      setHealth(healthRes);
      if (cfgRes) {
        setConfig(cfgRes);
      } else {
        const ex = await api.examples().catch(() => ({ questions: [] }));
        setConfig((prev) => ({ ...prev, example_questions: ex.questions || [] }));
      }
      setBackendReachable(true);
    } catch {
      setBackendReachable(false);
      setHealth({ mcp_connected: false, tool_names: [] });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.config().catch(() => null)])
      .then(async ([healthRes, cfgRes]) => {
        if (!active) return;
        setHealth(healthRes);
        if (cfgRes) {
          setConfig(cfgRes);
        } else {
          const ex = await api.examples().catch(() => ({ questions: [] }));
          if (active) setConfig((prev) => ({ ...prev, example_questions: ex.questions || [] }));
        }
        setBackendReachable(true);
      })
      .catch(() => {
        if (!active) return;
        setBackendReachable(false);
        setHealth({ mcp_connected: false, tool_names: [] });
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedEntry =
    history.find((item) => item.id === selectedId) || history[history.length - 1] || null;

  function handleSelectEvidence(evId) {
    setCaseFileTab('evidence');
    setHighlightedEvidenceId(evId);
    setDrawerOpen(true);
    setTimeout(() => setHighlightedEvidenceId((cur) => (cur === evId ? null : cur)), 3200);
  }

  function handleOpenCaseFile(tab = 'trace') {
    setCaseFileTab(tab);
    setDrawerOpen(true);
  }

  function handleReopenHistoryEntry(entry) {
    const normalized = {
      id: entry.id || `hist_${Date.now()}`,
      timestamp: entry.timestamp || new Date().toISOString(),
      question: entry.question,
      answer: entry.answer || '',
      trace: Array.isArray(entry.trace) ? entry.trace : [],
      duration_seconds: entry.duration_seconds,
      out_of_scope: Boolean(entry.out_of_scope),
      retried: Boolean(entry.retried),
    };
    setHistory((prev) => {
      if (prev.some((p) => p.id === normalized.id)) return prev;
      return [...prev, normalized];
    });
    setSelectedId(normalized.id);
    setScreen('chat');
    setCaseFileTab('trace');
  }

  const showPersistentCaseFile = screen === 'chat';
  const providerLabel = config.model_provider || health.model_provider || 'LLM';

  if (screen === 'home') {
    return (
      <LandingPage
        onNavigate={(target) => setScreen(target)}
        onAskExample={(ex) => {
          setQuestion(ex);
          setScreen('chat');
        }}
      />
    );
  }

  return (
    <div className={`app-shell ${showPersistentCaseFile ? 'with-case-file' : ''}`}>
      {/* Slim Dark Left Navigation Rail (Ink #1B2430) */}
      <aside className="nav-rail" aria-label="Primary Navigation">
        <button
          type="button"
          className="rail-logo"
          title={`Back to ${config.product_name} Landing Page`}
          aria-label="Go to EIOS Landing Page"
          onClick={() => setScreen('home')}
        >
          <img src="/eios-logo.png" alt="EIOS Logo" />
        </button>

        <nav className="rail-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`rail-btn ${active ? 'active' : ''}`}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => setScreen(item.id)}
              >
                <Icon size={19} />
                <span className="rail-tooltip">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="rail-footer-nav">
          <button
            type="button"
            className="rail-btn"
            aria-label="Help"
            onClick={() => setHelpOpen(true)}
          >
            <HelpCircle size={19} />
            <span className="rail-tooltip">Help & Scope</span>
          </button>
        </div>
      </aside>

      {/* Center Column: Top Bar + Offline Banner + Active Screen */}
      <div className="center-column">
        <header className="topbar">
          <div className="topbar-brand">
            <span className="topbar-title">{config.product_name}</span>
            <span className="topbar-subtitle">{config.subtitle}</span>
          </div>

          <div className="topbar-actions">
            <span
              className={`status-chip ${backendReachable && health.mcp_connected ? 'online' : 'offline'}`}
              title={
                backendReachable
                  ? `Model provider: ${providerLabel} (${health.tool_names?.length || 0} MCP tools)`
                  : 'Backend unreachable'
              }
            >
              <span className="status-dot" />
              {backendReachable && health.mcp_connected ? (
                <>
                  {providerLabel} · <span className="mono">{health.tool_names.length}</span> tools
                </>
              ) : backendReachable ? (
                'Backend connected (AI offline)'
              ) : (
                'Backend offline'
              )}
            </span>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setScreen('data')}
              title="Upload CSV or PDF data"
            >
              <Upload size={13} /> Upload
            </button>

            {showPersistentCaseFile && (
              <button
                type="button"
                className="btn btn-primary btn-sm casefile-toggle-btn"
                onClick={() => setDrawerOpen(true)}
              >
                <PanelRightOpen size={13} /> Case File
              </button>
            )}
          </div>
        </header>

        {/* ER1: Persistent banner when backend is unreachable */}
        {!backendReachable && (
          <div className="offline-banner" role="alert">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={15} />
              Cannot reach the EIOS backend server. Your input remains editable—start the backend
              and retry.
            </span>
            <button
              type="button"
              className="btn btn-xs"
              disabled={checkingHealth}
              onClick={checkBackend}
            >
              <RefreshCw size={12} className={checkingHealth ? 'spin' : undefined} />
              Retry
            </button>
          </div>
        )}

        <main className="main-area">
          {screen === 'chat' && (
            <ChatView
              examples={config.example_questions || []}
              subtitle={config.subtitle}
              mcpConnected={health.mcp_connected}
              backendReachable={backendReachable}
              history={history}
              setHistory={setHistory}
              selectedId={selectedId}
              setSelectedId={setSelectedId}
              liveSteps={liveSteps}
              setLiveSteps={setLiveSteps}
              running={running}
              setRunning={setRunning}
              onSelectEvidence={handleSelectEvidence}
              onOpenCaseFile={handleOpenCaseFile}
              onToast={addToast}
              question={question}
              setQuestion={setQuestion}
            />
          )}
          {screen === 'data' && <DataView onToast={addToast} />}
          {screen === 'dashboard' && <DashboardView />}
          {screen === 'history' && (
            <HistoryView onReopenEntry={handleReopenHistoryEntry} onToast={addToast} />
          )}
        </main>
      </div>

      {/* Persistent Right Case File Panel (Desktop >= 1280px) / Slide-over Drawer (< 1280px) */}
      {showPersistentCaseFile && (
        <CaseFilePanel
          selectedEntry={selectedEntry}
          liveSteps={liveSteps}
          isRunning={running}
          sessionHistory={history}
          activeTab={caseFileTab}
          onTabChange={setCaseFileTab}
          highlightedEvidenceId={highlightedEvidenceId}
          drawerOpen={drawerOpen}
          onCloseDrawer={() => setDrawerOpen(false)}
        />
      )}

      {/* Mobile Bottom Tab Bar (< 768px) */}
      <nav className="bottom-nav" aria-label="Mobile Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-btn ${active ? 'active' : ''}`}
              onClick={() => setScreen(item.id)}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="bottom-nav-btn"
          onClick={() => setHelpOpen(true)}
        >
          <HelpCircle size={18} />
          <span>Help</span>
        </button>
      </nav>

      {/* Help Drawer (HE1) */}
      <HelpDrawer
        open={helpOpen}
        examples={config.example_questions || []}
        subtitle={config.subtitle}
        onClose={() => setHelpOpen(false)}
        onPickExample={(ex) => {
          setScreen('chat');
          setQuestion(ex);
        }}
      />

      {/* Toast Stack */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'warn' ? 'warn' : ''}`}>
            <span>{t.message}</span>
            <button
              type="button"
              className="cf-btn"
              style={{ padding: 2, border: 'none', background: 'transparent' }}
              aria-label="Dismiss notification"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
