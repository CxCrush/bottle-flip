import test from 'node:test';
import assert from 'node:assert/strict';
import coreFactory from '../src/solo-core.js';
import {startLocal} from '../scripts/local-pages.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const c=coreFactory();
const weekly=[
  [[0,98,0,0,35,201,-1,-1],[0,72,-15,0,35,434,-1,-1,16]],
  [[200,100,-5,2,30,136,-1,-1],[200,100,-5,2,30,393,-1,-1,16]],
  [[0,82,-15,1,42,131,-1,-1],[0,82,-15,1,42,387,-1,-1,16]],
  [[0,38,-15,0,35,-1,209,-1],[0,38,-15,0,35,-1,465,-1,16]],
  [[0,100,0,3,38,202,-1,-1],[0,78,-15,3,38,438,-1,-1,16]],
  [[0,70,15,2,35,112,-1,-1],[0,70,15,2,35,373,-1,-1,16]],
  [[0,88,0,0,35,130,-1,-1],[0,96,5,0,35,384,-1,-1,16]]
];
const forDay=day=>weekly[(day+3)%7];
const key=id=>String(id).padStart(32,'0');
test('every day is playable with and without boost and changes at UTC+8 midnight',()=>{
  assert.equal(c.dayAt(Date.parse('2026-12-28T15:59:59.999Z'))+1,c.dayAt(Date.parse('2026-12-28T16:00:00Z')));
  for(let day=20815;day<20822;day++){
    const [a,b]=forDay(day);
    const r=c.dailyRecord(day,[a,a,b]);
    const base=c.dailyRecord(day,[a,a,a]);
    assert.equal(r.clears,3);assert.equal(base.clears,3);
    assert.equal(r.points,base.value*2+r.value);
    assert.equal(r.value,c.trial(c.daily(day).level,b).points);
    assert.equal(c.dailyRecord(day,[a,a]),null);
    assert.equal(c.dailyRecord(day,[a,a,b,b]),null);
    for(const i of [0,3,4]){
      const bad=a.slice();bad[i]++;
      assert.equal(c.dailyRecord(day,[a,b,bad]),null);
    }
    assert.equal(c.dailyRecord(day,[a,b,[...b,0]]),null);
  }
});

test('daily server ranks best then total, ignores supplied points and preserves other dates',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const call=async(body,status=200)=>{
    const res=await worker.dispatchFetch(url+(body?'api/solo':'api/solo/leaderboard?mode=daily'),body?{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({version:1,action:'save',name:'测试',mode:'daily',key:key(1),...body})
    }:{});
    const data=await res.json();assert.equal(res.status,status,data.error);
    return data;
  };
  const {day}=await call(),[a,b]=forDay(day);
  const weak=[a,b,a],strong=[b,b,a];
  const low=await call({day,inputs:weak,value:9999999});
  assert.equal(low.me.value,c.dailyRecord(day,weak).value);
  assert.equal(low.me.place,1);
  const high=await call({key:key(2),day,inputs:strong});
  assert.equal(high.me.place,1);
  assert.equal((await call({day,inputs:[a,a,a]})).improved,false);
  assert.equal((await call({day,inputs:strong})).me.place,2,'first exact tie wins');
  await call({day:day-1,inputs:strong},409);
  await call({day,inputs:[a,a]},400);
  await call({day,inputs:[a,a,[...a.slice(0,4),81,-1,-1,-1]]},400);
  await call({day,score:900000},400);
  await db.prepare('UPDATE daily_bests SET day=day-1 WHERE player_key=?').bind(key(1)).run();
  const publicData=await call();
  assert.equal(publicData.board.length,1);
  assert.equal(publicData.me,null);
  assert.ok(!JSON.stringify(publicData).includes(key(2)));
  assert.equal(await db.prepare('SELECT count(*) n FROM daily_bests').first('n'),2);
  assert.equal(await db.prepare('SELECT count(*) n FROM solo_bests').first('n'),0);
});

test('daily offline retries do not submit an old day or crown a different run',async()=>{
  let day=20816,online=false;
  const [a,b]=forDay(day),rows=[a,b,a];
  const records={playerName:'训练'};
  const names=[],sends=[];
  const code=readFileSync(new URL('../src/solo-board.js',import.meta.url),'utf8');
  function open(){
    const create=runInNewContext(code+';createSoloBoard',{
      window:{addEventListener(){}},setTimeout,clearTimeout,AbortController,crypto,Date:{now:()=>day*86400000},
      fetch:async(url,{body})=>{
        if(!online)throw Error('offline');
        const data=JSON.parse(body);sends.push(data);
        const me=data.action==='save'?{...c.dailyRecord(day,data.inputs),place:1}:null;
        return Response.json({day,mode:'daily',ok:true,board:[],me,improved:!!me});
      }
    });
    return create({core:c,records,isHosted:true,active:()=>'daily',changed(){},crown:(...args)=>names.push(args),saveRecords(){}});
  }
  const board=open();
  assert.equal(board.saveDaily(day,rows,c.dailyRecord(day,rows),42),true);
  await board.refresh();
  assert.ok(records.soloV1.dailyPending);
  online=true;
  const restart=open();
  await restart.refresh();
  assert.equal(sends.length,1);assert.equal(sends[0].action,'save');
  assert.equal(records.soloV1.dailyPending,false);assert.deepEqual(names,[]);
  records.soloV1.dailyPending=true;day++;
  await restart.refresh();
  assert.equal(restart.personal('daily'),null);
  assert.equal(records.soloV1.daily,undefined);assert.equal(sends.at(-1).action,'board');
});

test('retired race has no playable service, and existing archived scores remain readable',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  for(const path of ['api/race','api/race/join']){
    const r=await worker.dispatchFetch(url+path,{method:'POST'});
    assert.equal(r.status,410);
  }
  const page=await(await worker.dispatchFetch(url+'?mode=duel')).text();
  assert.doesNotMatch(page,/data-mode="duel"|createRace|race-client|双人竞技|双人跑酷/);
  const old=async()=>await(await worker.dispatchFetch(url+'api/race/leaderboard')).json();
  assert.deepEqual((await old()).board,[]);
  assert.equal(await db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'race_%'").first('n'),0);
  await db.prepare('CREATE TABLE race_bests (player_key TEXT,nickname TEXT,time_ms INT,raw_ms INT,stars INT,fails INT,kind TEXT,achieved_at INT,course INT)').run();
  await db.prepare("INSERT INTO race_bests VALUES ('abc','历史分',1020,1200,3,1,'cpu',3000,1)").run();
  const history=(await old()).legacy[0];
  assert.equal(history.name,'历史分');assert.equal(history.time,1020);
  assert.ok(!('player_key' in history));
});

test('classic boards accept a 22-turn throw and keep legacy player, single and streak records',async t=>{
  const {url,worker}=await startLocal();t.after(()=>worker.dispose());
  async function score(n,points){
    const resp=await worker.dispatchFetch(url+'api/leaderboard',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        playerId:'device_abcdefgh',nickname:'训练',score:points,streak:n/2,runFlips:n,singleFlips:n,singleScore:points,
        bestThrow:{flips:n,score:points,note:'测试'}
      })
    });
    assert.equal(resp.status,200);
    return (await resp.json());
  }
  await score(8,33333);
  await score(22,675000);
  const final=await score(6,999);
  assert.equal(final.spinBoard[0].flips,22);
  assert.equal(final.singleBoard[0].score,675000);
  assert.equal(final.streakBoard[0].streak,11);
  assert.equal(final.totalBoard[0].score,675000);
});
