-- A shared conversation: `shared` is its last answer and `earlier` the ones before it, a JSON array of
-- the same shape, oldest first (null for an answer on its own). Only what its author made public and
-- the site's owner approved is ever listed; what was shared before stays as it was, by its link.
ALTER TABLE shares ADD COLUMN earlier TEXT;
ALTER TABLE shares ADD COLUMN visibility TEXT NOT NULL DEFAULT 'link'
  CHECK (visibility IN ('link', 'public'));
ALTER TABLE shares ADD COLUMN review TEXT NOT NULL DEFAULT 'pending'
  CHECK (review IN ('pending', 'approved', 'rejected'));
