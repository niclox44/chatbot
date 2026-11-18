CREATE TABLE sales_leads (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  answers TEXT,
  attribution TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'contact' CHECK(status IN ('contact', 'qualified', 'booked', 'completed', 'invited')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX sales_leads_created_idx ON sales_leads(created_at DESC);
CREATE TABLE invitations (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  lead_id TEXT REFERENCES sales_leads(id),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  platform_role TEXT NOT NULL DEFAULT 'client' CHECK(platform_role IN ('client', 'admin')),
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TABLE public_rate_limits (key TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX public_rate_expiry_idx ON public_rate_limits(expires_at);
