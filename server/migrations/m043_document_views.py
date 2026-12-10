"""Optional scoped document links and first interactive view timestamps."""
def upgrade(connection):
    connection.execute('''CREATE TABLE IF NOT EXISTS billing_document_views (
        document_id INTEGER PRIMARY KEY REFERENCES billing_documents(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE, campaign TEXT NOT NULL, expires REAL NOT NULL,
        first_view_at TEXT, revoked INTEGER NOT NULL DEFAULT 0)''')
