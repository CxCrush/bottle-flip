const test = require("node:test");
const assert = require("node:assert/strict");
const race = require("../src/race-core.js")();

const act=(r,...args)=>race.input(r,[r.tick,...args]);
const wait=(r,ticks)=>race.advance(r,r.tick+ticks);
function simulate(skill=0,random=()=>.5,skip=null) {
  const r=race.runner(), play=race.robot(skill,random), inputs=[], gates=[], hits=[], banks=[];
  const record=(event,arg)=>{
    if(event==="gate") gates.push(arg);
    if(event==="star") hits.push(arg);
    if(event==="bank") banks.push(arg);
  };
  while(!race.ended(r)){
    if(r.next!==skip)play(r,record,inputs);
    if(r.fall)skip=null;
    race.advance(r,r.tick+1,null,record);
  }
  return {r,inputs,gates,hits,banks};
}

test("a player can clear three legs, collect every star and hit every gold pad",()=>{
  const {r,inputs,gates,hits,banks}=simulate();
  assert.deepEqual(gates,[1,2]);
  assert.equal(r.next,race.hazards.length);
  assert.equal(r.cleared,race.hazards.length);
  assert.equal(hits.length,race.stars.length);
  assert.equal(r.fails,0);
  assert.ok(race.validInputs(inputs));
  assert.equal(r.pads,18);
  assert.equal(r.bestChain,18);
  assert.ok(banks.every(b=>b.gold));
  assert.deepEqual(banks.slice(0,6).map(b=>b.combo),[0,50,100,150,200,200]);
  assert.equal(r.bonus,Math.floor((race.LIMIT-r.finish)*20/race.HZ));
  assert.equal(r.score,100*r.stars+200*r.cleared+100*r.flips+300*r.pads+300*r.locks+
    banks.reduce((sum,b)=>sum+b.combo,0)+r.bonus);
  assert.deepEqual(race.result(race.replay(inputs)),race.result(r));
});

test("score wins before time, equal scores use raw time and identical runs draw",()=>{
  const fast={score:16000,raw:37000}, slow={score:19000,raw:45000};
  assert.ok(race.compare(slow,fast)<0);
  assert.ok(race.compare(fast,slow)>0);
  assert.ok(race.compare(slow,{...slow,raw:48000})<0);
  assert.equal(race.compare(slow,{...slow}),0);
});

test("older hold/cancel replays stay bounded, tapping cannot launch a runner",()=>{
  const r=race.runner();
  assert.equal(race.gesture(0,1,390),null);
  assert.equal(race.gesture(65,-4,390),null);
  assert.ok(!act(r,'throw',60,0));
  assert.ok(act(r,'hold'));
  assert.ok(!act(r,'hold'));
  wait(r,race.HOLD-1);
  assert.equal(r.x,0);assert.equal(r.tick,race.HOLD-1);
  wait(r,6);
  assert.ok(r.x>0&&!race.gripping(r));
  assert.ok(act(r,'cancel'));
  assert.equal(r.jump,0);assert.equal(r.hold,-1);
  assert.ok(!act(r,'brake'));
});

test("swipe length controls height, aim controls range, gestures scale with device size",()=>{
  assert.deepEqual(race.gesture(40,80,400),race.gesture(32,64,320));
  assert.deepEqual(race.gesture(600,300,400),[100,100]);
  assert.deepEqual(race.gesture(-600,300,400),[100,-100]);
  const r=wait(race.runner(),119);
  const plan=(x,h)=>race.preview(r,...race.gesture(x,h,390));
  const high=plan(0,100),low=plan(0,55),short=plan(-55,100),long=plan(55,100);
  assert.ok(high.height>low.height);
  assert.equal(short.height,long.height);
  assert.ok(short.distance<high.distance && high.distance<long.distance);
  assert.equal(high.status,'gold');
  assert.equal(long.status,'safe');
  assert.equal(plan(0,130).turns,3);
});

test("preview and live flight agree on distance, hazards and golden landings",()=>{
  const {inputs}=simulate();
  const statuses=new Set();
  for(const [t,op] of inputs) {
    if(op!=='throw')continue;
    const base=race.replay(inputs,t);
    for(const power of [12,28,53,74,96,100])for(const aim of [-100,-68,-20,0,33,70,100]){
      const r=structuredClone(base),v=race.preview(r,power,aim);
      statuses.add(v.status);
      assert.ok(race.fire(r,power,aim));
      wait(r,v.stop);
      assert.equal(r.score-r.bonus-base.score-(r.stars-base.stars)*race.reward.star,v.points);
      if(v.status==='hit'||v.status==='pit') {
        assert.ok(r.fall);assert.equal(r.fall.pit,v.status==='pit');
      } else {
        assert.ok(!r.fall);assert.equal(r.jump,0);
        assert.equal(r.pads-base.pads,Number(v.status==='gold'));
        assert.ok(Math.abs(Math.min(base.x+v.distance,race.FINISH)-r.x)<1e-6);
      }
    }
  }
  assert.deepEqual([...statuses].sort(),['gold','hit','pit','safe','short']);
});

test("brake target predicts a crash or the precise landing award across all legs",()=>{
  const {inputs}=simulate();
  for(const [t,op,power,aim] of inputs) {
    if(op!=='throw')continue;
    const base=race.replay(inputs,t);
    assert.ok(race.fire(base,power,aim));
    assert.equal(race.brakePreview(base),null);
    for(let age=6;age<base.airtime;age+=3){
      const r=wait(structuredClone(base),age);
      const v=race.brakePreview(r);
      assert.ok(act(r,'brake'));assert.equal(race.brakePreview(r),null);
      wait(r,v.stop);
      assert.equal(!!r.fall,['pit','hit'].includes(v.status));
      assert.equal(r.score-r.bonus-base.score-(r.stars-base.stars)*race.reward.star,v.points);
    }
  }
});

test("one air swipe rescues a short jump across a wide gap; a third is rejected",()=>{
  const {inputs}=simulate();
  const t=inputs.filter(e=>e[1]==='throw')[7][0];
  const r=race.replay(inputs,t);
  assert.equal(race.preview(r,60,15).status,'pit');
  assert.ok(race.fire(r,60,15));
  assert.ok(!act(r,'throw',95,89));
  wait(r,40);
  const v=race.preview(r,80,95);
  assert.ok(['safe','gold'].includes(v.status));
  assert.ok(act(r,'throw',80,95));
  wait(r,16);
  assert.equal(r.jump,2);
  assert.ok(!act(r,'throw',90,75));
  wait(r,v.ticks-16);
  assert.equal(r.cleared,8);assert.equal(r.fails,0);
});

test("green braking shortens a throw, locks further air moves and pays only after crossing",()=>{
  const r=wait(race.runner(),119);
  act(r,'hold');act(r,'throw',62,0);
  assert.ok(!act(r,'brake'));
  const plain=structuredClone(r);
  wait(plain,plain.airtime);
  wait(r,Math.floor(r.airtime*.94));
  assert.ok(race.inGreen(r));assert.ok(act(r,'brake'));
  assert.equal(r.locks,0);
  assert.ok(!act(r,'brake'));assert.ok(!act(r,'throw',100,100));
  wait(r,r.lift+r.airtime-r.tick);
  assert.equal(r.locks,1);
  assert.ok(r.x<plain.x);
  assert.equal(r.score,plain.score+300);
  const early=race.runner();
  act(early,'hold');act(early,'throw',35,-90);wait(early,10);
  assert.ok(act(early,'brake'));assert.equal(early.perfect,false);
  wait(early,early.airtime-10);
  assert.equal(early.score,0);assert.equal(early.flips,0);
});

test("late peer inputs rewind to the same finish regardless of frame rate",()=>{
  const {inputs,r}=simulate(2);
  for(const stride of [1,2,7,40,121]){
    let peer=race.runner(),known=[];
    for(let t=0;t<=race.LIMIT;t+=stride){
      const ack=inputs.filter(([tick])=>tick<t-48);
      if(ack.length>known.length && ack[known.length][0]<peer.tick)peer=race.replay(ack,peer.tick);
      known=ack;
      race.advance(peer,t,ack);
    }
    assert.deepEqual(race.result(peer),race.result(r));
  }
});

test("a missed hazard can be retried without farming either stars or landing bonuses",()=>{
  for(const skipped of [0,1,7,14]){
    const {r,hits,inputs,banks}=simulate(0,()=>.5,skipped);
    assert.equal(r.fails,1);
    assert.ok(r.finish);
    assert.equal(r.stars,new Set(hits).size);
    assert.equal(banks.length,race.hazards.length);
    assert.equal(banks[skipped].chain,1);
    assert.deepEqual(race.result(r),race.result(race.replay(inputs)));
  }
  const r=wait(race.runner(),119);
  act(r,'hold');act(r,'throw',20,-80);
  wait(r,r.airtime);
  assert.equal(r.stars,1);
  assert.equal(r.score,100);
  assert.equal(r.flips,0);
  wait(r,88);
  assert.equal(r.fails,1);
  while(r.x<race.hazards[0].marker)wait(r,1);
  act(r,'hold');act(r,'throw',60,2);
  wait(r,r.airtime);
  assert.equal(r.stars,3);
  assert.equal(r.score,1000);
});

test("timeouts and malformed or future event logs cannot count as finishes",()=>{
  const idle=race.replay([]);
  assert.equal(idle.tick,race.LIMIT);
  assert.equal(race.result(idle),null);
  assert.equal(idle.score,0);
  for(const bad of [null,[1.5],[-1],[0,9],[[1,'throw']],[[1,'throw',0,101]],[[1,'throw',-2,8]],
    [[5,'throw',35.2,5]],[[5,'brake',0]],[[0,'warp']],[[44,'hold'],[40,'cancel']],[[race.LIMIT,'hold']],
    Array.from({length:race.MAX_INPUTS+1},(_,i)=>[i,'hold'])])
    assert.equal(race.validInputs(bad),false);
  assert.equal(race.validInputs([[40,'hold']],39),false);
  assert.equal(race.validInputs([[40,'hold'],[40,'throw',33,-9]],40),true);
});

test("the three AI levels use legal controls, finish and score progressively higher",()=>{
  let seed=2;
  const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const average=[];
  for(const skill of [0,1,2]){
    let sum=0;
    for(let i=0;i<48;i++) {
      const {r,inputs}=simulate(skill,rng);
      assert.ok(r.finish);
      assert.ok(race.validInputs(inputs));
      assert.deepEqual(race.result(r),race.result(race.replay(inputs)));
      sum+=r.score;
    }
    average.push(sum/48);
  }
  assert.ok(average[0]<average[1]&&average[1]<average[2]);
});
