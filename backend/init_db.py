"""Standalone DB initialiser used by setup.sh / `make db-reset`."""
from database import init_db

if __name__ == "__main__":
    init_db()
    print("SQLite database initialised.")
