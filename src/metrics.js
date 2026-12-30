// One anonymous snapshot per page, play mode and China date. The server
// only accepts a newer revision, so retries never count as extra rounds.
function createPlayMetrics(options){
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
  const store=(k,v)=>{try{if(v)localStorage.setItem(k,JSON.stringify(v));else localStorage.removeItem(k)}catch{}};
  const controller=createMetricsController(options,{
    random,read,store,now:()=>performance.now(),keys:()=>Object.keys(localStorage),
    send:row=>fetch('/api/activity',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(row),keepalive:true})
  });
  window.addEventListener('pagehide',()=>controller.flush(true));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)controller.flush(true)});
  window.addEventListener('online',controller.retry);
  return controller;
}

// The web page and native game supply their own storage and transport.
// Keep the same launch, slow-motion, progression and retention definitions.
function createMetricsController({isHosted,records,saveRecords,dayAt,stageCount=20},{read,store,keys:listKeys,random,now,send}){
  const profileKey='flip.metrics.v1',prefix='flip.batch.';
  const enabled=()=>records.usageDisabled!==true;
  let user=read(profileKey),session=random();
  let boosted=false,carry=0;
  if(!/^[a-f0-9]{32}$/.test(user?.id||''))user=null;
  let current=null,started=false,firstComplete=false,stage=-1,activeAt=0,since=0;
  const dirty=new Map(),sending=new Set(),pending=new Set(),slices=new Map();
  const local=()=>!isHosted||!enabled();
  function slice(mode){
    const day=dayAt(Date.now()),id=day+'.'+session+'.'+mode;
    if(!user?.id){user={id:random(),shots:0};store(profileKey,user)}
    if(!slices.has(id))slices.set(id,{id,player:user.id,day,mode,rev:0,starts:0,ends:0,shots:0,results:0,wins:0,
      firstWin:0,firstEnd:0,again:0,ms:0,boost:0,slow:0,brakes:0,early:0,late:0,miss:0,obstacle:0,shares:0,copies:0,
      slowWins:0,boostWins:0,beforeN:0,beforeWins:0,afterN:0,afterWins:0,levels:Array(mode==='classic'?2*stageCount:12).fill(0)});
    return slices.get(id);
  }
  function touch(row){
    row.rev++;
    dirty.set(row.id,row);
  }
  async function post(row,exiting=false){
    if(local()||!row)return;
    if(sending.has(row.id)&&!exiting){pending.add(row.id);return}
    const {id,rev}=row;
    sending.add(id);
    try{
      const res=await send(row);
      if(res.ok||res.status===400){
        if((dirty.get(id)?.rev||0)<=rev)dirty.delete(id);
        if((read(prefix+id)?.rev||0)<=rev)store(prefix+id,null);
      }
    }catch{}finally{
      sending.delete(id);
      if(pending.delete(id)&&dirty.has(id))post(dirty.get(id));
    }
  }
  function queueKeys(){
    try{return listKeys().filter(k=>k.startsWith(prefix)).sort()}catch{return []}
  }
  function flush(exiting=false){
    if(local())return;
    for(const row of dirty.values()){store(prefix+row.id,row);post(row,exiting)}
    since=0;
  }
  function retry(){
    if(local())return;
    const keys=queueKeys();
    keys.forEach((k,i)=>{
      const r=read(k);
      if(!r||i<keys.length-16||r.day<dayAt(Date.now())-7){store(k,null);return}
      if(!dirty.has(r.id))post(r);
    });
    flush();
  }
  function setEnabled(value){
    records.usageDisabled=!value;saveRecords();
    if(!value){
      dirty.clear();slices.clear();pending.clear();current=null;user=null;session=random();started=firstComplete=false;
      store(profileKey,null);queueKeys().forEach(k=>store(k,null));
    }
  }
  function enter(){
    if(started)flush();
    current=null;started=false;stage=-1;
  }
  function launch(mode,training,extra,index=-1){
    if(local())return;
    current=slice(training?'practice':mode);
    const firstLaunch=!started;
    if(firstLaunch){
      current.starts++;
      if(!training&&firstComplete&&!user.again){current.again=1;user.again=true}
    }
    current.shots++;boosted=!!extra;if(boosted)current.boost++;
    if(training&&!user.practiced){
      user.practiced=true;
      const last=user.history||[];
      current.beforeN=last.length;
      current.beforeWins=last.reduce((n,v)=>n+v,0);
      user.after=0;
      delete user.history;
    }
    stage=mode==='classic'&&!training&&Number.isInteger(index)&&index>=0&&index<stageCount?index:-1;
    if(stage>=0)current.levels[stage*2]++;
    started=true;
    activeAt=now();
    user.shots++;
    store(profileKey,user);touch(current);
    if(firstLaunch)flush();
  }
  function tick(ms){
    if(local()||!current||!started||now()-activeAt>20000)return;
    if(current.day!==dayAt(Date.now()))return;
    const dt=Math.floor(Math.min(200,Math.max(0,ms))+carry);
    carry+=Math.min(200,Math.max(0,ms))-dt;
    if(!dt)return;
    current.ms+=dt;since+=dt;touch(current);
    if(since>15000)flush();
  }
  function land(r){
    if(local()||!current)return;
    current.results++;
    if(!r.practice){
      if(!user.practiced){
        user.history=[...(user.history||[]).slice(-4),Number(r.success)];
      }else if(user.after<5){
        user.after++;
        current.afterN++;
        if(r.success)current.afterWins++;
      }
      store(profileKey,user);
    }
    if(r.success){
      current.wins++;
      if(boosted)current.boostWins++;
      if(r.slow)current.slowWins++;
      if(user.shots<=5)current.firstWin=1;
      if(stage>=0&&r.cleared&&!r.practice)current.levels[stage*2+1]++;
    }else{
      if(r.error==='early'||r.error==='late')current[r.error]++;
      else if(r.error==='distance'||r.error==='obstacle')current.obstacle++;
      else if(!r.braked)current.miss++;
    }
    if(r.braked)current.brakes++;
    if(r.slow)current.slow++;
    touch(current);
    if(current.results<=5||current.results%4===0)flush();
  }
  function finish(){
    if(local()||!started||!current||current.mode==='practice')return;
    current.ends++;started=false;
    if(!user.completed){current.firstEnd=1;firstComplete=true;user.completed=true;store(profileKey,user)}
    touch(current);flush();
  }
  function share(method,mode){
    if(local())return;
    const row=slice(mode);
    if(method==='share')row.shares++;else row.copies++;
    touch(row);flush();
  }
  retry();
  return {enter,launch,land,tick,finish,share,flush,retry,setEnabled,enabled};
}
if(typeof module!=='undefined')module.exports=createMetricsController;
