const test=require('node:test');
const assert=require('node:assert/strict');
const {CLASSIC_STAGES:stages,createCampaign,flipControls,clearedStages}=require('../src/campaign.js');
const {createClassicCore,classicVessels}=require('../src/classic-core.js');

function arena({index=0,score=stages[index].at,record=0}={}){
  const world={tableY:580,deskLeft:18,deskRight:412,launchX:104,horizScale:.56};
  const bottle={state:'ready',x:290,braked:true},run={score,hearts:3,coasterX:290,coasterHalfW:44};
  const records={bestCleared:record};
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

test('the toast is visual only, appears once per stage and never spends the first swipe',()=>{
  const {run,c,s,attempt,standing,f,bottle}=arena({score:999});
  assert.equal(c.stage(),null);assert.equal(c.nextBoost(),4);
  assert.equal(attempt({points:1200000}),null);
  assert.equal(run.score,1200999);
  bottle.state='ready';c.ready();assert.equal(s.notice,'');assert.ok(s.intro);
  assert.equal(s.index,0);assert.equal(s.cleared,0);assert.equal(c.unlocked(),0);
  c.step(1);assert.equal(s.phase,1);assert.ok(s.intro);
  const first=attempt();
  assert.equal(s.intro,0);assert.equal(first.unlock,4);
  assert.equal(c.unlocked(),4);assert.equal(c.canBoost(8),false);
  assert.equal(c.resolve(standing),null);
  assert.equal(run.score,1200999+3000+first.bonus);
  assert.equal(c.launch(),false);
  f.reset();c.ready();assert.equal(s.notice,'');assert.ok(s.intro);
  assert.equal(s.index,1);assert.equal(s.cleared,1);
  c.step(6);c.ready();assert.equal(s.intro,0);
  assert.equal(f.launch(f.vector(60,0)),true);assert.equal(c.report().ratings.length,1);
});

test('a single-shot threshold cannot be assembled from other throws, awards or the entry score',()=>{
  for(const index of [0,1,3]){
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
    const r=attempt({turns},0,offset);
    assert.equal(r.base,1000);
    assert.deepEqual(r.score.parts,parts);
    assert.equal(r.score.value,value);
    assert.equal(r.performance,10*value);
    assert.equal(run.score,1000+r.points+r.base+r.performance);
    assert.equal(s.performance,r.performance);assert.equal(s.bonus,r.base+r.performance);
    assert.deepEqual(c.report(),{total:run.score,bottlePoints:4000,ratings:[value],
      goals:[{points:3000,count:1,caps:0,capChain:0}]});
    assert.equal(clearedStages(c.report(),run.score),1);
  }
});

test('a confirmed landing short of the objective still pays every bottle point with no progress',()=>{
  const {run,c,s,attempt}=arena();
  const miss=attempt({turns:1,points:240});
  assert.equal(miss.hit,false);assert.equal(miss.bonus,0);assert.equal(run.score,1240);
  assert.equal(s.cleared,0);assert.equal(c.report(),null);
  const fall=attempt({stuck:false,points:0});
  assert.equal(fall.clear,false);assert.equal(run.score,1240);
  assert.equal(c.unlocked(),0);
  const retry=attempt({turns:2});
  assert.equal(retry.clear,true);assert.equal(retry.score.value,85);
  assert.equal(c.report().bottlePoints,4240);
});

test('a timed stage starts on release, excludes celebrations, averages only hits and counts a buzzer beater',()=>{
  const {c,s,attempt,bottle,run}=arena({index:2});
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
  const {c,s,attempt}=arena({index:2});
  assert.equal(attempt({},2).added,1);
  assert.equal(attempt({},2).clear,false);assert.equal(s.remaining,7);
  assert.match(c.status(),/还差 6,000 分/);assert.equal(s.tally.count,2);
  assert.equal(attempt({points:5999},2).clear,false);assert.equal(s.remaining,5);
  assert.equal(attempt({points:1},2).clear,true);
  assert.equal(s.tally.count,4);assert.equal(s.tally.points,12000);
  assert.equal(s.extensions,1);assert.equal(s.remaining,3);
});

test('timeouts discard the current attempt and breaking a chain removes its rating but keeps bottle points',()=>{
  const {c,s,attempt,bottle,run}=arena({index:7});
  const zero={count:0,points:0,caps:0,capChain:0};
  attempt({turns:1,cap:true},2);bottle.state='ready';c.ready();c.step(15);
  assert.deepEqual(s.tally,zero);assert.equal(s.expired,true);assert.equal(s.remaining,12);
  assert.equal(run.hearts,3);assert.equal(run.score,253000);assert.deepEqual(s.marks,[0,0,0]);
  assert.equal(s.cleared,7);assert.equal(s.extensions,0);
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
  const {s,attempt,run}=arena({index:4});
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
  const {c,s,attempt,bottle,run}=arena({index:8});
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
  const {c,bottle}=arena({index:5});
  assert.ok(c.capNeeded());assert.equal(c.aimCap(),false);
  bottle.bounced=true;
  assert.ok(c.aimCap());assert.equal(c.aimCap('upright'),false);
  assert.equal(arena({index:10}).c.aimCap('upright'),true);
  assert.equal(arena({index:7}).c.aimCap('upright'),false);
});

test('only consecutive caps pass the moving low-gravity pad stage',()=>{
  const {c,s,attempt}=arena({index:10});
  const cap=()=>attempt({points:300000,turns:4.5,cap:true});
  assert.ok(c.capNeeded());assert.equal(cap().clear,false);
  const upright=attempt({points:300000,turns:5});
  assert.ok(upright.broke);assert.match(upright.hint,/倒立/);
  assert.equal(s.tally.capChain,0);assert.equal(s.tally.points,0);
  assert.equal(cap().clear,false);assert.ok(cap().clear);
});

test('practice preserves the moving pad phase and cap target and cannot farm rewards or pass a locked boost',()=>{
  const {c,s,bottle,f,run,records}=arena({score:0,record:1});
  assert.equal(f.vector(65,0,16).extra,0);
  assert.equal(f.launch({...f.vector(65,0,4),extra:8}),false);
  c.reset(true,{stage:11,phase:2.25,cap:true});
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
  assert.equal(records.bestCleared,1);
});

test('the same good throw earns more performance points when there is more time left',()=>{
  function finish(wait){
    const {c,bottle,attempt}=arena({index:2});
    attempt({points:6000},2);c.ready();bottle.state='ready';c.step(wait);
    return attempt({points:6000},2);
  }
  const fast=finish(0),slow=finish(5);
  assert.equal(fast.base,slow.base);assert.deepEqual(fast.score.parts.slice(0,3),slow.score.parts.slice(0,3));
  assert.equal(fast.score.parts[3],14);assert.equal(slow.score.parts[3],4);
  assert.equal(fast.performance-slow.performance,400);
});

test('the finale needs five consecutive valid landings, a million points and three caps to finish',()=>{
  const {c,s,attempt,run}=arena({index:11});
  const pass=(cap=false,points=200000,dt=1)=>attempt({cap,turns:cap?4.5:4,points},dt,0,true);
  assert.equal(attempt({turns:4}).hit,false,'no ring crossing');
  pass();pass();assert.ok(c.capNeeded());pass(true);pass(true);
  assert.equal(pass().clear,false);assert.match(c.status(),/连续倒立中断/);
  assert.equal(s.tally.points,1000000);assert.equal(s.tally.count,5);
  assert.equal(s.tally.caps,2);assert.equal(s.tally.capChain,0);assert.ok(c.capNeeded());
  pass(true);assert.ok(attempt({turns:8}).broke);
  assert.equal(s.tally.points,0);assert.equal(s.tally.caps,0);assert.equal(c.capNeeded(),false);
  pass(true,300000,25);
  assert.equal(s.expired,true);assert.equal(s.cleared,11);assert.equal(s.tally.capChain,0);
  assert.equal(run.score,1200000+3000+1200000+3000+300000);
  for(let i=0;i<4;i++)assert.equal(pass(true).clear,false);
  assert.equal(pass(true,199999).clear,false);assert.equal(s.tally.points,999999);
  const end=pass(true,1);
  assert.equal(end.hearts,6);assert.equal(end.final,true);assert.equal(s.cleared,12);
  c.ready();assert.equal(s.notice,'final');assert.equal(s.intro,0);
  c.accept();c.ready();assert.equal(s.notice,'');assert.equal(s.cleared,12);
});

test('each permanent gear unlock requires a first clear, surviving restarts and normal game over',()=>{
  for(const [best,max] of [[0,0],[1,4],[2,4],[3,8],[5,8],[6,12],[8,12],[9,16],[12,16]]){
    const {c,f,run}=arena({score:0,record:best});
    assert.equal(c.unlocked(),max);assert.equal(c.canBoost(6),false);
    for(const n of flipControls.boosts){
      assert.equal(f.vector(72,0,n).extra,n<=max?n:0);
    }
    run.over=true;c.reset();assert.equal(c.unlocked(),max);
    c.reset(true);assert.equal(c.unlocked(),max);
  }
  const {c,attempt}=arena({record:1});assert.equal(attempt().unlock,0);
});

test('waiting for a score gate cannot unlock boost early and old scores never imply new progress',()=>{
  assert.equal(clearedStages(null,9999999),0);
  const bonus=(v,rating)=>v.bonus+Math.round(v.bonus*rating/100);
  let sum=1500000,ratings=[];
  stages.forEach((v,i)=>{
    assert.ok(!i||stages[i-1].at<v.at);
    const rating=75+i;
    ratings.push(rating);sum+=bonus(v,rating);
    const report={ratings,bottlePoints:1500000,total:sum};
    assert.equal(clearedStages(report,sum),i+1);
    assert.equal(clearedStages({...report,total:sum+1},sum+1),0);
    assert.equal(clearedStages(report,sum-1),0);
    assert.equal(clearedStages({...report,ratings:[-1]},sum),0);
  });
  assert.equal(clearedStages({bottlePoints:999,total:2999,ratings:[100]},1000000),0);
});

test('ring preview agrees with the physical crossing on both edges of the gate, including boosted wind',()=>{
  for(const [index,points] of [[4,[[44,5],[66,17],[66,20],[66,23],[71,62],[74,74]]],
    [8,[[40,26],[63,-28],[63,23],[63,26],[65,-31],[65,-30]]],
    [11,[[40,44],[46,26],[63,41],[64,56],[66,17],[69,83]]]]){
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
  const {c,f,attempt,bottle}=arena({index:3});
  assert.equal(attempt({points:18000}).clear,false);
  bottle.stopped=true;const r=attempt({points:18000});
  assert.equal(r.clear,true);assert.equal(r.hearts,1);
  assert.equal(f.heartReward(100000,2,r.hearts).gain,3);
  assert.equal(f.heartReward(200000,5,r.hearts).gain,1);
  assert.equal(f.heartReward(1000,1,6).gain,5);
  assert.equal(f.heartReward(200000,6,r.hearts),null);
});
