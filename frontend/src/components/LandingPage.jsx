import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageSquare,
  Search,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';

const SAMPLE_QUESTIONS = [
  'Are there any unusual values in our latest records?',
  'Which group stands out most in our dataset?',
  'What does our uploaded policy say about approval limits?',
];

const USE_CASES = [
  {
    icon: ShieldAlert,
    role: 'Analysts & Operations',
    title: 'Fast answers from whatever data you bring',
    description:
      'Every team works with different records. Upload your current spreadsheet and ask plain-English questions—EIOS checks your exact rows and gives you straight answers without formulas or coding.',
    example: '“Are there any unusual numbers or outliers in my latest file?”',
    actionLabel: 'Ask a Question',
    target: 'chat',
  },
  {
    icon: ClipboardCheck,
    role: 'Compliance & Audit',
    title: 'Every answer backed by your own policy',
    description:
      'Swap in any handbook, contract, or guideline PDF. EIOS pulls the exact matching clause and numbers behind each answer—ready to export as a clean PDF report.',
    example: '“Does this case follow the rules in our latest policy document?”',
    actionLabel: 'Open Workspace',
    target: 'chat',
  },
  {
    icon: TrendingUp,
    role: 'Managers & Leaders',
    title: 'Clear charts & trends across your files',
    description:
      'Spot patterns, compare groups, and estimate upcoming volume from your active dataset using clear charts and tables anyone can read at a glance.',
    example: 'Visual summaries built directly from your uploaded data',
    actionLabel: 'View Overview',
    target: 'dashboard',
  },
  {
    icon: UserCheck,
    role: 'Any Industry, Any Team',
    title: 'Different data & rules every time you use it',
    description:
      'Finance, HR, healthcare, sales, or operations—simply upload the datasets and policies that matter today, replace them tomorrow, and ask away.',
    example: 'Switch CSV datasets and PDF policies anytime in seconds',
    actionLabel: 'Manage Files',
    target: 'data',
  },
];

const PIPELINE_STEPS = [
  {
    num: '1',
    icon: FileSpreadsheet,
    title: 'Upload your files',
    text: 'Bring whichever spreadsheets and policy PDFs you need today—swap them out anytime.',
  },
  {
    num: '2',
    icon: MessageSquare,
    title: 'Ask in plain English',
    text: 'Type your question naturally, just like asking a teammate—no technical terms required.',
  },
  {
    num: '3',
    icon: Search,
    title: 'EIOS checks your sources',
    text: 'It inspects your active records, runs the real calculations, and finds matching policy text.',
  },
  {
    num: '4',
    icon: FileCheck2,
    title: 'Review proof & share',
    text: 'See charts, tables, and exact quotes side by side—and download clean reports to share.',
  },
];

const CAPABILITIES = [
  {
    icon: Database,
    title: 'Look up any record',
    desc: 'Find specific entries, totals, and comparisons inside your active data.',
  },
  {
    icon: AlertTriangle,
    title: 'Spot unusual entries',
    desc: 'Highlight numbers that stand unusually far outside the normal range.',
  },
  {
    icon: Users,
    title: 'Compare groups',
    desc: 'Group similar records together to see which segments differ most.',
  },
  {
    icon: TrendingUp,
    title: 'Estimate future trends',
    desc: 'Project upcoming volume based on the history inside your dataset.',
  },
  {
    icon: ShieldAlert,
    title: 'Assess risk levels',
    desc: 'Surface clear Low, Medium, or High risk indicators backed by real data.',
  },
  {
    icon: FileText,
    title: 'Quote your policies',
    desc: 'Pull exact wording directly from whichever policy PDFs you upload.',
  },
];

export default function LandingPage({ onNavigate, onAskExample }) {
  return (
    <div className="landing-page">
      {/* Top Navigation */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a href="#overview" className="landing-brand">
            <img src="/eios-logo.png" alt="EiOS Logo" className="landing-header-mark" />
            <span className="landing-brand-text">
              <strong>EiOS</strong>
              <span>Enterprise Intelligence Operating System</span>
            </span>
          </a>

          <nav className="landing-links" aria-label="Landing Page Navigation">
            <a href="#overview">Home</a>
            <a href="#use-cases">Who It’s For</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#about">About</a>
          </nav>

          <div className="landing-nav-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('dashboard')}
            >
              Overview
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigate('chat')}
            >
              Start Asking <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="overview" className="landing-hero">
        <div className="landing-hero-dots" aria-hidden="true" />
        <div className="landing-container landing-hero-grid">
          <div className="landing-hero-copy">
            <div className="landing-tagline-row">
              <span className="landing-tagline-bar" aria-hidden="true" />
              <span className="landing-tagline-text">Intelligence That Drives Decisions.</span>
              <span className="landing-tagline-bar" aria-hidden="true" />
            </div>

            <h1>
              Your data. Your policies.
              <br />
              <span className="landing-accent">Clear answers you can trust.</span>
            </h1>

            <p className="landing-lead">
              <strong>EiOS</strong> (Enterprise Intelligence Operating System) works with whatever
              datasets and policy documents you upload. Because every user’s files and rules are
              different, every answer is freshly checked against your active sources—with zero
              guesswork.
            </p>

            <div className="landing-cta-row">
              <button
                type="button"
                className="btn landing-cta-primary landing-cta-lg"
                onClick={() => onNavigate('chat')}
              >
                <MessageSquare size={16} /> Ask a Question
              </button>
              <button
                type="button"
                className="btn landing-cta-secondary landing-cta-lg"
                onClick={() => onNavigate('data')}
              >
                <FileSpreadsheet size={16} /> Upload Your Files
              </button>
              <button
                type="button"
                className="btn btn-ghost landing-cta-lg"
                onClick={() => onNavigate('dashboard')}
              >
                <BarChart3 size={16} /> View Overview
              </button>
            </div>

            <div className="landing-quick-examples">
              <div className="landing-mini-label">Example questions you can ask any dataset:</div>
              <div className="landing-chip-wrap">
                {SAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="landing-example-pill"
                    onClick={() => onAskExample(q)}
                  >
                    <span>{q}</span>
                    <ArrowUpRight size={14} style={{ flexShrink: 0 }} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Domain-Agnostic Visual Preview Card */}
          <div className="landing-preview-wrap" aria-label="Sample answer proof preview">
            <div className="landing-preview-glow" aria-hidden="true" />
            <div className="landing-preview-card">
              <div className="lp-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span className="lp-head-icon">
                    <FileCheck2 size={15} />
                  </span>
                  <strong>Answer Proof Card</strong>
                </div>
                <span className="lp-pill">
                  <Clock size={11} /> Illustrative preview
                </span>
              </div>

              <div className="lp-question">
                <div className="lp-label">You ask</div>
                <div>
                  “Does this record meet the rules in our current policy document, and are there any
                  unusual figures?”
                </div>
              </div>

              <div className="lp-risk-row">
                <div>
                  <div className="lp-label" style={{ marginBottom: 2 }}>
                    Active Files Checked
                  </div>
                  <div style={{ fontSize: 13, color: '#edf2f7', fontWeight: 600 }}>
                    Your Dataset + Your Policy PDF
                  </div>
                </div>
                <span className="lp-ev-tag">
                  <Check size={12} /> Verified
                </span>
              </div>

              <div className="lp-trace">
                <div className="lp-label">What EiOS shows you</div>
                <div className="lp-step-clean">
                  <CheckCircle2 size={14} color="#4fd1bc" />
                  <span>Exact rows checked from your uploaded data</span>
                </div>
                <div className="lp-step-clean">
                  <CheckCircle2 size={14} color="#4fd1bc" />
                  <span>Real calculations, charts, and summaries</span>
                </div>
                <div className="lp-step-clean">
                  <CheckCircle2 size={14} color="#4fd1bc" />
                  <span>Quoted passages from your active policy files</span>
                </div>
              </div>

              <div className="lp-evidence">
                <span className="lp-ev-tag">
                  <Check size={12} /> Your Uploaded Spreadsheet
                </span>
                <span className="lp-ev-tag">
                  <Check size={12} /> Your Policy Handbook
                </span>
              </div>

              <div className="lp-caption">
                Datasets and policies change with every user—answers always reflect the files you
                load.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Universal Highlights Band */}
      <section className="landing-stats-band" aria-label="Platform Highlights">
        <div className="landing-container landing-stats-grid">
          <div className="landing-stat-item">
            <div className="landing-stat-num">Any Dataset</div>
            <div className="landing-stat-label">Upload spreadsheets tailored to your work</div>
          </div>
          <div className="landing-stat-item">
            <div className="landing-stat-num">Any Policy</div>
            <div className="landing-stat-label">Attach your latest handbooks &amp; PDFs</div>
          </div>
          <div className="landing-stat-item">
            <div className="landing-stat-num">Fresh Checks</div>
            <div className="landing-stat-label">Every question reads your live files</div>
          </div>
          <div className="landing-stat-item">
            <div className="landing-stat-num">100% Cited</div>
            <div className="landing-stat-label">Every answer shows where it came from</div>
          </div>
        </div>
      </section>

      {/* Before vs With EiOS Comparison */}
      <section className="landing-compare-section">
        <div className="landing-container">
          <div className="landing-compare-grid">
            <div className="landing-compare-card old">
              <div className="landing-compare-tag">The Old Way</div>
              <h3>Hours spent matching files by hand</h3>
              <ul>
                <li>Switching back and forth between spreadsheets and long PDFs</li>
                <li>Repeating the same manual checks every time files change</li>
                <li>Never quite sure if a quick answer is accurate or guessed</li>
              </ul>
            </div>
            <div className="landing-compare-card new">
              <div className="landing-compare-tag teal">With EiOS</div>
              <h3>Upload today’s files and ask right away</h3>
              <ul>
                <li>Works smoothly with different datasets and rules for every user</li>
                <li>Brings numbers, visuals, and exact policy quotes together</li>
                <li>Export polished PDF reports and tables you can share confidently</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Use Cases Section */}
      <section id="use-cases" className="landing-section">
        <div className="landing-container">
          <div className="landing-section-head">
            <div className="landing-kicker">Who It’s For</div>
            <h2>Built to adapt to every team and every dataset</h2>
            <p>
              No two users share the exact same files or rules. EiOS adjusts to what you upload so
              everyone gets clear, trustworthy answers.
            </p>
          </div>

          <div className="landing-usecase-grid">
            {USE_CASES.map((uc) => {
              const Icon = uc.icon;
              return (
                <article key={uc.role} className="landing-uc-card">
                  <div className="landing-uc-top">
                    <span className="landing-uc-icon">
                      <Icon size={19} />
                    </span>
                    <span className="chip teal">{uc.role}</span>
                  </div>
                  <h3>{uc.title}</h3>
                  <p>{uc.description}</p>
                  <div className="landing-uc-task">
                    <span className="landing-uc-task-label">Example</span>
                    <span>{uc.example}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm landing-uc-btn"
                    onClick={() => onNavigate(uc.target)}
                  >
                    {uc.actionLabel} <ArrowRight size={13} />
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="landing-section landing-section-alt">
        <div className="landing-container">
          <div className="landing-section-head">
            <div className="landing-kicker">How It Works</div>
            <h2>Simple to ask. Easy to verify.</h2>
            <p>
              Ordinary chatbots sometimes guess from memory. EiOS reads the files you actually
              provide first, runs real checks, and shows you its work.
            </p>
          </div>

          <div className="landing-pipeline-grid">
            {PIPELINE_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.num} className="landing-step-card">
                  <div className="landing-step-top">
                    <span className="landing-step-circle">{step.num}</span>
                    <span className="landing-step-icon">
                      <Icon size={17} />
                    </span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </div>
              );
            })}
          </div>

          <div className="landing-tools-card">
            <div className="landing-tools-head">
              <strong>What EiOS can do for you</strong>
              <span style={{ fontSize: 12.5, color: 'var(--slate)' }}>
                Built in and ready for your uploaded data &amp; policies
              </span>
            </div>
            <div className="landing-cap-grid">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div key={cap.title} className="landing-cap-item">
                    <span className="landing-cap-icon">
                      <Icon size={16} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink)' }}>
                        {cap.title}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--slate)', lineHeight: 1.45 }}>
                        {cap.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="landing-section">
        <div className="landing-container landing-about-grid">
          <div className="landing-about-copy">
            <div className="landing-kicker">About EiOS</div>
            <h2>Enterprise Intelligence Operating System</h2>
            <p>
              Most organizations store important truth in two separate places: numbers inside
              spreadsheets and rules inside policy documents. Because every team, project, and user
              brings different data and policies, manually cross-checking them takes constant
              effort.
            </p>
            <p>
              <strong>EiOS</strong> brings your active data and your latest policy documents into
              one friendly, transparent workspace—so you can ask plain-English questions and make
              confident decisions backed by clear evidence.
            </p>

            <ul className="landing-check-list">
              <li>
                <CheckCircle2 size={17} color="#0F6B5C" />
                <span>
                  <strong>Built for changing files:</strong> Add, update, or remove datasets and
                  policies anytime—each question uses what’s active right now.
                </span>
              </li>
              <li>
                <CheckCircle2 size={17} color="#0F6B5C" />
                <span>
                  <strong>No technical background needed:</strong> If you can write a short message,
                  you can explore your data with EiOS.
                </span>
              </li>
              <li>
                <CheckCircle2 size={17} color="#0F6B5C" />
                <span>
                  <strong>Shareable proof:</strong> Save charts as images, tables as spreadsheets,
                  and complete answers as clean PDF reports.
                </span>
              </li>
            </ul>
          </div>

          <aside className="landing-about-panel">
            <div className="landing-lockup-frame">
              <img
                src="/eios-lockup.png"
                alt="EiOS — Enterprise Intelligence Operating System. Intelligence That Drives Decisions."
              />
            </div>

            <div className="landing-privacy-card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  fontWeight: 700,
                  marginBottom: 6,
                  color: 'var(--ink)',
                }}
              >
                <Lock size={15} color="#0F6B5C" /> Your privacy comes first
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--slate)', lineHeight: 1.55 }}>
                Your uploaded files stay on the server you control. Only the details needed to
                answer your question are processed by the assistant—and every source used is clearly
                shown on screen.
              </p>
            </div>

            <div className="landing-trust-pills">
              <span className="chip teal">
                <Check size={12} /> Flexible for any dataset
              </span>
              <span className="chip teal">
                <Check size={12} /> Easy PDF exports
              </span>
              <span className="chip teal">
                <Check size={12} /> Works on desktop &amp; mobile
              </span>
            </div>

            <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', marginTop: 4 }}>
              <button
                type="button"
                className="btn landing-cta-primary"
                style={{ flex: 1 }}
                onClick={() => onNavigate('chat')}
              >
                <MessageSquare size={15} /> Open Chat
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 1 }}
                onClick={() => onNavigate('data')}
              >
                <FileSpreadsheet size={15} /> Add Files
              </button>
            </div>
          </aside>
        </div>
      </section>

      {/* Final Call-to-Action Banner */}
      <section className="landing-cta-band">
        <div className="landing-container landing-cta-band-inner">
          <div>
            <h2>Intelligence That Drives Decisions.</h2>
            <p>Upload your files or jump into Chat to get your first source-backed answer.</p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn landing-cta-light landing-cta-lg"
              onClick={() => onNavigate('chat')}
            >
              Ask EiOS Now <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="btn landing-cta-outline-light landing-cta-lg"
              onClick={() => onNavigate('data')}
            >
              Upload Files
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="footer-logo-wrap">
              <img src="/eios-logo.png" alt="EiOS Logo" />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#ffffff' }}>
                EiOS — Enterprise Intelligence Operating System
              </div>
              <div style={{ fontSize: 12, color: '#8fdcd0', fontStyle: 'italic' }}>
                Intelligence That Drives Decisions.
              </div>
            </div>
          </div>

          <div className="landing-footer-links">
            <a href="#overview">Home</a>
            <a href="#use-cases">Who It’s For</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#about">About</a>
            <button type="button" onClick={() => onNavigate('chat')}>Ask EiOS</button>
            <button type="button" onClick={() => onNavigate('data')}>Files</button>
            <button type="button" onClick={() => onNavigate('dashboard')}>Overview</button>
            <button type="button" onClick={() => onNavigate('history')}>History</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
