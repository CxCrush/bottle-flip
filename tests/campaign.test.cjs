const test=require('node:test');
const assert=require('node:assert/strict');
const {CLASSIC_STAGES:stages,LEGACY_STAGES,ROUTE_VERSION,upgradeRoute,createCampaign,flipControls,clearedStages}=require('../src/campaign.js');
const {createClassicCore,classicVessels}=require('../src/classic-core.js');

function arena({index=0,score=stages[index].at,record=0,saved={}}={}){
  const world={tableY:580,deskLeft:18,deskRight:412,launchX:104,horizScale:.56};
  const bottle={state:'ready',x:290,braked:true},run={score,hearts:3,coasterX:290,coasterHalfW:44};
  const records={bestCleared:record,...structuredClone(saved)};
  const c=createCampaign({world,bottle,run,records});
  const f=createClassicCore({world,bottle,course:c,gear:()=>({v:classicVessels()[0],fill:.35}),
    resolveAttempt(){bottle.state='finished'}});
  c.s.cleared=index;c.ready();
  const standing={stuck:true,turns:4,perfect:true,onPad:true,points:3000};
  const attempt=(options={},duration=0,offset=0,gateHit=false)=>{
    if(c.s.result)c.ready();
    assert.equal(c.launch(),true);
    bottle.state='air';c.step(duration);bottle.x=run.coasterX+offset;
    if(gateHit)c.s.gateHit=true;
    bottle.state='celebrating';
    return c.resolve({...standing,...options});
  };
  return {c,s:c.s,f,world,bottle,run,records,attempt,standing};
}

test('ordinary gravity is stage one and accepts swipes from the very first toast',()=>{
  const {run,c,s,attempt,standing,f,bottle}=arena();
  assert.equal(stages.length,20);
  assert.equal(c.stage().name,'普通重力');assert.equal(c.number(s.index),'01');
  assert.equal(c.nextBoost(),4);assert.equal(c.unlocked(),0);
  assert.equal(s.notice,'');assert.ok(s.intro);assert.equal(run.score,0);
  c.step(1);assert.equal(s.phase,1);
  const a=attempt({points:999});assert.equal(a.clear,false);assert.equal(s.intro,0);
  assert.equal(s.tally.points,999);assert.equal(c.fraction(),.999);
  const first=attempt({points:1});assert.equal(first.unlock,0);assert.equal(first.slow,1);
  assert.equal(c.unlocked(),0);assert.equal(run.score,1000+first.bonus);
  assert.equal(c.resolve(standing),null);assert.equal(c.launch(),false);
  f.reset();c.ready();assert.ok(s.intro);assert.equal(s.notice,'');
  assert.equal(c.stage().name,'月面初航');assert.equal(c.number(s.index),'02');
  assert.equal(s.tally.points,0);assert.equal(s.cleared,1);
  c.step(6);c.ready();assert.equal(s.intro,0);
  assert.equal(f.launch(f.vector(60,0)),true);assert.equal(c.report().ratings.length,1);
  assert.equal(bottle.state,'air');
});

test('a single enormous initial throw grants exactly one clear and never unlocks spin early',()=>{
  const {c,s,attempt}=arena();
  const first=attempt({points:1200000});assert.ok(first.clear);assert.equal(c.unlocked(),0);
  c.ready();assert.ok(s.intro);assert.equal(s.index,1);assert.equal(s.cleared,1);
  const moon=attempt();assert.equal(moon.unlock,4);
  assert.equal(c.canBoost(8),false);assert.equal(s.cleared,2);
  assert.equal(clearedStages(c.report(),c.report().total),2);
});

test('a single-shot threshold cannot be assembled from other throws, awards or the entry score',()=>{
  for(const index of [1,2,4]){
    const {c,s,run,bottle,attempt}=arena({index,score:9999999});
    const v=stages[index];
    bottle.stopped=true;
    for(let i=0;i<2;i++){
      const miss=attempt({points:v.target-1});
      assert.equal(miss.hit,false);assert.match(miss.hint,/差 1 分/);
      assert.equal(s.tally.points,0);assert.equal(s.cleared,index);
      assert.equal(c.fraction(),0);assert.equal(s.intro,0);
    }
    assert.equal(run.score,9999999+2*(v.target-1));
    const exact=attempt({points:v.target});
    assert.ok(exact.clear);assert.equal(c.fraction(),1);
    assert.equal(s.history[0].tally.points,v.target);
    c.ready();assert.equal(s.tally.points,0);
    assert.equal(s.history[0].tally.points,v.target);
  }
});

test('a 2-turn clear and a centered 4-turn clear share a floor, with different performance payouts',()=>{
  for(const [turns,offset,value,parts] of [[2,44,65,[15,30,20,0]],[4,0,100,[30,30,40,0]],[9,0,100,[30,30,40,0]]]){
    const {run,c,s,attempt}=arena();
    const opening=attempt({points:1000});
    const r=attempt({turns},0,offset);
    assert.equal(r.base,1000);
    assert.deepEqual(r.score.parts,parts);
    assert.equal(r.score.value,value);
    assert.equal(r.performance,10*value);
    assert.equal(run.score,1000+opening.bonus+r.points+r.base+r.performance);
    assert.equal(s.performance,opening.performance+r.performance);assert.equal(s.bonus,opening.bonus+r.bonus);
    assert.deepEqual(c.report(),{version:ROUTE_VERSION,total:run.score,bottlePoints:4000,ratings:[opening.score.value,value],
      goals:[{points:1000,count:1,caps:0,capChain:0},{points:3000,count:1,caps:0,capChain:0}]});
    assert.equal(clearedStages(c.report(),run.score),2);
  }
});

test('a confirmed landing short of the objective still pays every bottle point with no progress',()=>{
  const {run,c,s,attempt}=arena();
  const opening=attempt({points:1000});
  const miss=attempt({turns:1,points:240});
  assert.equal(miss.hit,false);assert.equal(miss.bonus,0);assert.equal(run.score,1240+opening.bonus);
  assert.equal(s.cleared,1);assert.equal(c.report().ratings.length,1);
  const fall=attempt({stuck:false,points:0});
  assert.equal(fall.clear,false);assert.equal(run.score,1240+opening.bonus);
  assert.equal(c.unlocked(),0);
  const retry=attempt({turns:2});
  assert.equal(retry.clear,true);assert.equal(retry.score.value,85);
  assert.equal(c.report().bottlePoints,4240);
});

test('a timed stage starts on release, excludes celebrations, averages only hits and counts a buzzer beater',()=>{
  const {c,s,attempt,bottle,run}=arena({index:3});
  assert.ok(s.intro);c.step(25);assert.equal(s.remaining,10);assert.equal(s.intro,0);c.step(20);
  assert.equal(s.remaining,10);assert.equal(s.started,false);
  const a=attempt({turns:2,points:6000},2,44);
  assert.equal(a.added,1);assert.equal(s.tally.count,1);assert.equal(s.remaining,9);
  c.step(45);assert.equal(s.remaining,9);
  bottle.state='ready';c.ready();c.step(8.8);
  const b=attempt({turns:4,points:6000},2);
  assert.equal(b.clear,true);assert.equal(s.remaining,0);
  assert.deepEqual(b.score.parts,[18,24,24,0]);
  assert.equal(b.base,4000);assert.equal(b.performance,2640);assert.equal(run.score,12000+12000+6640);
});

test('a timed goal can take more than its minimum count without unlimited time extensions',()=>{
  const {c,s,attempt}=arena({index:3});
  assert.equal(attempt({},2).added,1);
  assert.equal(attempt({},2).clear,false);assert.equal(s.remaining,7);
  assert.match(c.status(),/还差 6,000 分/);assert.equal(s.tally.count,2);
  assert.equal(attempt({points:5999},2).clear,false);assert.equal(s.remaining,5);
  assert.equal(attempt({points:1},2).clear,true);
  assert.equal(s.tally.count,4);assert.equal(s.tally.points,12000);
  assert.equal(s.extensions,1);assert.equal(s.remaining,3);
});

test('timeouts discard the current attempt and breaking a chain removes its rating but keeps bottle points',()=>{
  const {c,s,attempt,bottle,run}=arena({index:8});
  const zero={count:0,points:0,caps:0,capChain:0};
  attempt({turns:1,cap:true},2);bottle.state='ready';c.ready();c.step(15);
  assert.deepEqual(s.tally,zero);assert.equal(s.expired,true);assert.equal(s.remaining,12);
  assert.equal(run.hearts,3);assert.equal(run.score,253000);assert.deepEqual(s.marks,[0,0,0]);
  assert.equal(s.cleared,8);assert.equal(s.extensions,0);
  attempt({turns:1,cap:true},1);assert.equal(s.expired,false);
  const missed=attempt({onPad:false},2,80);
  assert.equal(missed.hit,false);assert.ok(missed.broke);
  assert.deepEqual(s.tally,zero);assert.equal(run.score,259000);assert.deepEqual(s.marks,[0,0,0]);
  assert.equal(s.extensions,1);assert.match(c.status(),/断连/);
  for(let i=0;i<3;i++)assert.equal(attempt({turns:8,points:50000},1).clear,false);
  assert.equal(s.extensions,2);assert.equal(s.tally.points,150000);
  assert.equal(c.capNeeded(),true);assert.match(c.status(),/倒立 0\/1/);
  const r=attempt({turns:8,cap:true,points:50000},1);
  assert.equal(r.clear,true);assert.equal(r.score.parts[0],24);assert.ok(r.score.parts[3]>0);
  assert.equal(r.hearts,1);
});

test('a high score cannot replace valid consecutive hits, even after a short throw',()=>{
  const {s,attempt,run}=arena({index:5});
  const ring=(options={})=>attempt({points:35000,...options},1,0,true);
  assert.equal(ring().clear,false);
  assert.equal(ring({stuck:false,short:true,points:0}).broke,true);
  assert.equal(s.tally.count,0);assert.equal(run.score,85000);
  assert.equal(ring().clear,false);
  assert.equal(attempt({points:100000}).broke,true);
  assert.equal(s.tally.points,0);assert.equal(run.score,220000);
  assert.equal(ring({points:18000}).clear,false);
  assert.equal(ring({points:16999}).clear,false);
  assert.equal(ring({points:200}).clear,true);
  assert.equal(s.tally.count,3);
});

test('a cap quota counts separate valid ice stops and excludes high-scoring off-target caps',()=>{
  const {c,s,attempt,bottle,run}=arena({index:9});
  const slide=(cap,onPad=true)=>attempt({points:100000,cap,onPad},1,0,true);
  assert.equal(slide(true).hit,false);
  bottle.stopped=true;
  assert.equal(slide(true).clear,false);assert.equal(s.tally.caps,1);
  assert.equal(slide(true,false).hit,false);assert.equal(s.tally.caps,1);
  assert.equal(slide(false).clear,false);assert.equal(s.tally.capChain,0);
  assert.equal(slide(false).clear,false);assert.equal(s.tally.points,300000);
  assert.equal(c.capNeeded(),true);assert.equal(run.score,880000);
  assert.equal(slide(true).clear,true);assert.equal(s.tally.caps,2);
  assert.equal(s.tally.capChain,1);assert.equal(s.tally.points,400000);
});

test('gold cues start after a rebound and an optional cap target still allows a green lock',()=>{
  const {c,bottle}=arena({index:6});
  assert.ok(c.capNeeded());assert.equal(c.aimCap(),false);
  bottle.bounced=true;
  assert.ok(c.aimCap());assert.equal(c.aimCap('upright'),false);
  assert.equal(arena({index:11}).c.aimCap('upright'),true);
  assert.equal(arena({index:8}).c.aimCap('upright'),false);
});

test('only consecutive caps pass the moving low-gravity pad stage',()=>{
  const {c,s,attempt}=arena({index:11});
  const cap=()=>attempt({points:300000,turns:4.5,cap:true});
  assert.ok(c.capNeeded());assert.equal(cap().clear,false);
  const upright=attempt({points:300000,turns:5});
  assert.ok(upright.broke);assert.match(upright.hint,/倒立/);
  assert.equal(s.tally.capChain,0);assert.equal(s.tally.points,0);
  assert.equal(cap().clear,false);assert.ok(cap().clear);
});

test('practice preserves the moving pad phase and cap target and cannot farm rewards or pass a locked boost',()=>{
  const {c,s,bottle,f,run,records}=arena({score:0,record:2});
  assert.equal(f.vector(65,0,16).extra,0);
  assert.equal(f.launch({...f.vector(65,0,4),extra:8}),false);
  c.reset(true,{stage:12,phase:2.25,cap:true});
  const start=run.coasterX;
  assert.ok(c.capNeeded());assert.equal(c.unlocked(),4);
  c.step(5);assert.equal(s.phase,2.25);
  c.launch();bottle.state='air';c.step(2);
  s.gateHit=true;bottle.x=run.coasterX;
  const hit=c.resolve({stuck:true,cap:true,turns:4.5,onPad:true,points:55500});
  assert.equal(hit.hit,true);assert.equal(hit.clear,false);assert.equal(s.cleared,0);
  assert.equal(s.bonus,0);assert.equal(c.report(),null);
  bottle.state='ready';c.ready();
  assert.equal(run.coasterX,start);assert.equal(s.phase,2.25);assert.equal(c.unlocked(),4);
  assert.equal(records.bestCleared,2);
});

test('the same good throw earns more performance points when there is more time left',()=>{
  function finish(wait){
    const {c,bottle,attempt}=arena({index:3});
    attempt({points:6000},2);c.ready();bottle.state='ready';c.step(wait);
    return attempt({points:6000},2);
  }
  const fast=finish(0),slow=finish(5);
  assert.equal(fast.base,slow.base);assert.deepEqual(fast.score.parts.slice(0,3),slow.score.parts.slice(0,3));
  assert.equal(fast.score.parts[3],14);assert.equal(slow.score.parts[3],4);
  assert.equal(fast.performance-slow.performance,400);
});

test('the former finale still needs five consecutive valid landings, a million points and three caps to finish',()=>{
  const {c,s,attempt,run}=arena({index:12});
  const pass=(cap=false,points=200000,dt=1)=>attempt({cap,turns:cap?4.5:4,points},dt,0,true);
  assert.equal(attempt({turns:4}).hit,false,'no ring crossing');
  pass();pass();assert.ok(c.capNeeded());pass(true);pass(true);
  assert.equal(pass().clear,false);assert.match(c.status(),/连续倒立中断/);
  assert.equal(s.tally.points,1000000);assert.equal(s.tally.count,5);
  assert.equal(s.tally.caps,2);assert.equal(s.tally.capChain,0);assert.ok(c.capNeeded());
  pass(true);assert.ok(attempt({turns:8}).broke);
  assert.equal(s.tally.points,0);assert.equal(s.tally.caps,0);assert.equal(c.capNeeded(),false);
  pass(true,300000,25);
  assert.equal(s.expired,true);assert.equal(s.cleared,12);assert.equal(s.tally.capChain,0);
  assert.equal(run.score,1200000+3000+1200000+3000+300000);
  for(let i=0;i<4;i++)assert.equal(pass(true).clear,false);
  assert.equal(pass(true,199999).clear,false);assert.equal(s.tally.points,999999);
  const end=pass(true,1);
  assert.equal(end.hearts,6);assert.equal(end.final,false);assert.equal(s.cleared,13);
  c.ready();assert.equal(s.notice,'');assert.equal(c.stage().name,'月影穿梭');
});

test('the new finale checks total caps and ending caps separately, then celebrates once',()=>{
  const {c,s,attempt}=arena({index:19});
  const pass=(cap=true)=>attempt({cap,turns:cap?11.5:11,points:550000},2,0,true);
  for(const cap of [true,false,false,false,true,true,true])assert.equal(pass(cap).clear,false);
  assert.equal(s.tally.points,3850000);assert.equal(s.tally.caps,4);assert.equal(s.tally.capChain,3);
  assert.equal(c.fraction()<1,true);
  const end=pass();assert.equal(end.clear,true);assert.equal(end.hearts,6);assert.equal(end.final,true);
  c.ready();assert.equal(s.notice,'final');assert.equal(s.intro,0);
  c.accept();c.ready();assert.equal(s.notice,'');assert.equal(s.cleared,20);
  assert.equal(c.stage(),null);
});

test('the wind changes after valid landings and practice restores the actual direction',()=>{
  const {c,s,f,attempt,bottle}=arena({index:15,record:15});
  const left=f.vector(65,20,4);assert.ok(left.ax<0);
  attempt({turns:6});c.ready();
  const second=c.sample(),right=f.vector(65,20,4);
  assert.equal(right.ax,-left.ax);assert.equal(second.reverse,true);
  const pad=c.preview(right,f.getMassProps().comH).pad;
  attempt({turns:6,onPad:false});c.ready();assert.equal(c.wind(),-48);
  assert.equal(s.tally.count,0);
  bottle.state='ready';c.reset(true,second);c.step(7);
  assert.equal(c.wind(),48);
  assert.equal(c.preview(f.vector(65,20,4),f.getMassProps().comH).pad,pad);
});

test('each permanent gear unlock requires a first clear, surviving restarts and normal game over',()=>{
  for(const [best,max] of [[0,0],[1,0],[2,4],[3,4],[4,8],[6,8],[7,12],[9,12],[10,16],[20,16]]){
    const {c,f,run}=arena({score:0,record:best});
    assert.equal(c.unlocked(),max);assert.equal(c.canBoost(6),false);
    for(const n of flipControls.boosts){
      assert.equal(f.vector(72,0,n).extra,n<=max?n:0);
    }
    run.over=true;c.reset();assert.equal(c.unlocked(),max);
    c.reset(true);assert.equal(c.unlocked(),max);
  }
  const {c,attempt}=arena({index:1,record:2});assert.equal(attempt().unlock,0);
});

test('legacy bests and saved practice targets advance once without awarding progress to old scores',()=>{
  for(const [old,next] of [[0,0],[1,2],[3,4],[6,7],[9,10],[12,13],[null,0],[999,0]]){
    const journal={last:{classic:{course:{stage:11,phase:2.5,cap:true}}},
      drills:{classic:{signature:JSON.stringify([80,2,4,[0,35],null,null,.4,{stage:11,phase:2.5,cap:true}]),mask:5}}};
    const data={bestCleared:old,classic:7400000,trainingV1:journal,progressPending:{ratings:[50]}};
    upgradeRoute(data);upgradeRoute(data);
    assert.equal(data.bestCleared,next);assert.equal(data.classic,7400000);assert.equal(data.routeVersion,2);
    assert.equal(journal.last.classic.course.stage,12);assert.equal(journal.last.classic.course.phase,2.5);
    assert.equal(JSON.parse(journal.drills.classic.signature).at(-1).stage,12);
    assert.equal(journal.drills.classic.mask,5);
    assert.deepEqual(data.progressPending,{ratings:[50]});
  }
});

test('waiting for a score gate cannot unlock boost early and old scores never imply new progress',()=>{
  assert.equal(clearedStages(null,9999999),0);
  const bonus=(v,rating)=>v.bonus+Math.round(v.bonus*rating/100);
  let sum=1500000,ratings=[];
  LEGACY_STAGES.forEach((v,i)=>{
    assert.ok(!i||LEGACY_STAGES[i-1].at<v.at);
    const rating=75+i;
    ratings.push(rating);sum+=bonus(v,rating);
    const report={ratings,bottlePoints:1500000,total:sum};
    assert.equal(clearedStages(report,sum),i+2);
    assert.equal(clearedStages({...report,total:sum+1},sum+1),0);
    assert.equal(clearedStages(report,sum-1),0);
    assert.equal(clearedStages({...report,ratings:[-1]},sum),0);
  });
  assert.equal(clearedStages({bottlePoints:999,total:2999,ratings:[100]},1000000),0);
});

test('ring preview agrees with the physical crossing on both edges of the gate, including boosted wind',()=>{
  for(const [index,points] of [[5,[[44,5],[66,17],[66,20],[66,23],[71,62],[74,74]]],
    [9,[[40,26],[63,-28],[63,23],[63,26],[65,-31],[65,-30]]],
    [12,[[40,44],[46,26],[63,41],[64,56],[66,17],[69,83]]]]){
    for(const [power,aim] of points)for(const extra of [0,4,16]){
      const {c,s,bottle,f}=arena({index,record:12});
      f.reset();
      const shot=f.vector(power,aim,extra);
      const preview=c.preview(shot,f.getMassProps().comH);
      assert.equal(f.launch(shot),true);
      for(let n=0;n<120&&s.gateHit===null&&bottle.state==='air';n++)f.step(.05);
      assert.equal(preview.through,s.gateHit,[index,power,aim,extra].join('/'));
    }
  }
});

test('an ice landing needs the manual stop, while the extra heart shares the normal six-heart cap',()=>{
  const {c,f,attempt,bottle}=arena({index:4});
  assert.equal(attempt({points:18000}).clear,false);
  bottle.stopped=true;const r=attempt({points:18000});
  assert.equal(r.clear,true);assert.equal(r.hearts,1);
  assert.equal(f.heartReward(100000,2,r.hearts).gain,3);
  assert.equal(f.heartReward(200000,5,r.hearts).gain,1);
  assert.equal(f.heartReward(1000,1,6).gain,5);
  assert.equal(f.heartReward(200000,6,r.hearts),null);
});

test('continuing a historical rank takes no unverified points and can clear beyond fresh-run gates',()=>{
  const {c,records,run,s,attempt}=arena({record:1});
  assert.equal(c.resumeIndex(),1);
  c.reset(false,null,c.resumeIndex());c.ready();
  assert.equal(s.index,1);assert.ok(s.ranked&&s.resuming);
  assert.equal(run.score,0);assert.equal(s.cleared,1);
  assert.equal(s.history.length,0);assert.equal(c.report(),null);
  assert.equal(attempt({points:1499}).clear,false);
  const r=attempt({points:1500});
  assert.ok(r.clear);assert.equal(r.unlock,4);
  assert.equal(records.journeyCleared,2);assert.equal(records.bestCleared,1);
  assert.equal(s.history.length,1);assert.equal(c.report().offset,1);
  assert.equal(clearedStages(c.report(),run.score,1),2);
  assert.equal(clearedStages(c.report(),run.score),0);
  assert.equal(run.score,2999+r.bonus);
  assert.ok(run.score<stages[2].at);
  c.ready();assert.equal(s.index,2);
  assert.equal(c.resumeIndex(),2);assert.ok(c.canBoost(4));
  assert.equal(s.tally.points,0);
  assert.throws(()=>c.reset(false,null,3),/not unlocked/);
  assert.throws(()=>c.reset(false,null,-1),/not unlocked/);
  assert.equal(s.index,2);
  // Starting over still requires every score gate and submitted rating.
  run.score=0;c.reset();c.ready();
  assert.ok(s.ranked);assert.equal(s.cleared,0);assert.equal(c.report(),null);
  assert.equal(attempt({points:1000,turns:1,perfect:false,onPad:false},0,95).slow,0);
  assert.equal(attempt({points:1500,turns:2,perfect:false,onPad:false},0,95).unlock,0);
  assert.ok(run.score<stages[2].at);
  c.ready();assert.equal(s.index,-1);assert.equal(c.progress(),2);
  assert.equal(clearedStages(c.report(),run.score),2);
});

test('opening gift is only for a first clear, replay zero is unranked, practice does not consume the gift',()=>{
  const {c,s,records,run,attempt}=arena();
  assert.equal(c.resumeIndex(),null);
  c.reset(true,{stage:0});c.ready();
  assert.ok(!attempt().clear);assert.equal(c.progress(),0);assert.equal(c.report(),null);
  run.score=0;c.reset();c.ready();assert.match(c.extraReward(c.stage()),/慢镜/);
  assert.equal(attempt({points:1000}).slow,1);
  assert.equal(records.journeyCleared,1);assert.equal(c.resumeIndex(),1);
  run.score=0;c.reset(false,null,0);c.ready();
  assert.equal(s.index,0);assert.equal(s.ranked,false);assert.ok(s.replay);
  assert.equal(c.extraReward(c.stage()),'');
  assert.equal(attempt({points:1000}).slow,0);assert.equal(c.report(),null);
  records.bestCleared=7;
  assert.equal(c.progress(),7);assert.equal(c.unlocked(),12);
  run.score=0;c.reset(false,null,0);c.ready();
  assert.equal(attempt({points:1100}).slow,0);
  assert.equal(c.resumeIndex(),7);assert.equal(records.bestCleared,7);
  assert.equal(c.unlocked(),12);
});

test('a saved final challenge resets quotas and clocks and completes only its own grade',()=>{
  const {c,s,records,attempt,run}=arena({record:19});
  c.reset(false,null,c.resumeIndex());c.ready();
  assert.equal(s.index,19);assert.equal(s.started,false);assert.equal(s.remaining,30);
  assert.equal(run.score,0);assert.ok(c.canBoost(16));
  const hit=()=>attempt({cap:true,turns:11.5,points:500000},2,0,true);
  hit();hit();assert.equal(s.tally.caps,2);
  run.score=0;c.reset(false,null,c.resumeIndex());c.ready();
  assert.equal(s.tally.count,0);assert.equal(s.tally.capChain,0);
  assert.equal(s.remaining,30);assert.equal(s.started,false);
  for(let i=0;i<6;i++)assert.ok(!hit().clear);
  assert.ok(hit().final);c.ready();
  assert.equal(s.history.length,1);assert.equal(s.notice,'final');
  assert.equal(c.progress(),20);assert.equal(records.bestCleared,19);
  assert.equal(c.resumeIndex(),null);assert.equal(clearedStages(c.report(),run.score,19),20);
  c.accept();c.ready();assert.equal(s.index,-1);assert.equal(s.notice,'');
});

test('a retry restores the clear total, drops unfinished throws and never repeats a stage reward',()=>{
  const {c,run,records,s,attempt}=arena();
  const first=attempt({points:49000});
  assert.equal(first.bonus,1000);assert.equal(c.savedScore(),50000);
  const before=structuredClone(records.checkpoint);
  const resume=()=>{c.reset(false,null,c.resumeIndex());c.ready()};
  for(let n=0;n<3;n++){
    resume();
    assert.ok(s.ranked&&s.resuming&&!s.replay);
    assert.equal(run.score,50000);assert.equal(c.newThrowPoints(),0);
    assert.equal(c.report(),null);assert.equal(s.index,1);
    assert.equal(attempt({points:8000,turns:1}).clear,false);
    assert.equal(run.score,58000);assert.equal(c.newThrowPoints(),8000);
    assert.equal(c.savedScore(),50000);assert.deepEqual(records.checkpoint,before);
  }
  resume();
  const second=attempt({points:1500});
  assert.equal(run.score,50000+1500+second.bonus);
  const previous=structuredClone(records.checkpoint);
  assert.equal(previous.total,run.score);assert.equal(previous.bottlePoints,50500);
  assert.deepEqual(previous.ratings,[100,100]);
  assert.equal(s.history.length,1);assert.equal(c.stageResult(0).score.grade,'S');
  const third=attempt({points:4000});
  assert.ok(third.clear);
  assert.equal(run.score,previous.total+4000+third.bonus);
  assert.equal(c.newThrowPoints(),5500);
  const recorded=structuredClone(records.checkpoint);
  assert.deepEqual(recorded,c.report());
  assert.equal(recorded.bottlePoints,54500);assert.equal(recorded.version,3);
  assert.equal(recorded.offset,0);assert.equal(recorded.continuedAt,1);
  assert.deepEqual(recorded.ratings,[100,100,100]);
  assert.equal(clearedStages(recorded,run.score),3);
  assert.ok(!attempt({points:5000}).clear);
  assert.deepEqual(records.checkpoint,recorded);
  const restored=arena({saved:{...records,bestCleared:3,bestTotalScore:run.score}});
  restored.c.reset(false,null,restored.c.resumeIndex());restored.c.ready();
  assert.equal(restored.run.score,recorded.total);assert.equal(restored.s.index,3);
  assert.equal(restored.s.tally.count,0);assert.equal(restored.s.remaining,10);
  assert.equal(restored.c.stageResult(2).score.grade,'S');
  assert.equal(restored.c.report(),null);
  for(let i=0;i<2;i++)restored.attempt({points:6000});
  const proof=restored.c.report();
  assert.equal(proof.continuedAt,1);assert.equal(proof.bottlePoints,66500);
  assert.equal(clearedStages(proof,restored.run.score),4);
});

test('a higher score can replace the same checkpoint, never an earlier stage or an unranked replay',()=>{
  const {c,run,records,attempt}=arena();
  const restart=from=>{run.score=0;c.reset(false,null,from);c.ready()};
  attempt({points:12000});
  const original=c.savedScore();
  restart();attempt({points:1000});assert.equal(c.savedScore(),original);
  restart();attempt({points:14000});assert.equal(c.savedScore(),original+2000);
  restart();attempt({points:1000});attempt({points:1500});
  const two=structuredClone(records.checkpoint);
  assert.equal(two.total,run.score);assert.ok(two.total<original);
  assert.equal(c.resumeIndex(),2);
  restart();attempt({points:999999});assert.deepEqual(records.checkpoint,two);
  restart(1);attempt({points:999999});attempt({points:999999});
  assert.equal(c.report(),null);assert.deepEqual(records.checkpoint,two);assert.equal(c.progress(),2);
  restart(c.resumeIndex());assert.equal(run.score,two.total);assert.equal(c.stage().name,'逆风着陆');
  assert.equal(c.newThrowPoints(),0);
});

test('local pre-ranking journeys upgrade once, with no guessed score or synthetic stage grades',()=>{
  const {records:original,attempt}=arena();
  attempt({points:4000});
  const progressPending=original.checkpoint;
  const profile={playerId:'former_player',routeVersion:2,bestCleared:1,bestTotalScore:900000,progressPending};
  const exact=arena({saved:profile});
  exact.c.reset(false,null,exact.c.resumeIndex());exact.c.ready();
  assert.equal(exact.run.score,5000);assert.equal(exact.s.index,1);
  assert.equal(exact.records.legacyJourney,undefined);
  const older=arena({saved:{...profile,journeyCleared:6}});
  assert.deepEqual(older.records.legacyJourney,{from:1,cleared:6,previous:progressPending});
  assert.equal(older.records.progressPending,null);
  assert.equal(older.records.bestCleared,6);assert.equal(older.records.checkpoint,undefined);
  older.c.reset(false,null,older.c.resumeIndex());older.c.ready();
  assert.equal(older.s.index,6);assert.equal(older.run.score,0);
  assert.equal(older.c.stageResult(0),null);assert.equal(older.c.canBoost(8),true);
  delete older.records.legacyJourney;
  const copy=arena({saved:older.records});
  assert.equal(copy.records.legacyJourney,undefined);assert.equal(copy.c.resumeIndex(),6);
  for(const invalid of [-1,1.5,'19',21]){
    const {c,records}=arena({saved:{...profile,journeyCleared:invalid,progressPending:null,
      checkpoint:{...progressPending,total:10000000}}});
    assert.equal(records.legacyJourney,undefined);assert.equal(c.resumeIndex(),1);assert.equal(c.savedScore(),0);
  }
});

test('a new cloud or tab checkpoint cannot alter the score in an active attempt',()=>{
  const {c,records,run,attempt}=arena();
  attempt({points:1500});
  c.reset(false,null,c.resumeIndex());c.ready();
  const active=c.s.carry;
  const other=arena();other.attempt({points:35000});
  c.keepCheckpoint(other.records.checkpoint);
  assert.equal(c.savedScore(),36000);assert.equal(run.score,active);
  const result=attempt({points:2000});
  assert.equal(c.report().total,active+result.points+result.bonus);
  assert.equal(c.report().bottlePoints,3500);assert.equal(clearedStages(c.report(),run.score),2);
  assert.equal(records.checkpoint.total,run.score);
});

test('an unsent 12-stage score survives the switch to twenty stages and later offline continuations',()=>{
  const old={total:55072,bottlePoints:53352,ratings:[72]};
  const {c,run,records,attempt}=arena({saved:{playerId:'old_rank_player',bestTotalScore:120000,
    bestCleared:2,journeyCleared:2,progressPending:old}});
  c.reset(false,null,c.resumeIndex());c.ready();
  assert.equal(c.stageResult(0),null);assert.equal(c.stageResult(1).score.grade,'B');
  assert.equal(run.score,old.total);assert.equal(c.s.index,2);
  const third=attempt({points:4000});
  const prefix=c.report();
  assert.equal(prefix.total,old.total+4000+third.bonus);
  assert.equal(prefix.bottlePoints,old.bottlePoints+4000);assert.deepEqual(prefix.legacy,old);
  assert.equal(clearedStages(prefix,120000),3);
  for(const patch of [{offset:1},{legacy:null},{legacy:{...old,total:55555}},{legacy:prefix}]){
    assert.equal(clearedStages({...prefix,...patch},120000),0);
  }
  c.reset(false,null,c.resumeIndex());c.ready();
  assert.equal(c.stageResult(1).score.value,72);assert.equal(c.stageResult(2).score.grade,'S');
  assert.equal(run.score,prefix.total);assert.ok(!attempt({points:6000}).clear);
  assert.ok(attempt({points:6000}).clear);
  assert.equal(clearedStages(records.checkpoint,120000),4);
  assert.equal(records.checkpoint.bottlePoints,old.bottlePoints+16000);
});

test('coaster tangency counts on both sides for every base and cap, but visible gaps and falls never count',()=>{
  const {bottle,world}=arena();
  const target={coasterX:270.25,coasterHalfW:24.5};
  for(const v of classicVessels()){
    const physics=createClassicCore({world,bottle,gear:()=>({v,fill:.35})});
    for(const cap of [false,true]){
      const radius=cap?v.rCap:v.rBase;
      Object.assign(bottle,{airSpin:(cap?4.5:4)*2*Math.PI,braked:true,maxWobbleDeg:7});
      const score=(x,success=true)=>{
        bottle.x=x;
        return physics.scoreLanding({...target,cap,success,streak:0});
      };
      const center=score(target.coasterX);
      assert.ok(center.onPad&&center.stuck);
      for(const side of [-1,1]){
        const edge=target.coasterX+side*(target.coasterHalfW+radius);
        for(const x of [edge,edge-side*.01]){
          const touch=score(x);
          assert.equal(touch.onPad,true,v.name+' '+(cap?'cap':'base')+' '+side);
          assert.equal(touch.points,center.points);assert.ok(touch.tags.includes('杯垫×1.5'));
        }
        const outside=score(edge+side*.01);
        assert.equal(outside.onPad,false);
        assert.equal(center.points,Math.round(outside.points*1.5));
        assert.ok(!outside.tags.includes('杯垫×1.5'));
        const fall=score(edge,false);
        assert.equal(fall.points,0);assert.equal(fall.onPad,false);
      }
    }
  }
});
