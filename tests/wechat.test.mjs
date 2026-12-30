import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {startLocal} from '../scripts/local-pages.mjs';
import {touristOrigin,wechatGame,wechatPreview} from '../scripts/wechat-bundle.mjs';
import play from '../wechat/play.js';
import createActivity from '../wechat/activity.js';

const origin='https://test.invalid';
const {createPlay}=play;
function shoot(g,turns=4,aim=10,power=85){
  assert.ok(g.launch([power,aim]));
  for(let i=0;g.pose()?.angle<turns-.049&&i<1500;i++)g.tick(8);
  g.brake();
  for(let i=0;!g.run.result&&i<1500;i++)g.tick(8);
  assert.ok(g.run.result?.stuck,g.run.message);
  return g.run.result;
}
async function session(t){
  const key=randomBytes(16).toString('hex');
  const {worker,url}=await startLocal(0,key);
  t.after(()=>worker.dispose());
  const pending=[],sent=[],events=[],local=new Map();
  const request=opts=>{pending.push(opts);return {abort:()=>{opts.aborted=true}}};
  const wx={
    getStorageSync:k=>structuredClone(local.get(k)),
    setStorageSync:(k,v)=>local.set(k,structuredClone(v)),
    removeStorageSync:k=>local.delete(k),
    getStorageInfoSync:()=>({keys:[...local.keys()]})
  };
  const stats=async()=>{
    const r=await worker.dispatchFetch(url+'api/admin/analytics',{headers:{'x-admin-key':key}});
    assert.ok(r.ok);return (await r.json());
  };
  const make=(saved={})=>createPlay({saved,origin,request,notify:(...args)=>events.push(args),
    save:data=>wx.setStorageSync('game',data),makeMetrics:data=>createActivity({data,origin,wx,request,save:()=>{}})});
  async function flush(limit=30){
    while(pending.length){
      assert.ok(limit-->0,'unbounded requests');
      const o=pending.shift();
      if(o.aborted)continue;
      assert.ok(o.url.startsWith(origin+'/api/'));
      sent.push(o);
      const r=await worker.dispatchFetch(o.url.replace(origin+'/',url),{method:o.method,headers:o.header,
        body:o.data?(typeof o.data==='string'?o.data:JSON.stringify(o.data)):undefined});
      assert.equal(r.status,200);
      o.success({statusCode:r.status,data:await r.json()});
      await new Promise(resolve=>setImmediate(resolve));
    }
  }
  return {make,flush,pending,sent,events,local,wx,stats};
}

test('mini-game keeps old local records, separates spin and points, and only awards strict improvements',()=>{
  const g=createPlay({saved:{routeVersion:2,classicSingle:10,classicTurn:1,skin:1,slowStock:1}});
  const top=shoot(g,4.5);
  assert.ok(top.stage.clear);
  assert.deepEqual(top.improved.map(i=>i.key),['total','single','spin','streak','cleared']);
  assert.equal(g.data.bestThrow.score,top.points);
  assert.ok(g.data.classic>top.points);
  assert.equal(g.data.skin,1);
  const first={...g.data.bestThrow};
  g.enter();
  const tie=shoot(g,4.5);
  assert.deepEqual(tie.improved,[]);
  g.enter();
  const other=shoot(g,5);
  assert.ok(other.points<top.points);
  assert.equal(g.data.classicTurn,5);
  assert.deepEqual(g.data.bestThrow,first);
  assert.equal(g.data.bestSpin.score,other.points);
  const bests=g.ranks.bests();
  const saved=g.data.checkpoint.total;
  g.enter(false,0);
  assert.deepEqual(shoot(g,5.5).improved,[]);
  g.enter(true);
  assert.deepEqual(shoot(g,5.5).improved,[]);
  assert.equal(g.data.checkpoint.total,saved);
  assert.deepEqual(g.ranks.bests(),bests);
  assert.equal(g.ranks.history(g.ranks.boards[1]).at(-1).value,10);
});

test('opt-in mini-game sync reaches all five real Workers boards, including tied first and continuation scores',async t=>{
  const a=await session(t),g=a.make();
  assert.equal(a.pending.length,0);
  assert.equal(g.ranks.enabled(),false);
  g.ranks.link(true);await a.flush();
  assert.equal(g.ranks.state.online,true);
  const first=shoot(g,4);
  const checkpoint=g.data.checkpoint.total;
  assert.ok(first.tags.includes('杯垫×1.5'));
  assert.deepEqual(g.run.crowns,[]);
  await a.flush();
  assert.equal(g.data.progressPending,null);assert.equal(g.data.rankPending,false);
  assert.deepEqual(g.run.crowns,['total','single','spin','streak','cleared']);
  for(const board of g.ranks.boards)assert.equal(g.ranks.rank(board),1);
  assert.equal(g.ranks.rows('total')[0].score,checkpoint);
  assert.equal(g.ranks.rows('single')[0].score,first.points);
  const twin=a.make();
  twin.ranks.link(true);await a.flush();
  shoot(twin);await a.flush();
  assert.equal(twin.ranks.rank(twin.ranks.boards[4]),1);
  assert.ok(twin.run.crowns.includes('cleared'));
  assert.equal(twin.ranks.rows('cleared')[0].tied,true);
  assert.ok(!twin.run.crowns.includes('single'));
  g.enter(false,1);
  assert.equal(g.run.score,checkpoint);assert.equal(g.run.streak,0);
  shoot(g,4.5);await a.flush();
  assert.equal(g.ranks.state.payload.me.bestCleared,2);
  assert.equal(g.ranks.state.payload.me.bestScore,g.run.score);
  assert.equal(g.run.score,g.data.checkpoint.total);
  assert.equal(g.ranks.rows('cleared')[0].cleared,2);
  assert.equal(g.ranks.rows('cleared')[0].tied,false);
  const count=a.sent.length;
  g.enter(false,0);shoot(g,5.5);
  g.enter(true);shoot(g,5.5);
  await a.flush();assert.equal(a.sent.length,count);
  g.ranks.rename('  测试选手  ');await a.flush();
  assert.equal(g.ranks.rows('cleared')[0].name,'测试选手');
  assert.equal(g.run.crowns.length,0);
  assert.equal(a.sent.some(o=>o.url.endsWith('/api/activity')),false);
});

test('offline checkpoints retry without score inflation, stale crowns or submissions after disconnect',async t=>{
  const a=await session(t),g=a.make();
  g.ranks.link(true);
  a.pending.shift().fail();
  shoot(g);
  a.pending.shift().fail();
  assert.ok(g.data.rankPending&&g.data.progressPending);
  const previous=g.data.checkpoint.total;
  const h=a.make(a.wx.getStorageSync('game'));
  assert.equal(h.run.score,previous);
  h.ranks.refresh();await a.flush();
  assert.equal(h.ranks.state.payload.me.bestScore,previous);
  assert.equal(h.ranks.state.payload.me.bestCleared,1);
  assert.deepEqual(h.run.crowns,[]);
  const before=a.sent.length;
  h.ranks.refresh();await a.flush();assert.equal(a.sent.length,before+1);
  assert.equal(a.sent.at(-1).method,'GET');
  shoot(h,4.5);
  h.enter(false,2);await a.flush();
  assert.equal(h.ranks.state.payload.me.bestCleared,2);
  assert.deepEqual(h.run.crowns,[]);
  const carry=h.run.score;
  shoot(h,3,20);
  assert.ok(h.run.score>carry);assert.equal(h.data.checkpoint.total,carry);
  h.enter(false,2);assert.equal(h.run.score,carry);
  h.ranks.link(false);await a.flush();
  assert.equal(h.ranks.state.online,false);
  shoot(h,4,20);h.ranks.refresh();
  assert.equal(a.pending.length,0);
});

test('anonymous mini-game metrics are opt-in, revisioned, separately stored and independently disabled',async t=>{
  const a=await session(t),g=a.make();
  shoot(g);assert.equal(a.pending.length,0);
  assert.equal(g.metrics.enabled(),false);
  g.metrics.setEnabled(true);
  g.enter();shoot(g);
  g.metrics.flush();await a.flush();
  const stats=await a.stats();
  assert.equal(stats.total.users,1);assert.equal(stats.total.shots,1);
  assert.equal(stats.total.wins,1);assert.equal(stats.campaign[0].wins,1);
  assert.ok(a.sent.every(o=>o.url.endsWith('/api/activity')));
  for(const req of a.sent){
    const v=JSON.parse(req.data);
    assert.match(v.player,/^[a-f0-9]{32}$/);assert.equal(v.nickname,undefined);
    assert.equal(v.playerId,undefined);
  }
  g.metrics.setEnabled(false);
  assert.equal([...a.local.keys()].filter(k=>k.startsWith('bottle.metrics.')).length,0);
  g.enter();shoot(g);g.metrics.flush();assert.equal(a.pending.length,0);
});

test('a delayed leaderboard read keeps current throws and a rename together without re-awarding old results',async t=>{
  const a=await session(t),g=a.make();
  g.ranks.link(true);
  assert.equal(a.pending.length,1);
  shoot(g);g.ready();
  shoot(g,4.5);
  g.ranks.rename('晚到的回包');
  assert.equal(a.pending.length,1);
  await a.flush();
  assert.deepEqual(a.sent.map(o=>o.method),['GET','POST']);
  assert.equal(a.sent[1].data.nickname,'晚到的回包');
  assert.equal(g.ranks.state.payload.me.bestCleared,2);
  assert.equal(g.ranks.state.payload.me.bestScore,g.run.score);
  assert.deepEqual(g.run.crowns,['total','single','spin','streak','cleared']);
  assert.equal(g.data.namePending,false);
  g.enter();g.ranks.refresh();
  shoot(g,4);await a.flush();
  assert.deepEqual(g.run.crowns,[]);
  assert.equal(a.sent.length,3);
  g.ranks.refresh();
  const stale=a.pending.shift();
  g.ranks.link(false);
  stale.success({statusCode:200,data:{ok:true,me:{bestScore:999999999},
    totalBoard:[],singleBoard:[],streakBoard:[],spinBoard:[],clearedBoard:[]}});
  assert.equal(g.ranks.state.online,false);
  assert.equal(g.ranks.state.payload,null);
  assert.ok(g.data.classic<999999999);
});

test('old independent scores and turn counts never create a fictional throw or a false first-place badge',async t=>{
  const a=await session(t);
  const g=a.make({routeVersion:2,classicSingle:100000,classicTurn:20,classic:160000});
  g.ranks.link(true);await a.flush();
  assert.equal(a.sent.at(-1).data.bestThrow,null);
  assert.equal(a.sent.at(-1).data.singleFlips,0);
  const r=shoot(g);await a.flush();
  assert.equal(g.data.classicSingle,100000);
  assert.equal(g.data.classicTurn,20);
  assert.equal(g.ranks.rows('single')[0].score,r.points);
  assert.equal(g.ranks.rows('spin')[0].flips,r.turns);
  assert.equal(g.ranks.confirmed(g.ranks.boards[1]),r.points);
  assert.equal(g.ranks.confirmed(g.ranks.boards[2]),r.turns);
  assert.deepEqual(g.run.crowns,['streak','cleared']);
  assert.deepEqual(r.improved.map(b=>b.key),['streak','cleared']);
});

test('the public touch preview embeds the exact native tourist bundle, with no network or admin writes',async t=>{
  const {worker,url}=await startLocal(0);
  t.after(()=>worker.dispose());
  const game=await wechatGame(touristOrigin),html=await wechatPreview(game);
  assert.ok(html.includes(game));
  assert.doesNotMatch(html,/\b(?:script src|iframe|window\.prepare|window\.step)\b/);
  for(const path of ['wechat','wechat/']){
    const page=await worker.dispatchFetch(url+path);
    assert.equal(page.status,200);
    assert.equal(await page.text(),html);
    assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'none'/);
    assert.equal(page.headers.get('Cache-Control'),'no-store');
  }
  const head=await worker.dispatchFetch(url+'wechat',{method:'HEAD'});
  assert.equal(head.status,200);assert.equal(await head.text(),'');
  const write=await worker.dispatchFetch(url+'wechat',{method:'POST'});
  assert.equal(write.status,405);
  const main=await worker.dispatchFetch(url);
  assert.ok(!(await main.text()).includes('preview.bottle.flip'));
});
