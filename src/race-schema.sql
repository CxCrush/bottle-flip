CREATE TABLE IF NOT EXISTS race_rooms (
  code TEXT PRIMARY KEY,
  course INTEGER NOT NULL,
  kind TEXT NOT NULL,
  expires INTEGER NOT NULL,
  start_at INTEGER NOT NULL DEFAULT 0,
  a_key TEXT NOT NULL,
  a_token TEXT NOT NULL,
  a_name TEXT NOT NULL,
  a_seen INTEGER NOT NULL,
  a_inputs TEXT NOT NULL DEFAULT '[]',
  a_state TEXT NOT NULL DEFAULT '',
  b_key TEXT,
  b_token TEXT,
  b_name TEXT,
  b_seen INTEGER NOT NULL DEFAULT 0,
  b_inputs TEXT NOT NULL DEFAULT '[]',
  b_state TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_race_queue ON race_rooms(kind, course, b_key, a_seen);
CREATE INDEX IF NOT EXISTS idx_race_expiry ON race_rooms(expires);
CREATE TABLE IF NOT EXISTS race_bests (
  course INTEGER NOT NULL,
  player_key TEXT NOT NULL,
  nickname TEXT NOT NULL,
  time_ms INTEGER NOT NULL,
  raw_ms INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  fails INTEGER NOT NULL,
  kind TEXT NOT NULL,
  achieved_at INTEGER NOT NULL,
  PRIMARY KEY(course, player_key)
);
CREATE INDEX IF NOT EXISTS idx_race_order ON race_bests(course, time_ms, stars DESC, fails, achieved_at, player_key);
CREATE TABLE IF NOT EXISTS race_scores (
  course INTEGER NOT NULL,
  player_key TEXT NOT NULL,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  raw_ms INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  fails INTEGER NOT NULL,
  pads INTEGER NOT NULL,
  chain INTEGER NOT NULL,
  locks INTEGER NOT NULL,
  flips INTEGER NOT NULL,
  bonus INTEGER NOT NULL,
  kind TEXT NOT NULL,
  achieved_at INTEGER NOT NULL,
  PRIMARY KEY(course, player_key)
);
CREATE INDEX IF NOT EXISTS idx_race_score ON race_scores(course, score DESC, raw_ms, achieved_at, player_key);
