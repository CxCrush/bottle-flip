// Keep old public URLs read-only. A new installation never creates room
// tables or imports the retired simulation.
export async function archivedScores(db) {
  const tables=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('race_bests','race_scores')").all();
  const exists=name=>tables.results.some(t=>t.name===name);
  const data={ok:true,board:[],legacy:[],me:null,legacyMe:null};
  if(exists('race_scores'))data.board=(await db.prepare(
    `SELECT nickname AS name,score,raw_ms AS raw,stars,fails,pads,chain,locks,flips,bonus,kind,0 AS mine,
      ROW_NUMBER() OVER (ORDER BY score DESC,raw_ms,achieved_at,player_key) AS place
      FROM race_scores WHERE course=2 ORDER BY place LIMIT 30`
  ).all()).results;
  if(exists('race_bests'))data.legacy=(await db.prepare(
    `SELECT nickname AS name,time_ms AS time,raw_ms AS raw,stars,fails,kind,0 AS mine,
      ROW_NUMBER() OVER (ORDER BY time_ms,stars DESC,fails,achieved_at,player_key) AS place
      FROM race_bests WHERE course=1 ORDER BY place LIMIT 30`
  ).all()).results;
  return data;
}
