#!/usr/bin/env bash
# One-command local (non-Docker) setup.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

bold() { printf "\033[1m%s\033[0m\n" "$1"; }
ok() { printf "\033[32m✓\033[0m %s\n" "$1"; }
err() { printf "\033[31m✗ %s\033[0m\n" "$1" >&2; }

bold "CrewAI Platform — local setup"

# 1. Prerequisite checks ----------------------------------------------------
# Pick a CrewAI-compatible interpreter: 3.11–3.13. Some deps (pydantic-core,
# tiktoken, …) don't yet ship 3.14 wheels and would fail to build from source,
# so we deliberately skip 3.14+ even if it's the default python3.
PYBIN=""
for cand in python3.11 python3.12 python3.13 python3; do
  if command -v "$cand" >/dev/null 2>&1 && \
     "$cand" -c 'import sys; sys.exit(0 if (3,11) <= sys.version_info < (3,14) else 1)' 2>/dev/null; then
    PYBIN="$cand"; break
  fi
done
if [ -z "$PYBIN" ]; then
  err "Need Python 3.11–3.13 (some deps lack 3.14 wheels)."
  err "Install one, e.g.  brew install python@3.11"
  exit 1
fi
PYV=$("$PYBIN" -c 'import sys; print("%d.%d" % sys.version_info[:2])')
ok "Python $PYV ($PYBIN)"

if ! command -v node >/dev/null 2>&1; then
  err "Node.js not found. Install Node 18+ from https://nodejs.org"; exit 1
fi
NODEV=$(node -v | sed 's/v//')
NODE_MAJOR=${NODEV%%.*}
if [ "$NODE_MAJOR" -lt 18 ]; then
  err "Node 18+ required (found $NODEV)."; exit 1
fi
ok "Node $NODEV"

# 2. Python venv ------------------------------------------------------------
bold "Creating Python virtualenv (backend/.venv)..."
"$PYBIN" -m venv backend/.venv
# shellcheck disable=SC1091
source backend/.venv/bin/activate
pip install --quiet --upgrade pip
bold "Installing backend dependencies (this can take a few minutes)…"
pip install --quiet -r backend/requirements.txt
ok "Backend dependencies installed"

# 3. Frontend deps ----------------------------------------------------------
bold "Installing frontend dependencies…"
( cd frontend && npm install --silent )
ok "Frontend dependencies installed"

# 4. .env -------------------------------------------------------------------
if [ ! -f .env ]; then
  cp .env.example .env
  # Rewrite Docker-specific defaults for the local (non-Docker) path.
  # uvicorn runs from backend/, so ../data points at the repo-root data dir
  # (consistent with `make db-reset` and the DB init step below).
  if [[ "$OSTYPE" == "darwin"* ]]; then
    sed -i '' 's|sqlite:////data/crewai_platform.db|sqlite:///../data/crewai_platform.db|' .env
    sed -i '' 's|http://ollama:11434|http://localhost:11434|' .env
  else
    sed -i 's|sqlite:////data/crewai_platform.db|sqlite:///../data/crewai_platform.db|' .env
    sed -i 's|http://ollama:11434|http://localhost:11434|' .env
  fi
  ok "Created .env (local defaults)"
else
  ok ".env already exists (left untouched)"
fi

# 5. Initialise the database ------------------------------------------------
mkdir -p data
( cd backend && DATABASE_URL="sqlite:///../data/crewai_platform.db" python init_db.py )
ok "SQLite database initialised"

# 6. Next steps -------------------------------------------------------------
echo ""
bold "Setup complete 🎉"
echo "  • Run 'make dev' to start both servers"
echo "  • Open http://localhost:5173 in your browser"
echo "  • Optional: install Ollama from https://ollama.ai then run 'ollama pull llama3'"
