import test from "node:test";
import assert from "node:assert/strict";
import createRaceCore from "../src/race-core.js";
import {startLocal} from "../scripts/local-pages.mjs";

const core=createRaceCore();
const inputs=[];
const runner=core.runner(),bot=core.robot(0,()=>.5);
while (!core.ended(runner)) {
  bot(runner,null,inputs);
  core.advance(runner,runner.tick+1);
}
const record=core.result(runner);

async function fixture(t) {
  const {worker,db,url}=await startLocal();
  t.after(()=>worker.dispose());
  async function post(action,who,body={},expected=200){
    const response=await worker.dispatchFetch(url+"api/race",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({version:core.VERSION,action,key:who.repeat(32),name:"玩家"+who,...body})
    });
    const data=await response.json();
    assert.equal(response.status,expected,data.error);
    assert.equal(data.ok,expected===200);
    return data;
  }
  async function get(route) {
    const response=await worker.dispatchFetch(url+route);
    assert.equal(response.status,200);
    return response.json();
  }
  return {post,get,db};
}

test("D1 separates the original time ranking, replays input for scores and keeps personal bests",async t=>{
  const {post,get,db}=await fixture(t);
  // Simulate an installation which already has a time-only score and no score table.
  await db.prepare("CREATE TABLE race_bests(course INTEGER,player_key TEXT,nickname TEXT,time_ms INTEGER,raw_ms INTEGER,stars INTEGER,fails INTEGER,kind TEXT,achieved_at INTEGER,PRIMARY KEY(course,player_key))").run();
  await db.prepare("INSERT INTO race_bests VALUES(1,?1,'旧版玩家',19720,37720,36,1,'solo',1)").bind("a".repeat(32)).run();
  const initial=await post("board","a");
  assert.equal(initial.legacyMe.time,19720);assert.equal(initial.board.length,0);
  await post("solo","a",{inputs:[],score:9000000},400);
  await post("solo","a",{version:1,inputs:[123]},426);
  await post("solo","a",{inputs:[[55,"throw",170,0]]},400);
  const saved=await post("solo","a",{inputs,raw:1,score:9000000});
  assert.deepEqual(saved.record,record);
  assert.equal(saved.improved,true);assert.equal(saved.me.place,1);
  const tied=await post("solo","b",{inputs});
  assert.equal(tied.me.place,2);
  assert.equal(tied.board[0].name,"玩家a");
  const slower=inputs.map(([tick,...args])=>[tick+50,...args]);
  slower[0][0]=inputs[0][0];
  const duplicate=await post("solo","a",{inputs:slower});
  assert.equal(duplicate.improved,false);
  assert.ok(duplicate.record.score<record.score);
  assert.equal(duplicate.me.score,record.score);
  const renamed=await post("rename","a",{name:"新的昵称"});
  assert.equal(renamed.me.name,"新的昵称");assert.equal(renamed.legacyMe.name,"新的昵称");
  const publicBoard=await get("api/race/leaderboard");
  assert.equal(publicBoard.board.length,2);assert.equal(publicBoard.legacy.length,1);
  assert.equal(publicBoard.legacy[0].time,19720);assert.equal(publicBoard.me,null);
  assert.ok(!JSON.stringify(publicBoard).includes("a".repeat(32)));
  const classic=await get("api/leaderboard");
  for(const key of ["totalBoard","streakBoard","spinBoard","singleBoard"])assert.deepEqual(classic[key],[]);
});

test("private rooms preserve action history and the server confirms both finishes",async t=>{
  const {post,db}=await fixture(t);
  const a=await post("create","a"),code=a.code;
  assert.match(code,/^[1-9][0-9]{5}$/);
  await post("join","a",{code},409);
  const b=await post("join","b",{code});
  assert.ok(b.start>b.serverTime);assert.notEqual(b.token,a.token);
  const seat={code,token:a.token},other={code,token:b.token};
  await post("join","c",{code},409);
  await post("sync","a",{...seat,inputs,finish:true},400);
  await db.prepare("UPDATE race_rooms SET start_at=?1 WHERE code=?2").bind(Date.now()-60000,code).run();
  await post("sync","a",{...seat,inputs:inputs.slice(0,3)});
  const update=await post("sync","b",other);
  assert.deepEqual(update.rival.inputs,inputs.slice(0,3));
  assert.equal(update.rival.token,undefined);assert.equal(update.rival.key,undefined);
  await post("sync","a",{...seat,inputs:inputs.slice(0,2)},409);
  const finish=await post("sync","a",{...seat,inputs,finish:true});
  assert.equal(finish.state,"finish");assert.deepEqual(finish.record,record);
  const second=await post("sync","b",{...other,inputs,finish:true});
  assert.equal(second.rival.state,"finish");assert.equal(second.me.place,2);
  assert.equal(second.me.kind,"online");assert.equal(second.me.score,record.score);
  assert.deepEqual(second.rival.inputs,inputs);
});

test("quick matching uses separate players, propagates leave and excludes expired rooms",async t=>{
  const {post,db}=await fixture(t);
  const a=await post("quick","a"),b=await post("quick","b");
  assert.equal(a.code,b.code);assert.equal(b.kind,"quick");
  await post("leave","b",{code:b.code,token:b.token});
  const live=await post("sync","a",{code:a.code,token:a.token});
  assert.equal(live.rival.state,"quit");
  await db.prepare("UPDATE race_rooms SET expires=0 WHERE code=?1").bind(a.code).run();
  await post("sync","a",{code:a.code,token:a.token},410);
});
