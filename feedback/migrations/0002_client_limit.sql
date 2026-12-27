-- How many rows each client stored today, for the cap per client. The client is a keyed hash that
-- changes every day, never the address, and the rows of past days are deleted.
CREATE TABLE feedback_clients (
  day TEXT NOT NULL,
  client TEXT NOT NULL,
  received INTEGER NOT NULL,
  PRIMARY KEY (day, client)
) STRICT;
