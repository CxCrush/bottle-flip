const test=require('node:test');
const assert=require('node:assert/strict');
const {createClassicCore,classicVessels}=require('../src/classic-core.js');
const rules=require('../src/training-core.js')();
const {flipControls}=require('../src/campaign.js');

const arena={launchX:104,tableY:571,deskLeft:18,deskRight:412,horizScale:.56};
function play({hz=60,power=100,aim=0,extra=0,fill=.35,index=0,at=1,lock,slow=false,world=arena}={}){
  const vessel=classicVessels()[index],bottle={};
  let score,brake,impact,high=Infinity,hit=0;
  const clock=rules.createClock();
  if(slow){clock.start();clock.reward({success:true,points:10000});clock.toggle()}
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

test('items are earned on a qualifying landing or first clear and never fire by themselves',()=>{
  const c=rules.createClock(),target=10000;
  for(const result of [{success:true,points:target-1},{success:false,points:target},{success:true,points:NaN},
    {success:false,points:0,slow:1},{success:true,points:0,slow:1}]){
    assert.equal(c.toggle(),false);
    c.start();assert.equal(c.use(),false);assert.equal(c.advance(40,400),40);
    assert.equal(c.reward(result),false);assert.equal(c.state.stock,0);
  }
  for(let i=0;i<5;i++){
    c.start();assert.equal(c.state.armed,false);
    assert.equal(c.advance(500,510),500);assert.equal(c.state.used,false);
    const hit={success:true,points:i?target:target-1,slow:i<2?1:0};
    assert.equal(c.reward(hit),i<3);assert.equal(c.reward(hit),false);
    assert.equal(c.state.stock,Math.min(3,i+1));
  }
  assert.equal(c.state.stock,3);assert.equal(c.use(),false);
});

test('manual activation takes exactly one item immediately and cannot recharge on the same throw',()=>{
  const c=rules.createClock();
  for(let i=0;i<3;i++){c.start();assert.ok(c.reward({success:true,points:50000}))}
  c.start();assert.equal(c.advance(100,800),100);assert.ok(c.use());assert.equal(c.state.stock,2);
  assert.equal(c.fraction(),1);
  assert.equal(c.use(),false);assert.ok(Math.abs(c.advance(100,700)-18)<1e-6);
  assert.ok(Math.abs(c.fraction()-(1-100/rules.SLOW_MS))<1e-6);
  assert.equal(c.advance(100,580,false),100);assert.equal(c.fraction(),0);
  assert.equal(c.state.active,false);assert.equal(c.use(),false);
  assert.equal(c.reward({success:true,points:300000}),false);assert.equal(c.state.stock,2);
  c.start();assert.ok(c.use());assert.equal(c.state.stock,1);
  assert.ok(Math.abs(c.advance(3000,4500)-(150+2850*rules.SPEED))<1e-6);
  assert.equal(c.state.used,true);assert.equal(c.state.active,false);
  assert.equal(c.use(),false);
  c.reward({success:false,points:0});
  c.start();assert.ok(c.reward({success:true,points:50000}));assert.equal(c.state.stock,2);
  c.reset();assert.equal(c.state.stock,2);assert.equal(c.state.armed,false);
});

test('preselection can be canceled and is paid for only when the chosen window starts',()=>{
  const c=rules.createClock();
  c.start();assert.ok(c.reward({success:true,points:1000,slow:1}));
  assert.ok(c.toggle());assert.ok(c.toggle());assert.equal(c.state.armed,false);
  c.start();assert.equal(c.advance(100,450),100);
  assert.equal(c.reward({success:false,points:0}),false);assert.equal(c.state.stock,1);
  assert.ok(c.toggle());c.start();assert.equal(c.advance(20,850,false),20);
  assert.equal(c.reward({success:true,points:2000}),false);assert.equal(c.state.stock,1);
  assert.equal(c.state.armed,false);assert.ok(c.toggle());c.start();
  assert.equal(c.advance(300,Infinity),300);assert.equal(c.state.stock,1);
  assert.equal(c.advance(40,840,false),40);
  assert.ok(Math.abs(c.advance(50,520)-(10+40*rules.SPEED))<.0001);
  assert.equal(c.state.active,true);assert.equal(c.state.stock,0);
  assert.equal(c.advance(10,500,false),10);assert.equal(c.state.active,false);
  assert.equal(c.advance(10,400),10);assert.equal(c.use(),false);
  assert.equal(c.reward({success:true,points:300000}),false);
});

test('practice retains three speeds and unlimited manual slow windows without ranked rewards',()=>{
  const c=rules.createClock();
  c.reset(true);
  assert.equal(c.state.rate,rules.SPEED);
  c.toggle();assert.equal(c.state.rate,.5);
  c.start();assert.equal(c.advance(40,400),20);c.stop();c.reward({success:true,points:10000});
  c.toggle();assert.equal(c.state.armed,false);
  c.start();assert.equal(c.advance(40,400),40);c.reward({success:true,points:50000});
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
  assert.deepEqual(flipControls.gesture(2,85,334),[50,0]);
  assert.deepEqual(flipControls.gesture(-1,107.5,650),[50,0]);
  assert.equal(flipControls.gesture(50,6,430),null);
  assert.deepEqual(flipControls.gesture(300,300,450),[100,100]);
});

test('the three-speed medal requires precise brakes on an identical throw',()=>{
  const book={},shot={power:62,aim:3,gear:[0,35],extra:4,course:{stage:6,phase:1}};
  const slow={used:true,rate:rules.SPEED};
  const half={used:true,rate:.5};
  const normal={used:false,rate:rules.SPEED};
  const attempt=(clock,ok=true,params=shot)=>rules.drill(book,'classic',params,clock,ok);
  assert.equal(attempt(slow).mask,1);
  assert.equal(attempt(half,false).mask,1);
  assert.equal(attempt(half).mask,3);
  assert.equal(attempt(normal,true,{...shot,course:{stage:6,phase:2}}).mask,4);
  assert.equal(attempt(half).mask,2);
  assert.equal(attempt(normal).mask,6);
  assert.equal(attempt(slow).mastered,true);
  assert.equal(attempt(slow).earned,false);
  assert.equal(attempt(slow,true,{...shot,gear:[2,35]}).mask,1);
});

test('a saved slow item is paid at activation and survives a reload before landing',()=>{
  const profile={slowStock:2},saves=[];
  const clock=rules.createClock(profile,doc=>saves.push({...doc}));
  assert.equal(clock.state.stock,2);
  clock.toggle();clock.reset();
  assert.equal(clock.state.stock,2);assert.equal(clock.state.armed,false);
  assert.equal(saves.length,0);
  clock.toggle();clock.start();
  clock.advance(15,1200);clock.advance(45,700,false);
  clock.reward({success:true,points:1});
  assert.equal(saves.length,0);
  clock.toggle();clock.start();clock.advance(20,520);
  assert.ok(clock.state.active);assert.equal(clock.state.stock,1);
  assert.deepEqual(saves,[{slowStock:1}]);
  assert.equal(clock.use(),false);
  const reopened=rules.createClock(saves[0]);
  assert.equal(reopened.state.stock,1);assert.equal(reopened.state.active,false);
  assert.equal(reopened.state.armed,false);assert.equal(reopened.state.flying,false);
  clock.reset(true);
  assert.equal(clock.state.stock,0);clock.start();assert.ok(clock.use());
  clock.reward({success:true,points:100000,slow:1});
  assert.equal(profile.slowStock,1);assert.equal(saves.length,1);
  clock.reset();clock.start();assert.ok(clock.use());
  assert.deepEqual(saves,[{slowStock:1},{slowStock:0}]);
  assert.equal(clock.reward({success:true,points:12000}),false);
  assert.equal(profile.slowStock,0);
});

test('inventory is bounded per player and only a completed high throw can recharge it',()=>{
  for(const [stored,expected] of [[undefined,0],[null,0],[-4,0],[3.5,0],['2',0],[15,3],[1,1]]){
    const r={slowStock:stored},clock=rules.createClock(r);
    assert.equal(clock.state.stock,expected);
    assert.equal(r.slowStock,expected);
  }
  const a={slowStock:1},b={slowStock:2};
  const first=rules.createClock(a),second=rules.createClock(b);
  first.start();assert.ok(first.use());first.reward({success:true,points:100000});
  second.start();assert.ok(!second.reward({success:true,points:9999}));
  second.start();assert.ok(second.reward({success:true,points:10000,slow:1}));
  second.start();assert.ok(!second.reward({success:true,points:10000}));
  assert.equal(a.slowStock,0);assert.equal(b.slowStock,3);
  first.reset();second.reset();
  assert.equal(first.state.stock,0);assert.equal(second.state.stock,3);
});
