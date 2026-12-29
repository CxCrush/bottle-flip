import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import createSoloCore from '../src/solo-core.js';
import {startLocal} from '../scripts/local-pages.mjs';

const core=createSoloCore();
const shot=(power,brake,aim=0,start=0)=>[start,power,aim,0,35,brake,-1,-1];
const levels=[
  [shot(74,163)], [shot(94,123,5,225)], [shot(66,107)],
  [[0,46,0,0,35,-1,195,-1]], [shot(70,50)], [shot(94,125)]
];
const survival=[shot(64,106),shot(64,106,0,166),shot(64,106,0,332)];
const keyOf=id=>id.toString(16).padStart(32,'0');

async function fixture(t) {
  const {worker,url,db}=await startLocal();
  t.after(()=>worker.dispose());
  async function request(path,options,expected=200) {
    const res=await worker.dispatchFetch(url+path,options);
    const body=await res.json();
    assert.equal(res.status,expected,body.error);
    assert.equal(body.ok,expected===200);
    return body;
  }
  const post=(mode,id,action,extra={},expected)=>request('api/solo',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({mode,key:keyOf(id),name:'玩家'+id,action,version:core.VERSION,...extra})
  },expected);
  const save=(mode,id,inputs,extra,expected)=>post(mode,id,'save',{inputs,...extra},expected);
  const get=(mode,expected)=>request('api/solo/leaderboard?mode='+mode,undefined,expected);
  return {worker,url,db,request,post,save,get};
}

test('the two solo boards are distinct, replay the input and preserve existing boards',async t=>{
  const {post,save,get,request}=await fixture(t);
  const beforeClassic=await request('api/leaderboard');
  const beforeRace=await request('api/race/leaderboard');
  const full=await save('trail',1,levels,{points:1e9,value:100});
  const expected=core.campaign(levels);
  assert.equal(full.improved,true);
  assert.equal(full.me.value,18);
  assert.equal(full.me.points,expected.record.points);
  assert.equal(full.me.place,1);
  assert.deepEqual(full.stages,expected.stages.map(s=>s.proofs));
  const rush=await save('rush',1,survival,{points:1e9,value:100});
  const proof=core.replay(survival);
  assert.equal(rush.me.value,proof.value);
  assert.equal(rush.me.points,proof.points);
  assert.equal(rush.me.chain,3);
  assert.deepEqual(rush.stages,[]);
  const old=await save('rush',1,survival.slice(0,1));
  assert.equal(old.improved,false);
  assert.equal(old.me.value,rush.me.value);
  assert.equal(old.board.length,1);
  const renamed=await post('trail',1,'rename',{name:' <新>玩家\n '});
  assert.equal(renamed.me.name,'新玩家');
  for(const mode of ['trail','rush']){
    const open=await get(mode);
    assert.equal(open.board.length,1);
    assert.equal(open.board[0].name,'新玩家');
    assert.equal(open.board[0].mine,0);
    assert.equal(open.me,null);
    assert.deepEqual(open.stages,[]);
    assert.ok(!JSON.stringify(open).includes(keyOf(1)));
    const other=await post(mode,2,'board');
    assert.equal(other.me,null);
    assert.deepEqual(other.stages,[]);
  }
  const classic=await request('api/leaderboard');
  for(const board of ['totalBoard','singleBoard','spinBoard','streakBoard']){
    assert.deepEqual(classic[board],beforeClassic[board]);
  }
  const race=await request('api/race/leaderboard');
  assert.deepEqual(race.board,beforeRace.board);
  assert.deepEqual(race.legacy,beforeRace.legacy);
});

test('stage replays merge optional stars and best throws even with stale tabs',async t=>{
  const {save}=await fixture(t);
  const star=shot(58,36,-37),four=shot(50,155,-65),high=shot(32,125);
  const a=await save('trail',1,[[star]]);
  const b=await save('trail',1,[[four]]);
  assert.equal(a.me.value,2);
  assert.equal(b.me.value,3);
  const c=await save('trail',1,[[high]]);
  assert.equal(c.me.value,3);
  const combined=core.campaign([[star,four,high]]).record;
  assert.equal(c.me.points,combined.points);
  assert.deepEqual(core.campaign(c.stages).record,combined);
  const duplicate=await save('trail',1,[[star]]);
  assert.equal(duplicate.improved,false);
  assert.deepEqual(duplicate.me,c.me);
  const all=await save('trail',1,levels);
  const older=await save('trail',1,levels.slice(0,2),{name:'过期昵称'});
  assert.equal(older.improved,false);
  assert.deepEqual(older.me,all.me);
  assert.equal(older.stages.length,6);
});

test('simultaneous saves cannot overwrite a different goal from the same player',async t=>{
  const {save,post}=await fixture(t);
  const star=shot(58,36,-37),four=shot(50,155,-65),high=shot(32,125);
  await Promise.all([star,four,high].map(row=>save('trail',1,[[row]])));
  const result=await post('trail',1,'board');
  assert.equal(result.me.value,3);
  assert.equal(result.me.points,core.campaign([[star,four,high]]).record.points);
  assert.equal(result.board.length,1);
});

test('points break equal survival times and equal stars, earlier complete ties win',async t=>{
  const {post,save}=await fixture(t);
  await save('rush',1,[shot(57,114)]);
  const high=await save('rush',2,[shot(64,106)]);
  assert.equal(high.me.place,1);
  assert.equal(high.board[0].value,high.board[1].value);
  assert.ok(high.board[0].points>high.board[1].points);
  const equal=await save('rush',3,[shot(64,106)]);
  assert.equal(equal.me.place,2);
  const duplicate=await save('rush',2,[shot(64,106)]);
  assert.equal(duplicate.improved,false);
  assert.equal(duplicate.me.place,1);
  assert.equal((await post('rush',1,'board')).me.place,3);
  const first=await save('trail',1,[[shot(33,50)]]);
  const second=await save('trail',2,[[shot(32,125)]]);
  assert.equal(first.me.value,second.me.value);
  assert.notEqual(first.me.points,second.me.points);
  assert.ok(second.board[0].points>second.board[1].points);
  const two=await save('trail',3,[[shot(58,36,-37)]]);
  assert.equal(two.me.place,1);
});

test('the top 30 stays bounded while each player can see their place beyond it',async t=>{
  const {post,save,get}=await fixture(t);
  await save('rush',1,[shot(57,114)]);
  for(let id=2;id<=32;id++)await save('rush',id,survival);
  const privateBoard=await post('rush',1,'board');
  assert.equal(privateBoard.board.length,30);
  assert.equal(privateBoard.me.place,32);
  assert.ok(privateBoard.board.every((r,i)=>!r.mine&&r.place===i+1));
  assert.equal((await get('rush')).board.length,30);
  const better=await save('rush',1,[...survival,shot(64,106,0,498)]);
  assert.equal(better.me.place,1);
  assert.equal(better.board.length,30);
  assert.equal(better.board.filter(r=>r.mine).length,1);
});

test('bad inputs and score-only submissions leave D1 unchanged',async t=>{
  const {post,save,get,request}=await fixture(t);
  await get('classic',400);
  await post('rush',1,'board',{version:0},426);
  await post('trail',1,'board',{key:'123'},400);
  await post('rush',1,'delete',{},400);
  await post('rush',1,'save',{value:8000,points:5000},400);
  await save('rush',1,[shot(30,-1)],{},400);
  await save('rush',1,[...survival,shot(60,110,0,333)],{},400);
  await save('rush',1,[...survival,shot(60,110,0,3000)],{},400);
  await save('trail',1,[levels[0],[],levels[2]],{},400);
  await save('trail',1,[[shot(101,80)]],{},400);
  await request('api/solo',{method:'POST',body:'{}'},415);
  const headers={'Content-Type':'application/json'};
  await request('api/solo',{method:'POST',headers,body:'{'},400);
  await request('api/solo',{method:'POST',headers,body:' '.repeat(24001)},413);
  for(const mode of ['trail','rush'])assert.deepEqual((await get(mode)).board,[]);
});

// Run the actual browser sync queue against a disposable Worker, without a
// browser dependency. A fetch failure simulates going offline mid-game.
const boardSource=readFileSync(new URL('../src/solo-board.js',import.meta.url),'utf8');
function device(server,records,mode='trail'){
  const events={},crowns=[],calls=[];
  let online=true;
  const create=runInNewContext(boardSource+'\ncreateSoloBoard',{
    crypto,AbortController,setTimeout,clearTimeout,
    window:{addEventListener:(name,f)=>{events[name]=f}},
    async fetch(path,options){
      calls.push(JSON.parse(options.body).action);
      if(!online)throw Error('offline');
      return server.worker.dispatchFetch(new URL(path,server.url),{
        method:options.method,headers:options.headers,body:options.body
      });
    }
  });
  const board=create({core,records,isHosted:true,saveRecords(){},changed(){},active:()=>mode,
    crown:(key,session)=>crowns.push([key,session])});
  return {board,crowns,calls,events,setOnline:x=>{online=x},select:key=>{mode=key}};
}

test('offline bests survive a reload in another mode without a late No.1 celebration',async t=>{
  const server=await fixture(t);
  const history={stars:[3,2,1,0,0,0],rushBest:7600};
  const records={playerName:'玩家',challenges:structuredClone(history)};
  const old=device(server,records);
  old.setOnline(false);
  const row=levels[0][0];
  assert.equal(old.board.saveTrial(0,row,core.trial(0,row),1),true);
  await old.board.refresh();
  assert.equal(records.soloV1.trailPending,true);
  assert.match(old.board.status('trail'),/补交/);
  old.select('rush');
  assert.equal(old.board.saveRun(survival,core.replay(survival),2),true);
  await old.board.refresh();
  assert.equal(records.soloV1.rushPending,true);
  assert.equal((await server.get('trail')).board.length,0);
  assert.equal((await server.get('rush')).board.length,0);
  const restored=structuredClone(records);
  const fresh=device(server,restored,null);
  for(const mode of ['trail','rush']){
    fresh.select(mode);
    await fresh.board.refresh();
    assert.equal(restored.soloV1[mode+'Pending'],false);
    assert.equal(fresh.board.place(mode),1);
    assert.equal((await server.get(mode)).board.length,1);
  }
  assert.deepEqual(fresh.crowns,[]);
  assert.equal(fresh.calls.filter(action=>action==='save').length,2);
  assert.deepEqual(restored.challenges,history);
  assert.equal(fresh.board.unlocked(),1);
  assert.equal(fresh.board.stars(),3);
  assert.equal(fresh.board.personal('rush').value,core.replay(survival).value);
});

test('only live improvements celebrate, and refreshing on reconnect is idempotent',async t=>{
  const server=await fixture(t);
  const d=device(server,{playerName:'玩家'});
  const first=levels[0][0];
  assert.equal(d.board.saveTrial(0,first,core.trial(0,first),1),true);
  await d.board.refresh();
  assert.deepEqual(d.crowns,[['trail',1]]);
  assert.equal(d.board.saveTrial(0,first,core.trial(0,first),2),false);
  d.select('rush');
  assert.equal(d.board.saveRun(survival,core.replay(survival),3),true);
  await d.board.refresh();
  assert.equal(d.board.saveRun(survival,core.replay(survival),4),false);
  assert.equal(d.board.saveRun([],null,5),false);
  d.events.online();
  await d.board.refresh();
  assert.deepEqual(d.crowns,[['trail',1],['rush',3]]);
  assert.equal(d.calls.filter(action=>action==='save').length,2);
  assert.match(d.board.target(1800),/个人纪录/);
});
