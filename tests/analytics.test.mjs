import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomBytes} from 'node:crypto';
import campaign from '../src/campaign.js';
import {startLocal} from '../scripts/local-pages.mjs';

const {dayAt}=campaign.flipControls;
const today=dayAt(Date.now());
const label=i=>i.toString(16).padStart(32,'0');
const activity=(player,session,day,mode,changes={})=>({
  id:day+'.'+label(session)+'.'+mode,player:label(player),day,mode,rev:1,
  starts:1,ends:0,shots:1,results:1,wins:0,firstWin:0,firstEnd:0,again:0,ms:940,
  boost:0,slow:0,brakes:0,early:0,late:0,miss:0,obstacle:0,shares:0,copies:0,
  slowWins:0,boostWins:0,beforeN:0,beforeWins:0,afterN:0,afterWins:0,levels:Array(12).fill(0),...changes
});
async function session(t){
  const k=randomBytes(16).toString('hex');
  const {worker,db,url}=await startLocal(0,k);
  t.after(()=>worker.dispose());
  const req=async(route,opts={},status=200)=>{
    const res=await worker.dispatchFetch(url+route,opts);
    assert.equal(res.status,status);
    return await res.json();
  };
  const post=(row,status)=>req('api/activity',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(row)},status);
  const stats=()=>req('api/admin/analytics',{headers:{'x-admin-key':k}});
  return {worker,url,db,req,post,stats};
}

test('anonymous counts are revisioned and independent from rankings; stats are private',async t=>{
  const {db,req,post,stats}=await session(t);
  await req('api/admin/analytics',{},401);
  await req('api/admin/analytics',{headers:{'x-admin-key':'wrong'}},401);
  const blank=await stats();
  assert.equal(blank.total.users,0);assert.equal(blank.trends.length,14);
  assert.deepEqual(blank.d1,{users:0,back:0});
  const row=activity(1,2,today,'classic');
  await post(row);
  const later={...row,rev:2,shots:4,results:4,wins:2,slow:2,slowWins:1,ends:1,firstWin:1,firstEnd:1};
  await post(later);await post(later);await post(row);await post({...later,rev:3,player:label(2),shots:99});
  const d=await stats();
  assert.equal(d.total.users,1);assert.equal(d.total.shots,4);assert.equal(d.total.wins,2);
  assert.equal(d.total.ends,1);assert.equal(d.launch.ended,1);
  assert.equal(d.launch.won,1);assert.equal(d.trends.at(-1).fresh,1);
  assert.ok(!JSON.stringify(d).includes(label(1)));
  assert.equal(await db.prepare('SELECT count(*) n FROM activity').first('n'),1);
  assert.equal(await db.prepare('SELECT count(*) n FROM leaderboard').first('n'),0);
  const {results}=await db.prepare('PRAGMA table_info(activity)').all();
  assert.ok(!results.some(v=>/nickname|^ip|device|geo|city|agent|touch/i.test(v.name)));
});

test('retention waits for fully elapsed days and de-duplicates devices across modes',async t=>{
  const {db,stats,post}=await session(t);await stats();
  const days=[[1,-12],[1,-11],[1,-5],[2,-8],[3,-7],[3,0],[4,-3],[4,-2],[5,-1],[5,0],[6,0],[7,-35],[7,-29],[7,-28]];
  for(let i=0;i<days.length;i++){
    const [p,offset]=days[i];
    const row=activity(p,i+10,today+offset,'classic');
    const keys=Object.keys(row);
    await db.prepare('INSERT INTO activity ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')')
      .bind(...keys.map(k=>k==='levels'?JSON.stringify(row.levels):row[k])).run();
  }
  await post(activity(3,89,today,'practice'));
  await post(activity(9,90,today,'daily',{starts:0,ms:0,shots:0,results:0,shares:3}));
  const d=await stats();
  assert.equal(d.total.users,5);
  assert.equal(d.trends.at(-1).users,3);assert.equal(d.trends.at(-1).fresh,1);
  assert.equal(d.total.shares,3);
  assert.deepEqual(d.d1,{users:4,back:2});
  assert.deepEqual(d.d7,{users:2,back:1});
});

test('practice comparison requires the same returning player, and stage rates exclude free play',async t=>{
  const {post,stats}=await session(t);
  await post(activity(1,8,today,'practice',{beforeN:4,beforeWins:1}));
  await post(activity(1,10,today,'classic',{shots:5,results:5,wins:4,afterN:5,afterWins:4}));
  await post(activity(2,11,today,'practice',{beforeN:5,beforeWins:4}));
  await post(activity(3,12,today,'rush',{shots:4,results:4,wins:2,afterN:4,afterWins:2}));
  await post(activity(2,13,today,'trail',{shots:4,results:4,wins:2,levels:[2,1,2,1,0,0,0,0,0,0,0,0]}));
  const d=await stats();
  assert.deepEqual(d.paired,{users:1,beforeRate:.25,afterRate:.8});
  assert.equal(d.stages[0].shots,2);assert.equal(d.stages[1].wins,1);
});

test('activity accepts only a bounded, anonymous schema and rejects inconsistent counters',async t=>{
  const {post,stats,req}=await session(t);
  await req('api/activity',{},405);
  await req('api/activity',{method:'POST',body:'{}'},415);
  for(const patch of [{nickname:'name'},{player:'abc'},{id:'../a'},{wins:2},{shots:0},{miss:4},{ms:-1},
      {levels:[1,2]},{levels:Array(12).fill(1)},{slow:0,slowWins:1},{mode:'duel'},{rev:0},{early:.2}]){
    await post(activity(1,1,today,'classic',patch),400);
  }
  await post(activity(2,1,today+1,'daily'),400);
  await post(activity(3,1,today-8,'classic'),400);
  await post({junk:'x'.repeat(2200)},413);
  assert.equal((await stats()).total.users,0);
});

test('client sends final revision after an in-flight first shot, can replay offline, and forgets opt-out',async()=>{
  const src=readFileSync(new URL('../src/metrics.js',import.meta.url),'utf8');
  const localStorage={};
  for(const [k,fn] of Object.entries({
    getItem:key=>localStorage[key]||null,setItem:(key,v)=>{localStorage[key]=v},removeItem:key=>delete localStorage[key]
  }))Object.defineProperty(localStorage,k,{value:fn});
  const calls=[],events={},records={};
  let unblock,online=true;
  const metrics=runInNewContext(src+';createPlayMetrics',{
    crypto,performance,Date,localStorage,window:{addEventListener:(k,v)=>events[k]=v},
    document:{addEventListener(){}},
    fetch:async(url,{body})=>{
      if(!online)throw Error();
      calls.push(JSON.parse(body));
      if(calls.length===1)await new Promise(r=>{unblock=r});
      return {ok:true};
    }
  })({dayAt,isHosted:true,saveRecords(){},records});
  const tasks=()=>new Promise(resolve=>setImmediate(resolve));
  metrics.enter();metrics.launch('classic',false,4,19);
  metrics.tick(10);metrics.land({slow:true,success:true,braked:true,cleared:true});
  metrics.finish();unblock();await tasks();
  assert.equal(calls.length,2);assert.equal(calls[1].ends,1);
  assert.equal(calls[1].firstWin,1);assert.equal(calls[1].boostWins,1);
  assert.deepEqual(calls[1].levels.slice(38),[1,1]);
  metrics.enter();metrics.launch('classic',false,0);await tasks();
  assert.equal(calls.at(-1).again,1);
  online=false;metrics.land({success:false,braked:true,error:'late'});await tasks();
  assert.ok(Object.keys(localStorage).some(k=>k.startsWith('flip.batch.')));
  online=true;events.online();await tasks();
  assert.equal(calls.at(-1).late,1);
  assert.ok(!Object.keys(localStorage).some(k=>k.startsWith('flip.batch.')));
  metrics.setEnabled(false);
  const n=calls.length;metrics.launch('classic',false,16);events.pagehide();await tasks();
  assert.equal(calls.length,n);assert.deepEqual(Object.keys(localStorage),[]);
  assert.equal(records.usageDisabled,true);
});

test('stage attempts and completed objectives are distinct from bottle landings and legacy counters',async t=>{
  const {post,stats}=await session(t);
  const levels=Array(24).fill(0);
  levels[4]=3;levels[5]=1;
  levels[22]=4;levels[23]=1;
  const row=activity(1,9,today,'classic',{shots:8,results:8,wins:7,levels});
  await post(row);await post(row);
  await post({...row,rev:2,wins:1},400);
  await post({...row,rev:3,levels:levels.concat(0,0)},400);
  await post(activity(1,8,today,'practice',{levels}),400);
  await post(activity(2,7,today,'classic',{wins:1}));
  await post(activity(1,6,today,'trail',{levels:[1,0,...Array(10).fill(0)]}));
  const expanded=Array(40).fill(0);
  expanded[0]=2;expanded[1]=1;
  expanded[6]=4;expanded[7]=2;
  expanded[38]=7;expanded[39]=1;
  await post(activity(3,10,today,'classic',{shots:13,results:13,wins:10,levels:expanded}));
  const d=await stats();
  assert.equal(d.campaign.length,20);
  assert.deepEqual(d.campaign[0],{name:'普通重力',shots:2,wins:1});
  assert.deepEqual(d.campaign[1],{name:'月面初航',shots:0,wins:0});
  assert.deepEqual(d.campaign[3],{name:'十秒双响',shots:7,wins:3});
  assert.deepEqual(d.campaign[12],{name:'天穹之巅',shots:4,wins:1});
  assert.deepEqual(d.campaign.at(-1),{name:'星海终章',shots:7,wins:1});
  assert.equal(d.stages[0].shots,1);assert.equal(d.total.wins,18);
});
