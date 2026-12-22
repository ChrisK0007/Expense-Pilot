"""Owner-private drive backups. Only confirmed trips enter vehicle_journeys."""


def upgrade(connection):
    connection.execute("""CREATE TABLE IF NOT EXISTS journey_drafts (
        client_ref TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        vehicle_id INTEGER REFERENCES vehicles(id),
        version TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('draft','reviewed','discarded')),
        details TEXT,
        route_json TEXT,
        CHECK ((state='draft' AND vehicle_id IS NOT NULL AND details IS NOT NULL AND route_json IS NOT NULL)
            OR (state<>'draft' AND vehicle_id IS NULL AND details IS NULL AND route_json IS NULL))
    )""")
    connection.execute("""CREATE INDEX IF NOT EXISTS journey_draft_owner
                          ON journey_drafts(user_id, state)""")
