-- One row per answer someone shared: the question and the answer as the API signed them, read by who
-- opens the link. Sharing the same answer again gives the same row. Nothing about who shared it.
CREATE TABLE shares (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  shared TEXT NOT NULL
) STRICT;

-- For the cap per day.
CREATE INDEX shares_created_at ON shares (created_at);
