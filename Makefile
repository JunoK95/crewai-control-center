# CrewAI Platform — developer task runner
.DEFAULT_GOAL := help
SHELL := /bin/bash

# Load .env (for local non-Docker targets) if present.
ifneq (,$(wildcard .env))
  include .env
  export
endif

VENV       := backend/.venv
PYTHON     := $(VENV)/bin/python
UVICORN    := $(VENV)/bin/uvicorn
BACKEND_PORT ?= 8000
FRONTEND_PORT ?= 5173
OLLAMA_MODELS ?= llama3 mistral gemma

.PHONY: help setup dev backend frontend docker-dev docker-prod \
        pull-models db-reset logs stop clean

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: ## First-time local setup (venv, deps, .env, DB)
	@bash setup.sh

dev: free-ports ## Start backend + frontend locally with hot reload
	@echo "Starting backend (:$(BACKEND_PORT)) and frontend (:$(FRONTEND_PORT))…"
	@trap 'kill 0' EXIT; \
	  ( cd backend && ../$(UVICORN) main:app --reload --host 0.0.0.0 --port $(BACKEND_PORT) ) & \
	  ( cd frontend && npm run dev -- --host 0.0.0.0 --port $(FRONTEND_PORT) ) & \
	  wait

free-ports: ## Kill any stale process holding the dev ports
	@for p in $(BACKEND_PORT) $(FRONTEND_PORT); do \
	  PIDS=$$(lsof -ti TCP:$$p -sTCP:LISTEN 2>/dev/null); \
	  if [ -n "$$PIDS" ]; then echo "Freeing port $$p (killing $$PIDS)"; kill -9 $$PIDS 2>/dev/null || true; fi; \
	done

backend: ## Run only the backend (local)
	@cd backend && ../$(UVICORN) main:app --reload --host 0.0.0.0 --port $(BACKEND_PORT)

frontend: ## Run only the frontend (local)
	@cd frontend && npm run dev -- --host 0.0.0.0 --port $(FRONTEND_PORT)

docker-dev: ## Start the full dev stack in Docker
	@docker compose up --build

docker-prod: ## Start the production stack (detached)
	@docker compose -f docker-compose.prod.yml up -d --build

pull-models: ## Pull default Ollama models (llama3, mistral, gemma)
	@for m in $(OLLAMA_MODELS); do echo "Pulling $$m..."; ollama pull $$m; done

db-reset: ## Drop and re-initialise the SQLite database
	@rm -f data/crewai_platform.db
	@cd backend && DATABASE_URL="sqlite:///../data/crewai_platform.db" $(or $(PYTHON),python3) init_db.py
	@echo "Database reset."

logs: ## Tail Docker logs
	@docker compose logs -f

stop: ## Stop the Docker stack
	@docker compose down

clean: ## Remove venv, node_modules, caches, build output
	@rm -rf backend/.venv frontend/node_modules frontend/dist
	@find . -type d -name __pycache__ -prune -exec rm -rf {} + 2>/dev/null || true
	@echo "Cleaned."
