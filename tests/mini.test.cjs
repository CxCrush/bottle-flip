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

test('a high first clear only gives one item and manual slow throws can still heal',()=>{
  const g=createPlay({saved:{bestCleared:9}});g.enter();
  g.slow();assert.equal(g.focus.armed,false);
  g.state.extra=16;g.launch([100,0]);g.slow();stand(g,22);
  assert.equal(g.data.classic,126360+g.course.s.bonus);assert.equal(g.data.classicSingle,126360);
  assert.equal(g.data.classicTurn,22);
  assert.equal(g.run.hearts,5);
  assert.match(g.run.message,/续命 \+2/);
  assert.equal(g.focus.used,false);
  assert.equal(g.focus.armed,false);assert.equal(g.focus.stock,1);
  assert.match(g.run.detail,/慢镜 \+1/);
  waitFor(g,'ready');assert.equal(g.course.s.notice,'');assert.ok(g.course.s.intro);
  g.launch([100,0]);assert.equal(g.focus.active,false);
  assert.ok(g.slow());assert.equal(g.focus.active,true);assert.equal(g.focus.stock,0);
  assert.equal(g.slow(),false);
  stand(g,22);
  assert.equal(g.focus.used,true);
  assert.equal(g.focus.armed,false);assert.equal(g.focus.stock,0);
  assert.equal(g.run.hearts,6);
  assert.match(g.run.message,/续命 \+1/);
  assert.equal(g.data.stats.sticks,2);
});

test('a cap stand can heal three hearts or refill from the last heart, never in practice',()=>{
  for(const [turns,initial,score,hearts,title] of [
    [15.5,2,210600,5,'高分续命 +3'],[21.5,1,315900,6,'绝境重生 · 满心 +5'],[21.5,3,315900,6,'一投满心 +3']
  ]){
    const g=createPlay({saved:{bestCleared:9}});g.enter();g.run.hearts=initial;g.state.extra=16;
    g.launch([100,0]);stand(g,turns);
    const total=score+g.course.s.bonus;assert.equal(g.run.score,total);assert.equal(g.data.classicSingle,score);
    assert.equal(g.run.hearts,hearts);
    assert.ok(g.run.message.startsWith(title));
    g.enter(true);assert.ok(g.repeat());stand(g,turns);
    assert.equal(g.run.hearts,3);
    assert.equal(g.data.classic,total);
    assert.doesNotMatch(g.run.message,/续命|满心/);
    g.enter();assert.equal(g.focus.armed,false);
  }
});

test('a missed reward throw costs one heart and the next landing can earn it back',()=>{
  // The pad normally moves after a success. Cover both landing positions.
  for(const [pad,score,badge] of [[219,210600,'高分续命 +1'],[289,315900,'一投满心 +1']]){
    const g=createPlay({saved:{bestCleared:9}});g.enter();
    g.state.extra=16;
    g.launch([100,0]);stand(g,21.5);assert.equal(g.run.hearts,6);
    waitFor(g,'ready');
    g.launch([100,100]);assert.ok(g.slow());stand(g,3);assert.equal(g.run.hearts,5);
    assert.equal(g.focus.armed,false);
    g.run.coasterX=pad;
    g.launch([100,0]);stand(g,21.5);assert.equal(g.run.hearts,6);
    assert.equal(g.run.score,315900+score+g.course.s.bonus);
    assert.equal(g.course.s.cleared,2);
    assert.ok(g.run.message.startsWith(badge));
    assert.equal(g.focus.armed,false);assert.equal(g.focus.stock,1);
  }
});

test('a swipe through the reward keeps the charge unless the player opts in',()=>{
  const g=createPlay();
  assert.equal(g.course.s.index,0);assert.equal(g.course.stage().name,'普通重力');
  g.launch([85,10]);stand(g,4);
  assert.equal(g.focus.stock,1);assert.equal(g.focus.armed,false);
  assert.ok(g.launch([70,0]));
  assert.equal(g.course.s.notice,'');assert.equal(g.course.s.intro,0);
  assert.equal(g.course.s.index,1);assert.equal(g.run.attempts,2);
  assert.equal(g.focus.stock,1);assert.equal(g.focus.active,false);
  stand(g,4);
  assert.equal(g.focus.used,false);assert.equal(g.focus.stock,1);assert.equal(g.course.s.cleared,2);
});

test('canceling a reservation or braking early keeps the charge across challenges',()=>{
  const g=createPlay();
  g.launch([85,10]);stand(g,4);
  assert.equal(g.focus.stock,1);
  assert.ok(g.slow());assert.ok(g.focus.armed);assert.ok(g.slow());assert.ok(!g.focus.armed);
  assert.ok(g.slow());assert.ok(g.launch([85,10]));stand(g,1);
  assert.equal(g.focus.stock,1);assert.equal(g.focus.used,false);assert.equal(g.focus.armed,false);
  assert.ok(g.slow());assert.ok(g.launch([85,10]));
  until(g,()=>g.focus.active);
  assert.equal(g.focus.stock,0);assert.equal(g.focus.used,true);
  assert.ok(!g.slow());stand(g,5);
  g.enter();assert.equal(g.focus.stock,0);assert.ok(!g.focus.armed);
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
  const first=g.run.score,bonus=g.course.s.bonus;
  assert.equal(g.course.s.index,1);
  g.launch([85,10]);stand(g,1);
  assert.equal(g.course.s.cleared,1);
  assert.equal(g.course.s.bonus,bonus);
  assert.ok(g.run.score>first);
  assert.equal(g.run.score,first+g.course.s.result.points);
  assert.equal(g.run.hearts,3);
  assert.equal(g.run.streak,2);
  const best=g.data.classic;
  g.enter(true);assert.ok(g.repeat());stand(g,4);
  assert.equal(g.course.s.result.hit,true);
  assert.equal(g.course.s.result.clear,false);
  assert.equal(g.course.s.bonus,0);
  assert.equal(g.data.bestCleared,1);
  assert.equal(g.data.classic,best);
});

test('completing a stage with a small throw cannot turn its bonus into a high throw, slow motion or healing',()=>{
  const g=createPlay();
  g.run.score=12000;g.course.reset();g.course.s.cleared=3;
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
  assert.equal(g.focus.stock,0);assert.equal(g.data.bestCleared,4);
});

// Power, aim, turns, boost and (for a spring) turns before bouncing.
// Take each shot as soon as the bottle returns so the moving pads line up.
const stages=[
  [[100,0,5.5,0]], // 普通重力
  [[85,10,4.5,0]], // 月面初航
  [[85,20,8.5,4]], // 逆风着陆
  [[85,10,6,4],[85,10,6,4]], // 十秒双响
  [[65,20,7,8]], // 冰面急停
  [[65,40,7,8],[65,40,7,8]], // 穿越星门
  [[50,-40,1.5,8,6],[50,-40,1,8,6]], // 弹簧接力
  [[74,-27,8,8],[75,-28,8,8],[76,4,8,8]], // 追月飞行
  [[85,30,6,4],[85,30,6.5,4],[85,30,6,4]], // 风暴连击
  [[52,18,6.5,4],[52,18,6,4],[52,18,6.5,4]], // 极光冰桥
  [[75,-15,2.5,8,7],[75,-15,2,8,7],[75,-15,2.5,8,7]], // 凌空接力
  [[55,18,9.5,8],[55,-1,9.5,8]], // 倒悬星轨
  [[60,45,6,4],[60,80,6,4],[60,34,9.5,8],[60,37,9.5,8],[60,86,9.5,8]], // 天穹之巅
  [[57,37,11.5,12],[57,39,10,12],[56,42,12.5,12],[55,39,10,12]], // 月影穿梭
  [[58,-41,2.5,12,12],[58,-41,2,12,12],[58,-41,2.5,12,12],[58,-41,2.5,12,12]], // 极地飞跃
  [[65,46,13.5,12],[66,-32,11,12],[64,49,13.5,12],[65,0,11,12],[65,84,13.5,12]], // 季风交替
  [[54,66,13,12],[54,66,13.5,12],[54,66,13,12],[54,66,13.5,12],[54,66,13.5,12]], // 极夜冰环
  [[66,10,2.5,16,14],[66,-23,2.5,16,14],[65,-16,2,16,14],[66,11,2.5,16,14],[66,-17,2.5,16,14]], // 星轨回弹
  [[57,60,15.5,16],[56,6,15.5,16],[57,57,15.5,16],[57,2,15.5,16]], // 倒悬双星
  [[58,72,15.5,16],[58,-9,12,12],[58,63,15.5,16],[58,-17,12,12],[58,53,15.5,16],[58,4,15.5,16],[58,74,15.5,16]], // 星海终章
];

function execute(g,[power,aim,turns,extra,first]){
  const s=g.course.s,v=g.course.stage();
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
  return r;
}

test('real swipes, double brakes, ice stops and cap streaks beat all twenty stages in one uninterrupted run',()=>{
  const g=createPlay(),s=g.course.s,unlocks=[];
  assert.equal(g.course.unlocked(),0);assert.equal(g.selectBoost(4),false);
  const plans=stages.flat();
  let total=0,topThrow=0,notices=0;
  for(const plan of plans){
    const v=g.course.stage();
    assert.equal(s.notice,'');
    if(s.intro){
      assert.equal(s.index,notices++);assert.equal(s.started,false);
      assert.equal(s.tally.points,0);assert.equal(s.tally.count,0);
    }
    const r=execute(g,plan);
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
  assert.deepEqual(unlocks,[[2,4],[4,8],[7,12],[10,16]]);
  assert.equal(s.cleared,20);assert.equal(notices,20);assert.equal(s.notice,'final');
  assert.equal(g.data.bestCleared,20);assert.equal(g.run.hearts,6);
  assert.equal(g.data.classicStreak,plans.length);
  assert.equal(s.history.length,20);assert.equal(g.focus.stock,3);
  const report=g.course.report();
  assert.equal(report.bottlePoints,total-s.bonus);
  assert.equal(clearedStages(report,total),20);
  assert.equal(report.goals[19].caps,5);assert.equal(report.goals[19].capChain,3);
  assert.equal(report.goals[19].count,7);assert.ok(report.goals[19].points>=3200000);
  assert.equal(report.goals[12].capChain,3);
  assert.equal(report.goals[12].count,5);
  assert.ok(report.goals[12].points>=1000000);
  assert.equal(g.launch([85,10]),false);
  g.course.accept();g.launch([85,10]);stand(g,4);waitFor(g,'ready');
  assert.ok(g.run.score>total);
  assert.equal(s.notice,'');assert.equal(s.index,-1);assert.equal(s.cleared,20);
  g.enter();assert.equal(s.cleared,0);assert.equal(g.run.score,0);assert.equal(g.run.hearts,3);
  assert.equal(g.data.bestCleared,20);assert.ok(g.selectBoost(16));
  const next=createPlay({saved:g.data});assert.ok(next.selectBoost(16));
  next.enter(true);assert.ok(next.selectBoost(16));
});

test('standalone mini-game build boots without a browser and registers native touch, lifecycle and share',t=>{
  const temp=mkdtempSync(join(tmpdir(),'flip-mini-test-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  execFileSync(process.execPath,[join(__dirname,'../scripts/build-wechat.mjs'),temp],{env:{...process.env,WX_APP_ID:''}});
  assert.deepEqual(readdirSync(temp).sort(),['game.js','game.json','project.config.json']);
  const cfg=JSON.parse(readFileSync(join(temp,'project.config.json')));
  assert.equal(cfg.compileType,'game');assert.equal(cfg.appid,'touristappid');assert.equal(cfg.setting.urlCheck,true);
  const events={},labels=[],positions=new Map();
  let local;
  const gradient={addColorStop(){}};
  const ctx=new Proxy({
    measureText:s=>({width:s.length*10}),
    fillText(s,x,y){labels.push(s);positions.set(s,{clientX:x,clientY:y,identifier:1})},
    createRadialGradient:()=>gradient,createLinearGradient:()=>gradient
  },{get:(o,k)=>o[k]||(()=>{})});
  const wx={
    createCanvas:()=>({getContext:()=>ctx}),
    getStorageSync(){return structuredClone(local)},
    setStorageSync(key,value){local=structuredClone(value)},
    getWindowInfo:()=>({windowWidth:375,windowHeight:765,pixelRatio:2})
  };
  for(const k of ['onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onHide','onShow','onShareAppMessage'])
    wx[k]=fn=>{events[k]=fn};
  let raf;
  const source=readFileSync(join(temp,'game.js'),'utf8');
  assert.doesNotMatch(source,/document\.|window\.|localStorage|fetch\(/);
  runInNewContext(source,{wx,requestAnimationFrame:f=>{raf=f}});
  raf(0);assert.ok(labels.includes('经典冲榜'));
  assert.ok(labels.some(s=>s.includes('第 01 关 · 普通重力')));
  assert.ok(labels.some(s=>s.includes('0 / 1,000 分')));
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
  tickUntil(()=>labels.some(s=>s.includes('第 02 关')));
  assert.ok(labels.some(s=>s.includes('单投 1,500 分')));
  assert.ok(labels.includes('慢镜 ×1'));
  assert.ok(labels.some(s=>s.includes('过关保底')));
  assert.ok(!labels.includes('开始挑战'));
  touch('onTouchStart',500);touch('onTouchMove',355);touch('onTouchEnd',355);
  tickUntil(()=>labels.includes('绿区正立'));
  assert.ok(!labels.some(s=>s.includes('过关保底')));
  events.onHide();raf(time+20);events.onShow({});raf(time+40);
  assert.ok(labels.includes('已暂停'));
  assert.match(events.onShareAppMessage().query,/^mode=classic&target=/);
  assert.equal(local.journeyCleared,1);assert.equal(local.slowStock,1);
  const render=()=>{labels.length=0;positions.clear();raf(time+=16)};
  const tap=label=>{
    assert.ok(positions.has(label),label+' missing from '+labels.join(' / '));
    const event={changedTouches:[positions.get(label)]};
    events.onTouchStart(event);events.onTouchEnd(event);render();
  };
  runInNewContext(source,{wx,requestAnimationFrame:f=>{raf=f}});
  render();
  assert.ok(labels.includes('续关冲榜'));
  assert.ok(local.checkpoint.total>0);
  assert.ok(labels.includes(local.checkpoint.total.toLocaleString('en-US')+' 分'));
  assert.ok(labels.some(s=>s.includes('第 02 关 · 月面初航')));
  assert.ok(labels.includes('慢镜 ×1'));
  tap('从头冲榜');
  assert.ok(labels.includes('经典冲榜'));
  assert.ok(labels.some(s=>s.includes('第 01 关 · 普通重力')));
  assert.ok(!labels.some(s=>s.includes('首通慢镜')));
  tap('继续闯关');tap('选关');
  assert.ok(labels.includes('选关与重开'));assert.ok(!labels.includes('02  月面初航'));
  tap('01  普通重力');assert.ok(labels.includes('重玩 · 不计榜'));
  tap('选关');tap('继续闯关 · 第 02 关');
  assert.ok(labels.some(s=>s.includes('第 02 关 · 月面初航')));
  assert.ok(labels.includes('慢镜 ×1'));
  tap('榜单');
  assert.ok(labels.includes('本机最佳纪录'));
  assert.ok(!labels.includes('连接全球榜'));
  for(const key of ['总分','单投','圈数','连立','通关'])tap(key+'榜');
  assert.ok(labels.includes('1 关'));
  tap('返回游戏');tap('成长');tap('续关与重玩');
  assert.ok(labels.some(s=>s.includes('近 0 投立住率')));
  tap('继续游戏');
  tap('慢镜 ×1');assert.ok(labels.includes('已预选 ×1'));
  tap('已预选 ×1');assert.equal(local.slowStock,1);
  tap('练习');
  assert.ok(labels.some(s=>s.includes('同投特训')));
  assert.ok(labels.includes('同投'));
  tap('同投');
  tickUntil(()=>labels.includes('绿区正立'));
  assert.equal(local.checkpoint.total,local.classic);
});

test('a player can reopen at every checkpoint and beat the entire route with zero starting combo',()=>{
  let profile={},total=0,highest=0,turns=0,streak=0;
  for(const [index,plan] of stages.entries()){
    const g=createPlay({saved:profile,save:data=>{profile=structuredClone(data)}});
    const {course,run,data}=g;
    assert.equal(course.s.ranked,true);assert.equal(course.s.resuming,index>0);
    assert.equal(course.s.index,index);
    assert.equal(run.hearts,3);assert.equal(run.streak,0);assert.equal(run.score,total);
    assert.equal(course.s.carry,total);assert.equal(course.newThrowPoints(),0);
    assert.equal(course.s.started,false);assert.equal(course.s.tally.points,0);
    // From zero streak the original route sometimes needs an extra cap
    // landing. All shots still use the default bottle, original time limits
    // and only the gears already earned before this checkpoint.
    const shots=plan.map(([power,aim,turns,extra,first])=>
      [power,aim,index<8?turns:Math.floor(turns)+.5,extra,index===17?18:first]);
    if(index===15)shots.push([65,22,17.5,16]);
    if(index===19)shots.push([58,20,17.5,16]);
    for(const shot of shots.concat(shots)){
      const r=execute(g,shot);
      total+=r.points+r.bonus;highest=Math.max(highest,r.points);
      turns=Math.max(turns,shot[2]+(shot[4]||0));streak=Math.max(streak,run.streak);
      if(r.clear)break;
      waitFor(g,'ready');
    }
    assert.equal(course.progress(),index+1,course.stage().name);
    assert.equal(profile.journeyCleared,index+1);
    assert.equal(course.s.history.length,1);
    assert.equal(data.bestCleared,index+1);
    assert.equal(data.classic,total);assert.equal(data.classicSingle,highest);
    assert.equal(data.classicStreak,streak);assert.equal(data.classicTurn,turns);
    assert.equal(profile.checkpoint.total,total);
    assert.deepEqual(course.report(),profile.checkpoint);
    assert.equal(clearedStages(course.report(),total),index+1);
    assert.equal(course.report().ratings.length,index+1);
    for(let i=0;i<=index;i++)assert.equal(course.stageResult(i).score.value,course.report().ratings[i]);
    if(index===0)assert.equal(profile.slowStock,1);
    waitFor(g,'ready');
    if(index===19)assert.equal(course.s.notice,'final');
    else assert.equal(course.s.index,index+1);
  }
  const full=createPlay({saved:profile});
  assert.ok(full.course.s.ranked);assert.equal(full.course.progress(),20);
  assert.equal(full.focus.stock,3);assert.equal(full.course.resumeIndex(),null);
  full.enter(false,19);
  assert.equal(full.course.stage().name,'星海终章');assert.equal(full.course.s.replay,true);
  assert.ok(full.selectBoost(16));assert.equal(full.focus.stock,3);
});

test('replay, free practice and paid slow motion keep the same local inventory after restart',()=>{
  let saved={};
  const g=createPlay({save:data=>{saved=structuredClone(data)}});
  g.launch([85,10]);stand(g,4);
  assert.equal(saved.slowStock,1);assert.equal(saved.bestCleared,1);
  g.enter(false,0);assert.equal(g.course.s.ranked,false);
  g.launch([85,10]);stand(g,4);
  assert.equal(g.course.s.result.slow,0);
  assert.equal(saved.slowStock,1);assert.equal(g.focus.earned,false);
  g.enter(true);assert.ok(g.repeat());stand(g,4);
  assert.equal(saved.slowStock,1);assert.equal(saved.journeyCleared,1);
  g.enter();assert.ok(g.slow());assert.ok(g.launch([85,0]));
  assert.equal(saved.slowStock,1);
  until(g,()=>g.focus.active);
  assert.equal(saved.slowStock,0);assert.equal(g.bottle.state,'air');
  const restored=createPlay({saved});
  assert.equal(restored.focus.stock,0);assert.equal(restored.focus.armed,false);
  assert.equal(restored.course.s.index,1);
  restored.launch([85,10]);stand(restored,4.5);
  assert.equal(restored.data.slowStock,1);assert.equal(restored.data.bestCleared,2);
  assert.equal(restored.course.progress(),2);
});

test('a real edge landing awards the coaster bonus and qualifies on fixed and moving pads',()=>{
  // Stage, turns, aim, expected contact. All centers finish outside the pad.
  for(const [stage,turns,aim,touch] of [
    [3,4,-37,true],[3,4,-38,false],[3,4,76,true],[3,4,77,false],
    [8,4,-55,true],[8,4,-56,false],[8,4,33,true],[8,4,34,false],
    [12,4.5,-55,true],[12,4.5,-62,false]
  ]){
    const g=createPlay({saved:{routeVersion:2,bestCleared:stage-1}});
    const {run,course,bottle,physics}=g;
    const shot=[85,aim];
    const preview=course.preview(g.preview(shot),physics.getMassProps().comH);
    assert.equal(preview.onPad,touch);
    assert.equal(preview.radius,turns===4?26:13);
    if(touch)assert.equal(preview.tip,turns===4?'正立可擦边':'倒立可擦边');
    assert.ok(Math.abs(preview.x-preview.pad)>run.coasterHalfW);
    assert.ok(g.launch(shot));stand(g,turns);
    if(turns===4){
      assert.ok(Math.abs(preview.x-bottle.x)<1e-6);
      assert.ok(Math.abs(preview.pad-run.coasterX)<1e-6);
    }
    const gap=Math.abs(bottle.x-run.coasterX)-run.coasterHalfW;
    assert.ok(gap>0);assert.equal(gap<=(turns===4?26:13),touch);
    const r=course.s.result;
    assert.equal(r.hit,touch);
    assert.equal(r.points,turns===4?(touch?4212:2808):(touch?21060:14040));
    assert.equal(course.s.tally.count,touch?1:0);
    if(stage===3){
      assert.equal(r.clear,touch);
      if(touch){
        assert.equal(g.data.bestCleared,3);
        assert.equal(r.score.parts[2],0);
        assert.equal(g.data.checkpoint.total,r.points+r.bonus);
      }
    }
  }
});

test('the ice stop cue opens when the supporting base or cap first touches the coaster',()=>{
  for(const turns of [8,7.5]){
    const g=createPlay({saved:{routeVersion:2,bestCleared:4}});
    const {run,bottle,physics,course}=g;
    assert.ok(g.selectBoost(4));assert.ok(g.launch([85,-34]));
    until(g,()=>g.pose()?.angle>=turns-.049);
    g.brake();waitFor(g,'sliding');
    assert.equal(bottle.slideCap,turns===7.5);
    const left=run.coasterX-run.coasterHalfW;
    assert.ok(bottle.x+26<left);
    assert.equal(physics.slidingOnPad(run),false);
    until(g,()=>bottle.x+26>=left);
    assert.equal(physics.slidingOnPad(run),turns===8);
    until(g,()=>physics.slidingOnPad(run));
    assert.ok(bottle.x<left);
    const overlap=bottle.x+(bottle.slideCap?13:26)-left;
    assert.ok(overlap>=0&&overlap<1.3);
    g.brake();
    assert.equal(course.s.result.clear,true);
    assert.equal(course.s.result.points,turns===8?28080:70200);
    assert.equal(physics.slidingOnPad(run),false);
  }
});

test('a registered mini-game keeps its AppID and only uses an explicitly supplied HTTPS origin',t=>{
  const out=mkdtempSync(join(tmpdir(),'flip-device-'));
  t.after(()=>rmSync(out,{recursive:true,force:true}));
  const build=overrides=>{
    const env={...process.env};
    delete env.WX_APP_ID;delete env.WX_API_ORIGIN;
    execFileSync(process.execPath,[join(__dirname,'../scripts/build-wechat.mjs'),out],
      {env:{...env,...overrides},stdio:'pipe'});
    return readFileSync(join(out,'game.js'),'utf8');
  };
  const id='wx1234567890abcdef';
  const registered=build({WX_APP_ID:id});
  assert.doesNotMatch(registered,/crazy-bottle-flip\.pages\.dev/);
  assert.equal(registered,build({}));
  const cfg=()=>JSON.parse(readFileSync(join(out,'project.config.json'),'utf8'));
  assert.equal(cfg().appid,id);
  const online=build({WX_API_ORIGIN:'https://game.example.org/'});
  assert.ok(online.includes('https://game.example.org'));
  assert.equal(cfg().setting.urlCheck,true);
  assert.throws(()=>build({WX_API_ORIGIN:'http://game.example.org/'}),/WX_API_ORIGIN/);
  assert.throws(()=>build({WX_API_ORIGIN:'https://game.example.org/api/foo'}),/WX_API_ORIGIN/);
  assert.throws(()=>build({WX_APP_ID:'invalid'}),/WX_APP_ID/);
  assert.equal(build({WX_APP_ID:'',WX_API_ORIGIN:''}),registered);
  assert.equal(cfg().appid,'touristappid');
});
