-- One row per "right/wrong" a visitor gave an answer: what the page showed, not the SQL (which never
-- leaves the API). No IP, user agent or any other client data. JSON columns hold what the API
-- returned, as the site sent it.
CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('right', 'wrong')),
  comment TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  items TEXT NOT NULL,
  assumptions TEXT NOT NULL,
  notes TEXT NOT NULL,
  data TEXT
) STRICT;

CREATE INDEX feedback_created_at ON feedback (created_at);

-- Rows received per UTC day (accepted or not), for the daily cap.
CREATE TABLE feedback_days (
  day TEXT PRIMARY KEY,
  received INTEGER NOT NULL
) STRICT;
