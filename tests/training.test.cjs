const test=require('node:test');
const assert=require('node:assert/strict');
const {createClassicCore,classicVessels}=require('../src/classic-core.js');
const rules=require('../src/training-core.js')();
const solo=require('../src/solo-core.js')();

const arena={launchX:104,tableY:571,deskLeft:18,deskRight:412,horizScale:.56};
function play({hz=60,power=100,aim=0,extra=0,fill=.35,index=0,at=1,lock,slow=false,world=arena}={}){
  const vessel=classicVessels()[index],bottle={};
  let score,brake,impact,high=Infinity,hit=0;
  const clock=rules.createClock();
  if(slow){clock.start();clock.reward({success:true,points:10000})}
  const physics=createClassicCore({bottle,world,gear:()=>({v:vessel,fill}),
    onImpact(){impact={x:bottle.x,braked:bottle.braked};clock.stop()},
    onTurn:n=>{hit=n},resolveAttempt(success,why,cap=false){
      score={success,why,cap,rotations:bottle.airSpin/(Math.PI*2),x:bottle.x};
      bottle.state='finished';
    }});
  physics.reset();
  const vector=physics.vector(power,aim,extra);
  physics.launch(vector);clock.start();
  for(let i=0;i<hz*14&&!score;i++){
    const n=bottle.angle/Math.PI/2;
    if(bottle.state==='air'&&!bottle.braked&&((lock&&n>lock-.08&&physics.windowAt())||
        (!lock&&i>=Math.round(at*hz)&&at>=0))){
      brake=physics.brake();
      clock.stop();
      assert.equal(physics.brake(),null);
    }
    const sim=clock.advance(1000/hz,1000*(bottle.duration-bottle.airTime),bottle.state==='air'&&!bottle.braked);
    physics.step(sim/1000);
    high=Math.min(high,bottle.y);
  }
  assert.ok(score,'the throw must resolve');
  return {score,brake,hit,impact,high,vector,used:clock.state.used};
}

test('classic fixed steps give identical landing and brake timing at 30, 60 and 120 Hz',()=>{
  for(const hz of [30,60,120])for(const extra of [0,16]){
    const options={hz,power:78,at:1,extra};
    const r=play(options),other=play({...options,hz:120});
    assert.deepEqual(r.score,other.score);
    assert.deepEqual(r.brake,other.brake);
    assert.deepEqual(r.impact,other.impact);
  }
});

test('all gear and fill extremes can lock both ways without contact jitter',()=>{
  for(let index=0;index<4;index++)for(const fill of [.1,.35,.8])for(const lock of [2,2.5]){
    const r=play({index,fill,lock,power:80});
    assert.equal(r.score.success,true);
    assert.equal(r.score.cap,lock===2.5);
    assert.equal(r.score.rotations,lock);
    assert.ok(r.impact.braked);
  }
});

test('targeted bonus turns add time, not distance, and a 22-turn green brake stands',()=>{
  const original=play({lock:5}),max=play({lock:22,extra:16,slow:true});
  assert.equal(max.brake.timing,'upright');assert.equal(max.score.success,true);
  assert.ok(Math.abs(max.score.rotations-22)<1e-9);
  assert.ok(Math.abs(max.score.x-original.score.x)<2);
  assert.ok(Math.abs(max.high-original.high)<1);
  assert.ok(Math.abs(max.vector.duration-original.vector.duration-2.56)<1e-6);
  assert.equal(max.used,true);
  const out=play({lock:3,aim:100});
  assert.equal(out.score.success,false,'no automatic lock beyond the table');
});

test('ranked slow motion requires a successful single throw at the mode threshold',()=>{
  for(const mode of ['classic','trail','rush','daily']){
    const c=rules.createClock(),target=mode==='classic'?10000:2500;
    c.reset(false,mode);
    for(const result of [{success:true,first:true,streak:2,points:target-1},
      {success:true,streak:4,points:target-1},{success:false,points:0},{success:false,points:target}]){
      assert.equal(c.state.armed,false);
      assert.equal(c.toggle(),false);
      c.start();
      assert.equal(c.use(),false);
      assert.equal(c.advance(40,400),40);
      assert.equal(c.state.used,false);
      assert.equal(c.reward(result),false);
    }
    c.start();
    assert.equal(c.reward({success:true,points:target}),true);
    assert.equal(c.state.armed,true);
    assert.equal(c.toggle(),false);
    assert.equal(c.reward({success:true,points:target}),false,'one result per launch');
    c.start();
    assert.equal(c.state.armed,false);
    assert.equal(c.use(),false);
    assert.equal(c.advance(100,620),100);
    assert.equal(c.state.active,false);
    assert.ok(Math.abs(c.advance(50,520)-(10+40*rules.SPEED))<.0001);
    assert.equal(c.state.active,true);
    assert.equal(c.advance(10,500,false),10);
    assert.equal(c.state.active,false);
    assert.equal(c.advance(10,400),10,'the same launch cannot trigger twice');
    assert.equal(c.reward({success:true,points:300000}),false,'a reward cannot fund its successor');
    c.start();
    assert.equal(c.advance(50,400),50);
    assert.equal(c.reward({success:true,points:target}),true);
    c.start();
    assert.equal(c.advance(20,850,false),20);
    assert.equal(c.state.used,false);
    assert.equal(c.reward({success:true,points:target}),false,'an early brake still consumes the bonus');
    assert.equal(c.state.armed,false);
  }
});

test('only trail can carry an earned slow window to the next stage',()=>{
  const c=rules.createClock();
  const earn=()=>{c.start();assert.ok(c.reward({success:true,points:15000}))};
  for(const mode of ['classic','rush','daily']){
    c.reset(false,mode);earn();
    c.reset(false,mode);
    assert.equal(c.state.armed,false);
    c.start();assert.equal(c.reward({success:true,points:300000,final:true}),false);
  }
  c.reset(false,'trail');earn();
  c.reset(false,'daily');assert.equal(c.state.armed,false);
  c.reset(true,'trail');c.start();assert.ok(c.use());
  assert.equal(c.reward({success:true,points:50000}),false);
  c.reset(false,'trail');assert.ok(c.state.armed);
  c.start();assert.ok(c.advance(10,300)<10);
  c.reset(false,'trail');assert.equal(c.state.armed,false);
});

test('practice retains three speeds and unlimited manual slow windows without ranked rewards',()=>{
  const c=rules.createClock();
  c.reset(true);
  assert.equal(c.state.rate,rules.SPEED);
  c.toggle();assert.equal(c.state.rate,.5);
  c.start();assert.equal(c.advance(40,400),20);c.stop();
  c.toggle();assert.equal(c.state.armed,false);
  c.start();assert.equal(c.advance(40,400),40);
  c.toggle();assert.equal(c.state.rate,rules.SPEED);
  for(let i=0;i<8;i++){c.start();assert.ok(c.use());c.stop()}
  assert.equal(c.reward({success:true,points:1000000}),false);
  c.reset(false);assert.equal(c.state.armed,false);
});

test('signed feedback and progress count bad taps separately from hard landings',()=>{
  const stats=rules.createStats();
  assert.equal(rules.timing(1.8).error,'early');
  assert.equal(rules.timing(2.2).error,'late');
  assert.equal(rules.timing(3.45,true,'cap').good,true);
  assert.equal(rules.timing(3,true,'upright').good,false);
  assert.deepEqual(rules.unlocked(stats),[true,false,false,false,false,false,false,false]);
  for(let i=0;i<23;i++)rules.count(stats,{success:false,error:i<20?'early':'late'});
  assert.equal(stats.early,20);assert.equal(stats.late,3);
  for(let i=1;i<=3;i++)rules.count(stats,{success:true,turns:16.5,streak:i,cap:true,lock:true});
  assert.equal(stats.recent.length,20);
  assert.deepEqual(rules.unlocked(stats).slice(0,7),Array(7).fill(true));
});

test('gestures are normalized to viewport size and ignore thumb jitter',()=>{
  assert.deepEqual(solo.gesture(2,85,334),[50,0]);
  assert.deepEqual(solo.gesture(-1,107.5,650),[50,0]);
  assert.equal(solo.gesture(50,6,430),null);
  assert.deepEqual(solo.gesture(300,300,450),[100,100]);
});

test('old 8-field and optional boosted replays share the same landing geometry',()=>{
  for(const level of [0,1,2,3,4,5,-1]){
    const base=solo.command(0,level===3?40:74,0,0,35);
    const plain=solo.launch(level,base);
    for(const boost of solo.boosts){
      const row=solo.command(...base.slice(0,5),boost),s=solo.launch(level,row);
      assert.equal(row.length,boost?9:8);
      assert.equal(s.last,plain.last);
      const n=solo.rotation(s,s.land,row).angle;
      assert.ok(Math.abs(n-solo.rotation(plain,plain.land,base).angle-boost)<1e-6);
    }
    assert.equal(solo.validRow([...base,15]),false);
    assert.equal(solo.validRow([...base,16,16]),false);
  }
});

test('a boosted survival shot must wait for landing and can replay after an earned extension',()=>{
  const row=solo.command(0,80,0,0,35,16);
  const s=solo.launch(-1,row);
  row[5]=Math.round(19*100/s.rate);
  assert.equal(solo.replay([row]).clears,1);
  assert.equal(solo.replay([row,solo.command(s.land-1,72,0,0,35)]),null);
  assert.ok(solo.replay([row,solo.command(s.land,72,0,0,35)]));
});


test('the three-speed medal requires precise brakes on an identical throw',()=>{
  const book={},shot={power:62,aim:3,gear:[0,35],extra:4,at:98};
  const slow={used:true,rate:rules.SPEED};
  const half={used:true,rate:.5};
  const normal={used:false,rate:rules.SPEED};
  const attempt=(clock,ok=true,params=shot)=>rules.drill(book,'trail0',params,clock,ok);
  assert.equal(attempt(slow).mask,1);
  assert.equal(attempt(half,false).mask,1);
  assert.equal(attempt(half).mask,3);
  assert.equal(attempt(normal,true,{...shot,at:100}).mask,4);
  assert.equal(attempt(half).mask,2);
  assert.equal(attempt(normal).mask,6);
  assert.equal(attempt(slow).mastered,true);
  assert.equal(attempt(slow).earned,false);
  assert.equal(attempt(slow,true,{...shot,gear:[2,35]}).mask,1);
});
