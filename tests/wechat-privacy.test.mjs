import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {wechatGame} from '../scripts/wechat-bundle.mjs';

const store='bottle.flip.practice.v1';
const server='https://test.invalid';
const bundle=await wechatGame(server);
function simulator({saved,legacy=false,offline=false}={}){
  const points=new Map(),events={},requests=[],disclosures=[],checks=[],messages=[],prompts=[];
  const memory=new Map(saved?[[store,saved]]:[]);
  const gradient={addColorStop(){}};
  const surface=new Proxy({
    measureText:s=>({width:String(s).length*8}),
    createRadialGradient:()=>gradient,createLinearGradient:()=>gradient,
    fillText:(s,x,y)=>points.set(s,{identifier:1,clientX:x,clientY:y}),
  },{get:(o,k)=>o[k]||(()=>{})});
  const wx={
    createCanvas:()=>({getContext:()=>surface}),
    getWindowInfo:()=>({windowWidth:375,windowHeight:765,pixelRatio:2}),
    setStorageSync:(k,v)=>memory.set(k,structuredClone(v)),getStorageSync:k=>structuredClone(memory.get(k)),
    getStorageInfoSync:()=>({keys:[...memory.keys()]}),removeStorageSync:k=>memory.delete(k),
    request:o=>{requests.push(o);return {abort(){o.cancelled=true}}},
    showToast:o=>messages.push(o.title),showModal:o=>messages.push(o.title),
    openPrivacyContract:()=>disclosures.push('opened'),getPrivacySetting:o=>checks.push(o),
    requirePrivacyAuthorize:o=>{
      prompts.push(o);
      events.onNeedPrivacyAuthorization(({event})=>{
        disclosures.push(event);
        if(event==='agree')o.success();
        if(event==='disagree')o.fail();
      });
    }
  };
  for(const k of ['onTouchStart','onTouchMove','onTouchEnd','onTouchCancel','onHide','onShow',
      'onShareAppMessage','onNeedPrivacyAuthorization','onNetworkStatusChange'])wx[k]=f=>{events[k]=f};
  if(legacy)delete wx.requirePrivacyAuthorize;
  if(offline)delete wx.request;
  let raf,time=0;
  runInNewContext(bundle,{wx,requestAnimationFrame:f=>{raf=f}});
  const frame=()=>{points.clear();raf(time+=16)};
  frame();
  const tap=title=>{
    assert.ok(points.has(title),title+' missing in '+[...points.keys()].join(' / '));
    const t={changedTouches:[points.get(title)]};
    events.onTouchStart(t);events.onTouchEnd(t);frame();
  };
  return {wx,tap,frame,points,events,requests,disclosures,checks,prompts,messages,memory,data:()=>memory.get(store)};
}
test('real game.js defers connection, handles refusal and accepts a later explicit board-only grant',()=>{
  const a=simulator(),{tap,requests,disclosures,prompts}=a;
  tap('榜单');assert.ok(!a.points.has('改名'));
  tap('连接全球榜');tap('同意并连接');a.frame();a.frame();
  assert.deepEqual(disclosures,['exposureAuthorization']);
  assert.equal(requests.length,0);
  tap('查看隐私保护指引');assert.equal(requests.length,0);
  tap('暂不同意');
  assert.deepEqual(disclosures,['exposureAuthorization','opened','disagree']);
  prompts[0].success();
  assert.equal(requests.length,0);
  assert.equal(a.data()?.boardOrigin,undefined);
  tap('同意并连接');
  assert.equal(requests.length,0);
  tap('阅读并同意');
  assert.deepEqual(disclosures.slice(-2),['exposureAuthorization','agree']);
  assert.equal(a.data().boardOrigin,server);assert.equal(a.data().metricsOrigin,undefined);
  assert.equal(requests.length,1);assert.match(requests[0].url,/\/api\/leaderboard\?playerId=wx_/);
  assert.ok(a.points.has('改名'));
  tap('联网设置');tap('关闭同步');assert.ok(requests[0].cancelled);
  assert.equal(a.data().boardOrigin,undefined);
  tap('返回游戏');
  assert.ok(a.points.has('经典冲榜'));
});
test('analytics consent alone cannot opt the player in to a public leaderboard',()=>{
  const a=simulator(),{tap}=a;
  tap('成长');tap('匿名玩法统计 · 已关闭');tap('同意并开启');tap('阅读并同意');
  assert.equal(a.data().metricsOrigin,server);
  assert.equal(a.data().boardOrigin,undefined);
  assert.ok(a.points.has('匿名玩法统计 · 已开启'));
  tap('继续游戏');tap('榜单');assert.ok(a.points.has('连接全球榜'));
  a.events.onNetworkStatusChange({isConnected:true});
  assert.equal(a.requests.length,0);
});
test('an older opt-in must pass a cold-start check and a changed policy pauses both switches without losing progress',()=>{
  const saved={routeVersion:2,bestCleared:4,slowStock:2,classic:18000,playerId:'wx_device_01',
    boardOrigin:server,metricsOrigin:server};
  const a=simulator({saved});
  assert.equal(a.checks.length,1);assert.equal(a.requests.length,0);
  a.events.onNetworkStatusChange({isConnected:true});assert.equal(a.requests.length,0);
  a.checks[0].success({needAuthorization:false});assert.equal(a.requests.length,1);
  a.events.onHide();a.events.onShow({});
  a.checks[1].success({needAuthorization:true});
  assert.equal(a.requests[0].cancelled,true);
  assert.equal(a.data().boardOrigin,undefined);assert.equal(a.data().metricsOrigin,undefined);
  assert.equal(a.data().slowStock,2);assert.equal(a.data().bestCleared,4);assert.equal(a.data().classic,18000);
  a.events.onNetworkStatusChange({isConnected:true});assert.equal(a.requests.length,1);
  assert.deepEqual(a.disclosures,[]);
  assert.ok(a.points.has('续关冲榜'));
});
test('without privacy APIs, a working request API or a successful policy check, all gameplay stays local',()=>{
  const legacy=simulator({legacy:true});
  legacy.tap('榜单');legacy.tap('连接全球榜');legacy.tap('同意并连接');
  assert.equal(legacy.requests.length,0);
  assert.ok(legacy.messages[0].includes('离线'));
  const offline=simulator({offline:true});
  offline.tap('榜单');assert.ok(!offline.points.has('连接全球榜'));
  const failed=simulator({saved:{routeVersion:2,boardOrigin:server,playerId:'wx_consented_01'}});
  failed.checks[0].fail();failed.checks[0].success({needAuthorization:false});
  failed.events.onNetworkStatusChange({isConnected:true});assert.equal(failed.requests.length,0);
  assert.ok(failed.points.has('经典冲榜'));
});

test('a failed check still lets the player switch both features off, and retry cannot revive them',()=>{
  const a=simulator({saved:{routeVersion:2,boardOrigin:server,metricsOrigin:server,playerId:'wx_player_001'}});
  a.checks[0].fail();a.frame();
  a.tap('榜单');a.tap('联网设置');a.tap('关闭同步');a.tap('返回游戏');
  a.tap('成长');a.tap('匿名玩法统计 · 已开启');a.tap('关闭统计');
  assert.equal(a.data().boardOrigin,undefined);
  assert.equal(a.data().metricsOrigin,undefined);
  a.events.onNetworkStatusChange({isConnected:true});
  assert.equal(a.checks.length,1);assert.equal(a.requests.length,0);
});
