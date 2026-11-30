"""Add opt-in frozen conversions; existing AUD ledger values remain unchanged."""
def upgrade(c):
    if "fx_json" not in {row[1] for row in c.execute("PRAGMA table_info(expenses)")}:
        c.execute("ALTER TABLE expenses ADD COLUMN fx_json TEXT NOT NULL DEFAULT ''")
    c.execute('CREATE TABLE IF NOT EXISTS fx_cache(cache_key TEXT PRIMARY KEY, fetched_at INTEGER NOT NULL, data TEXT NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS fx_quotes(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, data TEXT NOT NULL)')
    c.execute('CREATE TABLE IF NOT EXISTS fx_history(id INTEGER PRIMARY KEY, expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, before_json TEXT NOT NULL, after_json TEXT NOT NULL, reason TEXT NOT NULL)')
    c.execute('CREATE INDEX IF NOT EXISTS fx_quotes_created_at ON fx_quotes(created_at)')
    c.execute('CREATE INDEX IF NOT EXISTS fx_history_expense ON fx_history(expense_id,id)')
