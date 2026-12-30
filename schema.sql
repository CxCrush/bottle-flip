CREATE TABLE IF NOT EXISTS leaderboard (
  player_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_run_flips REAL NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  best_single_flips REAL NOT NULL DEFAULT 0,
  best_single_score INTEGER NOT NULL DEFAULT 0,
  best_single_note TEXT NOT NULL DEFAULT '',
  play_count INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  last_ip TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  isp TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  last_seen_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_best_score ON leaderboard(best_score DESC, best_run_flips DESC);
CREATE INDEX IF NOT EXISTS idx_best_flips ON leaderboard(best_single_flips DESC, best_single_score DESC);
CREATE INDEX IF NOT EXISTS idx_best_streak ON leaderboard(best_streak DESC, best_score DESC, player_id ASC);

-- Badges are independent of score order. Classic scores before the
-- campaign have no row in this table and keep their existing rank.
CREATE TABLE IF NOT EXISTS classic_progress (
  player_id TEXT PRIMARY KEY REFERENCES leaderboard(player_id) ON DELETE CASCADE,
  cleared INTEGER NOT NULL CHECK (cleared > 0)
);

-- Twenty-stage runs use their own numbering. A legacy positive clear
-- is displayed one place later, without changing the original rows.
CREATE TABLE IF NOT EXISTS classic_progress_v2 (
  player_id TEXT PRIMARY KEY REFERENCES leaderboard(player_id) ON DELETE CASCADE,
  cleared INTEGER NOT NULL CHECK (cleared > 0)
);

-- Keep the highest scoring throw independent from the throw with the most flips.
-- Only that latter throw's points survived in older databases.
CREATE TABLE IF NOT EXISTS best_throws (
  player_id TEXT PRIMARY KEY REFERENCES leaderboard(player_id) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score > 0),
  flips REAL NOT NULL CHECK (flips > 0),
  note TEXT NOT NULL DEFAULT '',
  achieved_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_best_throws ON best_throws(score DESC, flips DESC, achieved_at ASC, player_id ASC);

INSERT OR IGNORE INTO best_throws (player_id, score, flips, note, achieved_at)
SELECT player_id, best_single_score, best_single_flips, best_single_note, updated_at
FROM leaderboard
WHERE best_single_score > 0 AND best_single_flips > 0;

CREATE TABLE IF NOT EXISTS visit_logs (
  ip TEXT PRIMARY KEY,
  country TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  isp TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  last_player_id TEXT NOT NULL DEFAULT '',
  last_nickname TEXT NOT NULL DEFAULT '',
  visit_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_visit_last_seen ON visit_logs(last_seen_at DESC);
