import createRaceCore from "./race-core.js";
import schema from "./race-schema.sql" with { type: "text" };

const core = createRaceCore();
const course = core.VERSION;
const ROOM_WAIT = 10*60_000, RACE_TTL = 180_000, COUNTDOWN = 4300;
let initialized = false;

async function ensureRaces(db) {
  if (initialized) return;
  const ready = await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('race_rooms','race_bests','race_scores')").first();
  if (ready?.n !== 3) {
    await db.batch(schema.split(';').map(q=>q.trim()).filter(Boolean).map(q=>db.prepare(q)));
  }
  initialized = true;
}

function reply(data, status=200) {
  return Response.json({ok:status===200, ...data, serverTime:Date.now()}, {
    status, headers:{'Cache-Control':'no-store'}
  });
}
const fail = (error, status=400) => reply({error}, status);
const validKey = key => typeof key==='string' && /^[a-f0-9]{32}$/.test(key);
const validCode = code => typeof code==='string' && /^[1-9][0-9]{5}$/.test(code);

// Window ranking gives a player outside the first page their true place.
// Only display data leaves the worker. Room tokens and player keys stay private.
async function leaderboard(db,key) {
  // Historical solo runs only recorded adjusted time. Keep that ranking intact;
  // star and time totals cannot reveal landing accuracy or brake technique.
  const [scores,history]=await db.batch([
    db.prepare(
      `WITH ranked AS (
         SELECT nickname AS name, score, raw_ms AS raw, stars, fails, pads, chain, locks, flips, bonus, kind,
           (player_key=?1) AS mine,
           ROW_NUMBER() OVER (ORDER BY score DESC, raw_ms, achieved_at, player_key) AS place
         FROM race_scores WHERE course=?2
       ) SELECT * FROM ranked WHERE place<=30 OR mine=1 ORDER BY place`
    ).bind(key,course),
    db.prepare(
      `WITH ranked AS (
         SELECT nickname AS name, time_ms AS time, raw_ms AS raw, stars, fails, kind,
           (player_key=?1) AS mine,
           ROW_NUMBER() OVER (ORDER BY time_ms, stars DESC, fails, achieved_at, player_key) AS place
         FROM race_bests WHERE course=1
       ) SELECT * FROM ranked WHERE place<=30 OR mine=1 ORDER BY place`
    ).bind(key)
  ]);
  return {board:scores.results.filter(r=>r.place<=30),me:scores.results.find(r=>r.mine)||null,
    legacy:history.results.filter(r=>r.place<=30),legacyMe:history.results.find(r=>r.mine)||null};
}

function bestWrite(db,key,name,kind,record,now) {
  return db.prepare(
    `INSERT INTO race_scores(course,player_key,nickname,score,raw_ms,stars,fails,pads,chain,locks,flips,bonus,kind,achieved_at)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)
     ON CONFLICT(course,player_key) DO UPDATE SET
       nickname=excluded.nickname,score=excluded.score,raw_ms=excluded.raw_ms,stars=excluded.stars,
       fails=excluded.fails,pads=excluded.pads,chain=excluded.chain,locks=excluded.locks,
       flips=excluded.flips,bonus=excluded.bonus,kind=excluded.kind,achieved_at=excluded.achieved_at
     WHERE excluded.score > race_scores.score
        OR (excluded.score = race_scores.score AND excluded.raw_ms < race_scores.raw_ms)
     RETURNING score`
  ).bind(course,key,name,record.score,record.raw,record.stars,record.fails,record.pads,
    record.chain,record.locks,record.flips,record.bonus,kind,now);
}

function view(row, side, token=null) {
  const other = side==='a'?'b':'a';
  return {
    code:row.code, start:row.start_at, expires:row.expires, kind:row.kind,
    ...(token ? {token} : {}), state:row[side+'_state'],
    rival:row[other+'_key'] ? { name:row[other+'_name'], inputs:JSON.parse(row[other+'_inputs']),
      seen:row[other+'_seen'], state:row[other+'_state'] } : null
  };
}

async function openRoom(db, key, name, action, code) {
  const now = Date.now(), token = crypto.randomUUID();
  const quick = action==='quick', joining = action==='join';
  if (joining && !validCode(code)) return fail('请输入 6 位房间号');
  // D1 executes this batch as one transaction. Two simultaneous quick matches
  // can pair with each other, but cannot both take the same vacant seat.
  const queries = [
    db.prepare("DELETE FROM race_rooms WHERE expires < ?1").bind(now)
  ];
  if (joining || quick) {
    const select = quick
      ? `(SELECT code FROM race_rooms WHERE kind='quick' AND course=?1 AND b_key IS NULL
           AND a_state='' AND a_key<>?2 AND a_seen>=?8 AND expires>?5 ORDER BY a_seen LIMIT 1)`
      : '?8';
    queries.push(db.prepare(
      `UPDATE race_rooms SET b_key=?2, b_token=?3, b_name=?4, b_seen=?5,
         start_at=CASE WHEN a_seen>=?6 THEN ?7 ELSE 0 END, expires=?9
       WHERE course=?1 AND code=${select} AND b_key IS NULL AND a_key<>?2 AND a_state='' AND expires>?5
       RETURNING *`
    ).bind(course,key,token,name,now,now-4400,now+COUNTDOWN,quick?now-4400:code,now+RACE_TTL));
  }
  if (!joining) {
    const id = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
    queries.push(db.prepare(
      `INSERT OR IGNORE INTO race_rooms(code,course,kind,expires,a_key,a_token,a_name,a_seen)
       SELECT ?1,?2,?3,?4,?5,?6,?7,?8
       ${quick ? 'WHERE NOT EXISTS (SELECT 1 FROM race_rooms WHERE b_key=?5 AND b_token=?6)' : ''}
       RETURNING *`
    ).bind(id,course,quick?'quick':'room',now+ROOM_WAIT,key,token,name,now));
  }
  const entries = await db.batch(queries);
  const seat = entries.slice(1).find(r=>r.results.length)?.results[0];
  if (!seat) return fail(joining ? '房间不存在、已满或是你自己的房间' : '房间繁忙，请再试一次',409);
  return reply(view(seat, seat.a_token===token?'a':'b',token));
}

async function syncRoom(db, body) {
  const {code,token,action} = body;
  if (!validCode(code) || typeof token!=='string' || token.length!==36) return fail('房间信息无效');
  let row = await db.prepare("SELECT * FROM race_rooms WHERE code=?1 AND course=?2").bind(code,course).first();
  const now=Date.now();
  if (!row || row.expires<now) return fail('房间已过期，请重新开房',410);
  const side=row.a_token===token?'a':row.b_token===token?'b':null;
  if (!side) return fail('已离开房间，请重新加入',403);
  const other = side==='a'?'b':'a';
  const state = row[side+'_state'];
  if (action==='leave') {
    if (!state) {
      await db.prepare(
        `UPDATE race_rooms SET ${side}_state='quit', ${side}_seen=?1,
         expires=CASE WHEN b_key IS NULL THEN ?1 ELSE expires END
         WHERE code=?2 AND ${side}_token=?3 AND ${side}_state=''`
      ).bind(now,code,token).run();
    }
    return reply({});
  }
  const canStart = !row.start_at && row.b_key && !row[other+'_state'] && row[other+'_seen']>now-5000;
  const old = JSON.parse(row[side+'_inputs']);
  const inputs = body.inputs ?? old;
  const elapsed = row.start_at ? Math.floor((now-row.start_at)/10) : -1;
  if (!core.validInputs(inputs,elapsed<0 ? -1 : elapsed+100)) return fail('操作时间无效，请检查网络');
  if (inputs.length<old.length || JSON.stringify(inputs.slice(0,old.length))!==row[side+'_inputs']) return fail('操作记录已更新',409);
  const complete = body.finish===true && !!row.start_at;
  let record=null;
  if (complete) {
    // A client never supplies an elapsed time or a star count. Replay against
    // the exact course used by both clients before publishing a finish.
    record = core.result(core.replay(inputs));
    if (!record || record.raw>elapsed*10+1000) return fail('还未到达终点');
  }
  let improved=false;
  const timeout=elapsed>=core.LIMIT+500;
  if (!state && (canStart || complete || timeout || inputs.length>old.length || now-row[side+'_seen']>=3000)) {
    const next = complete?'finish':timeout?'timeout':'';
    const updated = await db.prepare(
      `UPDATE race_rooms SET ${side}_inputs=?1, ${side}_seen=?2, ${side}_state=?3,
         start_at=CASE WHEN start_at=0 AND ?4>0 THEN ?4 ELSE start_at END
       WHERE code=?5 AND ${side}_token=?6 AND ${side}_state='' AND ${side}_inputs=?7
       RETURNING *`
    ).bind(JSON.stringify(inputs),now,next,canStart?now+COUNTDOWN:0,code,token,row[side+'_inputs']).first();
    if (!updated) return fail('房间状态已更新',409);
    row=updated;
  }
  if (complete && row[side+'_state']==='finish') {
    const personal = await bestWrite(db,row[side+'_key'],row[side+'_name'],'online',record,now).first();
    improved=!!personal;
    return reply({...view(row,side), record, improved, ...await leaderboard(db,row[side+'_key'])});
  }
  return reply(view(row,side));
}

export async function raceAPI(request, db, sanitizeNickname) {
  const {pathname}=new URL(request.url);
  if (pathname==='/api/race/leaderboard' && request.method==='GET') {
    await ensureRaces(db);
    return reply(await leaderboard(db,''));
  }
  if (pathname!=='/api/race' || request.method!=='POST') return fail('请求无效',405);
  if (Number(request.headers.get('Content-Length') || 0)>16384) return fail('数据过长',413);
  if (!request.headers.get('Content-Type')?.includes('application/json')) return fail('请求格式无效',415);
  let body;
  try {
    const text=await request.text();
    if (text.length>16384) return fail('数据过长',413);
    body=JSON.parse(text);
  } catch { return fail('请求格式无效'); }
  if (body?.version!==course) return fail('赛道已更新，请刷新页面',426);
  const {action,key}=body;
  await ensureRaces(db);
  if (action==='sync' || action==='leave') return syncRoom(db,body);
  if (!validKey(key)) return fail('玩家信息无效');
  const name=sanitizeNickname(body.name);
  if (action==='board') return reply(await leaderboard(db,key));
  if (action==='rename') {
    await db.batch([
      db.prepare('UPDATE race_scores SET nickname=?1 WHERE course=?2 AND player_key=?3').bind(name,course,key),
      db.prepare('UPDATE race_bests SET nickname=?1 WHERE course=1 AND player_key=?2').bind(name,key)
    ]);
    return reply(await leaderboard(db,key));
  }
  if (action==='solo') {
    if (!core.validInputs(body.inputs)) return fail('无效的跑酷记录');
    const record=core.result(core.replay(body.inputs));
    if (!record) return fail('还未到达终点');
    const personal=await bestWrite(db,key,name,'solo',record,Date.now()).first();
    return reply({record, improved:!!personal, ...await leaderboard(db,key)});
  }
  if (['quick','create','join'].includes(action)) return openRoom(db,key,name,action,body.code);
  return fail('未知操作');
}
