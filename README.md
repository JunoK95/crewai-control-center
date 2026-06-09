<div align="center">

# ⚙️ CrewAI Control Center

**Visually design, configure, and run multi-agent AI crews — with live execution streaming.**

A developer-friendly control center for [CrewAI](https://github.com/crewAIInc/crewAI): drag agents onto a canvas, give each its own model, wire up tasks, and watch them think in real time. Runs fully local with [Ollama](https://ollama.ai), or mix in OpenAI / Anthropic / Groq / OpenRouter per agent.

`FastAPI` · `CrewAI` · `LiteLLM` · `WebSockets` · `SQLite` &nbsp;|&nbsp; `React` · `TypeScript` · `Vite` · `React Flow` · `Tailwind` · `Zustand` · `Recharts`

</div>

---

## 🚀 Quick start

### Docker (recommended — 3 commands)

```bash
git clone <your-repo-url> crewai-platform
cd crewai-platform
cp .env.example .env && make docker-dev
```

Open **http://localhost:5173**. The app boots to a starter crew on the canvas.

> First run builds the images and pulls Ollama — give it a few minutes. To run crews with **local** models, pull one: `make pull-models` (or `ollama pull llama3`). Remote models (e.g. `gpt-4o`) just need the matching API key in `.env`.

### Local (no Docker)

```bash
git clone <your-repo-url> crewai-platform
cd crewai-platform
make setup     # checks Python 3.11+ / Node 18+, installs deps, inits DB, writes .env
make dev       # starts backend :8000 + frontend :5173 (auto-frees the ports first)
```

Install [Ollama](https://ollama.ai) separately for local models, then `ollama pull llama3`.

---

## ✨ What you can do

- **🎨 Visual crew builder** — drag-and-drop canvas (React Flow). Three node types:
  - 🤖 **Agent** — a *worker* (role, goal, backstory, **model**, tools)
  - 📋 **Task** — a *job* (instructions + expected output)
  - 📄 **Data** — *reference material* (paste text or upload a file)
- **🧠 Per-agent models** — each agent has its own model. Pick a local Ollama model from the auto-populated dropdown, or type any LiteLLM string (`gpt-4o`, `claude-sonnet-4-20250514`, `groq/llama3-70b`). Two agents in one crew can use two different models at once.
- **🔀 Real workflow graphs** — one agent can run **multiple tasks**; flows can **fork** (one task feeds several) and **join** (several feed one). Dependencies are wired automatically and each task gets its upstream outputs as context.
- **🔎 Web search, key-free** — agents with the `web_search` tool search the live web (DuckDuckGo out of the box; set `SERPER_API_KEY` for Google-grade results).
- **📄 Data & file upload** — feed agents reference text, or upload `.txt/.md/.csv/.json/.pdf` (parsed in-browser, so it travels inside the exported crew JSON).
- **🧩 Runtime inputs** — define `{placeholders}` filled in at run time (e.g. `{topic}`), no crew edits needed.
- **📡 Live execution** — color-coded stream of thoughts (blue), tool calls (amber), results (green), errors (red); active node highlights on the canvas; per-task progress.
- **💾 Saved crews + examples** — collapsible sidebar to save/load crews; built-in example templates to start from.
- **📊 Run history & analytics** — every run persisted; Recharts dashboard (duration, tokens, success rate); export any run as a markdown report.

### Try an example

Open the sidebar (left rail) → **Examples**:

| Template | Shows off |
| --- | --- |
| 🛠️ **Content Production Pipeline** | One agent running two tasks, **fork → parallel SEO + fact-check → join**, two web-search agents, a Brand Voice data node, and `{topic}`/`{audience}` inputs. |
| 🃏 **Trading Card Trends** | A dummy PDF inventory → an agent **looks up prices & units sold online** → filter ≥ `{min_units}` sold in `{days}` days → recommend prices → an **auditor independently web-verifies** the list. |
| 📘 **TypeScript Explainer** | The minimal researcher → writer pattern. |

Click one to load it, then **▶ Run Crew** (`⌘R`).

---

## 🧭 Core concepts

```
📄 Data ──▶ 🤖 Agent ──▶ 🤖 Agent           edges, color-coded:
              │            │                 • blue  = sequence (agent → agent)
           📋 Task      📋 Task              • amber = assignment / task flow
                                             • violet = data → agent/task
```

- **Agent = who** does the work · **Task = what** the work is · **Data = reference** it reads.
- Connect **agent → task** to assign it; **task → task** to chain/fork/join; **data → agent/task** to feed reference material; **agent → agent** for simple sequencing.

| Shortcut | Action | &nbsp; | Action |
| --- | --- | --- | --- |
| `⌘R` | Run crew | **+ Agent ▾** | Blank agent or a preset role |
| `⌘S` | Save crew | **+ Task / + Data** | Add a job / reference source |
| `Esc` | Deselect | **⚙ Inputs** | Edit runtime variables |

---

## 🌐 Deployment

### Production (nginx + reverse proxy)

```bash
cp .env.example .env      # fill in any remote provider keys you need
make docker-prod          # nginx serves the built app and proxies /api + /ws
```

- `frontend` (nginx) serves the static bundle on **:80 / :443** and reverse-proxies `/api/*` and `/ws/*` (WebSocket upgrade included), with gzip + long-cache for assets.
- Drop TLS certs into `./certs` (bind-mounted read-only) and extend `frontend/nginx.conf` for HTTPS.
- Multi-stage images keep prod small: `python:3.11-slim` backend, `node:18-alpine → nginx:alpine` frontend.

### Portability

- **SQLite** lives in the `./data` bind mount → survives rebuilds. Migrate machines by copying `data/crewai_platform.db`.
- **Ollama models** persist in a named volume across restarts.
- **Crews** export as self-contained JSON (toolbar **⬆ Export / ⬇ Import**) — including uploaded file text.
- **No secrets in images** — everything is read from `.env` at runtime.
- **GPU (Linux + NVIDIA Container Toolkit):** `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up`.

---

## 🔧 Make targets

| Target | Description |
| --- | --- |
| `make setup` | First-time local setup (venv, deps, DB, `.env`) |
| `make dev` | Backend + frontend with hot reload (frees ports first) |
| `make docker-dev` | Full dev stack in Docker |
| `make docker-prod` | Production stack (detached) |
| `make pull-models` | `ollama pull llama3 mistral gemma` |
| `make db-reset` | Drop & re-init the SQLite DB |
| `make free-ports` | Kill anything stuck on 8000 / 5173 |
| `make logs` / `make stop` / `make clean` | Tail logs / stop stack / remove venv·node_modules·caches |

---

## ⚙️ Configuration

All config lives in `.env` (copied from `.env.example`). Nothing is hardcoded.

| Variable | Default | Notes |
| --- | --- | --- |
| `BACKEND_PORT` / `FRONTEND_PORT` | `8000` / `5173` | |
| `ALLOWED_ORIGINS` | `http://localhost:5173` | CORS allow-list (comma-separated) |
| `DATABASE_URL` | `sqlite:////data/...` | Docker path; `setup.sh` rewrites for local |
| `OLLAMA_BASE_URL` | `http://ollama:11434` | `http://localhost:11434` for non-Docker |
| `OPENAI_/ANTHROPIC_/GROQ_/OPENROUTER_API_KEY` | _(empty)_ | Only for the remote models you use |
| `SERPER_API_KEY` | _(empty)_ | Optional — upgrades `web_search` from DuckDuckGo to Google |
| `MAX_CONCURRENT_RUNS` | `3` | Concurrency cap on simultaneous runs |

> **Secrets never touch the database or the browser.** Keys are read server-side from `.env` only.

---

## 📡 API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | `{status, db, ollama}` |
| `POST`/`GET` | `/api/crews` | Save / list crews |
| `GET`/`DELETE` | `/api/crews/{id}` | Load / delete a crew |
| `POST`/`GET` | `/api/runs` | Start a run / run history |
| `GET` | `/api/runs/{id}` | Run detail + full event log |
| `GET` | `/api/models/ollama` | List local Ollama models |
| `POST` | `/api/models/test` | Test a provider connection |
| `WS` | `/ws/runs/{run_id}` | Stream agent events live |

**Event schema:** `{ type, agent_id, content, timestamp, metadata }` where `type` ∈ `thought · tool_call · tool_result · delegation · task_start · task_complete · run_complete · error`.

---

## 🗂️ Project structure

```
backend/        FastAPI app · CrewAI runner · LiteLLM router · Ollama client · web_search tool · SQLAlchemy
frontend/       React + Vite app (canvas, inspector, execution panel, sidebar, history, settings) + nginx.conf
docker-compose.yml · .prod.yml · .gpu.yml      Makefile      setup.sh      .env.example
```

---

## 🩺 Troubleshooting

- **Ollama “unreachable” / no local models** — start Ollama (it's a compose service in Docker; `ollama serve` locally), set `OLLAMA_BASE_URL` correctly, then **⟳ scan** in a model dropdown. Remote providers work without Ollama.
- **`Address already in use`** — a previous `make dev` left a server running. `make free-ports` (or just re-run `make dev`, which clears them first).
- **Run does nothing** — check the backend is up (`curl localhost:8000/health`) and your agent's model is reachable (Settings → Test).
- **WebSocket disconnects behind nginx** — confirmed by default in `frontend/nginx.conf` (Upgrade headers + long timeouts).
- **`pydantic-core` won't build locally** — use Python 3.11–3.13 (prebuilt wheels); `setup.sh` auto-selects a compatible interpreter.
- **Small models mis-use tools / mis-filter** — expected for local models; assign a stronger model (e.g. `gpt-4o`) to the agents that need precision — each agent picks its own.

---

## ✅ New-machine checklist (< 10 min)

1. `git clone <repo> && cd crewai-platform`
2. `cp .env.example .env`
3. `make docker-dev`  *(or `make setup && make dev`)*
4. Open http://localhost:5173 → load an example from the sidebar → **▶ Run Crew**
5. Optional: `make pull-models` for local Ollama models

---

<div align="center">
Built with CrewAI · LiteLLM · FastAPI · React Flow
</div>
