const test=require('node:test');
const assert=require('node:assert/strict');
const {createPlay,core,MAX_HEARTS}=require('../wechat/play.js');
const {mkdtempSync,readFileSync,readdirSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {runInNewContext}=require('node:vm');
const {execFileSync}=require('node:child_process');
const until=(game,predicate)=>{
  for(let i=0;i<2400;i++){if(predicate())return;game.tick(8)}
  throw Error('expected state not reached: '+game.bottle.state);
};
const waitFor=(game,state)=>until(game,()=>game.bottle.state===state);
function stand(game,n){
  until(game,()=>game.pose()?.angle>=n-.049);
  game.brake();waitFor(game,'celebrating');
}
test('classic recovery takes the best single-throw tier and caps the actual gain at six hearts',()=>{
  const g=createPlay();
  assert.equal(g.run.hearts,3);
  assert.equal(MAX_HEARTS,6);
  const reward=g.physics.heartReward;
  for(const [points,hearts,gain] of [
    [20000,1,0],[20001,1,1],[20001,2,0],[30000,3,0],[30001,3,1],[99999,3,1],
    [100000,1,2],[100000,3,2],[199999,2,2],[200000,2,3],[299999,1,3],
    [300000,1,5],[300001,2,4],[900000,3,3],[90000,5,1],[100000,5,1],
    [200000,4,2],[300000,5,1],[300000,6,0],[300000,0,0]
  ]){
    const r=reward(points,hearts);
    assert.equal(r?.gain??0,gain,points+' @ '+hearts);
    if(gain){
      assert.equal(r.rebirth,hearts===1);
      assert.equal(r.full,points>=300000);
    }
  }
});

test('a high score earns slow motion once and bonus throws can still heal',()=>{
  const g=createPlay();
  g.slow();assert.equal(g.focus.armed,false);
  g.state.extra=16;g.launch([100,0]);g.slow();stand(g,22);
  assert.equal(g.data.classic,126360);
  assert.equal(g.data.classicTurn,22);
  assert.equal(g.run.hearts,5);
  assert.match(g.run.message,/续命 \+2/);
  assert.equal(g.focus.used,false);
  assert.equal(g.focus.armed,true);
  assert.match(g.run.detail,/下投自动慢镜/);
  g.slow();g.launch([100,0]);g.slow();
  assert.equal(g.focus.active,false);
  stand(g,22);
  assert.equal(g.focus.used,true);
  assert.equal(g.focus.armed,false);
  assert.equal(g.run.hearts,6);
  assert.match(g.run.message,/续命 \+1/);
  assert.equal(g.data.stats.sticks,2);
});

test('a cap stand can heal three hearts or refill from the last heart, never in practice',()=>{
  for(const [turns,initial,score,hearts,title] of [
    [15.5,2,210600,5,'高分续命 +3'],[21.5,1,315900,6,'绝境重生 · 满心 +5'],[21.5,3,315900,6,'一投满心 +3']
  ]){
    const g=createPlay();g.run.hearts=initial;g.state.extra=16;
    g.launch([100,0]);stand(g,turns);
    assert.equal(g.run.score,score);
    assert.equal(g.run.hearts,hearts);
    assert.ok(g.run.message.startsWith(title));
    g.enter('classic',true);assert.ok(g.repeat());stand(g,turns);
    assert.equal(g.run.hearts,3);
    assert.equal(g.data.classic,score);
    assert.doesNotMatch(g.run.message,/续命|满心/);
    g.enter('classic');assert.equal(g.focus.armed,false);
  }
});

test('a missed reward throw costs one heart and the next landing can earn it back',()=>{
  // The pad normally moves after a success. Cover both landing positions.
  for(const [pad,score,badge] of [[219,210600,'高分续命 +1'],[289,315900,'一投满心 +1']]){
    const g=createPlay();
    g.state.extra=16;
    g.launch([100,0]);stand(g,21.5);assert.equal(g.run.hearts,6);
    g.launch([100,100]);stand(g,3);assert.equal(g.run.hearts,5);
    assert.equal(g.focus.armed,false);
    g.run.coasterX=pad;
    g.launch([100,0]);stand(g,21.5);assert.equal(g.run.hearts,6);
    assert.equal(g.run.score,315900+score);
    assert.ok(g.run.message.startsWith(badge));
    assert.equal(g.focus.armed,true);
  }
});

test('the next ranked trail launch consumes its reward even after practicing or braking early',()=>{
  const g=createPlay();g.enter('trail');g.state.extra=4;
  g.launch([79,0]);stand(g,7);waitFor(g,'finished');
  assert.ok(g.focus.armed);
  g.enter('trail',true,0);assert.ok(g.repeat());stand(g,7);
  g.enter('trail',false,1);assert.ok(g.focus.armed);
  g.launch([79,0]);assert.ok(g.focus.bonus);stand(g,3);
  assert.equal(g.focus.armed,false);
  g.enter('trail',false,1);assert.equal(g.focus.armed,false);
});

test('same launch in three practice speeds only affects training and unlocks',()=>{
  const g=createPlay();g.enter('classic',true);
  g.launch([75,0]);stand(g,4);
  assert.equal(g.data.drills.classic.mask,1);
  for(let i=0;i<2;i++){
    g.slow();assert.equal(g.repeat(),true);stand(g,4);
    assert.equal(g.run.hearts,3);
  }
  assert.equal(g.data.stats.mastered,true);
  assert.equal(g.data.classic,0);assert.equal(g.data.modes.practice.sticks,3);
  const next=createPlay({saved:g.data});
  next.enter('classic',true);assert.equal(next.repeat(),true);
  assert.equal(next.data.stats.mastered,true);
});
test('mini-game survival only ends in ranked play, trial practice does not open the next stage',()=>{
  const g=createPlay();
  g.enter('trail',true,0);g.launch([74,0]);stand(g,4);
  assert.equal(g.unlocked(),0);assert.equal(g.data.stages.length,0);
  g.enter('trail',false,0);g.launch([74,0]);stand(g,4);waitFor(g,'finished');
  assert.equal(g.unlocked(),1);
  g.enter('rush');g.launch([64,0]);stand(g,2);
  assert.ok(g.state.p.state.deadline>1500);waitFor(g,'finished');
  const best=g.data.rush;assert.equal(best.clears,1);
  g.enter('rush',true);assert.ok(g.repeat());stand(g,2);
  for(let i=0;i<500;i++)g.tick(70);
  assert.equal(g.bottle.state,'ready');assert.equal(g.data.rush,best);
});
test('waiting out a survival run discards a pending slow reward',()=>{
  const g=createPlay();
  g.enter('rush');g.launch([79,0]);stand(g,4);
  assert.equal(g.focus.armed,true);
  waitFor(g,'finished');
  assert.equal(g.focus.armed,false);
  assert.doesNotMatch(g.run.detail,/下投/);
  g.enter('rush');assert.equal(g.focus.armed,false);
});

test('daily fixed gear, three throws, date change and gear restoration',()=>{
  let time=Date.parse('2026-12-29T07:00:00Z');
  const g=createPlay({now:()=>time});g.configure(3,55);g.enter('daily');
  const spec=core.daily(g.today());
  g.configure(1,25);
  assert.equal(g.state.gear,spec.vessel);assert.equal(g.state.fill,spec.fill);
  for(let i=0;i<3;i++){
    g.launch([99,0]);stand(g,4);
    assert.equal(g.run.over,i===2);
  }
  assert.ok(g.data.daily.value>0);
  g.enter('daily');time+=86400000;g.tick(16);
  assert.equal(g.last(),null);assert.equal(g.data.daily,null);
  g.enter('classic');assert.equal(g.state.gear,3);assert.equal(g.state.fill,55);
});
test('standalone mini-game build boots without a browser and registers native touch, lifecycle and share',t=>{
  const temp=mkdtempSync(join(tmpdir(),'flip-mini-test-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  execFileSync(process.execPath,[join(__dirname,'../scripts/build-wechat.mjs'),temp],{env:{...process.env,WX_APP_ID:''}});
  assert.deepEqual(readdirSync(temp).sort(),['game.js','game.json','project.config.json']);
  const cfg=JSON.parse(readFileSync(join(temp,'project.config.json')));
  assert.equal(cfg.compileType,'game');assert.equal(cfg.appid,'touristappid');
  const events={},labels=[];
  const gradient={addColorStop(){}};
  const ctx=new Proxy({
    measureText:s=>({width:s.length*10}),
    fillText(s){labels.push(s)},
    createRadialGradient:()=>gradient,createLinearGradient:()=>gradient
  },{get:(o,k)=>o[k]||(()=>{})});
  const wx={
    createCanvas:()=>({getContext:()=>ctx}),getStorageSync(){},setStorageSync(){},
    getWindowInfo:()=>({windowWidth:375,windowHeight:765,pixelRatio:2})
  };
  for(const k of ['onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onHide','onShow','onShareAppMessage'])
    wx[k]=fn=>{events[k]=fn};
  let raf;
  const source=readFileSync(join(temp,'game.js'),'utf8');
  assert.doesNotMatch(source,/document\.|window\.|localStorage|fetch\(/);
  runInNewContext(source,{wx,requestAnimationFrame:f=>{raf=f}});
  raf(0);assert.ok(labels.includes('经典冲榜'));
  const touch=(type,y)=>events[type]({changedTouches:[{clientX:135,clientY:y,identifier:1}]});
  touch('onTouchStart',520);touch('onTouchMove',370);raf(16);
  assert.ok(labels.some(s=>s.includes('力度')));
  touch('onTouchEnd',370);raf(40);
  events.onHide();raf(90);events.onShow({});raf(120);
  assert.ok(labels.includes('已暂停'));
  assert.match(events.onShareAppMessage().query,/^mode=daily&day=/);
});
