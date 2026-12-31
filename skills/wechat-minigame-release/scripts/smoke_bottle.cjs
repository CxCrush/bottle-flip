#!/usr/bin/env node
// Bottle Flip only. Run against a trusted source checkout and the actual
// game.js in the candidate. No wx.request is ever forwarded to the network.
const fs=require('node:fs');
const {resolve,join}=require('node:path');
const {runInNewContext}=require('node:vm');
const assert=require('node:assert/strict');
if(process.argv.length!==4){
  console.error('Usage: node smoke_bottle.cjs <native-project> <source-checkout>');
  process.exit(2);
}
const project=resolve(process.argv[2]),repo=resolve(process.argv[3]);
const source=fs.readFileSync(join(project,'game.js'),'utf8');
const engine=require(join(repo,'wechat/play.js'));
const tests=fs.readFileSync(join(repo,'tests/mini.test.cjs'),'utf8');
const match=tests.match(/const stages\s*=\s*(\[[\s\S]*?\n\]);/);
assert.ok(match,'Cannot find the gameplay test plans in this version. Review the fixture.');
const plans=JSON.parse(match[1].replace(/\/\/[^\n]*/g,'').replace(/,\s*\]$/,'\n]'));
assert.equal(plans.length,20);
assert.doesNotMatch(source,/document\.|window\.|localStorage|fetch\(/);
const rand=()=>0.5;
const math=Object.create(Math,{random:{value:rand}});
const render=()=>{};
const gradient={addColorStop:render};
const events={},positions=new Map(),storage=new Map(),requested=[];
let raf,time=0;
const ctx=new Proxy({
  measureText:s=>({width:String(s).length*10}),
  fillText(s,x,y){positions.set(String(s),{clientX:x,clientY:y,identifier:1})},
  createLinearGradient:()=>gradient,createRadialGradient:()=>gradient
},{get:(o,k)=>k in o?o[k]:render});
const wx={
  createCanvas:()=>({getContext:()=>ctx}),
  getWindowInfo:()=>({windowWidth:390,windowHeight:857,pixelRatio:1}),
  getStorageInfoSync:()=>({keys:[...storage.keys()]}),
  getStorageSync:key=>structuredClone(storage.get(key)),
  setStorageSync:(key,data)=>storage.set(key,structuredClone(data)),
  removeStorageSync:key=>storage.delete(key),
  request:({method,fail})=>{requested.push(method);fail?.({errMsg:'offline'})}
};
for(const k of ['onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onHide','onShow','onShareAppMessage','onWindowResize','onNetworkStatusChange']){
  wx[k]=fn=>{events[k]=fn};
}
const frame=(dt=8)=>{positions.clear();raf(time+=dt)};
function boot(){
  time=0;
  runInNewContext(source,{Math:math,wx,requestAnimationFrame:fn=>{raf=fn}});
  frame(0);
}
const touch=(type,x,y)=>events['onTouch'+type]({changedTouches:[{identifier:1,clientX:x,clientY:y}]});
function tap(label){
  const pos=positions.get(label);
  assert.ok(pos,'Missing button '+label+' in '+[...positions.keys()].join(' '));
  touch('Start',pos.clientX,pos.clientY);touch('End',pos.clientX,pos.clientY);frame(0);
}
function swipe(power,aim){
  const span=(390-14)*.51,dy=span*power/100;
  const dx=Math.sign(aim)*(span*.035+Math.abs(aim)/100*Math.max(.43*span,.73*dy));
  touch('Start',155,582);touch('Move',155+dx,582-dy);touch('End',155+dx,582-dy);
}
const save=()=>wx.getStorageSync('bottle.flip.practice.v1');
const previous=Math.random;
try{
  Math.random=rand;
  boot();
  const g=engine.createPlay();
  assert.equal(g.course.stages.length,plans.length);
  assert.ok(positions.has('经典冲榜'));
  function until(done){
    for(let i=0;i<=1800;i++){
      if(done())return;
      g.tick(8);frame();
    }
    throw Error('Timed out on stage '+(g.course.s.index+1)+', state '+g.bottle.state);
  }
  function brake(){
    g.brake();touch('Start',215,475);touch('End',215,475);
  }
  let boost=0,shots=0,first;
  for(const [stage,round] of plans.entries()){
    assert.equal(stage,g.course.s.index);
    for(const [power,aim,turns,extra,before] of round){
      if(boost!==extra){
        tap(boost?'加旋 +'+boost:'加旋');
        tap(extra?'+'+extra:'原速');boost=extra;
      }
      assert.ok(g.selectBoost(extra));
      const ice=g.course.stage().ice;
      assert.ok(g.launch([power,aim]));swipe(power,aim);
      if(before){
        until(()=>g.pose()?.angle>=before-.045);brake();
        until(()=>g.bottle.bounced);
      }
      until(()=>g.pose()?.angle>=turns-.045);brake();
      if(ice){
        until(()=>g.bottle.state==='sliding'&&g.bottle.x>=g.run.coasterX);brake();
      }
      until(()=>g.bottle.state==='celebrating');
      frame(0);
      const data=save();shots++;
      for(const k of ['classic','classicTurn','classicSingle','classicStreak','bestCleared','slowStock']){
        assert.equal(data?.[k],g.data[k],'stage '+(stage+1)+' throw '+shots+' '+k);
      }
      assert.equal(data?.stats.shots,shots);
      until(()=>g.bottle.state==='ready');
    }
    assert.equal(save().bestCleared,stage+1);
    assert.equal(save().checkpoint.total,g.data.checkpoint.total);
    if(stage===0)first=save();
  }
  assert.ok([...positions.keys()].some(s=>s.includes('星海征服者')),'Final celebration missing');
  tap('继续冲榜');
  assert.equal(save().classicStreak,shots);
  assert.equal(save().slowStock,3);
  assert.equal(save().bestCleared,20);
  assert.equal(requested.length,0,'Network request before consent');
  const final=save();
  wx.setStorageSync('bottle.flip.practice.v1',first);
  boot();
  assert.ok(positions.has('续关冲榜'));
  assert.ok(positions.has(first.checkpoint.total.toLocaleString('en-US')+' 分'));
  assert.ok(positions.has('慢镜 ×1'));
  assert.equal(requested.length,0,'Network request on resume before consent');
  console.log(JSON.stringify({simulator:'node-wx-shim',stages:20,throws:shots,score:final.classic,
    bestThrow:final.classicSingle,streak:final.classicStreak,slow:final.slowStock,reloaded:true,requests:requested.length}));
}finally{
  Math.random=previous;
}
