const test=require('node:test');
const assert=require('node:assert/strict');
const race=require('../src/race-core.js')();
const {runner,advance,gesture,shot,fire,hazards,linkTarget,replay,result}=race;
const swipe=(r,dx=0,up=67,start=r.tick)=>shot(r,...gesture(dx,up,390),start);

function runUntil(r,x){
  while(!race.ended(r) && !r.fall && (r.x<x||r.jump))advance(r,r.tick+1);
  assert.ok(!r.fall && !race.ended(r));
}

test('drag previews never stop, send, or mutate the moving runner',()=>{
  const r=advance(runner(),93),log=[];
  for(let i=0;i<20;i++){
    const before=structuredClone(r);
    const v=swipe(r,0,25+i*3);
    assert.equal(v.at,r.tick);
    assert.deepEqual(r,before);
    advance(r,r.tick+1);
    assert.ok(r.x>before.x);
  }
  assert.equal(gesture(0,7,390),null);
  assert.deepEqual(gesture(5,58,390),gesture(0,58,390));
  assert.ok(swipe(r,0,90).plan.height>swipe(r,0,40).plan.height);
  assert.ok(swipe(r,26).plan.distance>swipe(r).plan.distance);
  assert.ok(swipe(r,-26).plan.distance<swipe(r).plan.distance);
  const v=swipe(r);
  assert.ok(fire(r,v.power,v.aim,null,log));
  assert.deepEqual(log,[[113,'hold'],[113,'throw',v.power,v.aim]]);
  assert.equal(r.hold,-1);
  const x=r.x;
  advance(r,r.tick+1);
  assert.ok(r.x>x && r.y>0);
  assert.equal(replay(log,r.tick).x,r.x);
});

test('a single flick per strip clears every leg with no stationary frames at takeoff',()=>{
  for(const width of [320,390,430,768]){
    const r=runner(),log=[];
    for(const [i,o] of hazards.entries()){
      runUntil(r,o.start);
      advance(r,r.tick+24);
      const scale=Math.min(width/390,1.33);
      const v=shot(r,...gesture((o.wide?48:0)*scale,(o.wide?86:62)*scale,width));
      assert.equal(v.at,r.tick);
      assert.ok(['safe','gold'].includes(v.plan.status),'obstacle '+i);
      assert.ok(fire(r,v.power,v.aim,null,log));
      assert.ok(!race.gripping(r));
    }
    advance(r,race.LIMIT);
    assert.equal(r.cleared,hazards.length);
    assert.equal(r.fails,0);
    assert.ok(r.finish);
    assert.ok(race.validInputs(log));
    assert.deepEqual(result(r),result(replay(log)));
  }
});

test('17 successive pre-landing swipes replay exactly, including the two long gaps and changes of speed',()=>{
  for(const ticksLeft of [1,12,24]){
    const r=advance(runner(),99),log=[];
    for(const [i,o] of hazards.entries()){
      if(i)advance(r,r.lift+r.airtime-ticksLeft);
      const before=structuredClone(r);
      const v=o.wide?swipe(r,48,86):swipe(r);
      assert.equal(v.linked,!!i,'link '+i);
      assert.deepEqual(r,before);
      if(i)assert.ok(v.at>r.tick);
      advance(r,v.at);
      assert.equal(r.x,v.x);
      assert.ok(r.x>=o.start&&r.x<=o.end);
      assert.ok(fire(r,v.power,v.aim,null,log));
      assert.equal(r.jump,1);
    }
    advance(r,race.LIMIT);
    assert.ok(r.finish);
    assert.equal(r.fails,0);
    assert.equal(r.cleared,18);
    assert.equal(log.length,36);
    assert.deepEqual(result(replay(log)),result(r));
  }
});

test('a swipe held through landing or begun just afterwards can link, even after braking',()=>{
  const r=advance(runner(),110);
  const first=swipe(r);
  fire(r,first.power,first.aim);
  const land=r.lift+r.airtime;
  advance(r,land-12);
  assert.ok(race.input(r,[r.tick,'brake']));
  const queued=swipe(r);
  assert.ok(queued.linked);
  assert.ok(queued.at>land);
  advance(r,land+8);
  assert.deepEqual(swipe(r,0,67,land-12),queued);
  assert.deepEqual(swipe(r),queued);
  advance(r,queued.at);
  assert.equal(swipe(r).at,r.tick);
  assert.equal(r.jump,0);
  assert.equal(r.x,queued.x);
});

test('a late swipe over a short landing still rescues the flight instead of queuing',()=>{
  const r=runner();
  for(const o of hazards){
    runUntil(r,o.start);
    advance(r,r.tick+20);
    if(o.wide)break;
    const v=swipe(r);
    fire(r,v.power,v.aim);
  }
  const wrong=swipe(r,-12,50);
  assert.equal(wrong.plan.status,'pit');
  fire(r,wrong.power,wrong.aim);
  advance(r,r.lift+r.airtime-18);
  assert.equal(linkTarget(r),null);
  const rescue=swipe(r,36,85);
  assert.ok(!rescue.linked);
  assert.equal(rescue.at,r.tick);
  assert.ok(fire(r,rescue.power,rescue.aim));
  assert.equal(r.jump,2);
  assert.equal(swipe(r),null);
  advance(r,r.lift+r.airtime);
  assert.equal(r.fails,0);
  assert.equal(r.cleared,8);
});

test('an immediate second swipe waits for the first legal air tick; an input limit leaves no orphan hold',()=>{
  const r=runner(),log=Array(race.MAX_INPUTS-1).fill([0,'cancel']);
  assert.equal(fire(r,60,10,null,log),false);
  assert.equal(log.length,race.MAX_INPUTS-1);
  assert.equal(r.hold,-1);
  assert.ok(fire(r,60,10));
  const v=swipe(r);
  assert.equal(v.at,9);
  advance(r,v.at);
  assert.ok(fire(r,v.power,v.aim));
  assert.equal(r.jump,2);
  assert.equal(r.hold,-1);
});
