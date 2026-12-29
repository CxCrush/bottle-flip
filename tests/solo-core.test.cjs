const test=require('node:test');
const assert=require('node:assert/strict');
const c=require('../src/solo-core.js')();
const row=(power,brake,aim=0,at=0)=>[at,power,aim,0,35,brake,-1,-1];

const campaign=[
  [row(74,163)], [row(94,123,5,225)], [row(66,107)],
  [[0,46,0,0,35,-1,195,-1]], [row(70,50)], [row(94,125)]
];

test('all six three-star shots can be made with the starting water and bottle',()=>{
  const won=c.campaign(campaign);
  assert.equal(won.record.value,18);
  assert.equal(won.record.clears,6);
  assert.ok(won.record.points>0);
  assert.ok(won.stages.every(s=>s.mask===7));
  assert.deepEqual(c.campaign(won.stages.map(s=>s.proofs)),won);
  assert.equal(c.campaign([]),null);
  assert.equal(c.campaign([campaign[0],[],campaign[2]]),null);
  assert.equal(c.campaign(campaign.concat([campaign[0]])),null);
  assert.equal(c.campaign([[...campaign[0],...campaign[0],...campaign[0],...campaign[0]]]),null);
});

test('a repeated level keeps the union of its goals and a single best score',()=>{
  const star=row(58,36,-37),four=row(50,155,-65),high=row(32,125);
  const a=c.trial(0,star),b=c.trial(0,four),d=c.trial(0,high);
  assert.deepEqual([a.mask,b.mask,d.mask],[3,5,1]);
  const combined=c.campaign([[star,four,high]]);
  assert.equal(combined.record.value,3);
  assert.equal(combined.record.points,Math.max(a.points,b.points,d.points));
  assert.equal(c.improveStage(combined.stages[0],four,b),null);
  assert.deepEqual(c.campaign([combined.stages[0].proofs]).record,combined.record);
  assert.deepEqual(c.campaign([[star,star,star]]).record,c.campaign([[star]]).record);
});

test('moon extends the flight, wind changes travel, gear and fill affect rotation',()=>{
  const a=row(70,45);
  const moon=c.launch(0,a),base=c.launch(-1,a);
  assert.ok(moon.land>base.land);
  const e=c.launch(1,row(70,45,0,75)),w=c.launch(1,row(70,45,0,275));
  assert.ok(e.x>w.x+90);
  assert.equal(c.isHeadwind(75),false);assert.equal(c.isHeadwind(275),true);
  const heavy=c.launch(0,[0,70,0,0,80,-1,-1,-1]);
  const cup=c.launch(0,[0,70,0,3,35,-1,-1,-1]);
  assert.ok(heavy.rate<moon.rate&&cup.rate>moon.rate);
  assert.equal(c.gesture(0,4,390),null);
  for(const scale of [320,390,615]){
    const range=Math.min(215,scale*.51);
    assert.deepEqual(c.gesture(0,range*.74,scale),[74,0]);
    assert.ok(c.gesture(60,range*.74,scale)[1]>0);
  }
});

test('ice keeps horizontal momentum and a separate tap stops the slide',()=>{
  const a=row(76,32,5),s=c.launch(c.ICE,a);
  const sliding=c.trial(c.ICE,a);
  assert.ok(sliding.slide>50&&!sliding.pad);
  a[7]=s.land+11;
  const stopped=c.trial(c.ICE,a);
  assert.ok(stopped.safe&&stopped.pad);
  assert.ok(stopped.slide<sliding.slide);
  assert.equal(stopped.end,a[7]);
  a[7]=s.land-1;
  assert.equal(c.trial(c.ICE,a),null);
  a[7]=s.land+s.slideTicks;
  assert.equal(c.trial(c.ICE,a),null);
});

test('spring impulse, second brake, window collision and cap-only landing',()=>{
  const a=[0,40,0,0,35,46,170,-1];
  const s=c.launch(c.SPRING,a);
  assert.ok(s.bounce);
  assert.equal(c.rotation(s,s.duration-1,a).braked,true);
  assert.equal(c.rotation(s,s.duration+1,a).braked,false);
  assert.equal(c.rotation(s,s.land,a).braked,true);
  assert.equal(c.trial(c.SPRING,a).mask,7);
  a[6]=s.duration-1;
  assert.equal(c.trial(c.SPRING,a),null);
  assert.equal(c.trial(c.SPRING,row(90,28)).safe,false);
  const crash=c.trial(c.GATE,row(82,30));
  assert.equal(crash.safe,false);
  assert.ok(crash.event>0&&crash.event===crash.end);
  assert.equal(c.trial(c.CAP,row(94,27)).safe,false);
  assert.equal(c.trial(c.CAP,row(94,125)).cap,true);
  assert.equal(c.trial(c.CAP,row(94,125,0,108)).safe,false);
});

test('a 15-second bank starts on launch, fever doubles only points, a miss clears it',()=>{
  const run=c.survival();
  assert.equal(run.deadline,1500);
  const inputs=[0,160,320,480].map(t=>row(64,106,0,t));
  let current=run;
  for(let i=0;i<inputs.length;i++){
    const a=inputs[i],s=c.launch(c.RUSH,a),r=c.scoreRun(current,s,a);
    assert.equal(r.added,270);
    assert.equal(r.fever,i>=2);
    assert.equal(r.gain,r.points*(i>=2?2:1));
    current=r.after;
  }
  assert.equal(current.deadline,2580);
  const miss=row(30,-1,0,681);
  const r=c.scoreRun(current,c.launch(-1,miss),miss);
  assert.equal(r.added,0);assert.equal(r.after.chain,4);assert.equal(r.after.streak,0);
  assert.deepEqual(c.replay([...inputs,miss]),c.record(current));
  assert.equal(c.replay([row(30,-1)]),null);
});

test('the last valid throw can rescue a run, with no free time for waiting',()=>{
  const first=row(64,106);
  const before=c.replay([first]);
  const save=row(64,106,0,before.value-1);
  const after=c.replay([first,save]);
  assert.ok(after.value>before.value+120);
  assert.equal(c.replay([first,row(64,106,0,before.value)]),null);
  assert.equal(c.replay([first,row(64,106,0,119)]),null);
  const bad=row(30,-1,0,before.value-1);
  assert.deepEqual(c.replay([first,bad]),before);
  assert.equal(c.replay([save]),null);
  assert.equal(c.replay([first,first]),null);
  assert.equal(c.replay([first, ...Array(c.MAX_ROWS).fill(save)]),null);
});

test('difficulty ramps up, while survival is finite even with precise play',()=>{
  const calm=c.platform(-1,0),hot=c.platform(-1,6800);
  assert.ok(hot.half<calm.half/2);
  assert.notEqual(hot.x,c.platform(-1,6900).x);
  let state=c.survival();
  const inputs=[];
  for(let i=0;state.readyAt<state.deadline&&i<c.MAX_ROWS;i++){
    const p=70,t=state.readyAt;
    const d=c.platform(-1,t+c.launch(-1,row(p,34)).land);
    const a=row(p,34,Math.round((d.x-274.656)/1.4136),t);
    inputs.push(a);
    const result=c.scoreRun(state,c.launch(-1,a),a);
    assert.equal(result.safe,true);
    state=result.after;
  }
  assert.ok(state.attempts<c.MAX_ROWS);
  assert.deepEqual(c.replay(inputs),c.record(state));
});

test('the extra time discount applies only when over 20 seconds remain',()=>{
  const a=row(64,106),s=c.launch(-1,a);
  const grant=remaining=>c.scoreRun({...c.survival(),deadline:s.land+remaining},s,a).added;
  assert.equal(grant(100),270);
  assert.equal(grant(2000),270);
  assert.ok(grant(2600)<270);
  assert.equal(grant(3200),50);
  const run=c.survival();
  let current=run,maxReserve=run.deadline;
  while(current.readyAt<current.deadline&&current.attempts<c.MAX_ROWS){
    const b=row(66,-1,0,current.readyAt);
    const result=c.scoreRun(current,c.launch(-1,b),b);
    current=result.after;
    maxReserve=Math.max(maxReserve,current.deadline-current.readyAt);
  }
  assert.ok(maxReserve>2000&&maxReserve<3100);
  assert.ok(current.attempts<c.MAX_ROWS);
});

test('invalid gesture ranges or extra brake fields cannot generate a score',()=>{
  for(const [i,value] of [[0,-1],[1,101],[2,105],[3,4],[4,9],[4,35.5],[5,200],[5,0],[6,10],[7,10],[1,'42']]){
    const altered=row(64,106);altered[i]=value;
    assert.equal(c.trial(0,altered),null);
    assert.equal(c.replay([altered]),null);
  }
  assert.equal(c.campaign([[null]]),null);
  assert.equal(c.trial(2,{}),null);
  assert.ok(c.compare({value:2,points:1},{value:1,points:9999})<0);
  assert.ok(c.compare({value:2,points:3},{value:2,points:1})<0);
});
