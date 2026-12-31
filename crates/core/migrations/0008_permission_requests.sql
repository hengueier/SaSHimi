CREATE TABLE IF NOT EXISTS permission_requests (
    host_id TEXT NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    permission TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (host_id, username)
);

CREATE TABLE IF NOT EXISTS temporary_grants (
    host_id TEXT NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
    username TEXT NOT NULL,
    permission TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (host_id, username, permission)
);
