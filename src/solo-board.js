// Saved challenges from the first release stay intact under records.challenges.
// Only verified shots count towards the new worldwide boards.
function createSoloBoard({core,$,records,saveRecords,isHosted,escapeHtml,active,changed,crown}) {
  const modes=['trail','rush','daily'];
  const legacy=records.challenges||{};
  if(!records.soloV1||typeof records.soloV1!=='object'||Array.isArray(records.soloV1))records.soloV1={};
  const data=records.soloV1;
  if(!/^[a-f0-9]{32}$/.test(data.key)) {
    data.key=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    saveRecords();
  }
  let stages=core.campaign(data.trail)?.stages||[];
  let survival=core.replay(data.rush);
  const state=()=>({online:false,loading:false,board:[],me:null,queue:Promise.resolve(),error:''});
  const cache={trail:state(),rush:state(),daily:state()};
  const today=()=>core.dayAt(Date.now());
  let dailyBest=core.dailyRecord(data.day,data.daily);
  function newDay(day){
    if(data.day===day)return false;
    dailyBest=null;cache.daily=state();
    data.day=day;delete data.daily;data.dailyPending=false;
    saveRecords();return true;
  }
  newDay(today());
  function saveDaily(day,rows,record,session){
    if(!record||day!==today()||day!==data.day||(dailyBest&&core.compare(record,dailyBest)>=0))return false;
    data.daily=rows.slice();
    data.dailyPending=true;
    dailyBest=record;
    saveRecords();sync('daily',session);return true;
  }
  const fmt=n=>n.toLocaleString('en-US');
  const seconds=t=>(t/100).toFixed(1)+' 秒';
  const label=(m,n)=>m==='trail'?n+' ★':m==='daily'?fmt(n)+' 分':seconds(n);
  const personal=m=>m==='trail'?core.tally(stages):m==='daily'?(data.day===today()?dailyBest:null):survival;
  const best=i=>stages[i];
  const unlocked=()=>Math.min(stages.length,core.levels.length-1);
  const stars=()=>personal('trail').value;
  const pending=m=>!!data[m+'Pending'];
  const notify=m=>{if(active()===m)changed()};

  function saveTrial(level,row,result,session) {
    if(level>unlocked())return false;
    const stage=core.improveStage(best(level),row,result);
    if(!stage)return false;
    stages[level]=stage;
    data.trail=stages.map(s=>s.proofs);
    data.trailPending=true;
    saveRecords();
    sync('trail',session);
    return true;
  }
  function saveRun(rows,record,session) {
    if(!record||(survival&&core.compare(record,survival)>=0))return false;
    data.rush=rows.slice();
    data.rushPending=true;
    survival=record;
    saveRecords();
    sync('rush',session);
    return true;
  }

  // Merge optional stars from another tab without losing this device's
  // best individual throws. The server recalculates all totals on save.
  function mergeStages(reply) {
    const merged=core.campaign(reply.stages,stages);
    if(!merged)return;
    if(core.compare(merged.record,personal('trail'))<0) {
      stages=merged.stages;
      data.trail=stages.map(s=>s.proofs);
      saveRecords();
    }
    if(core.compare(merged.record,reply.me)<0){
      data.trailPending=true;
      saveRecords();
    }
  }
  async function send(mode,action,inputs) {
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),8500);
    try {
      const res=await fetch('/api/solo',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({version:core.VERSION,mode,action,inputs,day:mode==='daily'?data.day:undefined,key:data.key,name:records.playerName}),
        signal:ctrl.signal});
      if(res.status===426)throw new Error('请刷新游戏后再试');
      if(!res.ok)throw new Error('暂时无法同步');
      const response=await res.json();
      if(!response.ok||response.mode!==mode||!Array.isArray(response.board))throw new Error('榜单不可用');
      return response;
    }finally{clearTimeout(timer)}
  }
  function sync(mode,session=null,rename=false) {
    if(!isHosted||!modes.includes(mode))return;
    if(mode==='daily')newDay(today());
    const c=cache[mode];
    const snapshot=data[mode],live=session!==null;
    // Serialize a refresh, a rapid retry and a rename. A response from a
    // previous run can update the board, but never celebrate in a new run.
    const request=async()=>{
      if(c!==cache[mode]||live&&data[mode]!==snapshot)return;
      c.loading=true;
      notify(mode);
      try {
        const saving=!rename&&(live||pending(mode))&&!!data[mode];
        const action=rename?'rename':saving?'save':'board';
        const submitted=data[mode];
        const reply=await send(mode,action,saving?submitted:undefined);
        if(cache[mode]!==c)return;
        if(mode==='daily'){
          if(reply.day!==data.day)throw new Error('每日挑战日期不一致');
          if(reply.me&&(!dailyBest||core.compare(reply.me,dailyBest)<0))dailyBest=reply.me;
        }
        c.online=true;c.error='';c.board=reply.board;c.me=reply.me;
        if(saving&&submitted===data[mode]){data[mode+'Pending']=false;saveRecords()}
        if(mode==='trail'&&reply.me&&submitted===data.trail){
          mergeStages(reply);
          if(pending('trail')&&!saving)sync('trail');
        }
        if(mode==='rush'&&reply.me&&(!survival||core.compare(reply.me,survival)<0)){
          survival=reply.me;
        }
        if(saving&&live&&reply.improved&&reply.me?.place===1)crown(mode,session);
      }catch(error) {
        c.online=false;c.error=error.message==='请刷新游戏后再试'?error.message:'网络不可用';
      }finally{c.loading=false;notify(mode)}
    };
    c.queue=c.queue.then(request,request);
    return c.queue;
  }
  function refresh(){return sync(active())}
  function rename(){
    for(const m of modes)if(data[m]||cache[m].me)sync(m,null,true);
  }
  window.addEventListener('online',()=>{
    for(const m of modes)if(pending(m)||active()===m)sync(m);
  });
  // The active mode refreshes on entry. Also resume pending uploads when
  // the next visit starts in another mode.
  for(const m of modes)if(m!==active()&&pending(m))sync(m);
  function status(m) {
    const c=cache[m];
    if(!isHosted)return '本地试玩 · 成绩保存在此设备';
    if(c.loading)return pending(m)?'正在上传个人最佳…':'正在更新全球排名…';
    if(pending(m))return '成绩已保存 · 联网后补交';
    if(c.error)return c.error+' · 保留本机成绩';
    return c.online?'全球前 30 名 · 每人保留最佳':'正在连接全球榜…';
  }
  function place(m) {
    const c=cache[m];
    return c.me&&c.online&&!pending(m)?c.me.place:null;
  }
  function target(tick) {
    if(tick<500)return '';
    const {board,online}=cache.rush;
    const t=Math.floor(tick/10)*10;
    let best=survival?.value>t?survival.value:Infinity,goal='个人纪录';
    if(online)for(const row of board) {
      if(!row.mine&&row.value>t&&row.value<best){best=row.value;goal='第 '+row.place+' 名'}
    }
    if(best-t<=1200)return '距'+goal+'还有 '+seconds(best-t);
    return '';
  }
  function render(mode,level) {
    const c=cache[mode],trail=mode==='trail',daily=mode==='daily',mine=personal(mode),rank=place(mode);
    $('openRankBtn').textContent=rank?'🏆 #'+rank:'🏆 全球榜';
    $('boardTitle').textContent=trail?'物理挑战 · 全球榜':daily?'每日一瓶 · 今日全球榜':'极限生存 · 全球榜';
    $('onlineStatusText').textContent=status(mode);
    const summary=mine?.value?`<div class="solo-personal">
      <span>${rank?'全球第 '+rank+' 名':'我的最佳'}<small>${trail?mine.clears+' / 6 关':mine.clears+' 次立住'} · ${fmt(mine.points)} 分</small></span>
      <b>${label(mode,mine.value)}</b></div>`:'';
    const rows=c.board.map(r=>`<div class="rank-row ${r.mine?'me':''} ${r.place===1?'first-place':''}">
      <div class="rank-left"><span class="rank-medal">${['👑','🥈','🥉'][r.place-1]||r.place}</span>
        <span class="rank-throw"><span class="rank-name">${escapeHtml(r.name)}${r.mine?' (你)':''}</span>
          <span class="rank-sub">${fmt(r.points)} 分 · ${trail?r.clears+' 关':daily?r.clears+' / 3 立住':r.chain+' 连立'}</span></span>
      </div><strong class="rank-points">${label(mode,r.value)}</strong></div>`).join('');
    const history=daily?0:trail?(Array.isArray(legacy.stars)?legacy.stars.reduce((s,x)=>s+(Number(x)||0),0):0):legacy.rushBest;
    const details=trail?core.levels.map((m,i)=>`<div class="record-line"><span>${i+1} · ${m.name}</span>
      <span>${best(i)?fmt(stages[i].points)+' 分　':' '}<b class="stars">${i>unlocked()?'未解锁':starsText(best(i)?.mask||0)}</b></span></div>`).join(''):'';
    const note=daily?'同场三投看单投最高，同分比三投总分。北京时间每日零点换场，刷新榜单。':trail?'星数多者领先，同星比六关单关最高分之和。每关三颗星可以分次取得，只有过关才保留。':
      '存活时间长者领先，同时间比得分。每局至少立住一次，倒计时结束后上榜。';
    const empty=c.online?'本榜还没有成绩，来拿首个 No.1 吧！':c.loading?'正在读取排名…':'联网后可以查看全球榜。';
    $('challengePanel').innerHTML=`<section class="solo-ranks">${summary}
      <p>${note}</p>${rows||'<div class="solo-empty">'+empty+'</div>'}</section>
      <section><h3>${daily?'好友挑战':trail?core.levels[level].name:'生存技巧'}</h3>
      <p>${daily?'分享今日成绩，朋友打开链接就能用相同的瓶型、水量和场地挑战你的分数。链接中的目标只在当天有效。':trail?core.levels[level].tip:'第三次连立起进入狂热，得分翻倍。金垫和倒立都能多赚时间，热度越高，加时越少。'}</p></section>
      ${trail?'<section><h3>我的关卡</h3>'+details+'</section>':''}
      ${history?'<p class="solo-history">本机历史 · '+(trail?'星轨闯关 '+fmt(history)+' ★':'45 秒冲刺 '+fmt(history)+' 分')+'</p>':''}`;
  }
  function starsText(mask){return [1,2,4].map(i=>mask&i?'★':'☆').join('')}
  return {refresh,rename,saveTrial,saveRun,saveDaily,newDay,render,unlocked,personal,best,stars,starsText,place,status,target,seconds,fmt};
}
