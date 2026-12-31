// Use the existing Pages contract. Local saves use the original mini-game
// field names so an upgrade in the same WeChat project keeps every record.
const boards=[
  {key:'total',label:'总分',field:'classic',row:'score',rank:'scoreRank'},
  {key:'single',label:'单投',field:'classicSingle',row:'score',rank:'singleRank'},
  {key:'spin',label:'圈数',field:'classicTurn',row:'flips',unit:' 圈'},
  {key:'streak',label:'连立',field:'classicStreak',row:'streak',rank:'streakRank',unit:' 连'},
  {key:'cleared',label:'通关',field:'bestCleared',row:'cleared',rank:'clearedRank',unit:' 关'}
];
const beats=(a,b,first,second)=>!!a&&a[first]>0&&(!b||a[first]>b[first]||
  (a[first]===b[first]&&a[second]>b[second]));
const safeName=s=>Array.from(String(s||'').replace(/[\u0000-\u001f\u007f<>]/g,'').trim()).slice(0,12).join('')||'挑战者';
const newId=()=>'wx_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12);
const newName=()=>['追风','晴空','青柠','星海','飞跃','月光'][Math.floor(Math.random()*6)]+
  ['小瓶','玩家','冰茶','汽水','选手'][Math.floor(Math.random()*5)]+Math.floor(10+Math.random()*90);
function createRanks({data,run,course,bottle,save,request,origin='',notify=()=>{},canSync=()=>true}){
  const state={online:false,busy:false,error:'',payload:null};
  const available=!!(origin&&request);
  const enabled=()=>available&&canSync()&&data.boardOrigin===origin&&!!data.playerId;
  let revision=0,active=null,queued=null;
  data.playerName=safeName(data.playerName||newName());
  data.bestRuns=data.bestRuns||{};
  // Old local saves held the maximum points and turns separately. Never
  // invent a single throw by pairing unrelated records.
  function bests(){
    const snapshot={};
    for(const b of boards)snapshot[b.key]=data[b.field]||0;
    return snapshot;
  }
  function history(b){
    const rows=data.bestRuns[b.key]||[],best=data[b.field]||0;
    return best&&rows[0]?.value!==best?[{value:best,note:'历史最佳'},...rows]:rows;
  }
  function record(shot,card){
    if(!course.s.ranked||!shot.stuck)return [];
    const previous=bests(),{points,turns,cap,clutch}=shot;
    const candidate={total:run.score,single:points,spin:turns,streak:run.maxStreak,cleared:course.s.cleared};
    const improved=[],keys=[];
    const note=turns+'圈'+(cap?'倒立':'正立')+(clutch?'·绝杀':'');
    for(const b of boards){
      const key=b.key,value=candidate[key];
      if(value<=previous[key])continue;
      const rows=history(b);
      const detail=key==='single'?note:key==='spin'?course.money(points)+' 分':
        key==='cleared'?course.money(run.score)+' 分':run.maxStreak+' 连 · '+run.maxFlipsInRun+' 圈';
      data.bestRuns[key]=[{value,note:detail},...rows].slice(0,10);
      data[b.field]=value;
      improved.push({key,label:b.label,value,previous:previous[key]});
      keys.push(key);
    }
    const actual={score:points,flips:turns,note};
    if(beats(actual,data.bestThrow,'score','flips')){
      data.bestThrow=actual;
      if(points>=previous.single&&!keys.includes('single'))keys.push('single');
    }
    if(beats(actual,data.bestSpin,'flips','score')){
      data.bestSpin=actual;
      if(turns>=previous.spin&&!keys.includes('spin'))keys.push('spin');
    }
    if(keys.includes('total')){
      data.bestRunFlips=Math.max(run.maxFlipsInRun,data.bestRunFlips||0);
      const leader=state.payload?.streakBoard?.[0];
      if(leader&&leader.playerId!==data.playerId&&leader.streak===data.classicStreak&&run.score>=leader.score&&!keys.includes('streak'))keys.push('streak');
    }
    if(keys.includes('cleared'))data.progressPending=data.checkpoint;
    if(keys.length){
      data.rankPending=true;
      if(enabled())submit({session:run.session,keys,cleared:candidate.cleared,card});
    }
    return improved;
  }
  function snapshot(){
    return {playerId:data.playerId,nickname:data.playerName,score:data.classic,runFlips:data.bestRunFlips||0,
      streak:data.classicStreak,singleFlips:data.bestSpin?.flips||0,singleScore:data.bestSpin?.score||0,
      singleNote:data.bestSpin?.note||'',bestThrow:data.bestThrow||null,
      progress:data.progressPending||data.checkpoint||null,legacyJourney:data.legacyJourney};
  }
  function rows(key){return state.payload?.[key+'Board']||[]}
  // Keep an older local record separate from the value actually ranked.
  // In particular, an upgraded save can lack the other half of a throw.
  function confirmed(b){
    if(!state.online)return 0;
    const me=state.payload.me;
    const n={total:me?.bestScore,single:me?.bestThrow?.score,spin:me?.bestSingleFlips,
      streak:me?.bestStreak,cleared:me?.bestCleared}[b.key];
    return n||rows(b.key).find(r=>r.playerId===data.playerId)?.[b.row]||0;
  }
  function rank(b){
    if(!state.online)return null;
    const pos=rows(b.key).findIndex(r=>r.playerId===data.playerId);
    return state.payload.me?.[b.rank]||(pos<0?null:rows(b.key)[pos].rank||pos+1);
  }
  function merge(payload){
    state.payload=payload;state.online=true;state.error='';
    const me=payload.me;
    if(!me)return;
    const prior=course.progress();
    const spin={flips:me.bestSingleFlips,score:me.bestSingleScore,note:me.bestSingleNote};
    if(beats(spin,data.bestSpin,'flips','score'))data.bestSpin=spin;
    if(beats(me.bestThrow,data.bestThrow,'score','flips'))data.bestThrow=me.bestThrow;
    data.classic=Math.max(data.classic,me.bestScore||0);
    data.classicSingle=Math.max(data.classicSingle,data.bestThrow?.score||0);
    data.classicTurn=Math.max(data.classicTurn,data.bestSpin?.flips||0);
    data.classicStreak=Math.max(data.classicStreak,me.bestStreak||0);
    const n=me.bestCleared;
    if(Number.isInteger(n)&&n>0&&n<=course.stages.length){
      data.bestCleared=data.journeyCleared=Math.max(prior,n);
      if(n>=data.bestCleared)data.progressPending=null;
      if(n>=data.legacyJourney?.cleared)delete data.legacyJourney;
    }
    if(course.progress()>prior)notify('progress');
  }
  // Only award a crown for a live throw confirmed by the server. A GET,
  // renaming, reconnecting or a reply for a different run cannot win one.
  function podium(ticket,body){
    if(!ticket||ticket.session!==run.session||run.over||!course.s.ranked)return;
    const first=ticket.keys.filter(key=>{
      const top=rows(key)[0],me=state.payload.me;
      if(!top)return false;
      if(key==='cleared')return top.cleared===ticket.cleared&&
        me?.clearedRank===1&&me.bestCleared===data.bestCleared&&top.cleared===me.bestCleared;
      if(top.playerId!==body.playerId)return false;
      if(key==='total')return top.score===body.score;
      if(key==='single')return top.score===body.bestThrow?.score&&top.flips===body.bestThrow.flips;
      if(key==='spin')return top.flips===body.singleFlips&&top.singleScore===body.singleScore;
      return top.streak===body.streak&&top.score===body.score;
    });
    for(const key of first)if(!run.crowns.includes(key))run.crowns.push(key);
    if(!first.length)return;
    if(bottle.state==='celebrating')bottle.resetTimer=Math.max(bottle.resetTimer,2.1);
    notify('first',first,ticket.card);
  }
  function link(on){
    revision++;queued=null;
    const prior=active;active=null;
    if(prior?.task?.abort)try{prior.task.abort()}catch{}
    Object.assign(state,{online:false,busy:false,payload:null,error:''});
    if(!available||!on){delete data.boardOrigin;save(data);return}
    data.boardOrigin=origin;
    if(!data.playerId)data.playerId=newId();
    if(data.classic>0)data.rankPending=true;
    save(data);refresh();
  }
  function refresh(){
    if(!enabled()||active)return;
    send(null,null);
  }
  function rename(name){
    const clean=safeName(name);
    if(clean===data.playerName)return;
    data.playerName=clean;
    if(data.classic>0)data.namePending=true;
    save(data);
    if(enabled()&&data.namePending)submit(null);
  }
  function submit(ticket){
    if(!enabled())return;
    if(active){
      if(ticket&&queued?.ticket?.session===ticket.session){
        ticket.keys=[...new Set([...queued.ticket.keys,...ticket.keys])];
      }
      if(ticket||!queued)queued={ticket};
      return;
    }
    const body=snapshot();
    body.onlyRename=!!data.namePending&&!data.rankPending;
    const me=state.payload?.me;
    body.throwOnly=!!me&&me.bestScore>=body.score&&
      (me.bestSingleFlips>body.singleFlips||(me.bestSingleFlips===body.singleFlips&&me.bestSingleScore>=body.singleScore));
    send(body,ticket);
  }
  function send(body,ticket){
    const entry={revision};
    active=entry;state.busy=true;state.error='';
    const finish=response=>{
      if(active!==entry||entry.revision!==revision)return;
      state.busy=false;active=null;
      const next=queued;queued=null;
      const payload=response?.data;
      if(response?.statusCode!==200||!payload?.ok||boards.some(b=>!Array.isArray(payload[b.key+'Board']))){
        state.online=false;state.error='暂时连不上，成绩已保存在本机';
        return;
      }
      merge(payload);
      const me=payload.me;
      if(me&&me.bestScore>=data.classic&&me.bestStreak>=data.classicStreak&&
         !beats(data.bestThrow,me.bestThrow,'score','flips')&&
         !beats(data.bestSpin,{flips:me.bestSingleFlips,score:me.bestSingleScore},'flips','score')){
        data.rankPending=false;
      }
      if(body&&body.nickname===data.playerName)data.namePending=false;
      save(data);
      if(body)podium(ticket,body);
      if(next)submit(next.ticket);
      else if(!body&&(data.rankPending||data.namePending||data.progressPending||data.legacyJourney))submit(null);
    };
    const path='/api/leaderboard'+(body?'':'?playerId='+encodeURIComponent(data.playerId));
    try{
      entry.task=request({url:origin+path,method:body?'POST':'GET',timeout:8000,
        header:{'Content-Type':'application/json'},...(body?{data:body}:{}),success:finish,fail:()=>finish(null)});
    }catch{finish(null)}
  }
  return {state,enabled,available,boards,rows,rank,confirmed,record,history,bests,link,refresh,rename};
}
module.exports={createRanks,boards,newName};
