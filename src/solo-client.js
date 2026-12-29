// Browser adapter for the two single-player modes. The clock advances only
// during active play. All scoring goes through the same code as Pages.
function createSoloGame({$,canvas,ctx,view,bottle,run,input,sfx,records,saveRecords,isHosted,
  reducedMotion,clearInput,blocked,lockGear,updateCharge,renderLeaderboard,escapeHtml,
  drawBottleAt,active,gear}) {
  const core=createSoloCore(),{levels,RUSH,ICE,SPRING,GATE,CAP,FEVER}=core;
  const art=createSoloArt({ctx,view,bottle,drawBottleAt,core,reducedMotion});
  let p=null;
  const board=createSoloBoard({core,$,records,saveRecords,isHosted,escapeHtml,active,changed,crown});
  const text=(id,v)=>{const el=$(id);if(el.textContent!==v)el.textContent=v};
  const hide=(id,yes=true)=>$(id).classList.toggle('hidden',yes);
  const {fmt,seconds}=board;
  const modeLabel=['低重力','看风向','可止滑','二段跳','穿光窗','移动台'];
  const remaining=()=>Math.max(0,p.state.deadline-p.tick);
  const mission=()=>levels[p.level];
  function changed() {
    if(!p||active()!==p.mode)return;
    renderLeaderboard();
    header();
    if(p.trail)track();
    if(p.finished)endFlag();
  }
  function crown(mode,session) {
    if(!p||p.mode!==mode||session!==run.session||active()!==mode)return;
    p.crowned=true;
    if(p.finished)endFlag();
    sfx.haptic([30,35,30]);
    sfx.playStickFanfare(6,true);
  }
  function enter(){
    const mode=active(),trail=mode==='trail';
    p={mode,trail,level:trail?run.level:RUSH,elapsed:0,tick:0,last:performance.now(),attempts:0,rows:[],
      state:core.survival(),s:null,row:null,r:null,preview:null,noticeAt:null,roll:0,finished:false,
      crowned:false,high:false,stopped:false,bounce:false,age:0,mask:0};
    $('heartsDisplay').className='hearts-row';
    for(const name of ['aria-label','role','title'])$('heartsDisplay').removeAttribute(name);
    $('stageWrap').dataset.solo=String(p.level);
    $('gameHud').classList.remove('in-air');
    $('playHint').className='play-hint';
    $('gameCanvas').setAttribute('aria-label',trail?'物理挑战，上划调整高度和方向，轻点空中刹车':'极限生存，上划出手，轻点刹车，立住加时');
    hide('stageTrack',!trail);hide('timeBar',trail);hide('pauseBtn');hide('streakBadge');
    hide('brakeHelpBtn',false);hide('soloNotice');hide('soloHelp');hide('pauseModal');
    text('newRunBtn',trail?'↻ 重试':'↻ 重开');
    $('brakeHelpBtn').setAttribute('aria-controls','soloHelp');
    text('scoreLabel',trail?'挑战总分':'本局得分');
    text('flipLabel',trail?'收集星星':'已生存');
    $('soloGoals').replaceChildren();
    $('soloEndFlag').className='';
    header();track();hud();
  }
  function close(){
    if(!p)return;
    clearInput();lockGear(false);
    for(const id of ['soloNotice','soloHelp','pauseModal'])hide(id);
    delete $('stageWrap').dataset.solo;
    $('stageWrap').classList.remove('solo-fever','solo-danger');
    $('gameCanvas').setAttribute('aria-label','向上滑动或按住空格再松开，空中轻点画面或再按空格可刹车一次');
    $('brakeHelpBtn').setAttribute('aria-controls','brakeHelp');
    $('playHint').className='play-hint';
    $('soloGoals').replaceChildren();
    $('soloAchieved').replaceChildren();
    $('soloEndFlag').replaceChildren();
    $('soloEndFlag').className='';
    $('roundModal').classList.remove('solo-crowned');
    p=null;
  }
  function header(){
    text('scoreText',fmt(p.trail?board.personal('trail').points:p.state.points));
    if(p.trail)text('bestFlipText',board.stars()+'/18');
  }
  function track(){
    if(!p.trail)return;
    const markup=levels.map((m,i)=>{
      const locked=i>board.unlocked(),mask=board.best(i)?.mask||0;
      const label=`第${i+1}关 ${m.name} ${locked?'未解锁':core.count(mask)+'星'}`;
      const icon=locked?'<svg viewBox="0 0 16 18" width="11" height="13" aria-hidden="true"><path d="M4 8V6a4 4 0 0 1 8 0v2M2 8h12v8H2Z" stroke="currentColor" fill="none" stroke-width="1.7"/></svg>':'0'+(i+1);
      return `<button data-level="${i}" aria-label="${label}" title="${label}" ${locked?'disabled':''}
        aria-pressed="${i===p.level}" class="${i===p.level?'active':''}">${icon}<small>${locked?'':board.starsText(mask)}</small></button>`;
    }).join('');
    if(markup!==p.track){$('stageTrack').innerHTML=markup;p.track=markup}
    p.mask=board.best(p.level)?.mask||0;
    $('soloGoals').innerHTML=goalMarkup(p.mask);
  }
  function goalMarkup(mask) {
    return mission().goals.map((g,i)=>`<span class="${mask&(1<<i)?'earned':''}"><b>${mask&(1<<i)?'★':'☆'}</b>${g}</span>`).join('');
  }
  function hud() {
    const {level,trail,tick,state,s,r,age}=p;
    const flying=!!s&&!p.finished&&p.noticeAt===null;
    const slide=flying&&level===ICE&&age>=s.land;
    const hot=flying&&!slide?core.rotation(s,age,p.row):null;
    const aiming=!!p.preview;
    const airborne=flying&&!slide;
    const delay=p.noticeAt!==null;
    $('gameHud').classList.toggle('in-air',flying||aiming);
    $('playHint').classList.toggle('ready-brake',!!(hot?.hot&&!hot.braked)||slide);
    let hint='';
    if(trail){
      const num=level+1;
      text('heartsDisplay','0'+num+'  '+mission().name);
      let tag=modeLabel[level];
      if(level===1){
        const w=s?s.wind:core.windAt(tick);
        tag=w<=-32?'← 逆风':w>=32?'顺风 →':'微风';
      } else if(level===0&&s&&r.event>=0&&age>=r.event)tag='★ 已摘星';
      else if(level===SPRING&&p.bounce)tag='二次起飞';
      else if(slide)tag='滑行 '+Math.floor(core.drift(s,age,p.row)/10)+' 格';
      text('liveRankPill',tag);
      hint=mission().hint;
    }else{
      const left=remaining(),fever=state.streak>=FEVER;
      text('bestFlipText',(Math.min(state.deadline,Math.floor(tick/10)*10)/100).toFixed(1)+'秒');
      text('heartsDisplay',(Math.ceil(left/10)/10).toFixed(1)+' s');
      const danger=left<=500&&run.started&&!p.finished;
      $('heartsDisplay').classList.toggle('urgent',danger);
      $('stageWrap').classList.toggle('solo-danger',danger);
      $('stageWrap').classList.toggle('solo-fever',fever);
      const bank=left/core.INITIAL;
      $('timeBar').firstElementChild.style.transform='scaleX('+Math.min(1,bank)+')';
      $('timeBar').lastElementChild.style.transform='scaleX('+core.clamp(bank-1,0,1)+')';
      text('liveRankPill',!run.started?'立住加时':fever?'狂热 ×2 · '+state.streak+'连':
        state.streak?'连立 '+state.streak+' / 3':'3 连立狂热');
      const stage=core.heat(tick);
      const tag=stage===0?'起步':stage<.35?'升温':stage<.72?'炽热':'极限';
      const tip=!run.started?'3 连立开启双倍得分':board.target(tick)||(fever?'狂热中 · 得分翻倍':state.streak?'再立 '+(FEVER-state.streak)+' 次开启狂热':stage>0?'平台正在移动':'倒立和金垫额外加时');
      text('soloGoals',tag+'  ·  '+tip);
      hint=run.started?(danger?'最后机会，立住就能加时！':'上划接着投 · 圈数越多加时越多'):'首投开始计时 · 上划出手，轻点刹车';
      hide('pauseBtn',!run.started||run.over);
    }
    if(aiming)hint=level===SPRING?'对准蓝色弹簧，松开出手':level===GATE?'调节高度，从窗口中间穿过':'左右微调落点 · 松开出手';
    if(airborne) {
      if(hot.braked)hint=hot.hot?(hot.hot==='cap'?'倒立锁定':'正立锁定')+' · 等待落地':'已刹车 · 等待落地';
      else if(hot.hot==='cap')hint='金区 · 轻点倒立';
      else if(level===CAP)hint='等白点进入底部金区，轻点倒立';
      else if(hot.hot==='upright')hint='绿区 · 轻点刹车';
      else hint=p.bounce?'二次起飞 · 还能刹车一次':'轻点刹车 · 绿区正立，金区倒立';
      if(!trail&&!remaining())hint='压哨一投 · 立住争取加时';
    }
    if(slide)hint='现在轻点止滑，停在金垫上！';
    if(delay)hint=run.over?'轻点查看结算':'再次上划可直接出手';
    text('playHint',p.finished?'':hint);
  }
  function help() {
    if(!p||blocked())return;
    advance(performance.now());if(p.finished)return;
    clearInput();
    text('soloHelpTitle',p.trail?mission().name:'极限生存');
    const lines=[
      ['出手','向上划得越长，飞得越高。向右斜划飞远，向左收短。也可按住空格蓄力，用左右键调整。'],
      ['空中刹车','白点进入绿区，轻点或按空格正立。进入金区可以倒立。每次起飞只能刹一次。'],
      ...(p.trail?[
        ['本关',mission().tip],['摘星',mission().goals.join(' · ')+'。完成第一项目标就能过关，其余星可以分次收集。']
      ]:[
        ['续时','开局 15 秒，每次立住都加时。圈数越多加时越多，倒立和金垫另有奖励。压哨出手也能得分。'],
        ['狂热','3 连立起得分翻倍，失误后重置。平台逐渐收窄、移动。后期或余时超过 20 秒，加时减少。']
      ]),
      ['得分','多转圈、靠近靶心得分更高。金垫 ×1.5，倒立 ×2。自然立住 ×1.5，落地前 0.2 秒锁转 ×1.25。']
    ];
    $('soloRules').innerHTML=lines.map(([k,v])=>`<p><b>${k}</b> ${v}</p>`).join('');
    hide('soloHelp',false);$('soloReturn').focus({preventScroll:true});
  }
  function pause(){
    if(!p||p.trail||!run.started||run.over||blocked())return;
    advance(performance.now());if(p.finished||run.over)return;
    clearInput();text('pauseInfo','剩余 '+seconds(remaining())+' · 本局 '+fmt(run.score)+' 分');
    hide('pauseModal',false);$('resumeRush').focus({preventScroll:true});
  }
  function resume(){
    if(!p)return;
    p.last=performance.now();hide('pauseModal');hide('soloHelp');
  }
  $('soloReturn').onclick=resume;
  document.addEventListener('visibilitychange',()=>{if(p)p.last=performance.now()});

  const size=()=>Math.min(canvas.clientWidth,canvas.clientHeight);
  const keyInput=()=>[core.clamp(Math.round(input.spaceCharge*100),7,100),core.clamp(Math.round(input.aim*.8),-100,100)];
  function aim(){
    const values=input.spaceCharging?keyInput():input.dragging?
      core.gesture(input.curX-input.startX,input.startY-input.curY,size()):null;
    if(!values)return null;
    const row=core.command(p.tick,...values,...gear());
    return {s:core.launch(p.level,row),row};
  }
  function flick(dx,up){launch(core.gesture(dx,up,size()))}
  function keyboard(){launch(keyInput())}
  function launch(values){
    if(!values||!p||blocked()||run.over||bottle.state!=='ready')return;
    const now=performance.now();
    advance(now);
    if(run.over)return;
    run.started=true;
    p.row=core.command(p.tick,...values,...gear());
    p.s=core.launch(p.level,p.row);
    p.r=core.evaluate(p.s,p.row);
    p.age=0;p.roll=0;p.bounce=false;p.stopped=false;p.preview=null;p.picked=false;
    p.attempts++;
    bottle.state='air';
    lockGear(true);
    sfx.playThrow(values[0]/100);
    hud();
  }
  function prepare(){
    if(!p||p.finished||blocked())return false;
    advance(performance.now());
    if(p.finished)return false;
    if(p.noticeAt!==null){
      if(run.over){finish();return false}
      ready();
    }
    if(!p.s)return true;
    // Input during flight always belongs to this flight, even on ice.
    const {s,age,row}=p;
    if(s.level===ICE&&age>=s.land) {
      if(row[7]<0){row[7]=age;sfx.haptic(13);p.r=core.evaluate(s,row);settle()}
      return false;
    }
    const second=s.bounce&&age>=s.duration;
    const index=second?6:5;
    if(row[index]===-1 && age>(second?s.duration:0)){
      row[index]=age;
      const locked=core.rotation(s,age,row).hot;
      sfx.playSpinTick(locked==='cap'?6:locked?4:1);
      p.r=core.evaluate(s,row);
      if(p.r.end<=age)settle();
      hud();
    }
    return false;
  }
  function ready(){
    p.s=p.row=p.r=p.noticeAt=p.preview=null;
    p.bounce=p.picked=p.stopped=false;p.age=0;
    bottle.state='ready';
    hide('soloNotice');lockGear(false);
    hud();
  }
  function settle(){
    if(p.noticeAt!==null)return;
    const {s,row,trail}=p;
    const r=trail?p.r:core.scoreRun(p.state,s,row);
    p.r=r;p.noticeAt=p.tick;
    bottle.state='celebrating';
    if(trail){
      run.over=r.safe;
      if(r.safe) {
        run.score=r.points;
        p.newStars=core.count(r.mask&~p.mask);
        p.high=board.saveTrial(p.level,row,r,run.session);
        track();
      }
    }else{
      p.rows.push(row);p.state=r.after;
      run.streak=r.after.streak;run.score=r.after.points;
      run.over=!remaining()||p.rows.length>=core.MAX_ROWS;
    }
    header();
    const el=$('soloNotice');
    if(r.safe) {
      sfx.playStickFanfare(Math.ceil(r.turns),r.cap);
      const tags=[r.natural?'自然立住':r.late?'极限刹车':'稳稳落地'];
      if(r.cap)tags.unshift('倒立');
      if(r.pad)tags.push('金垫');
      if(r.fever)tags.push('狂热 ×2');
      const title=trail?board.starsText(r.mask)+'  过关':(p.tick>=p.state.deadline-r.added?'压哨续时  ':'')+'+'+(r.added/100).toFixed(1)+' 秒';
      el.className=r.fever?'solo-fire':'solo-win';
      el.innerHTML=`<strong>${title}</strong><span>${r.turns} 圈 · +${fmt(trail?r.points:r.gain)} 分</span><small>${tags.join(' · ')}</small>`;
    } else {
      sfx.playFail();
      el.className='solo-miss';
      el.innerHTML=`<strong>${r.why}</strong><small>${trail?'第 '+p.attempts+' 投 · 再试一次':remaining()?'连立重置 · 继续挑战':'时间到'}</small>`;
    }
    p.delay=run.over?(trail?86:58):trail?85:r.safe?52:44;
    hud();
  }
  function endFlag() {
    const rank=board.place(p.mode);
    const info=rank?(p.high?'':'个人最佳 · ')+'全球第 '+rank+' 名':board.status(p.mode);
    $('roundModal').classList.toggle('solo-crowned',p.crowned);
    $('soloEndFlag').className=p.crowned?'won':p.high?'record':'';
    text('soloEndFlag',p.crowned?'♛  No.1  ·  '+(p.trail?'物理挑战':'极限生存')+'全球榜':(p.high?'个人新高 · ':'')+info);
  }
  function finish(){
    if(p.finished)return;
    p.finished=true;run.over=true;
    clearInput();lockGear(false);
    bottle.state='finished';
    hud();
    hide('soloNotice');hide('pauseBtn');hide('roundNick');hide('retryLevel',!p.trail);
    hide('roundModal',false);
    text('playHint','');text('modalRankBtn','查看全球榜');
    const stats=[];
    if(p.trail) {
      const last=p.level===levels.length-1;
      const total=board.stars();
      text('modalBadge',board.starsText(p.mask));
      text('modalTitle',total===18&&p.newStars?'满星通关！':last?'六关通关！':mission().name+' · 过关');
      const progress=p.newStars?'新获 '+p.newStars+' 颗星':'本关累计 '+core.count(p.mask)+' 颗星';
      const next=last?'已收集 '+total+' / 18 颗星':'下一关 · '+levels[p.level+1].name;
      text('modalRankMsg',progress+' · '+next);
      $('soloAchieved').innerHTML=goalMarkup(p.mask);
      stats.push(['本次得分',fmt(p.r.points)],['本关最佳',fmt(board.best(p.level).points)],['总星数',total+' / 18']);
      text('playAgainBtn',last?(total===18?'从第一关再来':'挑战未满星关卡'):'下一关 →');
      text('retryLevel','重玩本关');
    }else{
      const record=core.record(p.state);
      p.high=board.saveRun(p.rows,record,run.session);
      text('modalBadge',p.high?'🏆':'⏱');
      text('modalTitle',p.high?'生存新纪录！':'生存挑战结束');
      text('modalRankMsg',record?'共立住 '+record.clears+' 次 · 累计加时 '+seconds(record.value-core.INITIAL):'立住一次就能上榜。白点进绿区时轻点刹车。');
      stats.push(['存活时间',seconds(p.state.deadline)],['本局得分',fmt(p.state.points)],['最长连立',p.state.chain+' 次']);
      text('playAgainBtn','再来一局');
    }
    $('roundStats').innerHTML=stats.map(([k,v])=>`<div><div class="stat-k">${k}</div><div class="stat-v">${v}</div></div>`).join('');
    $('playAgainBtn').focus({preventScroll:true});
    endFlag();renderLeaderboard();
  }
  function nextLevel(){
    if(p.level<levels.length-1)return p.level+1;
    return Math.max(0,levels.findIndex((_,i)=>board.best(i)?.mask!==7));
  }
  function share(){
    return p?.state.sticks?'我在极限生存坚持了 '+seconds(p.state.deadline)+'，拿下 '+fmt(p.state.points)+' 分！':'挑战 15 秒开局，看看谁能撑得更久！';
  }
  function advance(now) {
    const delta=Math.max(0,now-p.last);
    p.last=Math.max(p.last,now);
    if(p.finished||blocked())return;
    updateCharge(Math.min(.04,delta/1000));
    if(p.trail||run.started)p.elapsed+=delta;
    p.tick=Math.floor(p.elapsed/10);
    const s=p.s;
    if(s&&p.noticeAt===null){
      p.age=p.tick-s.at;
      if(s.bounce&&!p.bounce&&p.age>=s.duration) {
        p.bounce=true;sfx.playThrow(.84);sfx.haptic(18);
      }
      if(p.level===0&&p.r.event>=0&&p.age>=p.r.event&&!p.picked) {
        p.picked=true;sfx.playSpinTick(6);
      }
      if(p.age>=s.land&&p.level===ICE&&!p.stopped&&p.r.end>s.land){
        p.stopped=true;sfx.playImpact(.35,true);
      }
      const turns=Math.floor(core.rotation(s,Math.min(p.age,s.land),p.row).angle);
      if(turns>p.roll){p.roll=turns;sfx.playSpinTick(turns)}
      if(p.age>=p.r.end){p.age=p.r.end;settle()}
    }
    if(!p.trail&&run.started&&!remaining()&&(!p.s||p.noticeAt!==null)) {
      run.over=true;
      if(!p.s){finish();return}
    }
    if(p.noticeAt!==null&&p.tick-p.noticeAt>=p.delay){
      if(run.over)finish();
      else ready();
    }
  }
  function frame(now){
    advance(now);
    if(!p.finished){
      p.preview=p.s?null:aim();
      hud();
    }
    art.draw(p,gear(),now);
  }
  return {board,enter,close,help,pause,resume,prepare,flick,keyboard,frame,nextLevel,share};
}
