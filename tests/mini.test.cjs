const test=require('node:test');
const assert=require('node:assert/strict');
const {createPlay,MAX_HEARTS}=require('../wechat/play.js');
const {clearedStages}=require('../src/campaign.js');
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
  const g=createPlay({saved:{bestCleared:9}});
  g.slow();assert.equal(g.focus.armed,false);
  g.state.extra=16;g.launch([100,0]);g.slow();stand(g,22);
  assert.equal(g.data.classic,126360);
  assert.equal(g.data.classicTurn,22);
  assert.equal(g.run.hearts,5);
  assert.match(g.run.message,/续命 \+2/);
  assert.equal(g.focus.used,false);
  assert.equal(g.focus.armed,true);
  assert.match(g.run.detail,/下投自动慢镜/);
  waitFor(g,'ready');assert.equal(g.course.s.notice,'');assert.ok(g.course.s.intro);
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
    const g=createPlay({saved:{bestCleared:9}});g.run.hearts=initial;g.state.extra=16;
    g.launch([100,0]);stand(g,turns);
    assert.equal(g.run.score,score);
    assert.equal(g.run.hearts,hearts);
    assert.ok(g.run.message.startsWith(title));
    g.enter(true);assert.ok(g.repeat());stand(g,turns);
    assert.equal(g.run.hearts,3);
    assert.equal(g.data.classic,score);
    assert.doesNotMatch(g.run.message,/续命|满心/);
    g.enter();assert.equal(g.focus.armed,false);
  }
});

test('a missed reward throw costs one heart and the next landing can earn it back',()=>{
  // The pad normally moves after a success. Cover both landing positions.
  for(const [pad,score,badge] of [[219,210600,'高分续命 +1'],[289,315900,'一投满心 +1']]){
    const g=createPlay({saved:{bestCleared:9}});
    g.state.extra=16;
    g.launch([100,0]);stand(g,21.5);assert.equal(g.run.hearts,6);
    waitFor(g,'ready');
    g.launch([100,100]);stand(g,3);assert.equal(g.run.hearts,5);
    assert.equal(g.focus.armed,false);
    g.run.coasterX=pad;
    g.launch([100,0]);stand(g,21.5);assert.equal(g.run.hearts,6);
    assert.equal(g.run.score,315900+score+g.course.s.bonus);
    assert.equal(g.course.s.cleared,1);
    assert.ok(g.run.message.startsWith(badge));
    assert.equal(g.focus.armed,true);
  }
});

test('a swipe during the previous reward launches into the stage and uses slow motion exactly once',()=>{
  const g=createPlay({saved:{bestCleared:9}});
  g.state.extra=16;g.launch([100,0]);stand(g,22);
  assert.ok(g.focus.armed);
  assert.ok(g.launch([70,0]));
  assert.equal(g.course.s.notice,'');assert.equal(g.course.s.intro,0);
  assert.equal(g.course.s.index,0);assert.equal(g.run.attempts,2);
  assert.equal(g.focus.bonus,true);
  stand(g,4);
  assert.equal(g.focus.armed,false);
  assert.equal(g.course.s.cleared,1);
});

test('same launch in three practice speeds only affects training and unlocks',()=>{
  const g=createPlay();g.enter(true);
  g.launch([75,0]);stand(g,4);
  assert.equal(g.data.drills.classic.mask,1);
  for(let i=0;i<2;i++){
    g.slow();assert.equal(g.repeat(),true);stand(g,4);
    assert.equal(g.run.hearts,3);
  }
  assert.equal(g.data.stats.mastered,true);
  assert.equal(g.data.classic,0);assert.equal(g.data.modes.practice.sticks,3);
  const next=createPlay({saved:g.data});
  next.enter(true);assert.equal(next.repeat(),true);
  assert.equal(next.data.stats.mastered,true);
});
test('ranked bottle points survive a missed objective and practice cannot change a record',()=>{
  const g=createPlay();
  g.launch([85,10]);stand(g,4);waitFor(g,'ready');
  const first=g.run.score;
  assert.equal(g.course.s.index,0);
  g.launch([85,10]);stand(g,1);
  assert.equal(g.course.s.cleared,0);
  assert.equal(g.course.s.bonus,0);
  assert.ok(g.run.score>first);
  assert.equal(g.run.score,first+g.course.s.result.points);
  assert.equal(g.run.hearts,3);
  assert.equal(g.run.streak,2);
  const best=g.data.classic;
  g.enter(true);assert.ok(g.repeat());stand(g,4);
  assert.equal(g.course.s.result.hit,true);
  assert.equal(g.course.s.result.clear,false);
  assert.equal(g.course.s.bonus,0);
  assert.equal(g.data.bestCleared,0);
  assert.equal(g.data.classic,best);
});

test('completing a stage with a small throw cannot turn its bonus into a high throw, slow motion or healing',()=>{
  const g=createPlay();
  g.run.score=12000;g.course.s.cleared=2;
  g.ready();g.selectBoost(4);
  g.launch([85,10]);stand(g,5);
  const first=g.course.s.result.points;
  assert.equal(g.focus.armed,false);
  waitFor(g,'ready');g.run.coasterX=289;
  g.launch([85,10]);stand(g,4);
  const r=g.course.s.result;
  assert.equal(r.clear,true);
  assert.equal(g.data.classic,12000+first+r.points+r.bonus);
  assert.equal(g.data.classicSingle,first);
  assert.ok(r.bonus+r.points>10000&&r.points<first&&first<10000);
  assert.equal(g.run.hearts,3);
  assert.equal(g.focus.armed,false);
  assert.equal(g.data.bestCleared,3);
});

test('real swipes, double brakes, ice stops and cap streaks beat the twelve stages in one uninterrupted run',()=>{
  const g=createPlay(),s=g.course.s,unlocks=[];
  assert.equal(g.course.unlocked(),0);assert.equal(g.selectBoost(4),false);
  // Power, aim, turns, boost and (for a spring) turns before bouncing.
  // Take each shot as soon as the bottle returns so the moving pads line up.
  const plans=[
    [100,0,5.5,0],
    [85,10,4.5,0],
    [85,20,8.5,4],
    [85,10,6,4],[85,10,6,4],
    [65,20,7,8],
    [65,40,7,8],[65,40,7,8],
    [50,-40,1.5,8,6],[50,-40,1,8,6],
    [74,-27,8,8],[75,-28,8,8],[76,4,8,8],
    [85,30,6,4],[85,30,6.5,4],[85,30,6,4],
    [52,18,6.5,4],[52,18,6,4],[52,18,6.5,4],
    [75,-15,2.5,8,7],[75,-15,2,8,7],[75,-15,2.5,8,7],
    [55,18,9.5,8],[55,-1,9.5,8],
    [60,45,6,4],[60,80,6,4],[60,34,9.5,8],[60,37,9.5,8],[62,83,9.5,8]
  ];
  let total=0,topThrow=0,notices=0;
  for(const [power,aim,turns,extra,first] of plans){
    const v=g.course.stage();
    assert.equal(s.notice,'');
    if(s.intro){
      assert.equal(s.index,notices++);assert.equal(s.started,false);
      assert.equal(s.tally.points,0);assert.equal(s.tally.count,0);
    }
    assert.ok(g.selectBoost(extra));
    assert.ok(g.launch([power,aim]));
    assert.equal(s.intro,0);
    if(v?.spring){
      until(g,()=>g.pose()?.angle>=first-.045);g.brake();
      until(g,()=>g.bottle.bounced);
      assert.equal(g.pose().braked,false);
    }
    until(g,()=>g.pose()?.angle>=turns-.045);
    g.brake();
    if(v?.ice){
      until(g,()=>g.bottle.state==='sliding'&&g.bottle.x>=g.run.coasterX);g.brake();
    }
    waitFor(g,'celebrating');
    const r=s.result;
    if(v)assert.equal(r.hit,true,v.name+' '+r.hint);
    const points=r?.points||g.data.classicSingle;
    topThrow=Math.max(points,topThrow);
    total+=points+(r?.bonus||0);
    assert.equal(g.run.score,total);
    assert.equal(g.data.classicSingle,topThrow);
    if(r?.clear){
      if(r.unlock)unlocks.push([s.cleared,r.unlock]);
      assert.equal(r.base,v.bonus);
      assert.equal(r.performance,Math.round(v.bonus*r.score.value/100));
      assert.equal(r.bonus,r.base+r.performance);
    }
    waitFor(g,'ready');
  }
  assert.deepEqual(unlocks,[[1,4],[3,8],[6,12],[9,16]]);
  assert.equal(s.cleared,12);assert.equal(notices,12);assert.equal(s.notice,'final');
  assert.equal(g.data.bestCleared,12);assert.equal(g.run.hearts,6);
  assert.equal(g.data.classicStreak,plans.length);
  assert.equal(s.history.length,12);
  const report=g.course.report();
  assert.equal(report.bottlePoints,total-s.bonus);
  assert.equal(clearedStages(report,total),12);
  assert.equal(report.goals[11].capChain,3);
  assert.equal(report.goals[11].count,5);
  assert.ok(report.goals[11].points>=1000000);
  assert.equal(g.launch([85,10]),false);
  g.course.accept();g.launch([85,10]);stand(g,4);waitFor(g,'ready');
  assert.ok(g.run.score>total);
  assert.equal(s.notice,'');assert.equal(s.index,-1);assert.equal(s.cleared,12);
  g.enter();assert.equal(s.cleared,0);assert.equal(g.run.score,0);assert.equal(g.run.hearts,3);
  assert.equal(g.data.bestCleared,12);assert.ok(g.selectBoost(16));
  const next=createPlay({saved:g.data});assert.ok(next.selectBoost(16));
  next.enter(true);assert.ok(next.selectBoost(16));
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
  let time=40;
  const tickUntil=check=>{
    for(let i=0;i<320;i++){
      labels.length=0;time+=16;raf(time);
      if(check())return;
    }
    assert.fail('mini-game stayed on '+labels.join(' / '));
  };
  tickUntil(()=>labels.includes('4 圈')&&labels.includes('现在点！'));
  touch('onTouchStart',480);touch('onTouchEnd',480);
  tickUntil(()=>labels.some(s=>s.includes('第 01 关')));
  assert.ok(labels.includes('单投 1,500 分'));
  assert.ok(labels.some(s=>s.includes('过关保底')));
  assert.ok(!labels.includes('开始挑战'));
  touch('onTouchStart',500);touch('onTouchMove',355);touch('onTouchEnd',355);
  tickUntil(()=>labels.includes('绿区正立'));
  assert.ok(!labels.some(s=>s.includes('过关保底')));
  events.onHide();raf(time+20);events.onShow({});raf(time+40);
  assert.ok(labels.includes('已暂停'));
  assert.match(events.onShareAppMessage().query,/^mode=classic&target=/);
});
