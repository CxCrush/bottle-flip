import createSoloCore from "./solo-core.js";
import schema from "./solo-schema.sql" with { type: "text" };

const core=createSoloCore(), version=core.VERSION;
const validMode=m=>m==="trail"||m==="rush"||m==="daily";
const response=(body,status=200)=>Response.json({ok:status===200,version,...body},{
  status,headers:{"Cache-Control":"no-store"}
});
const fail=(error,status)=>response({error},status||400);
let initialized=false;
async function setup(db) {
  if(initialized)return;
  await db.batch(schema.split(';').map(s=>s.trim()).filter(Boolean).map(q=>db.prepare(q)));
  initialized=true;
}

// Bound the board even for a player outside the first page. Their private
// replay details never appear in the public results or in the request URL.
function ranks(db,mode,key,day) {
  if(mode==='daily')return db.prepare(
    `WITH ranked AS (
       SELECT nickname AS name,value,points,clears,chain,(player_key=?2) AS mine,
         ROW_NUMBER() OVER (ORDER BY value DESC, points DESC, achieved_at, rowid) AS place
       FROM daily_bests WHERE day=?1
     ) SELECT * FROM ranked WHERE place<=30 OR mine=1 ORDER BY place`
  ).bind(day,key);
  return db.prepare(
    `WITH ranked AS (
       SELECT nickname AS name,value,points,clears,chain,(player_key=?3) AS mine,
         ROW_NUMBER() OVER (ORDER BY value DESC, points DESC, achieved_at, rowid) AS place
       FROM solo_bests WHERE version=?1 AND mode=?2
     ) SELECT * FROM ranked WHERE place<=30 OR mine=1 ORDER BY place`
  ).bind(version,mode,key);
}
async function readBoard(db,mode,key="",write=null,expected=null) {
  const day=mode==='daily'?core.dayAt(Date.now()):undefined;
  const queries=[ranks(db,mode,key,day)];
  if(mode==='trail'&&key)queries.push(db.prepare(
    "SELECT stages FROM solo_bests WHERE version=?1 AND mode='trail' AND player_key=?2"
  ).bind(version,key));
  if(write)queries.unshift(write);
  const results=await db.batch(queries);
  const improved=!!(write&&results.shift().results.length);
  const list=results[0].results;
  const board=list.filter(item=>item.place<=30);
  const me=list.find(item=>item.mine)||null;
  const raw=results[1]?.results[0]?.stages||'[]';
  if(expected!==null&&!improved&&expected!==raw)return null;
  const stages=JSON.parse(raw);
  return response({mode,day,board,me,stages,improved});
}

function bestWrite(db,mode,key,name,record,stages,expected) {
  const {value,points,clears,chain}=record;
  return db.prepare(
    `INSERT INTO solo_bests(version,mode,player_key,nickname,value,points,clears,chain,achieved_at,stages)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)
       ON CONFLICT(version,mode,player_key) DO UPDATE SET
         nickname=excluded.nickname,value=excluded.value,points=excluded.points,
         clears=excluded.clears,chain=excluded.chain,achieved_at=excluded.achieved_at,stages=excluded.stages
       WHERE (?11 IS NULL OR solo_bests.stages=?11)
         AND (excluded.value>solo_bests.value
          OR (excluded.value=solo_bests.value AND excluded.points>solo_bests.points))
       RETURNING value`
  ).bind(version,mode,key,name,value,points,clears,chain,Date.now(),stages,expected);
}

export async function soloAPI(request,db,sanitize) {
  const url=new URL(request.url);
  if(request.method==='GET'&&url.pathname==='/api/solo/leaderboard'){
    const mode=url.searchParams.get("mode");
    if(!validMode(mode))return fail("请选择物理挑战、极限生存或每日一瓶");
    await setup(db);
    return readBoard(db,mode);
  }
  if(request.method!=='POST'||url.pathname!=='/api/solo')return fail('请求方式不支持',405);
  if(!/^application\/json\b/i.test(request.headers.get('content-type')||''))return fail('需要 JSON',415);
  const max=24000;
  if(Number(request.headers.get('content-length'))>max)return fail('投掷记录过长',413);
  let data;
  try{
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength>max)return fail('投掷记录过长',413);
    data=JSON.parse(new TextDecoder().decode(bytes));
  }catch{return fail('无法读取记录')}
  if(data?.version!==version)return fail("请刷新游戏再试",426);
  const {key,mode,action,inputs}=data;
  if(typeof key!=='string'||!/^[0-9a-f]{32}$/.test(key)||!validMode(mode))return fail("玩家或模式无效");
  const name=sanitize(data.name);
  await setup(db);
  if(action==='board')return readBoard(db,mode,key);
  if(action==='rename'){
    if(mode==='daily'){
      await db.prepare('UPDATE daily_bests SET nickname=?1 WHERE player_key=?2 AND day=?3')
        .bind(name,key,core.dayAt(Date.now())).run();
      return readBoard(db,mode,key);
    }
    await db.prepare('UPDATE solo_bests SET nickname=?1 WHERE player_key=?2 AND version=?3').bind(name,key,version).run();
    return readBoard(db,mode,key);
  }
  if(action!=='save')return fail('未知操作');
  const invalid=()=>fail('投掷记录无效，未改动原成绩');
  if(mode==='daily'){
    const day=core.dayAt(Date.now());
    if(data.day!==day)return fail('日期已更新，请挑战今天的场地',409);
    const record=core.dailyRecord(day,inputs);
    if(!record)return invalid();
    const write=db.prepare(
      `INSERT INTO daily_bests(day,player_key,nickname,value,points,clears,chain,achieved_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8)
         ON CONFLICT(day,player_key) DO UPDATE SET nickname=excluded.nickname,
           value=excluded.value,points=excluded.points,clears=excluded.clears,
           chain=excluded.chain,achieved_at=excluded.achieved_at
         WHERE excluded.value>daily_bests.value
            OR (excluded.value=daily_bests.value AND excluded.points>daily_bests.points)
         RETURNING value`
    ).bind(day,key,name,record.value,record.points,record.clears,record.chain,Date.now());
    return readBoard(db,mode,key,write);
  }
  if(mode==='rush'){
    const record=core.replay(inputs);
    if(!record)return invalid();
    return readBoard(db,mode,key,bestWrite(db,mode,key,name,record,'[]',null));
  }
  const incoming=core.campaign(inputs);
  if(!incoming)return invalid();
  // One tab may submit while another uploads an offline best. Guard the
  // write with the exact previous proofs, then retry if they changed.
  for(let attempt=0;attempt<3;attempt++){
    const previous=await db.prepare(
      "SELECT stages FROM solo_bests WHERE version=?1 AND mode='trail' AND player_key=?2"
    ).bind(version,key).first('stages')||'[]';
    const combined=core.campaign(JSON.parse(previous),incoming.stages)||incoming;
    const stages=JSON.stringify(combined.stages.map(s=>s.proofs));
    const write=bestWrite(db,mode,key,name,combined.record,stages,previous);
    const result=await readBoard(db,mode,key,write,previous);
    if(result)return result;
  }
  return fail('进度正在更新，请重试',409);

}
