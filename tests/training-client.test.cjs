const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const {createCampaign,flipControls}=require('../src/campaign.js');
const source=readFileSync(join(__dirname,'../src/training-client.js'),'utf8');
const createCoach=runInNewContext(source+'\ncreateCoach',{createTrainingCore:require('../src/training-core.js')});

// Exercise the same control refreshes as the browser, including the contact
// callback inside result() before the clock settles the throw.
function controls(practice=false){
  const nodes={};
  const $=id=>nodes[id]??={
    addEventListener(){},setAttribute(k,v){this[k]=v},style:{setProperty(){}},
    classList:{toggle(){},remove(){},contains(){return false}}
  };
  const run={practice,over:false},bottle={state:'ready'},records={};
  const course=createCampaign({world:{},bottle,run,records});
  const coach=createCoach({$,run,bottle,records,course,core:flipControls,mode:()=>'classic',
    gear:()=>[0,35],blocked:()=>false,saveRecords(){},sfx:{haptic(){}},metrics:{launch(){},land(){}}});
  const slow=$('slowBtn');
  coach.enter();
  function launch(){
    coach.start({power:80,aim:0,extra:0});
    bottle.state='air';coach.refresh();
  }
  function land(points){
    bottle.state='settling';coach.contact();
    bottle.state='celebrating';coach.result({success:points>0,points,turns:1,streak:1});
    coach.refresh();
  }
  function ready(){bottle.state='ready';coach.refresh()}
  function tap(){
    assert.equal(slow.disabled,false,'the slow button must accept a tap');
    slow.onpointerdown({isPrimary:true,button:0});
    if(!slow.disabled)slow.onclick({detail:1});
  }
  return {$,coach,slow,launch,land,ready,tap};
}

test('a miss or a low score leaves stored slow motion selectable as soon as the throw ends',()=>{
  const {$,coach,slow,launch,land,ready,tap}=controls();
  launch();land(10000);ready();
  for(const points of [500,0]){
    launch();coach.brake(1,'upright');
    assert.equal(slow.disabled,true);
    assert.equal($('slowGoal').textContent,'落稳后预选');
    land(points);
    assert.equal($('slowName').textContent,'慢镜 ×1');
    assert.equal($('slowGoal').textContent,'预选落地慢镜');
    tap();assert.ok(coach.reserved());
    assert.equal(slow['aria-pressed'],'true');
    ready();assert.ok(coach.reserved());
    tap();assert.ok(!coach.reserved());
    assert.equal($('slowName').textContent,'慢镜 ×1');
  }
});

test('full inventory allows preselection on the next throw and charges exactly once',()=>{
  const {$,coach,slow,launch,land,ready,tap}=controls();
  for(let i=0;i<4;i++){launch();land(20000);ready()}
  assert.equal($('slowName').textContent,'慢镜 ×3');
  tap();launch();
  assert.ok(coach.reserved());
  coach.speed(16,510,true);coach.refresh();
  assert.ok(coach.active());assert.ok(slow.disabled);
  coach.applySlow();
  assert.equal($('slowName').textContent,'慢镜 ×2');
  land(20000);ready();
  assert.equal($('slowName').textContent,'慢镜 ×2');
  tap();assert.ok(coach.reserved());
  coach.applySlow();assert.equal(slow['aria-pressed'],'false');
});

test('practice speed controls remain available after repeating the same early brake',()=>{
  const {$,launch,land,ready,tap,coach}=controls(true);
  for(let i=0;i<2;i++){launch();coach.brake(1,'upright');land(500);ready()}
  tap();assert.equal($('slowName').textContent,'半速 ∞');
});
