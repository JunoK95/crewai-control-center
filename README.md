# ⚙️ CrewAI Control Center

A full-stack platform to **visually design, configure, and run multi-agent AI crews** with real-time execution streaming. Each agent can use a different local (Ollama) or remote (OpenAI / Anthropic / Groq / OpenRouter) model. Built to be trivially easy to stand up on any machine.

- **Backend:** Python · FastAPI (async) · CrewAI · LiteLLM · WebSockets · SQLite (SQLAlchemy)
- **Frontend:** React · TypeScript · Vite · React Flow · Tailwind · Zustand · Recharts

---

## Quick start (Docker — recommended)

```bash
git clone <your-repo-url> crewai-platform
cd crewai-platform
cp .env.example .env
make docker-dev
```

Then open **http://localhost:5173**. The app boots to a default starter crew (a researcher + a writer) on the canvas.

> First run builds three images and pulls the Ollama base image — give it a few minutes. To actually run a crew with local models, pull a model: `make pull-models` (or `ollama pull llama3` inside the `ollama` container).

### NVIDIA GPU acceleration (optional)

The base compose file is CPU-portable so it runs unchanged on macOS / Windows / Linux. On a Linux host with the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), add the GPU override:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build
```

---

## Quick start (local, no Docker)

```bash
git clone <your-repo-url> crewai-platform
cd crewai-platform
make setup     # checks Python 3.11+/Node 18+, creates venv, installs deps, inits DB, writes .env
make dev       # starts backend (:8000) + frontend (:5173) with hot reload
```

Open **http://localhost:5173**.

Install [Ollama](https://ollama.ai) separately for local models, then `ollama pull llama3`. `make setup` rewrites the `.env` defaults (`DATABASE_URL`, `OLLAMA_BASE_URL`) for the non-Docker path automatically.

---

## Prerequisites

| Tool             | Version | Needed for                        | Notes |
| ---------------- | ------- | --------------------------------- | ----- |
| Docker           | 20.10+  | Docker path                       | Includes Compose v2 (`docker compose`) |
| Docker Compose   | v2      | Docker path                       | Bundled with modern Docker Desktop |
| Python           | 3.11+   | Local (non-Docker) backend        | 3.11 recommended (matches the image) |
| Node.js          | 18+     | Local (non-Docker) frontend       | |
| Ollama           | latest  | Local LLM models                  | Optional — remote providers work without it |
| NVIDIA drivers + Container Toolkit | — | GPU-accelerated Ollama | Optional, Linux only |

---

## Makefile targets

| Target            | Description                                            |
| ----------------- | ------------------------------------------------------ |
| `make setup`      | First-time local setup (runs `setup.sh`)               |
| `make dev`        | Start backend + frontend locally with hot reload       |
| `make docker-dev` | Bring up the full dev stack in Docker                  |
| `make docker-prod`| Start the production stack (nginx + backend + Ollama)  |
| `make pull-models`| `ollama pull llama3 && mistral && gemma`               |
| `make db-reset`   | Drop and re-initialise the SQLite DB                   |
| `make logs`       | Tail Docker logs                                       |
| `make stop`       | Stop the Docker stack                                  |
| `make clean`      | Remove `.venv`, `node_modules`, `__pycache__`, `dist`  |

---

## How it works

```
┌──────────────┐    REST /api/*      ┌───────────────┐     ┌──────────┐
│  React + RF  │ ──────────────────► │   FastAPI     │ ──► │  SQLite  │
│   canvas     │ ◄══ WS /ws/runs/id ═│  crew_runner  │     └──────────┘
└──────────────┘   live agent events │   (CrewAI)    │ ──► Ollama / LiteLLM
                                      └───────────────┘      (per-agent model)
```

1. You design a crew on the **React Flow canvas** — each node is an agent (role, goal, backstory, model) or a task. Edges define dependencies.
2. **Run Crew** (`⌘R`) POSTs the graph to `/api/runs`, which returns a `run_id` and kicks off a CrewAI run in a worker thread.
3. The frontend opens a WebSocket to `/ws/runs/{run_id}` and streams **thoughts (blue), tool calls (amber), results (green), errors (red)** live, highlighting the active node on the canvas.
4. On completion the run (duration, token usage, final output, full event log) is persisted to SQLite and shown in **Run History & Analytics** (Recharts).

### WebSocket event schema

```jsonc
{
  "type": "thought" | "tool_call" | "tool_result" | "delegation" |
          "task_start" | "task_complete" | "run_complete" | "error",
  "agent_id": "string",
  "content": "string",
  "timestamp": "ISO8601",
  "metadata": {}
}
```

---

## API endpoints

| Method | Path                     | Purpose                          |
| ------ | ------------------------ | -------------------------------- |
| POST   | `/api/crews`             | Save / update a crew config      |
| GET    | `/api/crews`             | List saved crews                 |
| GET    | `/api/crews/{id}`        | Load a crew                      |
| DELETE | `/api/crews/{id}`        | Delete a crew                    |
| POST   | `/api/runs`              | Start a run (returns `run_id`)   |
| GET    | `/api/runs`              | Run history                      |
| GET    | `/api/runs/{id}`         | Run detail + full event log      |
| GET    | `/api/models/ollama`     | List local Ollama models         |
| POST   | `/api/models/test`       | Test a provider connection       |
| WS     | `/ws/runs/{run_id}`      | Stream agent events in real-time |
| GET    | `/health`                | `{status, db, ollama}` health    |

---

## Environment variables

All configuration lives in `.env` (copied from `.env.example`). Nothing is hardcoded in source.

| Variable             | Default                              | Notes |
| -------------------- | ------------------------------------ | ----- |
| `BACKEND_PORT`       | `8000`                               | |
| `FRONTEND_PORT`      | `5173`                               | |
| `ALLOWED_ORIGINS`    | `http://localhost:5173`              | CORS allow-list (comma-separated) |
| `DATABASE_URL`       | `sqlite:////data/crewai_platform.db` | Docker path; `setup.sh` rewrites to `./data/...` locally |
| `OLLAMA_BASE_URL`    | `http://ollama:11434`                | Use `http://localhost:11434` for non-Docker |
| `OPENAI_API_KEY`     | _(empty)_                            | Optional |
| `ANTHROPIC_API_KEY`  | _(empty)_                            | Optional |
| `GROQ_API_KEY`       | _(empty)_                            | Optional |
| `OPENROUTER_API_KEY` | _(empty)_                            | Optional |
| `LOG_LEVEL`          | `INFO`                               | |
| `MAX_CONCURRENT_RUNS`| `3`                                  | Concurrency cap on simultaneous crew runs |

> **Secrets never touch the database or the browser.** API keys are read server-side from `.env` only. The Settings page tests connectivity; it does not store keys.

---

## Per-agent model selection

Each agent node has its own model. In the inspector you can either:

- Pick a **local model** from the Ollama dropdown (auto-populated from `/api/tags`), or
- Type **any LiteLLM-compatible string**: `gpt-4o`, `claude-sonnet-4-20250514`, `groq/llama3-70b`, `openrouter/...`.

Bare tags (`llama3`, `mistral:7b`) are routed to Ollama automatically. Two agents in the same crew can use two different models simultaneously.

---

## Production deployment

```bash
cp .env.example .env   # fill in any remote provider keys you need
make docker-prod
```

- `frontend` (nginx) serves the built React bundle on **:80 / :443** and reverse-proxies `/api/*` and `/ws/*` (with WebSocket upgrade headers) to the backend.
- Static assets are cached with a long TTL; gzip is enabled.
- Drop TLS certs into `./certs` (bind-mounted read-only) and extend `nginx.conf` for HTTPS.
- Images use multi-stage builds: `python:3.11-slim` backend, `node:18-alpine → nginx:alpine` frontend.

---

## Multi-machine portability

**Migrate the database to a new machine** — the SQLite file lives in the `./data` bind mount:

```bash
# on the old machine
cp data/crewai_platform.db /backup/
# on the new machine, after cloning + cp .env.example .env
cp /backup/crewai_platform.db data/
make docker-dev
```

**Share crews across machines** — crews export as self-contained JSON (no DB dependency):

- In the builder toolbar, click **⬆ Export** to download `<crew>.json`.
- On another machine, click **⬇ Import** and select the file.

**Ollama models persist** across container restarts via the named `ollama_models` volume.

---

## Adding a new LLM provider

1. Add the key to `.env.example` / `.env` (e.g. `TOGETHER_API_KEY=`).
2. In `backend/config.py`, add the field to `Settings` and to the `provider_keys` map.
3. In `backend/litellm_router.py`, add the key's env var to `_KEY_ENV`, a prefix to `_PROVIDER_PREFIXES`, and (optionally) a health-check endpoint in `test_provider`.
4. In `frontend/src/components/SettingsPage.tsx`, add it to the `PROVIDERS` list.

LiteLLM handles the actual request routing, so no per-provider client code is needed.

---

## Keyboard shortcuts

| Shortcut | Action          |
| -------- | --------------- |
| `⌘R`     | Run crew        |
| `⌘S`     | Save crew       |
| `Esc`    | Deselect node   |

Right-click any node for duplicate / edit / delete.

---

## Troubleshooting

**Ollama "unreachable" / no local models**
The connection dot stays grey if Ollama isn't running. Start it (`ollama serve` locally, or it runs as a compose service in Docker) and click **⟳ scan ollama**. For non-Docker, ensure `OLLAMA_BASE_URL=http://localhost:11434` in `.env`. Remote providers work without Ollama.

**WebSocket disconnects**
Behind nginx, confirm the `/ws/` block in `frontend/nginx.conf` has the `Upgrade`/`Connection` headers (it does by default) and long `proxy_read_timeout`. The frontend auto-derives `ws://` vs `wss://` from the page protocol.

**GPU not detected**
The base stack is CPU-only. Use the GPU override (`-f docker-compose.gpu.yml`) and verify the host with `docker run --rm --gpus all ubuntu nvidia-smi`. macOS/Windows do not support NVIDIA passthrough — Ollama runs on CPU there.

**`pydantic-core` fails to build locally**
Use Python 3.11–3.13 (the pinned deps ship prebuilt wheels for those). Very new interpreters may lack wheels and try to compile from source.

**Port already in use**
Change `BACKEND_PORT` / `FRONTEND_PORT` in `.env`.

---

## Project structure

```
backend/        FastAPI app, CrewAI runner, LiteLLM router, Ollama client, SQLAlchemy models
frontend/       React + Vite app (canvas, execution panel, run history, settings) + nginx.conf
docker-compose.yml / .prod.yml / .gpu.yml
Makefile        task runner
setup.sh        one-command non-Docker setup
.env.example    all configuration
```

---

## New-machine checklist (target: < 10 minutes)

1. `git clone <repo> && cd crewai-platform`
2. `cp .env.example .env`
3. `make docker-dev` (Docker) **or** `make setup && make dev` (local)
4. Open http://localhost:5173
5. Optional: `make pull-models` for local Ollama models
```
