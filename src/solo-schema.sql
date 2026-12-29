CREATE TABLE IF NOT EXISTS solo_bests (
  version INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('trail', 'rush')),
  player_key TEXT NOT NULL,
  nickname TEXT NOT NULL,
  value INTEGER NOT NULL,
  points INTEGER NOT NULL,
  clears INTEGER NOT NULL,
  chain INTEGER NOT NULL,
  achieved_at INTEGER NOT NULL,
  stages TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (version, mode, player_key)
);
CREATE INDEX IF NOT EXISTS solo_by_rank ON solo_bests
  (version, mode, value DESC, points DESC, achieved_at ASC);
