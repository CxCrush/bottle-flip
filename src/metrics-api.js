import campaign from "./campaign.js";

// Aggregate-only snapshots for one day, page and mode. Do not associate the
// anonymous identifier with the public rankings or with request metadata.
const {dayAt}=campaign.flipControls;
const levels=campaign.CLASSIC_STAGES;
const legacyLength=campaign.LEGACY_STAGES.length*2;
// Older clients used 6 pairs of counters only for the retired trail mode.
const archived=['月球基地','暴风天台','冰雪世界','弹簧工厂','精密实验室','极限之巅'];
const modes=['classic','trail','rush','daily','practice'];
const counters=['starts','ends','shots','results','wins','firstWin','firstEnd','again','ms','boost','slow',
  'brakes','early','late','miss','obstacle','shares','copies','slowWins','boostWins','beforeN','beforeWins','afterN','afterWins'];
const fields=['id','player','day','mode','rev',...counters,'levels'];
const integer=(n,max=100000)=>Number.isInteger(n)&&n>=0&&n<=max;
const reply=(body,status=200)=>Response.json({ok:status===200,...body},{status,headers:{'Cache-Control':'no-store'}});
const reject=(status=400)=>reply({error:'无效的统计请求'},status);
let ready=false;
async function setup(db){
  if(ready)return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY,player TEXT NOT NULL,day INTEGER NOT NULL,mode TEXT NOT NULL,rev INTEGER NOT NULL,
      ${counters.map(f=>f+' INTEGER NOT NULL').join(',')},levels TEXT NOT NULL)`),
    db.prepare('CREATE INDEX IF NOT EXISTS activity_by_day ON activity(day,mode)'),
    db.prepare('CREATE INDEX IF NOT EXISTS activity_by_player ON activity(player,day)')
  ]);
  ready=true;
}
function valid(row,today){
  if(!row||typeof row!=='object'||Object.keys(row).some(k=>!fields.includes(k)))return false;
  const {id,player,day,mode,rev,shots,results,wins,levels:stages}=row;
  if(!modes.includes(mode)||!Number.isInteger(day)||day>today||day<today-7||
    typeof id!=='string'||!new RegExp('^'+day+'\\.[0-9a-f]{32}\\.'+mode+'$').test(id)||
    typeof player!=='string'||!/^[0-9a-f]{32}$/.test(player)||!integer(rev,100000000)||!rev)return false;
  for(const key of counters)if(!integer(row[key],key==='ms'?86400000:100000))return false;
  if(row.starts>shots||results>shots||wins>results||row.ends>results||row.firstWin>Math.min(wins,1)||
      row.firstEnd>Math.min(1,row.ends)||row.again>Math.min(1,row.starts)||
      row.brakes>results||row.boost>shots||row.slow>results||row.slowWins>Math.min(row.slow,wins)||
      row.boostWins>Math.min(row.boost,wins)||row.early+row.late+row.miss+row.obstacle>results-wins||
      row.beforeWins>row.beforeN||row.afterWins>row.afterN||row.beforeN>5||row.afterN>Math.min(5,results)||
      (mode==='practice'?(row.ends||row.afterN||row.again):row.beforeN))return false;
  if(!Array.isArray(stages)||!stages.every(v=>integer(v)))return false;
  const campaignRow=mode==='classic'&&(stages.length===levels.length*2||stages.length===legacyLength);
  if(!campaignRow&&stages.length!==archived.length*2)return false;
  let n=0,m=0;
  for(let i=0;i<stages.length;i+=2){
    if(stages[i+1]>stages[i])return false;
    n+=stages[i];m+=stages[i+1];
  }
  if(campaignRow)return n<=shots&&m<=wins;
  return mode==='trail'?n===shots&&m===wins:n===0&&m===0;
}

export async function logActivity(request,db) {
  if(request.method!=='POST')return reject(405);
  if(!/^application\/json\b/i.test(request.headers.get('content-type')||''))return reject(415);
  const limit=1800;
  if(Number(request.headers.get('content-length'))>limit)return reject(413);
  let row;
  try{
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength>limit)return reject(413);
    row=JSON.parse(new TextDecoder().decode(bytes));
  }catch{return reject()}
  if(!valid(row,dayAt(Date.now())))return reject();
  await setup(db);
  const updates=['rev',...counters,'levels'].map(k=>k+'=excluded.'+k);
  await db.prepare(`INSERT INTO activity (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})
    ON CONFLICT(id) DO UPDATE SET ${updates.join(',')}
    WHERE excluded.player=activity.player AND excluded.rev>activity.rev`)
    .bind(...fields.map(k=>k==='levels'?JSON.stringify(row.levels):row[k])).run();
  return reply({});
}

// First observation is the first actual throw. No old visits, AI scores,
// unplayed page loads or share-only sessions count towards retention.
export async function analytics(db){
  await setup(db);
  const today=dayAt(Date.now());
  const since=today-6;
  const aggregate=`COUNT(DISTINCT CASE WHEN shots>0 THEN player END) AS users,
    ${counters.map(k=>'COALESCE(SUM('+k+'),0) AS '+k).join(',')}`;
  const [total,byMode,days,cohort,stages,paired]=await db.batch([
    db.prepare(`SELECT ${aggregate} FROM activity WHERE day BETWEEN ?1 AND ?2`).bind(since,today),
    db.prepare(`SELECT mode,${aggregate} FROM activity WHERE day BETWEEN ?1 AND ?2 GROUP BY mode`).bind(since,today),
    db.prepare(`SELECT day,${aggregate} FROM activity WHERE day BETWEEN ?1 AND ?2 GROUP BY day ORDER BY day`).bind(today-13,today),
    db.prepare(`WITH active AS (
       SELECT player,day,MAX(firstWin) firstWin,MAX(firstEnd) firstEnd,MAX(again) again
       FROM activity WHERE shots>0 AND day<=?1 GROUP BY player,day
     ), cohort AS (
       SELECT player,MIN(day) d,MAX(firstWin) won,MAX(firstEnd) ended,MAX(again) retried
       FROM active GROUP BY player HAVING MIN(day)>=?1-29
     )
     SELECT d AS day,COUNT(*) AS users,SUM(won) AS won,SUM(ended) AS ended,SUM(retried) AS retried,
       COUNT(next.player) AS d1,COUNT(week.player) AS d7
     FROM cohort c LEFT JOIN active next ON next.player=c.player AND next.day=d+1
       LEFT JOIN active week ON week.player=c.player AND week.day=d+7
     GROUP BY d ORDER BY d`).bind(today),
    db.prepare(`SELECT a.mode,CAST(j.key AS INTEGER)+
                  CASE WHEN a.mode='classic' AND json_array_length(a.levels)=?3 THEN 2 ELSE 0 END AS idx,
                  SUM(j.value) AS n FROM activity a,json_each(a.levels) j
                WHERE a.mode IN ('classic','trail') AND a.day BETWEEN ?1 AND ?2 GROUP BY a.mode,idx`).bind(since,today,legacyLength),
    db.prepare(`WITH learners AS (
       SELECT player,SUM(beforeN) n,SUM(beforeWins) w,SUM(afterN) m,SUM(afterWins) v FROM activity
       WHERE day BETWEEN ?1-29 AND ?1 GROUP BY player)
      SELECT COUNT(*) AS users,AVG(w*1.0/n) AS beforeRate,AVG(v*1.0/m) AS afterRate
        FROM learners WHERE n BETWEEN 3 AND 5 AND m BETWEEN 3 AND 5`).bind(today)
  ]);
  const row=total.results[0];
  const trends=Array.from({length:14},(_,i)=>{
    const day=today-13+i;
    const r=days.results.find(v=>v.day===day);
    return {day,users:r?.users||0,shots:r?.shots||0,wins:r?.wins||0,results:r?.results||0,
      fresh:cohort.results.find(v=>v.day===day)?.users||0};
  });
  const retention=n=>{
    const r=cohort.results.filter(v=>v.day+n<today);
    return {users:r.reduce((s,v)=>s+v.users,0),back:r.reduce((s,v)=>s+v['d'+n],0)};
  };
  const launch=cohort.results.filter(v=>v.day>=since).reduce((o,v)=>{
    for(const k of Object.keys(o))o[k]+=v[k];
    return o;
  },{users:0,won:0,ended:0,retried:0});
  function stageStats(mode,names){
    const perStage=Object.fromEntries(stages.results.filter(r=>r.mode===mode).map(r=>[r.idx,r.n]));
    return names.map((name,i)=>({name,shots:perStage[i*2]||0,wins:perStage[i*2+1]||0}));
  }
  return reply({today,since,total:row,byMode:byMode.results,trends,launch,d1:retention(1),d7:retention(7),
    stages:stageStats('trail',archived),campaign:stageStats('classic',levels.map(v=>v.name)),paired:paired.results[0]});
}
