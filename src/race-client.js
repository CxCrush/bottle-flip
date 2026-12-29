function createRaceGame({ $, sfx, run, records, saveRecords, isHosted, blocked,
    toggleSheet, gameLink, escapeHtml, reducedMotion, active }) {
  const core=createRaceCore();
  const skillNames=['轻松','标准','高手'];
  const modal=$('raceModal'), dialog=$('raceDialog'), stage=$('raceStage');
  const hidden=(el,value)=>el.classList.toggle('hidden',value);
  const text=(el,s)=>{if(el.textContent!==s) el.textContent=s};
  const msLabel=ms=>(ms/1000).toFixed(2)+' 秒';
  const timeText=ms=>(ms/1000).toFixed(2);
  const number=new Intl.NumberFormat('en-US');
  const pts=n=>number.format(n)+' 分';
  const touch=matchMedia('(pointer: coarse)');
  const oldBoardLabel='原计时榜';
  const changes=Object.freeze({hit:'会撞路障',pit:'距离不够',short:'还没过障碍',gold:'金垫',safe:'安全落点'});
  let boardTab='score',legacy=[],legacyMe=null;
  const playerName=()=>records.playerName||'挑战者';
  const labels=['你','对手'];
  let current=null, initialLink=true, connected=false, fetching=false, board=[], me=null, seq=0;
  const saved=records.challenges;
  if (!/^[a-f0-9]{32}$/.test(saved.raceKey||'')) {
    saved.raceKey=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    saveRecords();
  }
  if (saved.courseVersion!==core.VERSION) {
    if(saved.courseVersion===1 && saved.raceBest)saved.legacyRaceBest=saved.raceBest;
    saved.courseVersion=core.VERSION;
    saved.raceBest=null;
    saved.racePending=null;
    saveRecords();
  }
  if (![0,1,2].includes(saved.raceSkill)) saved.raceSkill=0;

  const lanes=['raceLower','raceUpper'].map((id,i)=>{
    const lane=$(id);
    lane.innerHTML=`<canvas aria-label="${i?'对手':'你的'}跑酷赛道"></canvas>
      <div class="race-tags">
        <span class="race-person"><b></b><span></span></span>
        ${i?'<button id="raceSkill" title="切换电脑难度" aria-label="切换电脑难度"></button>':''}
        <span class="race-area"></span><span class="race-collect"><i>★</i><b>0</b></span>
      </div>
      <div class="race-progress"><strong>0 分</strong><div><i></i></div><b>0%</b></div>
      <div class="race-flash hidden"></div><div class="race-note hidden"></div>`;
    const find=sel=>lane.querySelector(sel);
    return {art:createRaceArt(find('canvas'),core,i===1,reducedMotion),
      who:find('.race-person b'),name:find('.race-person span'),area:find('.race-area'),
      points:find('.race-progress strong'),stars:find('.race-collect b'),pct:find('.race-progress b'),bar:find('.race-progress i'),
      flash:find('.race-flash'),note:find('.race-note'),until:0};
  });
  function laneLabels(p) {
    text(lanes[0].who,labels[0]);text(lanes[0].name,playerName());
    text(lanes[1].who,p.online?labels[1]:'电脑');
    text(lanes[1].name,p.online?p.rivalName||'等待加入':p.phase==='lobby'?'星轨号':skillNames[saved.raceSkill]+' · 星轨号');
    text($('raceSkill'),skillNames[saved.raceSkill]+' ⇄');
    hidden($('raceSkill'),p.phase!=='lobby');
  }
  function signal(i,kind,msg,duration=52) {
    const lane=lanes[i],r=i?current.them:current.you;
    if(kind==='star' && lane.until>r.tick && ['gate','bank','lock'].includes(lane.flash.dataset.kind))return;
    lane.flash.dataset.kind=kind;
    lane.until=r.tick+duration;
    text(lane.flash,msg);hidden(lane.flash,false);
  }
  function event(p,i,kind,value) {
    const r=i?p.them:p.you;
    lanes[i].art.effect(kind,r,value);
    if(kind==='star')signal(i,kind,'★ +100',39);
    if(kind==='brake')signal(i,'lock',value?'完美刹车！':'已刹车 · 收短落点',39);
    if(kind==='bank') {
      const pad=value.gold?(value.chain>1?`金垫 ${value.chain} 连`:'金垫命中'):value.turns+' 圈过障';
      signal(i,kind,`${pad}${value.lock?' · 完美':''}  +${value.points}`,78);
    }
    if(kind==='gate')signal(i,kind,`第 ${value+1} 关 · ${core.legs[value].name}`,104);
    if(kind==='fall')signal(i,kind,value?'掉进断崖':'撞到路障',66);
    if(i || p.fastForward || document.hidden)return;
    if(kind==='flip')sfx.playThrow(value===1?.47:.74);
    if(kind==='star'){sfx.playSpinTick(2+r.stars%4);sfx.haptic(9)}
    if(kind==='land')sfx.playImpact(.32,true);
    if(kind==='bank'&&value.gold){sfx.playSpinTick(5);sfx.haptic(15)}
    if(kind==='brake'&&value){sfx.playSpinTick(3);sfx.haptic(11)}
    if(kind==='gate')sfx.playStickFanfare(2);
    if(kind==='fall'){sfx.playFail();sfx.haptic([18,20,16])}
    if(kind==='finish')sfx.playStickFanfare(5);
  }
  function drawLane(p,i,now,part=0) {
    const r=i?p.them:p.you,lane=lanes[i];
    const link=p.queued||p.shot;
    const idle=p.phase==='lobby'||p.phase==='waiting';
    lane.art.draw(r,now,i?{idle,part}:{
      idle,part,plan:p.plan,brake:p.brake,cue:p.linkCue,link:link?.linked?link:null,
      press:p.drag&&!r.jump?Math.min(1,(r.tick-p.drag.start+part)/7):0
    });
    if(lane.score!==r.score){
      lane.score=r.score;
      text(lane.points,pts(r.score));
      text($(i?'bestFlipText':'scoreText'),number.format(r.score));
    }
    text(lane.area,`${r.leg+1}/3 · ${core.legs[r.leg].name}`);
    text(lane.stars,String(r.stars));
    const pct=r.x*100/core.FINISH;
    text(lane.pct,Math.floor(pct)+'%');
    lane.bar.style.transform='translateX('+(pct-100).toFixed(3)+'%)';
    hidden(lane.flash,lane.until<=r.tick || core.ended(r) || (!i&&!!p.plan));
    const done=core.ended(r);
    hidden(lane.note,!done);
    if(done){
      const title=r.finish?`${!i && p.crowned?'👑 No.1':labels[i]+'已冲线'} · ${pts(r.score)}`:
        r.quit?'对手已退出':'时间到 · 未完赛';
      lane.note.classList.toggle('race-gold',!i && p.crowned);
      if(lane.note.dataset.title!==title){
        lane.note.dataset.title=title;
        lane.note.textContent=title;
        if(r.finish){
          const sub=document.createElement('small');
          sub.textContent=`${msLabel(r.finish*10)} · 冲线 +${r.bonus} · ★ ${r.stars}`;
          lane.note.append(sub);
        }
      }
    }
  }
  function hud(p) {
    const r=p.you,done=core.ended(r),o=core.hazards[r.next];
    let tip='',action='',state='idle';
    p.brake=null;
    const wait=p.phase==='waiting';
    p.linkCue=!done&&!p.queued&&!p.shot?core.linkTarget(r):null;
    if(wait){
      tip='双方就绪后自动开始';action='等待对手';
    } else if(done){
      tip='对手正在冲线';action=p.online?'等待对手':'直接结算';
    } else if(r.fall){
      tip='看前方的发光带，上划起跳';action='重回赛道…';
    } else if(p.queued?.linked || (p.shot?.linked && !p.plan)) {
      const shot=p.queued||p.shot,short=shot.plan.status==='pit';
      tip=short?'接跳偏短 · 可再向右上划调整':shot.wide?'长断崖 · 起跳后仍可续飞':'到下一条光带自动起跳';
      action=p.queued?'接跳就绪 · 轻点取消':'松手接下一跳';
      state=short?'short':shot.wide?'wide':'link';
    } else if(p.plan){
      const v=p.plan;
      const deg=Math.round(Math.atan(v.vy/v.vx)*180/Math.PI);
      tip=`高 ${(v.height/100).toFixed(2)}m · 远 ${(v.distance/100).toFixed(2)}m · ${deg}°`;
      action=`${changes[v.status]} · ${v.turns} 圈${v.points?' +'+v.points:''}`;
      state=v.status;
    } else if(p.linkCue) {
      const wide=p.linkCue.wide;
      tip=wide?'下一跳是长断崖':'双箭头亮起 · 可提前接跳';
      action=wide?'右上划接跳':'上划接下一跳';
      state=wide?'wide':'link';
      if(r.jump&&!r.braked){
        p.brake=core.brakePreview(r);
        if(core.inGreen(r)&&p.brake?.points>0) {
          tip='轻点刹车 +'+core.reward.brake+' · 上划接跳';
          state='green';
        }
      }
    } else if(r.jump && r.braked) {
      tip=r.perfect?'完美刹车 · 过障再奖 300 分':'已收短飞行距离';
      action='双箭头亮起可接跳';
    } else if(r.jump) {
      p.brake=core.brakePreview(r);
      const green=core.inGreen(r)&&p.brake?.points>0;
      const risky=['hit','pit'].includes(p.brake?.status);
      tip=risky?'刹车会撞障碍或掉落':r.jump===1?'再上划续飞 · 点按刹车':'白点进绿区轻点刹车';
      action=green?(p.brake.status==='gold'?'金垫刹车':'现在刹车')+' +'+core.reward.brake:
        r.jump===1?'上划续飞 / 点按刹车':'点按刹车';
      state=green?'green':'air';
    } else if(!o){
      tip='已越过全部障碍';action='冲向终点！';
    } else {
      const ready=r.x>=o.start&&r.x<=o.end;
      tip=!touch.matches?'↑ 快跳 · 空格蓄力 · 左右调角':o.wide?'紫色长断崖 · 右上斜划或续飞':
        r.chain>1?`金垫 ${r.chain} 连 · 下次连中多奖 ${core.comboReward(r.chain+1)} 分`:
        r.next>0?'上划越长飞得越高 · 斜划调距离':'看到光带亮起，轻轻上划';
      action=ready?(o.wide?'右上斜划！':'现在上划！'):touch.matches?'上划起跳':'上拖起跳 / 按 ↑';
      if(ready)state=o.wide?'wide':'ready';
    }
    text($('raceLimit'),wait?'同图竞速':'剩余 '+Math.ceil((core.LIMIT-r.tick)/core.HZ)+' 秒');
    text($('raceTip'),tip);text($('raceAction'),action);
    if($('raceJump').dataset.state!==state)$('raceJump').dataset.state=state;
    text($('racePause'),wait?'取消':done?'返回':p.online?'退出':'暂停');
  }
  function fresh(phase,online=false) {
    const p={phase,online, you:core.runner(),them:core.runner(),inputs:[],remote:[],
      drag:null,plan:null,shot:null,queued:null,think:core.robot(saved.raceSkill), rivalName:'',start:0,last:performance.now(),paused:false,
      best:false,posted:false,ranked:false,settled:false,crowned:false,step:0,
      nextSync:0,waitingSince:0,sending:false,ack:0,rtt:450,error:'',fastForward:false};
    p.event=(key,value)=>event(p,0,key,value);
    p.remoteEvent=(key,value)=>event(p,1,key,value);
    current=p;
    for (const lane of lanes) {
      lane.art.reset();lane.until=0;lane.score=-1;hidden(lane.flash,true);hidden(lane.note,true);
    }
    laneLabels(p);
    $('scoreLabel').textContent='我方得分';
    $('flipLabel').textContent='对手得分';
    hidden($('raceLobby'),phase!=='lobby');hidden($('racePlaying'),phase==='lobby');
    hidden($('raceCount'),true);hidden($('raceNetwork'),true);hidden($('raceVersus'),false);
    run.started=phase!=='lobby';run.over=false;
    $('editNameTopBtn').disabled=run.started;$('qrBtn').disabled=run.started;
    hud(p);
    return p;
  }
  function show(title,body) {
    dialog.innerHTML=`<h2 id="raceHeading">${title}</h2>${body}`;
    hidden(modal,false);modal.scrollTop=0;
    $('raceDock').inert=true;
  }
  function hide() {
    hidden(modal,true);
    $('raceDock').inert=false;
  }
  const btn=(id,label,style='')=>`<button type="button" class="race-button ${style}" id="${id}">${label}</button>`;
  const back=label=>`<button class="race-back" id="raceBack">${label}</button>`;
  function network(textValue) {
    hidden($('raceNetwork'),!textValue);hidden($('raceVersus'),!!textValue||!$('raceCount').classList.contains('hidden'));
    text($('raceNetwork'),textValue);
  }

  async function request(action,fields={},timeout=7000) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeout);
    const auth=['sync','leave'].includes(action)?{}:{key:saved.raceKey,name:playerName()};
    const sent=performance.now();
    try {
      const res=await fetch('/api/race',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,version:core.VERSION,...auth,...fields}),signal:controller.signal,keepalive:action==='leave'});
      const data=await res.json();
      if(!res.ok||!data.ok)throw Object.assign(new Error(data.error||'服务暂时不可用'),{status:res.status});
      data.rtt=performance.now()-sent;
      return data;
    } finally {clearTimeout(timer)}
  }
  function rulesHtml() {
    const v=core.reward;
    return `<div class="race-help">
      <section><h3>上方是对手，下方是你</h3><p>瓶子会一直向前跑。<b>蓝绿光带亮起时上划</b>，松手就跳。划得越长飞得越高，↗ 抛远，↖ 收短。紫色双箭头是长断崖，试试右上斜划。</p></section>
      <section><h3>在空中接下一跳</h3><p>途中再上划可以续飞一次。<b>快落地时，看到瓶子旁的双箭头再上划</b>，瓶子就会跑到下一条光带自动起跳。轻点可取消。</p></section>
      <section><h3>点按刹车</h3><p>倒三角是刹车落点，红色代表危险。白点进绿区时轻点刹车，过障另奖 <b>${v.brake} 分</b>。刹车后仍可提前接跳。</p></section>
      <section><h3>收星、翻圈、连踩金垫</h3><p>每颗星 +${v.star}。安全落地后，每过一障 +${v.pass}，每翻一圈 +${v.turn}，落在金垫 +${v.pad}。连中每次多奖 ${v.chainStep}，最高 +${v.maxChain}。失误回到障碍前，星星保留。</p></section>
      <section><h3>90 秒闯三关</h3><p>冲线时每剩 1 秒 +${v.second} 分。完赛者优先，<b>积分高者胜，同分比用时</b>。仅完赛计榜，人机和联网共用一个榜。</p></section>
      ${touch.matches?'':'<section><h3>键盘</h3><p>按 ↑ 快跳，按住空格蓄力，左右键调角度。空中按 ↑ 续飞或接跳，空格刹车。已预备接跳时，空格可取消。</p></section>'}
    </div>`;
  }
  function renderBoard() {
    if(!active())return;
    const old=boardTab==='legacy',list=old?legacy:board,online=old?legacyMe:me;
    $('boardTitle').textContent='双人跑酷 · '+(old?oldBoardLabel:'积分榜');
    $('onlineStatusText').textContent=connected?(old?'旧版净用时 · 仅保留历史纪录':'按积分排名 · 同分用时短者优先'):
      fetching?'正在连接排行榜…':'本机纪录 · 连接后同步';
    $('openRankBtn').textContent='积分榜';
    if(current)laneLabels(current);
    const local=old?saved.legacyRaceBest:saved.raceBest;
    const better=local&&(!online||(old?local.time<online.time:core.compare(local,online)<0));
    const best=better?local:online;
    const title=better?'本机最佳':online?`我的最佳 · 第 ${online.place} 名`:'我的最佳';
    const display=row=>old?msLabel(row.time):pts(row.score);
    const rows=list.map(row=>`<div class="rank-row ${row.mine?'me':''} ${row.place===1?'first-place':''}">
       <div class="rank-left"><span class="rank-medal">${['👑','🥈','🥉'][row.place-1]||row.place+'.'}</span>
       <span class="rank-throw"><span class="rank-name">${escapeHtml(row.name)}${row.mine?' (你)':''}</span>
       <span class="rank-sub">${row.kind==='online'?'联网':'人机'} · ★ ${row.stars} · ${old?'失误 '+row.fails:msLabel(row.raw)}</span></span></div>
       <span class="rank-points">${display(row)}</span></div>`).join('');
    const empty=fetching?'读取成绩中…':!connected?'人机对战可以离线玩，联网请打开公网链接。':
      old?'没有旧版成绩':'还没有人冲线，来争第一个 No.1！';
    $('challengePanel').innerHTML=`<div id="raceTabs" role="group" aria-label="跑酷榜单">
        <button aria-pressed="${!old}" data-rank="score">积分榜</button>
        <button aria-pressed="${old}" data-rank="legacy">${oldBoardLabel}</button>
      </div>
      <div class="personal-best">${title}<b>${best?display(best):'—'}</b></div>
      <div class="race-rank-list">${rows||`<p>${empty}</p>`}</div>
      ${old?'<p>旧版每颗星抵扣 0.5 秒。原有纪录按当时的规则保留，新成绩请查看积分榜。</p>':rulesHtml()}`;
    $('raceTabs').onclick=e=>{
      const value=e.target.dataset.rank;
      if(value && value!==boardTab){boardTab=value;renderBoard()}
    };
  }
  function syncBoard(data,id) {
    if(id<seq)return;
    connected=true;board=data.board;me=data.me;
    legacy=data.legacy||[];legacyMe=data.legacyMe;
    if(me&&(!saved.raceBest||core.compare(me,saved.raceBest)<0)){
      saved.raceBest={score:me.score,raw:me.raw,stars:me.stars,fails:me.fails};saveRecords();
    }
    const p=current;
    if(p?.ranked && me) {
      p.rank=me.place;
      if(me.place!==1 || me.score!==p.you.score || me.raw!==p.you.finish*10)p.crowned=false;
      if(p.settled)renderRecord(p);
    }
    renderBoard();
  }
  async function refresh(renameOnly=false) {
    if(!isHosted || (fetching&&!renameOnly))return;
    const id=++seq;
    fetching=true;
    if(!connected)renderBoard();
    try {
      const pending=saved.racePending;
      const data=await request(pending?'solo':renameOnly?'rename':'board',pending?{inputs:pending}:{});
      if (pending && saved.racePending===pending){saved.racePending=null;saveRecords()}
      syncBoard(data,id);
    } catch {if(id===seq)connected=false}
    finally {fetching=false;if(id===seq)renderBoard()}
  }
  function rename(){
    if(saved.raceBest||me||saved.legacyRaceBest||legacyMe)refresh(true);
    if(current)laneLabels(current);
  }

  const seat=p=>({code:p.code,token:p.token});
  function leave(p) {
    if(p?.token && !p.left && !p.ackFinish) {
      p.left=true;request('leave',seat(p),3500).catch(()=>{});
    }
  }
  function close() {
    leave(current);
    current=null;
    hide();$('editNameTopBtn').disabled=false;$('qrBtn').disabled=false;
  }
  function lobby() {
    close();fresh('lobby');renderBoard();
  }
  function enter() {
    boardTab='score';
    lobby();
    const q = new URLSearchParams(location.search);
    if(initialLink && /^[1-9][0-9]{5}$/.test(q.get('room')||'')) {
      onlineMenu(q.get('room'));
    } else if(initialLink && q.get('board')==='race' && matchMedia('(max-width:900px)').matches) {
      toggleSheet(true);
    }
    initialLink=false;
    refresh();
  }
  function onlineMenu(code='',error='') {
    if(!isHosted) {
      show('联网对战',`<p>请从公网链接打开游戏，再创建房间或加入好友。</p>
        <div class="race-buttons">${btn('raceBack','返回')}</div>`);
      $('raceBack').onclick=hide;
      return;
    }
    show('联网对战',`<p>${code?'收到好友邀请，确认房间号后加入。':'与在线玩家匹配，或邀请一位好友。'}</p>
      <div class="race-buttons">
        ${btn('raceQuick','快速匹配','race-primary')}${btn('raceCreate','创建房间','race-secondary')}
      </div>
      <form class="race-buttons race-join" id="raceJoin">
        <input id="raceRoomCode" type="text" placeholder="输入 6 位房间号" inputmode="numeric" maxlength="6" autocomplete="off" aria-label="房间号" />
        <button class="race-button ${code?'race-primary':''}" type="submit" id="raceEnter">加入房间</button>
      </form>
      <div class="race-error" role="status" id="raceError"></div>${back('返回')}`);
    $('raceRoomCode').value=code;
    $('raceError').textContent=error;
    $('raceRoomCode').oninput=e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,6)};
    $('raceQuick').onclick=()=>connect('quick');
    $('raceCreate').onclick=()=>connect('create');
    $('raceJoin').onsubmit=e=>{
      e.preventDefault();
      const id=$('raceRoomCode').value;
      if(!/^[1-9][0-9]{5}$/.test(id)){$('raceError').textContent='请输入 6 位房间号';return}
      connect('join',id);
    };
    $('raceBack').onclick=hide;
  }
  function inviteLink(p) {
    const url=new URL(gameLink());
    url.searchParams.set('room',p.code);
    return url.href;
  }
  async function invite(p,share=false) {
    const url=inviteLink(p);
    if(share && navigator.share) {
      try {await navigator.share({title:'双人跑酷',text:'一起转瓶闯三关！房间号 '+p.code,url});return}
      catch(e){if(e.name==='AbortError')return}
    }
    try {
      await navigator.clipboard.writeText(url);
      if($('raceCopy'))$('raceCopy').textContent='已复制链接';
    } catch {window.prompt('复制邀请链接',url)}
  }
  function waiting(p) {
    const quick=p.kind==='quick';
    show(quick?'正在快速匹配':'等待好友加入',quick?
      `<div class="room-spinner"></div><p id="raceWaitText">正在寻找在线玩家…</p>
       <div class="race-buttons">${btn('raceVsBot','改为人机对战')}</div>${back('取消匹配')}`:
      `<p>把房间号或邀请链接发给好友</p><div class="room-code" id="raceCode">${p.code}</div>
       <p id="raceWaitText">双方在线后自动倒计时 · 房间有效期 10 分钟</p>
       <div class="race-buttons">${btn('raceCopy','复制邀请链接','race-primary')}${navigator.share?btn('raceShare','分享房间'):''}</div>${back('退出房间')}`);
    if($('raceCopy'))$('raceCopy').onclick=()=>invite(p);
    if($('raceShare'))$('raceShare').onclick=()=>invite(p,true);
    if($('raceVsBot'))$('raceVsBot').onclick=startSolo;
    $('raceBack').onclick=lobby;
  }
  async function connect(action,code) {
    sfx.init();close();
    const p=fresh('waiting',true);
    p.waitingSince=performance.now();p.sending=true;
    show('连接中',`<div class="room-spinner"></div>${back('取消')}`);
    $('raceBack').onclick=lobby;
    try {
      const row=await request(action,{code});
      p.token=row.token;p.code=row.code;p.kind=row.kind;
      if(p!==current){leave(p);return}
      if (!row.start)waiting(p);
      updateRoom(p,row);
    } catch(e) {
      if(p===current){lobby();onlineMenu(code||'',e.status?e.message:'未能连接房间，请检查网络后重试')}
    } finally {p.sending=false}
  }
  function updateRoom(p,row) {
    const now=performance.now();
    p.rtt=.68*p.rtt+.32*row.rtt;
    p.error='';
    p.nextSync=now+(row.start?440:850);
    const rival=row.rival;
    if(!row.start) {
      if(rival?.state==='quit'){lobby();onlineMenu('','对手已离开，请重新匹配');return}
      if(rival&&$('raceWaitText'))$('raceWaitText').textContent='等待对手返回游戏…';
      return;
    }
    if(p.phase==='waiting') {
      p.phase='count';
      p.rivalName=rival.name;
      laneLabels(p);hide();toggleSheet(false);hud(p);
      $('welcomeModal').classList.add('hidden');
      p.start=now+(row.start-row.serverTime)-Math.min(row.rtt/2,800);
      p.clockSample=row.rtt;
      p.delay=Math.min(1400,Math.max(530,p.rtt*1.35+310));
    } else if (p.phase==='count' && row.rtt<p.clockSample) {
      p.start=now+(row.start-row.serverTime)-Math.min(row.rtt/2,800);
      p.clockSample=row.rtt;
    }
    if (rival.inputs.length>p.remote.length) {
      const firstNew=rival.inputs[p.remote.length][0];
      p.remote=rival.inputs;
      if(firstNew < p.them.tick) {
        const oldTick=p.them.tick;
        p.them=core.replay(p.remote,oldTick);
        lanes[1].art.reset();
        lanes[1].until=0;hidden(lanes[1].flash,true);
      }
    }
    p.rivalState=rival.state;
    p.remoteSeen=now-(row.serverTime-rival.seen);
    if(rival.state==='quit')p.them.quit=true;
    if(rival.state==='timeout')p.them.tick=core.LIMIT;
    if(row.state==='finish')p.ackFinish=true;
    if(row.record)acceptRecord(p,row);
  }
  async function synchronize(p) {
    if(!p.token||p.sending||p.left)return;
    const len=p.inputs.length;
    const finish=!!p.you.finish && !p.ackFinish;
    p.sending=true;
    try {
      const inputs=len>p.ack||finish ? p.inputs.slice() : undefined;
      const row=await request('sync',{...seat(p),inputs,finish},4700);
      if(current!==p)return;
      p.ack=len;
      updateRoom(p,row);
      if(p.inputs.length>p.ack || (p.you.finish&&!p.ackFinish)) p.nextSync=0;
    } catch(e) {
      if(current!==p)return;
      p.nextSync=performance.now()+950;
      if([403,410,426].includes(e.status)) {
        p.left=true;
        p.them.quit=true;p.rivalState='quit';
        if(!p.start) {lobby();onlineMenu('',e.message);return}
        p.error='连接已断开 · 本局仅保存到本机';
      } else {
        p.error='连接中断，正在重连…';
      }
      if(p.phase==='waiting' && $('raceWaitText'))$('raceWaitText').textContent=p.error;
    } finally {p.sending=false}
  }

  function acceptRecord(p,data) {
    p.ranked=true;
    p.crowned=data.improved&&data.me?.place===1&&data.me.score===data.record.score&&data.me.raw===data.record.raw;
    p.rank=data.me?.place;
    syncBoard(data,++seq);
  }
  async function saveFinish(p) {
    if(p.posted || !p.you.finish)return;
    p.posted=true;
    const rec=core.result(p.you);
    p.best=!saved.raceBest || core.compare(rec,saved.raceBest)<0;
    if(p.best) {
      saved.raceBest=rec;
      if(!p.online)saved.racePending=p.inputs;
      saveRecords();renderBoard();
    }
    if(p.online){p.nextSync=0;return}
    if(!isHosted){p.crowned=p.best;return}
    try {
      const data=await request('solo',{inputs:p.inputs});
      if(saved.racePending===p.inputs){saved.racePending=null;saveRecords()}
      if(current===p)acceptRecord(p,data);
      else syncBoard(data,++seq);
    } catch {
      p.saveFailed=true;
      if(current===p && p.settled)renderRecord(p);
    }
  }
  function renderRecord(p) {
    const el=$('raceRecord');
    if(!el)return;
    if(!p.you.finish){el.textContent='跑完三关才会计入积分榜';return}
    if(p.crowned) {
      const ribbon=document.querySelector('#podium .crown-ribbon').cloneNode(true);
      const gradient=ribbon.querySelector('defs');if(gradient)gradient.remove();
      ribbon.querySelector('g').setAttribute('fill','#ffdd65');
      const title=document.createElement('div');title.className='race-gold';
      title.append(ribbon,(isHosted?'全网':'本地')+'跑酷积分榜第一名');
      el.replaceChildren(title);
      if(!p.celebrated){sfx.playStickFanfare(6);sfx.haptic([16,40,23]);p.celebrated=true}
    } else {
      const note=p.ranked?(p.rank?`个人最佳排全网第 ${p.rank} 名`:'成绩已计入积分榜'):!isHosted?'本机纪录':
        p.saveFailed||p.left?'目前仅保存在本机':'正在核对完赛成绩…';
      el.textContent=(p.best?'刷新个人纪录 · ':'')+note;
    }
  }
  function resultRow(r,name,own) {
    const score=core.result(r);
    const status=score?msLabel(score.raw):r.quit?'已退出':'未完赛 · '+Math.floor(r.x*100/core.FINISH)+'%';
    return `<div class="race-result-row${own?' is-me':''}">
        <div><b>${escapeHtml(name)}</b><small>${status} · ★ ${r.stars} · ${r.flips} 圈 · 失误 ${r.fails}</small>
        <small>金垫 ${r.pads} 次 · 最高 ${r.bestChain} 连 · 完美刹车 ${r.locks}</small></div>
        <strong>${pts(r.score)}${score?`<small>含冲线 +${r.bonus}</small>`:''}</strong></div>`;
  }
  function settle(p) {
    if(p.settled || current!==p)return;
    p.settled=true;p.phase='results';
    run.over=true;
    text($('raceTip'),'三关跑酷 · 本场结束');
    text($('raceAction'),p.you.finish?'已完赛':'未完赛');
    text($('racePause'),'结束');$('raceJump').dataset.state='idle';
    $('editNameTopBtn').disabled=false;$('qrBtn').disabled=false;
    hidden($('raceCount'),true);network('');
    const own=core.result(p.you),other=core.result(p.them);
    const diff=own&&other?core.compare(own,other):own?-1:other?1:0;
    // The first finisher can be overtaken while waiting for the other player.
    // Refresh their rank after both records have been submitted.
    if(p.online && p.ranked && other) {
      if(p.crowned && diff>0){p.crowned=false;p.rank=null}
      refresh();
    }
    const title=p.left?'房间连接已结束':!own&&!other?'本场未完赛':p.them.quit?'顺利完赛！':!diff?'并驾齐驱！':diff<0?'你赢了！':'惜败，再来一场';
    const lead=diff<0?'领先':'落后';
    const details=p.left?'本场仅记录本机成绩':p.them.quit?'对手已退出':
      own&&other?(own.score!==other.score?`你${lead} ${pts(Math.abs(own.score-other.score))}`:
        diff?`积分相同，你${lead} ${msLabel(Math.abs(own.raw-other.raw))}`:'积分和用时完全相同'):
        own||other?'只有完赛者计入积分榜':'90 秒内冲线，才能上榜';
    show(title,`<p>${details}</p>
      ${resultRow(p.you,'你 · '+playerName(),true)}
      ${resultRow(p.them,p.online?p.rivalName:'电脑 · '+skillNames[saved.raceSkill],false)}
      <div id="raceRecord" role="status"></div>
      <div class="race-buttons">${btn('raceRank','查看积分榜')}${btn('raceAgain',p.online?(p.kind==='quick'?'再次匹配':'再开一房'):'再来一场','race-primary')}</div>
      ${back('返回大厅')}`);
    renderRecord(p);
    $('raceBack').onclick=lobby;
    $('raceAgain').onclick=p.online?()=>{close();connect(p.kind==='quick'?'quick':'create')}:startSolo;
    $('raceRank').onclick=()=>{
      boardTab='score';renderBoard();
      if(matchMedia('(max-width:900px)').matches)toggleSheet(true);
      else {refresh();$('leaderPanel').scrollTop=0;$('leaderPanel').focus({preventScroll:true})}
    };
  }
  function startSolo() {
    sfx.init();close();
    const p=fresh('count');
    p.start=performance.now()+3000;
  }
  function resume() {
    const p=current;
    if(!p)return;
    p.paused=false;
    hide();
  }
  function pause() {
    const p=current;
    if(!p||p.phase==='lobby'||p.phase==='results')return;
    if(p.phase==='waiting'||core.ended(p.you)){lobby();return}
    cancelDrag(p);
    p.paused=!p.online;
    show(p.online?'退出对战？':'比赛暂停',`<p>${p.online?'联网计时仍在继续，退出后本场将不计成绩。':'两条赛道已暂停，可以从原位继续。'}</p>
      <div class="race-buttons">${btn('raceExit',p.online?'退出':'返回大厅')}${btn('raceResume','继续比赛','race-primary')}</div>`);
    $('raceExit').onclick=lobby;
    $('raceResume').onclick=resume;
  }
  function escape() {
    if(!active()||!current)return;
    if(!modal.classList.contains('hidden')){
      if($('raceResume'))resume();
      else if($('raceBack'))$('raceBack').click();
    } else pause();
  }
  // Only accepted commands are sent. Pointer coordinates stay on this device.
  function changed(p) {
    p.nextSync=0;
    if(p.online&&!p.sending)synchronize(p);
  }
  function brake(p) {
    const entry=[p.you.tick,'brake'];
    if(p.inputs.length>=core.MAX_INPUTS||!core.input(p.you,entry,p.event))return;
    p.inputs.push(entry);
    changed(p);
  }
  function fire(p,shot) {
    if(core.fire(p.you,shot.power,shot.aim,p.event,p.inputs)){
      if(shot.linked)lanes[0].art.effect('link',p.you);
      changed(p);
    }
  }
  // Fire a buffered jump on the precise simulation tick even on a slow frame.
  function advanceYou(p,tick) {
    const q=p.queued;
    if(q && tick>=q.at) {
      p.queued=null;
      core.advance(p.you,q.at,null,p.event);
      if(p.you.tick===q.at)fire(p,q);
    }
    core.advance(p.you,tick,null,p.event);
  }
  function canPlay(p) {
    return p && active() && p.phase==='go' && !p.paused && !blocked();
  }
  function finishBot() {
    const p=current;
    if(!canPlay(p) || p.online || !core.ended(p.you))return;
    p.fastForward=true;
    advanceBot(p,core.LIMIT);
    hud(p);drawLane(p,1,performance.now());
    settle(p);
  }
  function begin(p,id,x=0,y=0) {
    if(!canPlay(p) || p.drag || core.ended(p.you))return;
    const r=p.you;
    if(r.fall)return;
    if(p.inputs.length>=core.MAX_INPUTS-1){signal(0,'fall','本局操作次数已达上限');return}
    // Touching the screen only tracks a gesture. Never hold the runner or
    // send a packet until release. A new gesture replaces a queued jump.
    p.drag={id,x,y,air:!!r.jump,replace:!!p.queued,start:r.tick,last:r.tick,
      aim:0,power:null,moved:0,scale:Math.min(innerWidth,innerHeight)};
    p.queued=null;
    return true;
  }
  function cancelDrag(p) {
    if(p)p.drag=p.plan=p.shot=null;
  }
  function updatePlan(p,releasing=false) {
    const d=p.drag,r=p.you;
    if(!d)return;
    if(r.fall||core.ended(r)){cancelDrag(p);return}
    if(typeof d.id==='string') {
      const phase=(r.tick-d.start)%84;
      d.power=Math.round(43+57*Math.min(phase,84-phase)/42);
      d.aim=Math.min(100,Math.max(-100,d.aim+((d.right?1:0)-(d.left?1:0))*(r.tick-d.last)*3));
      d.last=r.tick;
    }
    // Keep the aiming overlay out of a quick flick. Resolve every release
    // immediately, even when down, move and up arrive on the same frame.
    if(!releasing && r.tick-d.start<14)return;
    p.shot=d.power===null?null:core.shot(r,d.power,d.aim,d.start,d.replace);
    p.plan=p.shot?.at===r.tick?p.shot.plan:null;
  }
  function release(p) {
    if(!canPlay(p)){cancelDrag(p);return}
    updatePlan(p,true);
    if(!p.drag)return;
    const {power,air,moved,replace}=p.drag,shot=p.shot;
    cancelDrag(p);
    if(shot) {
      if(shot.at>p.you.tick){
        p.queued=shot;
        if(shot.linked){sfx.playSpinTick(1);sfx.haptic(8)}
      } else fire(p,shot);
    } else if(power!==null && air) {
      signal(0,'hint','快落地时上划可接跳',38);
    } else if(!replace&&moved<16) {
      if(air && p.you.jump)brake(p);
      else if(!air)signal(0,'hint','轻轻上划就能跳',50);
    }
    hud(p);
  }
  function onPress(e) {
    if(e.target.closest('button')?.id==='raceSkill'||!e.isPrimary||e.button!==0)return;
    if(begin(current,e.pointerId,e.clientX,e.clientY)){
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }
  function onMove(e) {
    const p=current,d=p?.drag;
    if(!d || d.id!==e.pointerId)return;
    if(!canPlay(p)){cancelDrag(p);return}
    const dx=e.clientX-d.x,up=d.y-e.clientY;
    d.moved=Math.max(d.moved,Math.hypot(dx,up));
    const v=core.gesture(dx,up,d.scale);
    d.power=v?v[0]:null;d.aim=v?v[1]:0;
  }
  function onCancel(e) {
    if(current?.drag?.id===e.pointerId)cancelDrag(current);
  }
  function key(e,down) {
    const p=current;
    if(!canPlay(p))return;
    const code=e.code;
    if(code==='ArrowLeft'||code==='ArrowRight') {
      if(typeof p.drag?.id==='string'){
        e.preventDefault();p.drag[code==='ArrowLeft'?'left':'right']=down;
      }
      return;
    }
    if(!['Space','ArrowUp','KeyW'].includes(code))return;
    e.preventDefault();
    if(e.repeat)return;
    if(down) {
      if(p.drag)return;
      if(core.ended(p.you)){finishBot();return}
      if(p.queued && code==='Space')p.queued=null;
      else if(p.you.jump && code==='Space')brake(p);
      else if(code!=='Space'){
        if(begin(p,code))release(p);
      } else begin(p,code);
    } else if(p.drag?.id===code)release(p);
    hud(p);
  }
  function advanceBot(p,target) {
    while(p.them.tick<target && !core.ended(p.them)) {
      p.think(p.them,p.fastForward?null:p.remoteEvent);
      core.advance(p.them,p.them.tick+1,null,p.fastForward?null:p.remoteEvent);
    }
  }
  function frame(now) {
    const p=current;
    if(!p)return;
    const dt=Math.max(0,now-p.last);p.last=now;
    if(p.online && p.token && now>=p.nextSync && (!p.settled || (p.you.finish&&!p.ackFinish))) {
      synchronize(p);
    }
    if(p.phase==='results')return;
    if(p.phase==='lobby'||p.phase==='waiting') {
      if(p.phase==='waiting' && p.kind==='quick' && $('raceWaitText') && !p.error) {
        const seconds=Math.floor((now-p.waitingSince)/1000);
        text($('raceWaitText'),seconds<12?'正在寻找在线玩家 · '+seconds+' 秒':'还没有匹配到对手，已等待 '+seconds+' 秒');
      }
      if(now-(p.drawn||-1000)<(reducedMotion.matches?300:48))return;
      p.drawn=now;
      drawLane(p,0,now);drawLane(p,1,now);
      return;
    }
    const inactive=p.paused||blocked();
    if(inactive)cancelDrag(p);
    if(!p.online && inactive) {p.start+=dt;return}
    const elapsed=now-p.start, tick=Math.floor(elapsed/10);
    const count=$('raceCount');
    if(elapsed<0) {
      const n=Math.ceil(-elapsed/1000);
      if(p.step!==n){
        p.step=n;hidden(count,false);hidden($('raceVersus'),true);
        text(count,n>3?'READY':String(n));
        if(n<=3)sfx.playSpinTick(n);
      }
      drawLane(p,0,now);drawLane(p,1,now);
      return;
    }
    if(p.phase==='count'){
      p.phase='go';text(count,'GO!');sfx.playSpinTick(5);
    }
    if(elapsed>470){hidden(count,true);hidden($('raceVersus'),false)}
    advanceYou(p,tick);
    updatePlan(p);
    if(p.you.finish&&!p.posted)saveFinish(p);
    if(p.online) {
      const target=p.rivalState==='finish'?core.LIMIT:Math.max(0,Math.floor((elapsed-p.delay)/10));
      core.advance(p.them,target,p.remote,p.remoteEvent);
      const away=now-p.remoteSeen>10500&&!p.rivalState;
      network(p.error||(away?'等待对手重连…':p.rivalState==='quit'&&!p.you.finish?'对手退出 · 完赛仍可上榜':''));
    } else advanceBot(p,tick);
    const part=elapsed/10-tick;
    const rivalTime=p.online?(elapsed-p.delay)/10:tick+part;
    hud(p);drawLane(p,0,now,part);
    drawLane(p,1,now,Math.max(0,rivalTime-p.them.tick));
    const rivalDone=p.online ? (!!p.rivalState || p.left || tick>=core.LIMIT+500) : core.ended(p.them);
    if(core.ended(p.you)&&rivalDone)settle(p);
  }

  $('raceSkill').onclick=()=>{
    if(current?.phase!=='lobby')return;
    saved.raceSkill=(saved.raceSkill+1)%3;saveRecords();
    laneLabels(current);sfx.init();sfx.playSpinTick(1+saved.raceSkill);
  };
  $('raceSolo').onclick=startSolo;
  $('raceOnline').onclick=()=>onlineMenu();
  $('racePause').onclick=pause;
  $('raceRules').onclick=()=>{
    show('玩法与计分',rulesHtml()+btn('raceBack','知道了','race-primary'));
    $('raceBack').onclick=hide;
  };
  for(const surface of [stage,$('raceJump')]){
    // Open the results on click, after the tap has ended, so a small screen
    // cannot send the same tap through the new dialog to "Play again".
    surface.addEventListener('click',finishBot);
    surface.addEventListener('pointerdown',onPress);
    surface.addEventListener('lostpointercapture',onCancel);
    surface.addEventListener('contextmenu',e=>e.preventDefault());
  }
  window.addEventListener('pointermove',onMove);
  window.addEventListener('pointerup',e=>{
    if(current?.drag?.id!==e.pointerId)return;
    onMove(e);release(current);
  });
  window.addEventListener('pointercancel',onCancel);
  window.addEventListener('blur',()=>cancelDrag(current));
  window.addEventListener('orientationchange',()=>cancelDrag(current));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&current&&!current.online&&['count','go'].includes(current.phase)&&!core.ended(current.you)&&modal.classList.contains('hidden'))pause();
  });
  window.addEventListener('pagehide',()=>leave(current));
  return {enter,close,key,frame,escape,refresh,rename,renderBoard};
}
