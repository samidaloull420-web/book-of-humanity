CREATE TABLE IF NOT EXISTS gifts (
 id TEXT PRIMARY KEY, manage_hash TEXT NOT NULL UNIQUE, ciphertext TEXT NOT NULL,
 release_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gifts_expiry ON gifts(expires_at);
