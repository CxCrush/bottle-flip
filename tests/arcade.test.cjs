const test=require('node:test');
const assert=require('node:assert/strict');
const {createPlay}=require('../wechat/play.js');
const {clearedStages}=require('../src/campaign.js');

function until(g,stop){
  for(let i=0;i<1500;i++){if(stop())return;g.tick(1000/120)}
  assert.fail('missed state at '+g.bottle.state);
}
function lock(g,turns){
  until(g,()=>g.pose()?.angle>=turns-.024);
  g.brake();
}
function landed(g){
  until(g,()=>!!g.run.result);
  return g.run.result;
}

test('a single upward swipe risks an early lock, then a second accurate brake earns the chosen bonus',()=>{
  for(const [tier,up,turns,points] of [[1,32,1.5,2106],[2,83,2,983],[3,112,2.5,7722]]){
    const g=createPlay();
    assert.ok(g.launch([63,0]));
    assert.equal(g.chase(1),false);
    lock(g,1);
    assert.equal(g.physics.maxChase(),3);
    assert.equal(g.arcade.tier(50,-23),0);
    assert.equal(g.arcade.tier(0,-19),0);
    assert.equal(g.arcade.tier(0,-up),tier);
    assert.ok(g.chase(tier));
    assert.equal(g.physics.windowAt(),'');
    assert.equal(g.focus.used,false);
    assert.equal(g.bottle.chaseGoal,turns);
    lock(g,turns);
    assert.equal(g.chase(1),false);
    const r=landed(g);
    assert.equal(r.chaseWin,true);assert.equal(r.precise,true);
    assert.equal(r.points,points);
    assert.equal(r.cap,tier!==2);
    assert.equal(g.run.attempts,1);
    assert.equal(g.data.classicSingle,points);
    if(r.stage.clear)assert.equal(clearedStages(g.course.report(),g.run.score),1);
  }
});
test('doing nothing keeps a lock, a cap cannot be released and a missed chase costs a heart',()=>{
  for(const n of [1,1.5]){
    const g=createPlay();
    g.launch([60,0]);lock(g,n);
    if(n===1)until(g,()=>!g.physics.maxChase());
    assert.equal(g.chase(1),false);
    const r=landed(g);
    assert.ok(r.stuck&&!r.chased);
    assert.equal(g.run.hearts,3);
  }
  const g=createPlay();g.launch([63,0]);lock(g,1);g.chase(2);lock(g,1.25);
  assert.equal(landed(g).stuck,false);assert.equal(g.run.hearts,2);
});
test('airborne rewards require the flight path and a stand, and never change the original throw',()=>{
  for(const [chain,power,aim,kind] of [[2,50,10,'star'],[4,58,18,'heart'],[6,46,36,'ice'],[8,66,-8,'diamond'],[10,61,6,'fire']]){
    const g=createPlay();g.run.streak=chain;
    const item=g.arcade.target(),preview=g.preview([power,aim]);
    assert.equal(item.kind,kind);
    g.launch([power,aim]);
    assert.deepEqual(item,g.bottle.pickupTarget);
    assert.equal(g.bottle.vx,preview.vx);assert.equal(g.bottle.gravity,preview.gravity);
    lock(g,1);const r=landed(g);
    assert.equal(r.pickup,kind);assert.ok(r.stuck);
    assert.equal(g.run.hearts,kind==='heart'?4:3);
    assert.equal(g.focus.stock,kind==='ice'||r.stage.clear?1:0);
    assert.equal(g.run.fire,kind==='fire');
    if(kind==='star')assert.ok(r.tags.includes('星星+20%'));
    if(kind==='diamond')assert.equal(r.points,3796);
    if(kind==='fire'){
      g.ready();g.launch([50,0]);assert.equal(g.run.fire,false);
      lock(g,1);assert.ok(landed(g).tags.includes('火焰+25%'));
      g.ready();g.launch([50,0]);assert.equal(g.bottle.fire,false);
    }
  }
  const g=createPlay();g.run.streak=4;g.launch([23,0]);lock(g,1);
  assert.equal(landed(g).pickup,'');assert.equal(g.run.hearts,3);
  g.ready();g.run.streak=4;g.launch([58,18]);lock(g,.27);
  const miss=landed(g);assert.equal(g.bottle.pickup,'heart');assert.equal(miss.pickup,'');
  assert.equal(g.run.hearts,2);
  g.enter(true);g.run.streak=2;assert.equal(g.arcade.target(),null);
});
test('ice pickup shares the normal one-item cap, and an active slow cannot refill itself',()=>{
  for(const stock of [1,3]){
    const g=createPlay({saved:{slowStock:stock}});g.run.streak=6;
    g.launch([46,36]);if(stock===1)g.slow();
    lock(g,1);const r=landed(g);assert.equal(r.pickup,'ice');
    assert.equal(g.focus.stock,stock===1?0:3);
    assert.equal(g.focus.earned,false);
  }
});
test('twelve unbraked slides keep actual single and streak records without unlimited recovery',()=>{
  const g=createPlay({saved:{routeVersion:2,bestCleared:4}});
  assert.equal(g.course.s.index,4);
  for(let i=0;i<12;i++){
    g.launch([100,0]);lock(g,5.5);
    const {stage}=landed(g);
    assert.equal(stage.hit,false);
    if(i>=2){
      assert.ok(stage.farming);
      assert.equal(stage.credited,6000);
      assert.equal(g.focus.earned,false);
      assert.equal(g.run.result.life,null);
    }
    g.ready();
  }
  assert.equal(g.run.score,113820);
  assert.equal(g.course.s.tally.points,0);
  assert.equal(g.run.streak,12);
  assert.equal(g.run.hearts,4);
  assert.equal(g.focus.stock,2);
  assert.equal(g.data.classicSingle,g.run.bestThrowScore);
});
test('streak effects are distinct at their thresholds and can restart after a failure',()=>{
  const {arcade}=createPlay();
  assert.deepEqual([2,3,4,5,9,10,15,20,21].map(arcade.level),[0,1,1,2,2,3,4,5,5]);
  assert.equal(arcade.title(21),'');
  assert.match(arcade.title(20),/传奇/);
});

test('local learning summary uses active time, persisted attempts and distinct days without practice',()=>{
  const {rules}=require('../wechat/play.js');
  const r={},log=rules.createLearningLog(r);
  log.tick(90000);
  for(let i=0;i<30;i++){
    log.launch(144);log.tick(20000);log.land(i>=10||i%2===0);
  }
  assert.equal(r.learning.first,20);
  assert.equal(r.learning.days,1);
  assert.equal(r.learning.ms,600000);
  const next=rules.createLearningLog(structuredClone(r));
  next.launch(145);next.tick(5000);next.land(false);
  assert.match(next.lines()[0],/首次立住 20 秒 · 活跃 2 天/);
  assert.match(next.lines()[1],/50%.*90%.*10 分钟时 100%/);
  const g=createPlay();g.enter(true);
  g.launch([55,0]);lock(g,1);landed(g);
  assert.equal(g.data.learning.n,0);
  assert.equal(g.data.learning.days,0);
});
