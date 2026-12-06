# EIOS: Enterprise Intelligence Operating System

An MCP powered multi-agent framework that answers business questions by combining an enterprise's structured databases with its unstructured policy documents, running real statistical and machine learning analysis, and producing a traceable, evidence-backed answer instead of a guess.

## About

Enterprises store analytical truth in two disconnected places: structured databases and unstructured policy documents. Answering a question like *"did we approve any loans that violate our credit policy?"* currently requires manually cross-referencing both. Generic AI chatbots don't solve this either, since they tend to compute numbers from language patterns rather than real calculation.

EIOS solves this by separating deterministic computation from AI reasoning, an autonomous agent decides what to check, but every number it states comes from a real calculation, never a guess.

Piloted in the finance and credit-risk domain, built with an architecture designed to generalize beyond it.

## Prerequisites

- **Python 3.10+**
- **Node.js 20+** and **npm** (for the React UI)
- **Groq API Key** (free tier available at https://console.groq.com/keys)

---

## 1. Python Environment Setup

Create and activate a virtual environment from the repository root (`EIOS-main`):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install the backend, analytics, MCP, and FastAPI dependencies:

```powershell
pip install pandas numpy scikit-learn statsmodels lightgbm "fastmcp>=3.4.7,<4" "mcp<2" pymupdf langchain langchain-mcp-adapters langchain-groq fastapi uvicorn python-dotenv
```

*(Note: `fastmcp<4` and `mcp<2` keep `fastmcp` compatible with `langchain-mcp-adapters`.)*

Set your Groq API key (either via Windows environment variable or a gitignored `.env` file in the root folder):

```powershell
# Option A: Windows environment variable
setx GROQ_API_KEY "your-groq-api-key"
$env:GROQ_API_KEY = "your-groq-api-key"

# Option B: Create a local .env file
# GROQ_API_KEY=your-groq-api-key
```

---

## 2. Data, Policy Documents & Risk Model Setup

1. **Load the database** (`data/enterprise_data.db`):
   Download `application_train.csv`, `bureau.csv`, and `previous_application.csv` from the [Home Credit Default Risk](https://www.kaggle.com/competitions/home-credit-default-risk/data) dataset into `data/raw/`, then run:
   ```powershell
   python load_data.py
   ```
2. **Policy documents (`docs/`)**:
   `docs/EIOS_Credit_Risk_Policy.txt` and `docs/EIOS_Loan_Approval_Guidelines.txt` are included. You can also place additional `.pdf` or `.txt` reports (such as `ANNUALREPORTFORFY2024-25.pdf`) inside `docs/`.
3. **Train and evaluate the default-risk model** (`models/risk_model.txt` & `models/feature_config.json`):
   ```powershell
   python train_risk_model.py
   python evaluate_risk_model.py
   ```
4. **(Optional) Sanity-check deterministic analytics**:
   ```powershell
   python analytics.py
   ```

---

## 3. Running the Application

### Option A: Interactive Terminal CLI
With `.venv` activated:

```powershell
python main.py
```

Type `help` for example questions, `stats` for session timings, or `exit` to quit.

### Option B: React Dashboard + FastAPI Backend

Open **two terminals**:

**Terminal 1 — FastAPI Backend** (from `EIOS-main`, with `.venv` activated):
```powershell
.\.venv\Scripts\Activate.ps1
uvicorn api:app --reload --port 8000
```

**Terminal 2 — React Frontend** (from `EIOS-main/frontend`):
```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser. The UI includes:
- **AI Investigator**: Live SSE streaming of MCP tool calls (`query_database`, `get_schema`, `search_policies`, `assess_default_risk`, etc.) and evidence-backed answers.
- **Applicant Risk Scorer**: `SK_ID_CURR` LightGBM risk scoring and Credit Risk Policy threshold checks.
- **Portfolio & Forecast**: Database KPIs and ARIMA(1,1,1) monthly volume forecast chart.
- **Segments & Anomalies**: Interactive K-Means clustering and Z-score anomaly detection.
- **Policies & Audit Log**: TF-IDF search over `docs/` and saved session logs from `logs/*.jsonl`.


