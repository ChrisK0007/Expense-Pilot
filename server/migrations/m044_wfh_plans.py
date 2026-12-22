"""Keep one-off WFH plans separate from recorded work and tax evidence."""


def upgrade(connection):
    connection.execute("""CREATE TABLE IF NOT EXISTS home_office_plans (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        client_ref TEXT NOT NULL,
        date TEXT NOT NULL,
        data TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        closed INTEGER NOT NULL DEFAULT 0,
        UNIQUE(user_id, client_ref)
    )""")
    connection.execute("CREATE INDEX IF NOT EXISTS home_office_plans_dates ON home_office_plans(user_id, closed, date)")
