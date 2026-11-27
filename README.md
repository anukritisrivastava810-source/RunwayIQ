# RunwayIQ 🚀

> **Startup Financial Intelligence, Treasury & Runway Management Platform**  
> Empowering founders and finance teams to track cash burn, simulate runway scenarios, guard operating reserves, and make AI-grounded treasury investment decisions.

---

[![Flutter](https://img.shields.io/badge/Flutter-3.x%20%7C%20Dart%203-02569B?logo=flutter&logoColor=white)](https://flutter.dev)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B%20%7C%20ES%20Modules-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.19-000000?logo=express&logoColor=white)](https://expressjs.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15%2B-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma ORM](https://img.shields.io/badge/Prisma-6.0-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![NVIDIA NIM](https://img.shields.io/badge/NVIDIA%20NIM-Nemotron%203.5-76B900?logo=nvidia&logoColor=white)](https://build.nvidia.com)
[![Twelve Data](https://img.shields.io/badge/Twelve%20Data-Market%20%26%20FX%20API-00B4D8)](https://twelvedata.com)
[![Tests Passing](https://img.shields.io/badge/Tests-155%20Backend%20%7C%20205%20Flutter%20Passing-brightgreen?logo=checkmarx&logoColor=white)](#testing--quality-assurance)

---

## 📌 Overview

**RunwayIQ** is an institutional-grade financial intelligence and treasury management platform purpose-built for early-stage to growth-stage startups. Managing cash flow, predicting runway expiration, and deploying surplus treasury capital shouldn't require complex, brittle spreadsheets. 

RunwayIQ combines real-time accounting ledgers with live Twelve Data market intelligence and an enterprise AI advisor powered by **NVIDIA NIM** (or Google Gemini / OpenAI). Founders gain instant clarity on cash burn, interactive scenario planning for hiring or fundraising rounds, automated multi-currency FX conversion, and a **Runway Safety Guardrail** that prevents over-allocation of operating reserves.

---

## ✨ Core Features Showcase

### 1. 🏁 2-Step Workspace Onboarding & Financial Baselines
- **Company Information & Founder Account:** Create a new startup workspace with primary operating currency, company stage (`IDEA` to `IPO`), legal name, and founder credentials.
- **Financial Baseline Setup:** Captures initial bank cash, baseline monthly revenue, estimated expenses, and current payroll.
- **Persistent Baseline Storage:** Calculations persist into `company_financial_baselines` so newly onboarded companies see immediate dashboard analytics upon login.
- **Secure Authentication:** JWT-based session handling with access tokens, refresh tokens, auto-session renewal, and derived user initials in the top navigation bar.

### 2. 📊 Real-Time Executive Dashboard
- **Instant Financial KPIs:** High-visibility cards for **Available Cash**, **Net Monthly Burn**, **Runway (Months)**, and **Total Capital Raised**.
- **Burn Rate Trend Chart:** Trailing 6-month historical cash burn visualizer powered by `fl_chart` with interactive tooltips and currency formatting.
- **Department Payroll Breakdown:** Visual distribution of salary allocation across Engineering, Product, Sales, Marketing, Operations, and G&A.
- **Expense Category Distribution:** Donut chart breakdown of operational spend (Cloud, Legal, Software, Office, Marketing).
- **Responsive States:** Smooth skeleton loading cards (`dashboard_skeleton.dart`), graceful error retry handlers, and cross-module reactive refreshing via `DashboardScreen.refreshNotifier`.

### 3. 🎯 Interactive Runway Scenario Simulator
- **Dynamic Variable Modeling:** Founders can simulate adjustments to monthly revenue growth, additional team hiring burn, or newly secured capital injections.
- **Real-Time Runway Delta:** Instantly calculates new runway months, depletion dates, and runway extensions vs. baseline.
- **PostgreSQL Persistence:** Save scenarios (e.g., *"Conservative Plan"*, *"Aggressive Q3 Expansion"*, *"Hiring Freeze"*) to the database with full CRUD support across client sessions.
- **Zero-Burn & Infinite Runway Protection:** Mathematical edge-case guardrails prevent division-by-zero crashes when companies achieve break-even or profitability.

### 4. 🌐 Multi-Currency Treasury & Live FX Conversion
- **Multi-Asset Holdings:** Track Cash, Ultra-Safe T-Bills, Bond ETFs, Blue-Chip Equities, Fixed Deposits, and Mutual Funds in USD, EUR, GBP, INR, SGD, and AED.
- **Real-Time FX Normalization:** Automatically converts foreign-currency treasury balances into the company’s base currency using live rates from Twelve Data.
- **Portfolio Summary Analytics:** Total invested capital, current portfolio valuation, unrealized gain/loss, and portfolio asset allocation breakdowns.
- **Automated Cache Layer:** In-memory market data caching prevents Twelve Data rate-limiting while keeping valuations fresh.

### 5. 🛡️ Safe Investment Advisor (`Invest` Tab)
- **Built-in 6-Month Runway Guardrail:** Automatically locks away a mandatory 6-month operating cash reserve (`monthlyBurn * 6`) before allowing any surplus capital to be allocated.
- **Curated Asset Screener:** Rate-limit-safe batch quotes and 1-year trailing returns across three risk profiles:
  - **Ultra-Safe (T-Bills & Short Treasuries):** `SGOV` (0-3 Month Treasury ETF), `BIL` (1-3 Month T-Bill ETF).
  - **Balanced (Bonds & High-Yield Dividends):** `BND` (Total Bond Market), `SCHD` (US Dividend Equity), `VOO` (S&P 500 Index).
  - **Growth (Blue-Chip Tech & Value Leaders):** `MSFT`, `AAPL`, `BRK.B`.
- **Custom Horizon & Yield Projections:** Generates conservative and expected return forecasts across 3-month, 6-month, and 12-month holding periods.
- **One-Tap "Add to Treasury":** Directly records recommended allocations into the company's active treasury ledger with automatic portfolio refreshes.

### 6. 🧠 Live AI Financial Advisor
- **Context-Grounded Analysis:** Prompt context is dynamically assembled from live company data (`DashboardService` available cash + burn rate + `TreasuryService` holdings).
- **Multi-LLM Provider Support:**
  - **NVIDIA NIM:** Seamless compatibility with `nvidia/nemotron-3.5-lightning-30b-a3b` via custom OpenAI-compatible base URL (`AI_BASE_URL`).
  - **Google Gemini:** High-speed streaming and reasoning via `gemini-1.5-flash` or `gemini-1.5-pro`.
  - **OpenAI:** Native integration for `gpt-4o` and `gpt-4o-mini`.
  - **Deterministic Analytical Engine:** Zero-dependency fallback provides instant cash runway analysis and risk recommendations if external LLM APIs are unreachable.
- **Quick Action Insights:** Pre-computed analysis for instant runway diagnosis, hiring impact evaluations, and treasury risk scoring.

### 7. 📑 Funding, Payroll & Expense Ledgers
- **Equity Funding Management:** Track Pre-Seed, Seed, Series A-C, Bridge, and Debt rounds with post-money valuation and investor equity dilution percentages.
- **Department & Employee Payroll:** Manage employee records, roles, joining dates, department allocations, and automated annual-to-monthly salary rollups.
- **Operating Expense Ledger:** Track one-time and recurring vendor expenses with category tagging, receipt links, and paid/unpaid status tracking.

---

## 🏗️ Architecture & Project Structure

### System Architecture

```mermaid
flowchart TD
    subgraph Frontend["Frontend Client (Flutter Mobile / Web / Desktop)"]
        UI["MainLayout (6 Navigation Tabs)"]
        Screens["Dashboard | Funding | Employees | Expenses | Treasury | Invest"]
        State["Reactive State & Notifiers (refreshNotifier)"]
        Network["DioClient & ApiClient (Auth Interceptor, Auto-Refresh)"]
        UI --> Screens
        Screens --> State
        State --> Network
    end

    subgraph Backend["Backend API (Node.js 18+ & Express)"]
        Router["Express Router (/api/v1)"]
        Middleware["Auth Middleware (JWT), Rate Limiter, Helmet, CORS"]
        Controllers["Controllers (Dashboard, Treasury, Scenarios, AI, etc.)"]
        Services["Services Layer (Business Logic & Analytical Models)"]
        PrismaClient["Prisma ORM Client 6.0"]
        
        Router --> Middleware
        Middleware --> Controllers
        Controllers --> Services
        Services --> PrismaClient
    end

    subgraph DataExternal["External Services & Storage"]
        DB[("PostgreSQL 15+ (Relational Database)")]
        NIM["NVIDIA NIM / Gemini / OpenAI (LLM APIs)"]
        MarketData["Twelve Data API (Live Quotes & FX)"]
    end

    Network -->|REST over HTTPS/JSON| Router
    PrismaClient -->|Connection Pool| DB
    Services -->|Context Prompts| NIM
    Services -->|Batch Quotes & Rates| MarketData
```

### Directory Structure

```
runway_iq/
├── backend/                       # Node.js + Express REST API Backend
│   ├── prisma/                    # Database schema and migrations
│   │   ├── migrations/            # Versioned SQL migration files
│   │   ├── schema.prisma          # Prisma 6.0 PostgreSQL data models
│   │   └── seed.js                # Demo startup & ledger seeder script
│   ├── src/
│   │   ├── config/                # Environment variables, database & Prisma client
│   │   ├── controllers/           # HTTP request handlers for all resources
│   │   ├── middleware/            # JWT verification, request validation, error handler
│   │   ├── repositories/          # Prisma database query abstractions
│   │   ├── routes/                # Modular Express route definitions (/api/v1)
│   │   ├── services/              # Business logic (Dashboard, Treasury, MarketData, AI)
│   │   ├── utils/                 # Winston logger, ApiError, mathematical helpers
│   │   ├── validations/           # Zod input validation schemas
│   │   ├── app.js                 # Express application setup, security & middleware
│   │   └── server.js              # Server entry point with dual-stack IPv4/IPv6 binding
│   ├── tests/                     # Jest test suites (unit & integration)
│   └── package.json               # Backend dependencies & NPM scripts
│
├── lib/                           # Flutter Frontend Application
│   ├── core/
│   │   ├── auth/                  # TokenStorage, session recovery & initials derivation
│   │   └── network/               # DioClient, ApiClient, ApiConfig, exception models
│   ├── features/                  # Domain feature modules (Data, Domain, Presentation)
│   │   ├── ai_advisor/            # AI chat repositories, models & contracts
│   │   ├── auth/                  # Authentication repository & models
│   │   ├── company/               # Company data models & repositories
│   │   ├── dashboard/             # Dashboard KPIs, burn trend models & repositories
│   │   ├── department/            # Department headcount & budget models
│   │   ├── employee/              # Employee salary & payroll repositories
│   │   ├── expense/               # Expense ledger repositories & models
│   │   ├── funding/               # Funding rounds & investor models
│   │   ├── investor/              # Investor contacts & portfolio models
│   │   ├── onboarding/            # 2-step onboarding wizard & baseline forms
│   │   ├── scenario/              # Scenario simulation models & repositories
│   │   └── treasury/              # Treasury investments, FX summary & advisor models
│   ├── screens/                   # Top-level screen views
│   │   ├── ai_advisor_screen.dart # Interactive AI Advisor chat screen
│   │   ├── dashboard_screen.dart  # Executive financial dashboard view
│   │   ├── employees_screen.dart  # Team headcount & salary ledger
│   │   ├── expenses_screen.dart   # Categorized operating expenses
│   │   ├── funding_screen.dart    # Equity rounds & capitalization view
│   │   ├── login_screen.dart      # Founder login & workspace selection
│   │   ├── main_layout.dart       # 6-tab navigation shell with custom AppBar
│   │   ├── profile_screen.dart    # User profile & session details modal
│   │   ├── runway_screen.dart     # Scenario modeling & runway simulator
│   │   ├── safe_investment_advisor_screen.dart # 6-month guardrail treasury advisor
│   │   ├── splash_screen.dart     # App bootstrapper & session router
│   │   └── treasury_screen.dart   # Treasury portfolio & live FX view
│   ├── theme/                     # Institutional light/dark palette & typography
│   ├── widgets/                   # Reusable UI cards, charts & skeleton loaders
│   └── main.dart                  # Application entry point
│
├── test/                          # Flutter unit & widget test suite
├── pubspec.yaml                   # Flutter dependencies & metadata
└── README.md                      # Project documentation
```

---

## 💻 Tech Stack & API Highlights

### Technology Stack

| Layer | Technology | Description |
| :--- | :--- | :--- |
| **Frontend Framework** | **Flutter 3.x / Dart 3** | Cross-platform UI for iOS, Android, macOS, and Web |
| **State & Navigation** | **StatefulWidgets + ValueNotifier** | Reactive, cross-module updates without bloat |
| **Networking** | **Dio 5.4 + Shared Preferences** | Automatic JWT injection, token refresh, and persistent storage |
| **Data Visualization** | **fl_chart 1.3** | Smooth Bezier curve burn rate trend & breakdown charts |
| **Backend Runtime** | **Node.js 18+ (ES Modules)** | Non-blocking, dual-stack asynchronous API engine |
| **API Framework** | **Express 4.19** | REST API with Helmet security, CORS, and Rate Limiting |
| **Database & ORM** | **PostgreSQL 15+ & Prisma 6.0** | Strongly typed relational schema with UUID primary keys |
| **AI Intelligence** | **NVIDIA NIM / Gemini / OpenAI** | Context-grounded financial advice & portfolio allocation |
| **Market Data & FX** | **Twelve Data REST API** | Real-time equity/ETF quotes and live foreign exchange rates |
| **Validation** | **Zod 4.4** | Strict schema validation on all incoming API payloads |
| **Testing** | **Jest 30 + Flutter Test** | Complete unit, integration, and widget test coverage |

---

### REST API Route Reference (`/api/v1`)

| Endpoint Group | Base Route | Key Operations |
| :--- | :--- | :--- |
| **Authentication** | `/api/v1/auth` | `POST /register`, `POST /login`, `POST /refresh`, `POST /logout` |
| **Company & Onboarding** | `/api/v1/company` | `POST /onboarding`, `GET /:id/financial-baseline`, `PUT /:id/financial-baseline`, CRUD on `/` |
| **Dashboard** | `/api/v1/dashboard` | `GET /` (KPIs), `GET /company/:id`, `GET /company/:id/burn-trend` (Trailing 6-mo), `/summary`, `/runway` |
| **Runway Scenarios** | `/api/v1/scenarios` | `POST /simulate` (Instant math), `GET /company/:id`, `POST /` (Persist), `PUT /:id`, `DELETE /:id` |
| **Treasury & FX** | `/api/v1/treasury` | `GET /company/:id/summary` (FX normalized), `GET /recommendations` (AI Screener), `GET /:id/quote`, CRUD |
| **AI Financial Advisor** | `/api/v1/ai` | `POST /advisor` (Context-grounded LLM advice), `GET /insights` (Quick action metrics) |
| **Funding & Cap Table** | `/api/v1/funding` | `GET /company/:id`, `POST /`, `PUT /:id`, `DELETE /:id` (Equity dilution tracking) |
| **Investors** | `/api/v1/investors` | `GET /`, `POST /`, `PUT /:id`, `DELETE /:id` (Investor relationship directory) |
| **Employees & Payroll** | `/api/v1/employees` | `GET /company/:id`, `POST /`, `PUT /:id`, `DELETE /:id` (Salary & department allocations) |
| **Departments** | `/api/v1/departments` | `GET /company/:id`, `POST /`, `PUT /:id`, `DELETE /:id` (Headcount & team categorization) |
| **Expenses** | `/api/v1/expenses` | `GET /company/:id`, `POST /`, `PUT /:id`, `DELETE /:id` (Operational burn ledger) |

---

## 🚀 Getting Started

### Prerequisites

Ensure you have the following installed on your development machine:
- **Node.js:** v18.0.0 or higher ([Download Node.js](https://nodejs.org))
- **Flutter SDK:** v3.13.0 or higher with Dart 3 ([Install Flutter](https://docs.flutter.dev/get-started/install))
- **PostgreSQL:** v14 or higher running locally or in the cloud ([PostgreSQL Setup](https://www.postgresql.org/download/))

---

### Step 1: Backend Setup

1. **Navigate to the backend directory and install dependencies:**
   ```bash
   cd backend
   npm install
   ```

2. **Configure environment variables:**
   Create a `.env` file in the `backend/` directory based on the following template:

   ```env
   # Server Configuration
   PORT=8000
   NODE_ENV=development
   HOST=::

   # PostgreSQL Connection String (Prisma ORM)
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/runwayiq_dev?schema=public"

   # Authentication Secret
   JWT_SECRET=your_jwt_secret_key_min_32_characters_long

   # Market Data API (Twelve Data for FX & Stock/ETF Quotes)
   TWELVE_DATA_API_KEY=your_twelve_data_api_key_here
   TWELVE_DATA_BASE_URL=https://api.twelvedata.com
   MARKET_DATA_CACHE_TTL_MS=900000

   # AI Advisor Configuration (Choose Provider: nvidia, gemini, or openai)
   AI_PROVIDER=nvidia
   AI_BASE_URL=https://integrate.api.nvidia.com/v1
   AI_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
   OPENAI_API_KEY=your_nvidia_or_openai_api_key_here
   GEMINI_API_KEY=your_gemini_api_key_here
   AI_TIMEOUT_MS=15000
   ```

3. **Initialize the database with Prisma migrations:**
   ```bash
   npx prisma migrate deploy
   # Or for local development schema generation:
   npm run db:generate
   ```

4. **(Optional) Seed demo company and ledger data:**
   ```bash
   npm run db:seed
   ```

5. **Start the backend development server:**
   ```bash
   npm run dev
   ```
   *The server binds to `http://localhost:8000` (dual-stack IPv4/IPv6 supported).*

---

### Step 2: Flutter App Setup

1. **Return to the repository root and fetch Flutter packages:**
   ```bash
   cd ..
   flutter pub get
   ```

2. **Run the Flutter application:**
   - **For macOS Desktop:**
     ```bash
     flutter run -d macos
     ```
   - **For Web (Chrome):**
     ```bash
     flutter run -d chrome
     ```
   - **For Android Emulator (uses automatic host loopback `10.0.2.2:8000`):**
     ```bash
     flutter run -d android
     ```
   - **For a Physical Device / Custom Network Host:**
     ```bash
     flutter run --dart-define=API_BASE_URL=http://YOUR_LOCAL_IP:8000/api/v1
     ```

---

## 🧪 Testing & Quality Assurance

RunwayIQ maintains a rigorous automated testing suite spanning both backend unit/integration tests and Flutter widget/screen tests:

### 1. Backend Test Suite (Jest)
Runs 14 test suites covering authentication, treasury conversions, market screening, mathematical burn analytics, and AI recommendations:
```bash
cd backend
npm test
```
**Current Status:** `14 Passed, 14 Total | 155 Tests Passed (100% Pass Rate)`

### 2. Frontend Test Suite (Flutter Test)
Runs all unit, repository, and widget tests across the 6 navigation tabs, forms, and charts:
```bash
flutter test --reporter compact
```
**Current Status:** `205 Tests Passed (100% Pass Rate)`

### 3. Static Analysis
Verify zero lint warnings and standard Dart formatting:
```bash
flutter analyze
```
**Current Status:** `No issues found! (0 warnings, 0 errors)`

---

## 🔒 Security & Safe Defaults

- **Operating Cash Reserve Lock:** The Safe Investment Advisor mathematically prevents allocating funds if remaining runway falls under 6 months.
- **Fail-Safe AI Analytics:** If the upstream LLM provider is rate-limited or unavailable, the backend gracefully falls back to deterministic mathematical calculations.
- **Strict Parameter Validation:** All incoming REST payloads are validated via Zod schemas before touching service layers.
- **Dual-Stack Server Binding:** Dual-stack `::` listening with fallback to `0.0.0.0` prevents connection timeouts across IPv4 and IPv6 network stacks.
- **Secret Sanitization:** All sensitive credentials (`DATABASE_URL`, API keys, JWT secrets) are loaded strictly via environment variables and never exposed to the client.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
