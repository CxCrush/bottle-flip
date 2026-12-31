const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const {createCampaign,flipControls}=require('../src/campaign.js');
const {createPlay}=require('../wechat/play.js');
const createTrainingCore=require('../src/training-core.js');
const rules=createTrainingCore();

test('feedback measures the gap to the nearest reachable lock window, with a cap override',()=>{
  const before=rules.timing(1.5-23/360),after=rules.timing(1.5+27/360);
  assert.deepEqual([before.cap,before.error,before.gap],[true,'early',4]);
  assert.deepEqual([after.cap,after.error,after.gap],[true,'late',8]);
  assert.match(rules.correction({},before),/倒立早 4°.*稍晚点金区/);
  assert.match(rules.correction({},after),/倒立晚 8°.*提前点金区/);
  assert.match(rules.readout(rules.timing(1+44/360)),/正立晚 4°/);
  assert.equal(rules.timing(1.74).cap,false,'wider green zone is closer');
  assert.equal(rules.timing(1.74,true).cap,true);
  assert.equal(rules.timing(1,true,'upright').good,false);
  assert.match(rules.correction({success:true},rules.timing(1,true,'upright')),/要倒立/);
  assert.equal(rules.readout(rules.timing(.12)),'太早了');
  assert.match(rules.correction({error:'distance',hint:'落点太远'},before),/落点太远/);
  for(const [turns,lock] of [[1.5,'cap'],[2,'upright']]){
    const hit=rules.timing(turns,false,lock);
    assert.equal(hit.good,true);assert.equal(hit.gap,0);
  }
});

test('the opening 50% throw warns ahead of each green window at normal speed without widening it',()=>{
  const game=createPlay(),touch=flipControls.gesture(0,96,376);
  assert.deepEqual(touch,[50,0]);assert.ok(game.launch(touch));
  const starts=[],greens=[];
  let ready=false,hot=false;
  for(let i=0;i<300&&game.pose();i++){
    const pose=game.pose();
    const cue=rules.cue(pose.angle,game.bottle.omega,false,1,game.course.timeToLand());
    if(cue.ready&&!ready)starts.push(i);
    ready=cue.ready;
    if(pose.hot==='upright'){
      assert.equal(ready,false);
      if(!hot)greens.push(i);
    }
    hot=pose.hot==='upright';
    game.tick(1000/120);
  }
  assert.equal(greens.length,3);
  assert.equal(starts.length,greens.length);
  greens.forEach((g,i)=>assert.ok(g-starts[i]>=17&&g-starts[i]<=24));
  assert.equal(game.bottle.braked,false);
});

test('the lead-in respects the target, current slow rate and time remaining',()=>{
  const omega=2*Math.PI*2;
  const early=rules.cue(1.2,omega,true);
  const near=rules.cue(1.4,omega,true);
  assert.ok(early.ready&&near.ready&&early.progress<near.progress);
  assert.ok(!rules.cue(1.2,omega,false).ready);
  assert.ok(!rules.cue(1.2,omega,true,.5).ready);
  assert.ok(!rules.cue(1.2,omega,true,1,20).ready);
  assert.ok(rules.cue(1.4,omega,true,.5,40).ready);
  assert.ok(!rules.cue(1.4,0,true).ready);
  assert.ok(!rules.cue(1.5,omega,true).ready);
  assert.ok(!rules.cue(1.4,omega,true,1,1000,2.5).ready);
  assert.ok(rules.cue(2.4,omega,true,1,1000,2.5).ready);
});

test('the next lesson follows actual play and yields to later course mechanics',()=>{
  const stats=rules.createStats();
  assert.match(rules.lesson(stats),/50%/);
  rules.count(stats,{success:false,error:'late'});
  assert.match(rules.lesson(stats),/绿区/);
  rules.count(stats,{success:true,lock:true,turns:1,streak:1});
  assert.match(rules.lesson(stats,{streak:1}),/再立一瓶/);
  rules.count(stats,{success:true,lock:true,turns:2,streak:2});
  assert.match(rules.lesson(stats),/第 3 圈/);
  rules.count(stats,{success:true,lock:true,turns:3,streak:3});
  assert.match(rules.lesson(stats),/倒立.*×3/);
  const unlocked={unlocked:4,stage:2};
  assert.match(rules.lesson(stats,unlocked),/\+4.*金垫/);
  assert.equal(rules.lesson(stats,{...unlocked,stage:4}),'');
  assert.equal(rules.lesson(stats,{...unlocked,extra:4}),'');
  rules.count(stats,{success:true,lock:true,turns:3.5,streak:4,cap:true,extra:4});
  assert.equal(rules.lesson(stats,unlocked),'');
  assert.equal(rules.lesson(stats),'');
});

test('the first actionable cue respects minimum turns and the second leg on a spring',()=>{
  const omega=2*Math.PI*2;
  const moon=rules.minimum({min:2},{}),spring={second:2};
  assert.equal(moon,2);
  assert.equal(rules.minimum(spring,{}),0);
  assert.equal(rules.minimum(spring,{bounced:true}),2);
  const first=rules.cue(1,omega,false,1,1000,0,moon);
  assert.ok(first.waiting&&!first.ready);assert.equal(first.center,2);
  assert.ok(rules.cue(1.7,omega,false,1,1000,0,moon).ready);
  assert.ok(!rules.cue(2,omega,false,1,1000,0,moon).waiting);
  const gold=rules.cue(1.5,omega,true,1,1000,0,2);
  assert.ok(gold.waiting&&!gold.ready);assert.equal(gold.center,2.5);
});

test('a post-landing pickup shares the charge limit with first clears and high scores',()=>{
  const bag={},saves=[],clock=rules.createClock(bag,r=>saves.push(r.slowStock));
  assert.equal(clock.grant(),false);
  clock.start();assert.equal(clock.grant(),false);
  assert.equal(clock.reward({success:true,points:100}),false);
  assert.ok(clock.grant());assert.equal(clock.grant(),false);
  assert.deepEqual(saves,[1]);
  clock.start();assert.ok(clock.reward({success:true,points:10000,slow:1}));
  assert.equal(clock.grant(),false);assert.equal(bag.slowStock,2);
  clock.start();assert.ok(clock.reward({success:true,points:800,slow:1}));
  clock.start();assert.equal(clock.reward({success:true,points:10000}),false);
  assert.equal(clock.grant(),false);assert.equal(bag.slowStock,3);
  clock.start();assert.ok(clock.use());
  assert.equal(clock.reward({success:true,points:10000}),false);
  assert.equal(clock.grant(),false);assert.equal(bag.slowStock,2);
  for(const result of [{success:true,farming:true,slow:1},{success:false}]){
    clock.start();assert.equal(clock.reward({...result,points:70000}),false);
    assert.equal(clock.grant(),false);
  }
  clock.reset(true);clock.start();
  assert.equal(clock.reward({success:true,points:10000}),false);
  assert.equal(clock.grant(),false);assert.equal(bag.slowStock,2);
  clock.reset();assert.equal(clock.grant(),false);
});

function client(stock=0){
  const source=readFileSync(join(__dirname,'../src/training-client.js'),'utf8');
  const createCoach=runInNewContext(source+'\ncreateCoach',{createTrainingCore});
  const nodes={},$=id=>nodes[id]??={
    addEventListener(){},setAttribute(){},style:{setProperty(k,v){this[k]=v}},
    classList:{names:new Set(),contains(k){return this.names.has(k)},remove(k){this.names.delete(k)},
      toggle(k,on){if(on)this.names.add(k);else this.remove(k)}}};
  const run={score:0},bottle={state:'ready',omega:2*Math.PI*2,duration:2,airTime:0},records={slowStock:stock};
  const course=createCampaign({world:{},bottle,run,records});
  course.ready();
  let launches=0;
  const coach=createCoach({$,run,bottle,records,course,mode:()=>'classic',core:flipControls,
    gear:()=>[0,35],blocked:()=>false,saveRecords(){},sfx:{haptic(){}},
    metrics:{launch(){launches++},land(){}}});
  coach.enter();
  function launch(){
    coach.start({power:50,aim:0,extra:0,course:course.sample()});
    bottle.state='air';
  }
  return {coach,bottle,records,launch,$,launches:()=>launches};
}

test('a chase clears the brake, preserves the launch and never grants a second slow use',()=>{
  const {coach,bottle,records,launch,$,launches}=client(2);
  assert.equal(coach.getShot(),null);
  assert.ok(coach.showScale());
  launch();
  const shot=coach.getShot();
  assert.equal(shot.power,50);assert.equal(shot.gear[1],35);
  coach.live(.75,'');assert.equal($('rhythmNote').textContent,'准备点');
  assert.match($('coachRail').className,/prepare/);
  coach.applySlow();coach.brake(1,'upright');
  assert.equal(shot.brake.raw,1);
  bottle.chased=true;bottle.chaseTier=2;bottle.chaseGoal=2;
  assert.ok(coach.chase());
  assert.equal(coach.getShot(),shot);assert.equal(shot.brake,undefined);
  assert.ok(coach.slowUsed());coach.applySlow();assert.equal(records.slowStock,1);
  coach.live(2,'upright',true);assert.equal($('rhythmNote').textContent,'现在点！');
  coach.brake(2,'upright');bottle.state='celebrating';
  coach.result({success:true,points:40000,turns:2,streak:1});
  assert.equal(coach.pickup(),false);assert.equal(coach.chase(),false);
  assert.equal(launches(),1);assert.equal(coach.last().brake.raw,2);
  assert.equal(coach.showScale(),false);
});

test('half-turn chases switch to gold, first achievements respect previous statistics',()=>{
  const {coach,bottle,launch,$}=client();
  launch();coach.brake(1,'upright');
  bottle.chased=true;bottle.chaseTier=1;bottle.chaseGoal=1.5;
  assert.ok(coach.chase());
  coach.live(1.4,'');assert.match($('coachRail').className,/cap prepare/);
  coach.live(1.5,'cap');assert.match($('coachRail').className,/cap hot/);
  coach.brake(1.5,'cap');bottle.state='celebrating';
  coach.result({success:true,cap:true,points:300,turns:1.5,streak:1});
  assert.equal(coach.milestone(),'首次倒立 ×3');
  assert.match(coach.prompt(),/首次倒立 ×3/);
  coach.enter();assert.equal(coach.milestone(),'');
  bottle.chased=false;
  for(const [streak,label] of [[2,'首次两连立'],[3,'']]){
    launch();coach.brake(1.5,'cap');bottle.state='celebrating';
    coach.result({success:true,cap:true,points:300,turns:1.5,streak});
    assert.equal(coach.milestone(),label);
  }
});

test('the first gold pass of a 1.5-turn chase is too soon for the bonus',()=>{
  const {coach,bottle,launch,$}=client();
  launch();coach.brake(1,'upright');
  bottle.chased=true;bottle.chaseTier=3;bottle.chaseGoal=2.5;
  assert.ok(coach.chase());
  coach.live(1.5,'cap');assert.match($('rhythmNote').textContent,/等 2.5 圈/);
  assert.doesNotMatch($('coachRail').className,/hot/);
  coach.live(2.5,'cap');assert.equal($('rhythmNote').textContent,'现在点！');
});

test('a failed brake stays visible when ready and a later pickup refreshes the controls',()=>{
  const {coach,launch,bottle,$}=client();
  launch();coach.brake(1.5-23/360,'');
  assert.match($('rhythmNote').textContent,/倒立早 4°/);
  bottle.state='celebrating';coach.result({success:false,points:0,turns:1,streak:0});
  bottle.state='ready';
  assert.match(coach.prompt(),/稍晚点金区/);
  assert.equal(coach.prompt(),coach.missTip());
  launch();assert.equal(coach.missTip(),'');
  coach.brake(1,'upright');bottle.state='celebrating';
  coach.result({success:true,points:100,turns:1,streak:1});
  assert.equal(coach.milestone(),'首次立住');
  assert.ok(coach.pickup());assert.equal(coach.pickup(),false);
  assert.equal($('slowName').textContent,'慢镜 ×1');
  assert.match(coach.gain(),/慢镜 \+1/);
  launch();coach.live(1.5,'cap');
  assert.match($('coachRail').className,/dual gold/);
  assert.equal($('rhythmNote').textContent,'倒立 ×3');
});
