# VeriScope (`web-app-tester`)

[English](README.md) | [Bahasa Indonesia](README.id.md)

VeriScope is a local autonomous web QA and browser telemetry studio. It runs on your machine, drives a real browser with Playwright, evaluates your web application against your PRD and source routes, and writes remediation reports alongside replayable `.spec.ts` regression tests.

It ships as both a local web dashboard and a CLI runner (`web-tester`), using your existing AI CLI login sessions or a local/custom OpenAI-compatible model endpoint.

## How It Works

```mermaid
flowchart LR
  PRD["PRD (.md / text) & Target Repo (Read-Only)"] --> Orch["VeriScope Orchestrator"]
  AI["AI Provider (CLI / Ollama / Custom API)"] <--> Orch
  Orch <--> Browser["Playwright Browser (Managed / CDP)"]
  Browser --> Target["Target Web App"]
  Orch --> Out["SQLite, Markdown/HTML/JSON Reports & .spec.ts"]
  Orch --> UI["Local Web Dashboard (HTTP + WebSocket)"]
```

1. If you provide a local repository path, VeriScope scans routes, forms, links, headings, and framework metadata (`Next.js`, `Nuxt`, `Vue`, `Svelte`, `React`, `PHP/Laravel`) in read-only mode without modifying any target file.
2. VeriScope combines that scanned context, your PRD instructions, and an initial DOM snapshot to build a Standardized PRD and ordered test plan.
3. An autonomous Playwright loop (`Observe -> Think -> Act -> Verify`) interacts with the running application while streaming screenshots and telemetry to the dashboard over WebSocket.
4. Dedicated auditors inspect console/network failures, Core Web Vitals, desktop/mobile layout overflow, accessibility labels, broken images, HTTP security headers, and leaked server errors.
5. VeriScope saves run history to local SQLite (`data/web-tester.sqlite`), generates a standalone Playwright `.spec.ts` file, and exports Markdown, HTML, and JSON reports with copy-ready AI fix prompts.

## Core Capabilities

### Supported AI Providers

VeriScope detects installed AI CLI tools on your `PATH` and reuses their active local authentication without requiring separate API keys. It also supports local LLM servers and custom OpenAI-compatible endpoints.

| Provider ID | Engine | Default Endpoint / Auth | Default Model |
| :--- | :--- | :--- | :--- |
| `agy` (default) | Antigravity CLI | Local `agy` CLI session | CLI default |
| `claude` | Claude Code CLI | Local `claude` CLI session | CLI default |
| `gemini` | Gemini CLI | Local `gemini` CLI session | CLI default |
| `codex` | OpenAI Codex CLI | Local `codex` CLI session | CLI default |
| `ollama` | Ollama Local Server | `http://127.0.0.1:11434` | `qwen2.5-coder:7b` |
| `lmstudio` | LM Studio Local Server | `http://127.0.0.1:1234/v1` | `local-model` |
| `custom-api` | OpenAI-Compatible API | Custom Base URL + optional Bearer key (OpenAI, OpenRouter, Groq, DeepSeek, LiteLLM, vLLM) | `gpt-4o-mini` |

### Browser Control and Authentication

- `managed-headless` runs local Chrome, Edge, or Playwright Chromium in the background while streaming live JPEG frames and step logs to the dashboard.
- `managed-headed` opens a visible browser window so you can watch each navigation, click, and form fill directly.
- `cdp-attach` connects via `connectOverCDP` (default `http://127.0.0.1:9222`) to an open Chrome or Edge instance launched with `--remote-debugging-port=9222`, reusing your existing browser cookies and disconnecting cleanly without closing your browser.

For apps behind authentication, pass `--login-url`, `--username`, and `--password` for auto-login, or use the manual login recorder in the dashboard to sign in through SSO, OAuth, 2FA, or CAPTCHA yourself. Saved cookies and `localStorage` persist under `data/sessions/`.

### Five Audit Pillars

| Pillar | What VeriScope Checks |
| :--- | :--- |
| `functional` | Multi-step browser interaction (`navigate`, `click`, `fill`, `select`, `press`, `assert`) across target flows |
| `prd-compliance` | Expected features, routes, and acceptance criteria from inline PRD text or `.md` / `.txt` files compared against live app behavior |
| `console-network` | Uncaught JavaScript exceptions, `console.error` output, and failing HTTP `4xx` / `5xx` network requests |
| `performance` | `TTFB`, `FCP`, `LCP`, `CLS`, `DOM Complete`, load timing, request count, transfer size, and slow requests (scored 0 to 100) |
| `ui-security` | Mobile horizontal overflow at `390x844` vs desktop `1280x800`, broken `<img>` elements, unlabeled form inputs and empty buttons, missing `X-Content-Type-Options` and `X-Frame-Options` / `Content-Security-Policy` headers, and exposed stack traces or `SQLSTATE` errors |

### Read-Only Guarantee for Target Codebases

When you pass a local `--repo` path, VeriScope reads source files strictly to infer routes, forms, and likely source locations for bug reports. An output guardrail (`assertSafeOutputWrite`) blocks writing any report, screenshot, or `.spec.ts` file inside the target repository directory. All generated files stay inside VeriScope's own `data/` folder.

## Prerequisites

- Node.js 22.5 or newer (uses Node's built-in `node:sqlite` `DatabaseSync`, so no native SQLite compilation is needed)
- Google Chrome or Microsoft Edge installed locally, or Playwright's bundled Chromium (`npx playwright install chromium`)
- At least one supported AI provider: an authenticated CLI (`agy`, `claude`, `gemini`, or `codex`), a running Ollama or LM Studio server, or an OpenAI-compatible API endpoint

## Installation

```bash
git clone https://github.com/rievant77/veriscope.git
cd web-app-tester
npm install
```

If neither Google Chrome nor Microsoft Edge is installed on your machine, install Playwright's Chromium binary:

```bash
npx playwright install chromium
```

## Quick Start

### 1. Check Available AI Providers

```bash
npx tsx bin/web-tester.ts providers
```

### 2. Start the Local Web Dashboard

Development mode (Vite frontend on `http://localhost:5173`, API and WebSocket server on `http://127.0.0.1:4500`):

```bash
npm run dev
```

Production mode (build the client bundle first, then serve everything on port `4500`):

```bash
npm run build
npx tsx bin/web-tester.ts ui --port 4500
```

Open `http://localhost:5173` (dev) or `http://127.0.0.1:4500` (production). The dashboard includes four workspace views (`01` Live Browser & AI Agent, `02` Bug/Feature/Speed Report, `03` Remediation & `.spec.ts`, `04` Standardized PRD & Test Plan) and a light/dark theme toggle.

### 3. Try the Built-In Demo Target

On first launch with an empty database, VeriScope seeds a demo project pointing to `http://127.0.0.1:4500/demo-target`. That demo checkout page contains intentional defects so you can verify all five pillars immediately:

- A missing discount code input required by the seeded PRD
- A broken product image (`/demo-target/missing-product-thumb.png`)
- A phone input without a `<label>`, `aria-label`, or `placeholder`
- A fixed `1180px` promo banner that causes mobile horizontal overflow at `390x844`
- A runtime `console.error` on submit and an HTTP 500 response from `/demo-target/api/pay` leaking a `SQLSTATE` message

### 4. Run Autonomous Tests from the CLI

Basic run against the built-in demo target (make sure the server is running in another terminal first):

```bash
npx tsx bin/web-tester.ts run \
  --url http://127.0.0.1:4500/demo-target \
  --provider agy \
  --mode managed-headless
```

Run against your own local app with a Markdown PRD file and read-only repo scan:

```bash
npx tsx bin/web-tester.ts run \
  --url http://localhost:3000 \
  --name "My Web App" \
  --repo /path/to/your-app \
  --prd-file ./specs/prd.md \
  --provider claude \
  --mode managed-headed \
  --steps 12
```

Attach to an already open Chrome window (reusing your active login session):

```bash
# 1. Start Chrome with remote debugging enabled
chrome --remote-debugging-port=9222

# 2. Run VeriScope in CDP attach mode
npx tsx bin/web-tester.ts run \
  --url https://staging.example.com \
  --mode cdp-attach \
  --cdp-url http://127.0.0.1:9222
```

Use a custom OpenAI-compatible API endpoint:

```bash
npx tsx bin/web-tester.ts run \
  --url http://localhost:3000 \
  --provider custom-api \
  --api-url https://openrouter.ai/api/v1 \
  --api-key "$OPENROUTER_API_KEY" \
  --model openai/gpt-4o-mini
```

## CLI Reference

| Command | Description |
| :--- | :--- |
| `web-tester providers` | List detected AI CLI binaries, local LLM endpoints, and auth status |
| `web-tester ui [-p, --port <port>]` | Start the local dashboard and API server (default port: `4500`) |
| `web-tester run -u, --url <url> [options]` | Execute a 5-pillar autonomous test session from the terminal |

### `run` Options

| Flag | Default | Description |
| :--- | :--- | :--- |
| `-u, --url <url>` | (required) | Target web application URL |
| `-n, --name <name>` | `CLI Autonomous Test` | Project display name |
| `-r, --repo <path>` | none | Local target source code directory (read-only) |
| `--prd <textOrFile>` | none | Inline PRD instructions or path to an instruction file |
| `--prd-file <file>` | none | Path to a `.md` or `.txt` PRD instruction file |
| `--provider <provider>` | `agy` | `agy`, `claude`, `gemini`, `codex`, `ollama`, `lmstudio`, or `custom-api` |
| `--model <model>` | `default` | Model name override |
| `--api-url <url>` | none | Base URL for `custom-api` or custom `ollama` endpoint |
| `--api-key <key>` | none | Bearer API key for `custom-api` |
| `--mode <mode>` | `managed-headless` | `managed-headless`, `managed-headed`, or `cdp-attach` |
| `--cdp-url <url>` | `http://127.0.0.1:9222` | Chrome DevTools Protocol URL for `cdp-attach` mode |
| `--login-url <url>` | none | Login page URL for automatic login before testing |
| `--username <username>` | none | Username or email for automatic login |
| `--password <password>` | none | Password for automatic login |
| `--steps <number>` | `4` | Maximum autonomous browser steps |

## Generated Artifacts

All runtime data stays local under `data/` (ignored by Git):

```text
data/
  web-tester.sqlite               # Projects, run history, findings, and metrics
  instructions/                   # Uploaded .md / .txt PRD files
  sessions/
    <projectId>-storage.json      # Saved cookies and localStorage from login sessions
  runs/
    <runId>/
      screenshots/                # Captured JPEG step screenshots
      specs/                      # Generated Playwright .spec.ts regression test
      reports/
        report.md                 # Markdown audit and remediation report
        report.html               # Standalone HTML report
        report.json               # Full structured run and findings payload
```

## HTTP and WebSocket API

When the local server runs (default `http://127.0.0.1:4500`, configurable via `PORT` environment variable):

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/providers` | Detect available AI CLI tools and local endpoints |
| `POST /api/providers/test-custom` | Test connectivity to a custom OpenAI-compatible API |
| `GET /api/projects` | List configured projects and saved login session status |
| `POST /api/projects`, `PUT /api/projects/:id` | Create or update a test project |
| `POST /api/prd/upload` | Upload a `.md`, `.markdown`, or `.txt` PRD file |
| `POST /api/projects/:id/record-login` | Launch a headed browser to record a manual login session |
| `DELETE /api/projects/:id/login-session` | Clear the saved session file for a project |
| `GET /api/runs`, `GET /api/runs/:id` | Fetch run list or full run details, findings, and generated `.spec.ts` |
| `POST /api/runs` | Start a new run (`waitForCompletion: true` for synchronous execution) |
| `POST /api/runs/:id/cancel` | Cancel an active run |
| `GET /api/runs/:id/export/:format` | Download `md`, `html`, or `json` report |
| `WS /ws` | Stream live events (`run:status`, `run:step`, `run:screenshot`, `run:telemetry`, `run:finding`, `run:plan`, `run:completed`, `run:error`) |

## Project Structure

```text
bin/
  web-tester.ts             # Commander CLI entry point
src/
  client/                   # React 19 + Tailwind CSS 4 web dashboard
    components/             # Live viewport, audit report, remediation, test plan views
  server/
    ai/                     # Adapters for agy, claude, gemini, codex, Ollama, LM Studio, custom OpenAI API
    auditors/               # Performance (CWV), UI/Accessibility, and Security Hygiene auditors
    browser/                # Playwright dual-mode controller, DOM snapshot, telemetry collector
    context/                # Read-only codebase scanner and Standardized PRD generator
    reporting/              # Remediation synthesizer and Markdown/HTML/JSON exporter
    runner/                 # Autonomous browser agent loop, orchestrator, and .spec.ts generator
    db.ts                   # Built-in node:sqlite storage layer
    index.ts                # Hono API routes and built-in /demo-target app
    ws-hub.ts               # WebSocket event broadcaster
  shared/
    types.ts                # Shared TypeScript interfaces
tests/                      # Vitest unit, API, and end-to-end dashboard tests
```

## Development Scripts

```bash
npm run dev        # Run backend (tsx watch) and Vite client concurrently
npm run build      # Build frontend to dist/client and typecheck
npm start          # Start production server on PORT (default 4500)
npm run cli -- --help
npm test           # Run Vitest test suite
npm run typecheck  # Run TypeScript type checking (tsc --noEmit)
```
