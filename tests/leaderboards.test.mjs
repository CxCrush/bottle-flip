import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../scripts/local-pages.mjs';
import {readFileSync} from 'node:fs';
import campaign from '../src/campaign.js';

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
  assert.deepEqual(final.clearedBoard,[]);
  assert.equal(final.me.clearedRank,null);
  assert.equal(final.me.clearedTied,false);
});

test('retired solo modes open classic, never create old tables, and only serve historical public columns',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const old=async mode=>{
    const r=await worker.dispatchFetch(url+'api/solo/leaderboard?mode='+mode);
    assert.equal(r.status,200);return r.json();
  };
  for(const path of ['api/solo','api/solo/leaderboard']){
    const r=await worker.dispatchFetch(url+path,{method:'POST'});assert.equal(r.status,410);
  }
  for(const mode of ['daily','rush','trail']){
    const page=await (await worker.dispatchFetch(url+'?mode='+mode+'&board='+mode)).text();
    assert.doesNotMatch(page,/createSolo|每日一瓶|物理挑战|极限生存|data-mode="(trail|rush|daily)"/);
    assert.match(page,/id="routeBtn"/);
    assert.deepEqual((await old(mode)).board,[]);
  }
  assert.equal((await worker.dispatchFetch(url+'api/solo/leaderboard?mode=classic')).status,400);
  const tables=await db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('solo_bests','daily_bests')").first('n');
  assert.equal(tables,0);
  const schema=readFileSync(new URL('./archived-solo.sql',import.meta.url),'utf8');
  await db.batch(schema.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  for(let i=0;i<33;i++){
    await db.prepare("INSERT INTO solo_bests VALUES (1,'trail',?1,'旧玩家',9,?2,4,2,?2,'[13]')").bind('secret'+i,i).run();
  }
  await db.prepare("INSERT INTO solo_bests VALUES (1,'rush','secret','旧玩家',8,600,3,1,100,'[]')").run();
  const today=campaign.flipControls.dayAt(Date.now());
  await db.prepare("INSERT INTO daily_bests VALUES (?1,'secret','旧玩家',4,600,2,1,1)").bind(today).run();
  const data=await old('trail');
  assert.equal(data.board.length,30);assert.deepEqual(data.stages,[]);
  assert.deepEqual(data.board[0],{name:'旧玩家',value:9,points:32,clears:4,chain:2,mine:0,place:1});
  assert.doesNotMatch(JSON.stringify(data),/secret|player_key|\[13\]/);
  assert.equal((await old('rush')).board[0].value,8);
  assert.equal((await old('daily')).board[0].value,4);
});

test('classic migration keeps legacy ranks, saves maximum clear count separately and ignores invalid rewards',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const playerId='campaign_player_1',nickname='本地玩家';
  await db.prepare('DROP TABLE classic_progress').run();
  await db.prepare('DROP TABLE classic_progress_v2').run();
  const post=async patch=>{
    const r=await worker.dispatchFetch(url+'api/leaderboard',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({playerId,nickname,
        score:35100,streak:1,runFlips:5.5,singleFlips:5.5,singleScore:35100,...patch})});
    assert.equal(r.status,200);
    return r.json();
  };
  const old=await post({});
  assert.equal(old.me.bestCleared,0);assert.equal(old.totalBoard[0].cleared,0);
  const opening={version:2,total:5200,bottlePoints:4300,ratings:[80],goals:[{count:1,caps:0,capChain:0,points:4300}]};
  const initial=await post({progress:opening,throwOnly:true});
  assert.equal(initial.me.bestCleared,1);assert.equal(initial.totalBoard[0].score,35100);
  assert.deepEqual(initial.clearedBoard,[{playerId,name:nickname,rank:1,tied:false,cleared:1}]);
  assert.equal(initial.me.clearedRank,1);
  const progress={total:55072,bottlePoints:53352,ratings:[72]};
  const one=await post({score:progress.total,progress,streak:2});
  assert.equal(one.totalBoard[0].score,55072);
  assert.equal(one.singleBoard[0].score,35100);
  assert.equal(one.spinBoard[0].flips,5.5);
  assert.equal(one.streakBoard[0].streak,2);
  assert.equal(one.me.bestCleared,2);
  const record=await post({score:40000000,streak:10});
  assert.equal(record.me.bestCleared,2);
  const ratings=[80,72,97,85,100,91,70,100,84,81,79,83,77,88,74,95,82,75,86,90];
  const goals=campaign.CLASSIC_STAGES.map(v=>({points:v.target,count:v.need||1,
    caps:v.caps||v.capChain||0,capChain:v.capChain||0}));
  const bottlePoints=goals.reduce((sum,p)=>sum+p.points,40000);
  const total=campaign.CLASSIC_STAGES.reduce((sum,v,i)=>sum+v.bonus+Math.round(v.bonus*ratings[i]/100),bottlePoints);
  const full={version:2,bottlePoints,total,ratings,goals};
  const incorrect=(stage,patch)=>({...full,goals:goals.with(stage-1,{...goals[stage-1],...patch})});
  for(const invalid of [
    incorrect(1,{points:999}),incorrect(2,{count:2}),incorrect(5,{points:17999}),incorrect(7,{caps:0}),
    incorrect(9,{count:2}),incorrect(10,{caps:1}),incorrect(11,{caps:4}),incorrect(12,{capChain:1}),
    incorrect(13,{capChain:2}),incorrect(13,{count:4}),incorrect(13,{caps:2}),incorrect(13,{points:999999}),
    incorrect(18,{caps:3}),incorrect(19,{capChain:3}),incorrect(20,{count:6}),incorrect(20,{caps:4}),
    incorrect(20,{capChain:2}),incorrect(20,{points:3199999}),incorrect(1,{points:41001}),
    {...full,goals:goals.slice(1)},{...full,goals:null},{...full,goals:undefined},{...full,version:3},
    {...full,total:total+50},{...full,bottlePoints:0},{...full,ratings:[102,4]},
    {...full,ratings:ratings.concat(70)}, {bottlePoints:1200,total:7200,ratings:[100,100]}
  ]){
    const result=await post({progress:invalid,throwOnly:true,score:40000000});
    assert.equal(result.me.bestCleared,2);
    assert.deepEqual(result.clearedBoard,record.clearedBoard);
  }
  const winner=await post({progress:full,score:40000000,throwOnly:true});
  assert.equal(winner.me.bestCleared,20);
  assert.equal(winner.clearedBoard[0].cleared,20);
  assert.equal(winner.me.clearedRank,1);
  assert.equal(winner.totalBoard[0].cleared,20);
  assert.equal(winner.totalBoard[0].updatedAt,record.totalBoard[0].updatedAt);
  assert.equal(winner.stats.totalGames,record.stats.totalGames);
  const stale=await post({progress,score:progress.total,throwOnly:true});
  assert.equal(stale.me.bestCleared,20);assert.equal(stale.totalBoard[0].score,40000000);
  assert.deepEqual(stale.singleBoard,record.singleBoard);
  assert.deepEqual(stale.clearedBoard,winner.clearedBoard);
  assert.equal(stale.streakBoard[0].streak,10);
  assert.doesNotMatch(JSON.stringify(stale),/ratings|bottlePoints|capChain/);
});

test('legacy clears are displayed at the corresponding stage and the original D1 rows stay intact',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const playerId='old_12_archive';
  const send=async progress=>{
    const r=await worker.dispatchFetch(url+'api/leaderboard',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({playerId,nickname:'本地旧存档',
        score:3510000,runFlips:5.5,singleFlips:5.5,singleScore:35100,progress})});
    assert.equal(r.status,200);return r.json();
  };
  await send(null);
  await db.prepare('INSERT INTO classic_progress(player_id,cleared) VALUES(?1,12)').bind(playerId).run();
  const p=await send({version:2,total:2000,bottlePoints:1000,ratings:[100],goals:[{count:1,points:1000,caps:0,capChain:0}]});
  assert.equal(p.me.bestCleared,13);assert.equal(p.totalBoard[0].cleared,13);
  assert.deepEqual(p.clearedBoard,[{playerId,name:'本地旧存档',rank:1,tied:false,cleared:13}]);
  assert.equal((await db.prepare('SELECT cleared FROM classic_progress WHERE player_id=?1').bind(playerId).first()).cleared,12);
  assert.equal(p.totalBoard[0].score,3510000);
});

test('clears rank independently of points, merge old runs once and share the lead across generation boundaries',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const read=async (id='')=>(await worker.dispatchFetch(url+'api/leaderboard?playerId='+id)).json();
  const seed=[];
  for(let i=0;i<35;i++){
    const id='clear_user_'+i;
    seed.push(db.prepare('INSERT INTO leaderboard (player_id,nickname,best_score,updated_at) VALUES (?,?,?,?)')
      .bind(id,'玩家'+i,1000000-i*1000,i));
  }
  // Players 33 and 34 are below the score board cut. Their tied clears still lead.
  for(const [n,old,fresh] of [[0,1,3],[33,3,2],[34,0,4],[3,1,0]]){
    const id='clear_user_'+n;
    if(old)seed.push(db.prepare('INSERT INTO classic_progress VALUES (?,?)').bind(id,old));
    if(fresh)seed.push(db.prepare('INSERT INTO classic_progress_v2 VALUES (?,?)').bind(id,fresh));
  }
  await db.batch(seed);
  const all=await read();
  assert.equal(all.me,null);
  assert.deepEqual(all.clearedBoard.map(r=>[r.name,r.cleared,r.rank,r.tied]),[
    ['玩家33',4,1,true],['玩家34',4,1,true],['玩家0',3,3,false],['玩家3',2,4,false]
  ]);
  assert.deepEqual(Object.keys(all.clearedBoard[0]).sort(),['cleared','name','playerId','rank','tied']);
  assert.ok(!all.totalBoard.some(r=>r.playerId==='clear_user_34'));
  for(const r of all.clearedBoard){
    const {me}=await read(r.playerId);
    assert.equal(me.clearedRank,r.rank);assert.equal(me.bestCleared,r.cleared);
    assert.equal(me.clearedTied,r.tied);
  }
  const {me}=await read('clear_user_5');
  assert.equal(me.bestCleared,0);assert.equal(me.clearedRank,null);
  const rename=await (await worker.dispatchFetch(url+'api/leaderboard',{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({playerId:'clear_user_34',nickname:'同一玩家',onlyRename:true})
  })).json();
  assert.equal(rename.clearedBoard[1].name,'同一玩家');assert.equal(rename.me.clearedRank,1);
  assert.equal(rename.clearedBoard.length,4);
});

test('the private clear rank remains exact outside the top 30 even in a 31-way tie',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const writes=[];
  for(let i=0;i<33;i++){
    const id='stage_player_'+String(i).padStart(2,'0');
    writes.push(db.prepare('INSERT INTO leaderboard (player_id,nickname,best_score,updated_at) VALUES (?,?,?,?)')
      .bind(id,'过关玩家'+i,40000000,i));
    writes.push(db.prepare('INSERT INTO classic_progress_v2 VALUES (?,?)').bind(id,i<31?20:19));
  }
  await db.batch(writes);
  for(const [end,rank] of [[30,1],[31,32],[32,32]]){
    const id='stage_player_'+end;
    const result=await (await worker.dispatchFetch(url+'api/leaderboard?playerId='+id)).json();
    assert.equal(result.me.clearedRank,rank);
    assert.equal(result.me.clearedTied,true);
    assert.equal(result.me.bestCleared,end===30?20:19);
    assert.equal(result.clearedBoard.length,30);
    assert.ok(result.clearedBoard.every(r=>r.playerId!==id&&r.rank===1&&r.tied));
    assert.equal(result.clearedBoard.at(-1).playerId,'stage_player_29');
  }
});

test('a complete offline continuation ranks all five results and never sums duplicated or stale clears',async t=>{
  const {url,worker}=await startLocal();t.after(()=>worker.dispose());
  const playerId='returning_player_1',nickname='跨局闯关';
  const submit=async(progress,patch={})=>{
    const r=await worker.dispatchFetch(url+'api/leaderboard',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({playerId,nickname,progress,
        score:26000,streak:2,runFlips:5,singleFlips:5,singleScore:7000,...patch})});
    assert.equal(r.status,200);return r.json();
  };
  // Stages 2 and 3 together are still below the fresh-run gate at stage 3.
  const goals=[1000,1500,4000,12000].map((points,i)=>({points,count:i===3?2:1,caps:0,capChain:0}));
  const proof={version:3,continuedAt:1,offset:0,total:26000,bottlePoints:18500,ratings:[0,0,0,0],goals};
  const fresh={version:2,total:1500,bottlePoints:1000,ratings:[0],goals:goals.slice(0,1)};
  for(const bad of [{offset:-1},{offset:1},{offset:'0'},{continuedAt:0},{continuedAt:3},{continuedAt:4},
      {continuedAt:null},{version:2},{goals:goals.with(3,{...goals[3],count:1})},
      {goals:goals.with(2,{...goals[2],points:3999})},{bottlePoints:18501},{total:26001}]){
    const data=await submit({...proof,...bad},{throwOnly:true});
    assert.equal(data.me.bestCleared,0);assert.deepEqual(data.clearedBoard,[]);
  }
  const top=await submit(proof);
  for(const board of ['singleBoard','spinBoard','totalBoard','streakBoard','clearedBoard']){
    assert.equal(top[board][0].playerId,playerId);
  }
  assert.equal(top.me.bestCleared,4);assert.equal(top.me.clearedRank,1);
  assert.equal(top.totalBoard[0].cleared,4);assert.equal(top.me.bestScore,26000);
  assert.equal(top.me.bestStreak,2);assert.equal(top.me.bestThrow.score,7000);assert.equal(top.me.bestSingleFlips,5);
  for(const report of [proof,fresh,null]){
    const retry=await submit(report,{throwOnly:true});
    assert.deepEqual(retry.clearedBoard,top.clearedBoard);
    assert.equal(retry.stats.totalGames,top.stats.totalGames);
  }
  const tie=await submit(proof,{playerId:'returning_player_2',score:99999});
  assert.equal(tie.clearedBoard.length,2);
  assert.ok(tie.clearedBoard.every(r=>r.cleared===4&&r.rank===1&&r.tied));
  const ahead=await submit(fresh,{score:200000});
  assert.equal(ahead.me.bestScore,200000);assert.equal(ahead.me.bestCleared,4);assert.equal(ahead.me.clearedRank,1);
  assert.equal(ahead.totalBoard[0].cleared,4);assert.equal(ahead.me.clearedTied,true);
  assert.doesNotMatch(JSON.stringify(ahead),/goals|ratings|legacyJourney|continuedAt|bottlePoints/);
});

test('missing old scores require the same player’s previous clears and keep higher totals untouched',async t=>{
  const {url,worker,db}=await startLocal();t.after(()=>worker.dispose());
  const post=async(playerId,patch={})=>{
    const r=await worker.dispatchFetch(url+'api/leaderboard',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({playerId,nickname:'历史进度',score:90000,runFlips:4,streak:8,singleFlips:4,singleScore:8000,...patch})});
    assert.equal(r.status,200);return r.json();
  };
  const player='prior_player_1',other='prior_player_2';
  const landing=points=>({count:1,points,caps:0,capChain:0});
  const first={version:2,total:1500,bottlePoints:1000,ratings:[0],goals:[landing(1000)]};
  const next={version:3,offset:1,continuedAt:1,total:2500,bottlePoints:1500,ratings:[0],goals:[landing(1500)]};
  const third={version:3,offset:2,continuedAt:2,total:6000,bottlePoints:4000,ratings:[0],goals:[landing(4000)]};
  const base=await post(player,{progress:first});
  assert.equal(base.me.bestCleared,1);
  assert.equal((await post(other,{progress:next})).me.bestCleared,0);
  assert.equal((await post(player,{progress:third,throwOnly:true})).me.bestCleared,1);
  const second=await post(player,{progress:next,throwOnly:true});
  assert.equal(second.me.bestCleared,2);assert.equal(second.me.bestScore,90000);
  assert.equal(second.totalBoard[0].updatedAt,base.totalBoard[0].updatedAt);
  assert.equal(second.me.bestStreak,8);assert.equal(second.stats.totalGames,base.stats.totalGames+1);
  assert.equal((await post(player,{progress:third,throwOnly:true})).me.bestCleared,3);
  await db.prepare('INSERT INTO classic_progress VALUES (?,1)').bind(other).run();
  const tied=await post(other,{progress:third,throwOnly:true});
  assert.equal(tied.me.clearedRank,1);assert.equal(tied.me.clearedTied,true);
  assert.equal(tied.me.bestCleared,3);
  assert.equal(await db.prepare('SELECT cleared FROM classic_progress WHERE player_id=?').bind(other).first('cleared'),1);
});

test('legacy unranked journey progress imports once, including a new offline clear, without extra points',async t=>{
  const {url,worker}=await startLocal();t.after(()=>worker.dispose());
  const id='legacy_journey_1';
  const post=async(patch={})=>{
    const r=await worker.dispatchFetch(url+'api/leaderboard',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({playerId:id,nickname:'旧存档',score:50000,streak:5,singleFlips:4,singleScore:7200,throwOnly:true,...patch})});
    assert.equal(r.status,200);return r.json();
  };
  const opening={version:2,total:2000,bottlePoints:1000,ratings:[100],goals:[{count:1,caps:0,capChain:0,points:1000}]};
  const journey={from:1,cleared:4};
  const fifth={version:3,offset:4,continuedAt:4,total:30000,bottlePoints:18000,ratings:[100],
    goals:[{points:18000,count:1,caps:0,capChain:0}]};
  const denied=await post({legacyJourney:journey,progress:fifth});
  assert.equal(denied.me.bestCleared,0);
  const baseline=await post({progress:opening});
  assert.equal(baseline.me.bestCleared,1);
  for(const bad of [{from:0},{from:2},{cleared:21},{cleared:2.5},{cleared:'4'},{from:-1}]){
    assert.equal((await post({legacyJourney:{...journey,...bad},progress:fifth})).me.bestCleared,1);
  }
  const upgraded=await post({legacyJourney:journey});
  assert.equal(upgraded.me.bestCleared,4);assert.equal(upgraded.me.clearedRank,1);
  assert.equal(upgraded.totalBoard[0].cleared,4);assert.equal(upgraded.me.bestScore,50000);
  assert.deepEqual(upgraded.streakBoard,baseline.streakBoard);assert.deepEqual(upgraded.spinBoard,baseline.spinBoard);
  assert.deepEqual(upgraded.singleBoard,baseline.singleBoard);assert.equal(upgraded.stats.totalGames,baseline.stats.totalGames);
  assert.equal(upgraded.totalBoard[0].updatedAt,baseline.totalBoard[0].updatedAt);
  assert.equal((await post({legacyJourney:journey})).me.bestCleared,4);
  const next=await post({progress:fifth});
  assert.equal(next.me.bestCleared,5);assert.equal(next.totalBoard[0].cleared,5);
  const stale=await post({legacyJourney:journey,progress:opening});
  assert.equal(stale.me.bestCleared,5);
  const offline={playerId:'legacy_journey_2',legacyJourney:{...journey,previous:opening},progress:fifth};
  const joined=await post(offline);
  assert.equal(joined.me.bestCleared,5);assert.equal(joined.me.clearedRank,1);assert.ok(joined.me.clearedTied);
  assert.equal(joined.me.bestScore,50000);assert.equal(joined.clearedBoard.length,2);
  const incorrect=await post({...offline,playerId:'legacy_journey_3',
    legacyJourney:{...journey,previous:{...opening,total:1234}}});
  assert.equal(incorrect.me.bestCleared,0);
});
