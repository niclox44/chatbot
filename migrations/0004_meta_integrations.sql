CREATE TABLE meta_integrations (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('instagram', 'whatsapp')),
  external_id TEXT NOT NULL,
  label TEXT NOT NULL,
  credentials TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  verified_at TEXT,
  received_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(client_id, channel),
  UNIQUE(channel, external_id)
);
