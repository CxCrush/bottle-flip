// Browser adapter for the challenge modes. The clock advances only
// during active play. All scoring goes through the same code as Pages.
function createSoloGame({$,canvas,ctx,view,bottle,run,input,sfx,records,saveRecords,isHosted,
  reducedMotion,clearInput,blocked,lockGear,updateCharge,renderLeaderboard,escapeHtml,
  drawBottleAt,active,gear,core,coach,metrics,resetDay}) {
  const {levels,RUSH,ICE,SPRING,GATE,CAP,FEVER}=core;
  const art=createSoloArt({ctx,view,bottle,drawBottleAt,core,reducedMotion,sky:document.createElement('canvas')});
  let p=null;
  const board=createSoloBoard({core,$,records,saveRecords,isHosted,escapeHtml,active,changed,crown});
  const text=(id,v)=>{const el=$(id);if(el.textContent!==v)el.textContent=v};
  const hide=(id,yes=true)=>$(id).classList.toggle('hidden',yes);
  const {fmt,seconds}=board;
  const modeLabel=['低重力','看风向','可止滑','二段跳','穿光窗','移动台'];
  const remaining=()=>Math.max(0,p.state.deadline-p.tick);
  const mission=()=>levels[p.level];
  const today=()=>core.dayAt(Date.now());
  const donated=new URLSearchParams(location.search);
  function fresh(){
    if(!p?.daily||p.spec.day===today())return true;
    if(!p.s&&!blocked()){
      resetDay();
      text('playHint','今天的挑战已更新，三次机会已重置');
    }
    return false;
  }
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
    const mode=active(),trail=mode==='trail',daily=mode==='daily';
    const spec=daily?core.daily(today()):null;
    const target=Number(donated.get('target'));
    const goal=daily && spec.day===Number(donated.get('day')) && Number.isSafeInteger(target)&&target>0&&target<=4_800_000?target:0;
    const newDate=daily&&board.newDay(spec.day);
    p={mode,trail,daily,spec,goal,level:daily?spec.level:trail?run.level:RUSH,elapsed:(spec?.phase||0)*10,tick:spec?.phase||0,last:performance.now(),attempts:0,rows:[],
      state:core.survival(),s:null,row:null,r:null,preview:null,noticeAt:null,roll:0,finished:false,
      crowned:false,high:false,stopped:false,bounce:false,age:0,mask:0};
    $('heartsDisplay').className='hearts-row';
    for(const name of ['aria-label','role','title'])$('heartsDisplay').removeAttribute(name);
    $('stageWrap').dataset.solo=String(p.level);
    $('gameHud').classList.remove('in-air');
    $('playHint').className='play-hint';
    $('gameCanvas').setAttribute('aria-label',daily?'每日一瓶，三投比最高分，上划出手，轻点刹车':trail?'物理挑战，上划调整高度和方向，轻点空中刹车':'极限生存，上划出手，轻点刹车，立住加时');
    hide('stageTrack',!trail);hide('dailyGoal',!daily);hide('timeBar',trail||daily||run.practice);hide('pauseBtn');hide('streakBadge');
    hide('brakeHelpBtn',false);hide('soloNotice');hide('soloHelp');hide('pauseModal');
    text('newRunBtn',trail?'↻ 重试':'↻ 重开');
    $('brakeHelpBtn').setAttribute('aria-controls','soloHelp');
    text('scoreLabel',run.practice?'练习得分':daily?'本轮最高':trail?'挑战总分':'本局得分');
    text('flipLabel',daily?'今日最佳':trail?'收集星星':'已生存');
    $('soloGoals').replaceChildren();
    $('soloEndFlag').className='';
    header();track();hud();
    if(newDate)board.refresh();
  }
  function close(){
    if(!p)return;
    clearInput();lockGear(false);
    for(const id of ['soloNotice','soloHelp','pauseModal','dailyGoal'])hide(id);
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
    text('scoreText',fmt(run.practice||p.daily?run.score:p.trail?board.personal('trail').points:p.state.points));
    if(p.daily)text('bestFlipText',fmt(board.personal('daily')?.value||0));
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
    const {level,trail,daily,tick,state,s,r,age}=p;
    const flying=!!s&&!p.finished&&p.noticeAt===null;
    const slide=flying&&level===ICE&&age>=s.land;
    const hot=flying&&!slide?core.rotation(s,age,p.row):null;
    const aiming=!!p.preview;
    const airborne=flying&&!slide;
    const delay=p.noticeAt!==null;
    $('gameHud').classList.toggle('in-air',flying||aiming);
    $('playHint').classList.toggle('ready-brake',!!(hot?.hot&&!hot.braked)||slide);
    let hint='';
    if(trail||daily){
      const num=level+1;
      text('heartsDisplay',(daily?'':'0'+num+'  ')+mission().name);
      if(daily) {
        const shot=run.practice?'练习中':'第 '+Math.min(p.rows.length+1-(delay?1:0),3)+' / 3 投';
        const g=p.goal?(run.score>p.goal?'已超越 ':'好友目标 ')+fmt(p.goal):'三投取最高';
        text('soloGoals',shot+'  ·  '+g);
        const d=new Date(p.spec.day*86400000);
        const stamp=(d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
        text('dailyGoal',stamp+'  ·  同瓶同场  ·  '+p.spec.fill+'% 水量');
        hide('dailyGoal',run.practice||flying||aiming||delay||p.finished);
      }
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
      const danger=!run.practice&&left<=500&&run.started&&!p.finished;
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
      hide('pauseBtn',!run.started||run.over||run.practice);
      if(run.practice){
        text('heartsDisplay','练习中');text('liveRankPill','不限时');
        text('soloGoals','上划试投 · 点「同投」重练上一投');
        text('bestFlipText','∞');hint='无倒计时 · 上划试投';
      }
    }
    if(run.practice){
      if(daily||trail)text('liveRankPill','自由练习');
      text('soloGoals',coach.trainingGuide());
    }
    if(aiming){
      const {s:v,row}=p.preview;
      const dx=v.last-v.deck.x;
      const tip=level===SPRING&&!v.bounce?(v.x<core.spring.x?'再向右一些':'向左收一点'):
        Math.abs(dx)>v.deck.half-3?(dx<0?'再向右一些':'向左收一点'):
        level===GATE?'注意光窗':Math.abs(dx)<v.deck.pad?'对准金垫':'松开出手';
      hint=coach.aimHint(row[1],row[2],tip);
    }
    if(airborne) {
      if(!hot.braked)coach.live(hot.angle,hot.hot,level===CAP);
      if(hot.braked)hint=hot.hot?(hot.hot==='cap'?'倒立锁定':'正立锁定')+' · 等待落地':'已刹车 · 等待落地';
      else if(hot.hot==='cap')hint='金区 · 轻点倒立';
      else if(level===CAP)hint='等白点进入底部金区，轻点倒立';
      else if(hot.hot==='upright')hint='绿区 · 轻点刹车';
      else hint=p.bounce?'二次起飞 · 还能刹车一次':'轻点刹车 · 绿区正立，金区倒立';
      if(level===RUSH&&!run.practice&&!remaining())hint='压哨一投 · 立住争取加时';
    }
    if(slide)hint='现在轻点止滑，停在金垫上！';
    if(delay)hint=run.over?'轻点查看结算':'再次上划可直接出手';
    if(!aiming&&!slide&&!p.finished)hint=coach.prompt()||hint;
    text('playHint',p.finished?'':hint);
  }
  function help() {
    if(!p||blocked())return;
    advance(performance.now());if(p.finished)return;
    clearInput();
    text('soloHelpTitle',p.daily?'每日一瓶 · '+mission().name:p.trail?mission().name:'极限生存');
    const lines=[
      ['出手','向上划得越长，飞得越高。向右斜划飞远，向左收短。也可按住空格蓄力，用左右键调整。'],
      ['空中刹车','白点进入绿区，轻点或按空格正立。进入金区可以倒立。每次起飞只能刹一次。'],
      ['慢镜奖励',coach.slowRule()],
      ['练习','可以重放同一投、无限用慢镜。练习不计榜。加旋可多转 4 到 16 圈，刹车后停止加旋。'],
      ...(p.daily?[
        ['今日规则','每轮三投取单投最高分，同分比三投总分。每天北京时间零点更新场地和全球榜。分享可邀请朋友挑战你的分数。'],
        ['场地',mission().tip]
      ]:p.trail?[
        ['本关',mission().tip],['摘星',mission().goals.join(' · ')+'。完成第一项目标就能过关，其余星可以分次收集。']
      ]:[
        ['续时','开局 15 秒，每次立住都加时。圈数越多加时越多，倒立和金垫另有奖励。压哨出手也能得分。'],
        ['狂热','3 连立起得分翻倍，失误后重置。平台逐渐收窄、移动。后期或余时超过 20 秒，加时减少。']
      ]),
      ['得分','多转圈、靠近靶心得分更高。金垫 ×1.5，倒立 ×2。自然立住 ×1.5，落地前 0.2 秒锁转 ×1.25。']
    ];
    $('soloRules').innerHTML=lines.map(([k,v])=>`<p><b>${k}</b> ${v}</p>`).join('');
    hide('soloHelp',false);$('soloRules').scrollTop=0;$('soloReturn').focus({preventScroll:true});
  }
  function pause(){
    if(!p||p.level!==RUSH||run.practice||!run.started||run.over||blocked())return;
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
    const row=core.command(p.tick,...values,...gear(),coach.extra());
    return {s:core.launch(p.level,row),row};
  }
  function flick(dx,up){launch(core.gesture(dx,up,size()))}
  function keyboard(){launch(keyInput())}
  function repeat(shot){
    if(!p||blocked()||!run.practice||p.finished||!fresh())return;
    if(p.noticeAt!==null)ready();
    if(p.s)return;
    sfx.init();
    launch([shot.power,shot.aim],shot.at);
  }
  function launch(values,repeatedAt){
    if(!values||!p||blocked()||run.over||bottle.state!=='ready')return;
    const now=performance.now();
    advance(now);
    if(run.over||!fresh())return;
    if(repeatedAt!==undefined&&run.practice){p.tick=repeatedAt;p.elapsed=repeatedAt*10}
    run.started=true;
    p.row=core.command(p.tick,...values,...gear(),coach.extra());
    coach.start({power:values[0],aim:values[1],extra:coach.extra(),at:p.tick,aimCap:p.level===CAP});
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
    if(!p.s)return fresh();
    // Input during flight always belongs to this flight, even on ice.
    const {s,age,row}=p;
    if(s.level===ICE&&age>=s.land) {
      if(row[7]<0){row[7]=age;sfx.haptic(13);p.r=core.evaluate(s,row);settle()}
      return false;
    }
    const second=s.bounce&&age>=s.duration;
    const index=second?6:5;
    if(row[index]===-1 && age>(second?s.duration:0)){
      const raw=core.rotation(s,age,row).angle;
      row[index]=age;
      const locked=core.rotation(s,age,row).hot;
      coach.brake(raw,locked);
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
    if(p.daily){p.tick=p.spec.phase;p.elapsed=p.tick*10}
    hide('soloNotice');lockGear(false);
    hud();
  }
  function settle(){
    if(p.noticeAt!==null)return;
    const {s,row,trail,daily}=p;
    const r=trail||daily||run.practice?p.r:core.scoreRun(p.state,s,row);
    p.r=r;p.noticeAt=p.tick;
    bottle.state='celebrating';
    run.streak=r.safe?run.streak+1:0;
    const points=r.gain??r.points;
    const {error,hint}=core.advice(s,r,row);
    if(run.practice)run.score=points;
    else if(daily){
      p.rows.push(row);
      run.score=Math.max(run.score,points);
      run.over=p.rows.length>=3;
    }else if(trail){
      run.over=r.safe;
      if(r.safe) {
        run.score=r.points;
        p.newStars=core.count(r.mask&~p.mask);
        p.high=board.saveTrial(p.level,row,r,run.session);
        track();
      }
    }else{
      p.rows.push(row);p.state=r.after;
      run.score=r.after.points;
      run.over=!remaining()||p.rows.length>=core.MAX_ROWS;
    }
    coach.result({success:r.safe,turns:r.turns,cap:r.cap,points,streak:run.streak,error,hint,
      final:!trail&&run.over});
    header();
    const el=$('soloNotice');
    if(r.safe) {
      sfx.playStickFanfare(Math.ceil(r.turns),r.cap);
      const tags=[r.natural?'自然立住':r.late?'极限刹车':'稳稳落地'];
      if(r.cap)tags.unshift('倒立');
      if(r.pad)tags.push('金垫');
      if(r.fever)tags.push('狂热 ×2');
      const title=run.practice?'练习成功':daily?'本轮最高 '+fmt(run.score):trail?board.starsText(r.mask)+'  过关':(p.tick>=p.state.deadline-r.added?'压哨续时  ':'')+'+'+(r.added/100).toFixed(1)+' 秒';
      if(coach.gain())tags.splice(0,tags.length,coach.gain());
      el.className=r.fever?'solo-fire':'solo-win';
      el.innerHTML=`<strong>${title}</strong><span>${r.turns} 圈 · +${fmt(points)} 分</span><small>${tags.join(' · ')}</small>`;
    } else {
      sfx.playFail();
      el.className='solo-miss';
      el.innerHTML=`<strong>${r.why}</strong><small>${coach.feedback()}</small>`;
    }
    p.delay=run.over?(trail?95:80):p.level===RUSH&&!run.practice?r.safe?52:44:r.safe?84:96;
    hud();
  }
  function endFlag() {
    const rank=board.place(p.mode);
    const info=rank?(p.high?'':'个人最佳 · ')+'全球第 '+rank+' 名':board.status(p.mode);
    $('roundModal').classList.toggle('solo-crowned',p.crowned);
    $('soloEndFlag').className=p.crowned?'won':p.high?'record':'';
    text('soloEndFlag',p.crowned?'♛  No.1  ·  '+(p.trail?'物理挑战':p.daily?'每日一瓶':'极限生存')+'全球榜':(p.high?'个人新高 · ':'')+info);
  }
  function finish(){
    if(p.finished)return;
    p.finished=true;run.over=true;coach.finish();metrics.finish();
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
    }else if(p.daily){
      const day=p.spec.day;
      const record=core.dailyRecord(day,p.rows);
      const valid=day===today();
      p.high=valid&&board.saveDaily(day,p.rows,record,run.session);
      text('modalBadge',p.high?'🏆':'☀');
      text('modalTitle',!valid?'新一天已开始':record?(p.high?'今日新高！':'三投完成'):'再试一轮');
      const outcome=p.goal?run.score>p.goal?'超越好友 '+fmt(run.score-p.goal)+' 分':run.score===p.goal?'追平好友目标':'距好友目标还差 '+fmt(p.goal-run.score)+' 分':'分享成绩，邀请朋友同场比一比';
      text('modalRankMsg',!valid?'这轮已跨过北京时间零点，重开挑战今日新场地。':record?outcome:'有一投立住就能上榜。用「练习」反复试同一投。');
      stats.push(['单投最高',fmt(run.score)],['三投总分',fmt(record?.points||0)],['立住',(record?.clears||0)+' / 3']);
      text('playAgainBtn','再来三投');
    }else{
      const record=core.record(p.state);
      p.high=board.saveRun(p.rows,record,run.session);
      text('modalBadge',p.high?'🏆':'⏱');
      text('modalTitle',p.high?'生存新纪录！':'生存挑战结束');
      text('modalRankMsg',record?'共立住 '+record.clears+' 次 · 累计加时 '+seconds(record.value-core.INITIAL):'立住一次就能上榜。白点进绿区时轻点刹车。');
      stats.push(['存活时间',seconds(p.state.deadline)],['本局得分',fmt(p.state.points)],['最长连立',p.state.chain+' 次']);
      text('playAgainBtn','再来一局');
    }
    if(coach.gain())$('modalRankMsg').textContent+=' · '+coach.gain();
    $('roundStats').innerHTML=stats.map(([k,v])=>`<div><div class="stat-k">${k}</div><div class="stat-v">${v}</div></div>`).join('');
    $('playAgainBtn').focus({preventScroll:true});
    endFlag();renderLeaderboard();
  }
  function nextLevel(){
    if(p.level<levels.length-1)return p.level+1;
    return Math.max(0,levels.findIndex((_,i)=>board.best(i)?.mask!==7));
  }
  function share(){
    if(p?.daily){
      const best=board.personal('daily')?.value;
      return best?'我一投拿了 '+fmt(best)+' 分，三次机会，你能超过我吗？':'今天同瓶同场，三投取最高，来试一试！';
    }
    return p?.state.sticks?'我在极限生存坚持了 '+seconds(p.state.deadline)+'，拿下 '+fmt(p.state.points)+' 分！':'挑战 15 秒开局，看看谁能撑得更久！';
  }
  function advance(now) {
    const delta=Math.max(0,now-p.last);
    p.last=Math.max(p.last,now);
    if(p.finished||blocked())return;
    updateCharge(Math.min(.04,delta/1000));
    if(!p.s&&p.daily&&!fresh())return;
    const flying=p.s&&p.noticeAt===null;
    const dt=flying?coach.speed(delta,(p.s.land-p.age)*10,p.age<p.s.land):delta;
    if(p.trail||p.daily&&p.s||!p.daily&&run.started)p.elapsed+=dt;
    p.tick=Math.floor(p.elapsed/10);
    const s=p.s;
    if(s&&p.noticeAt===null){
      p.age=p.tick-s.at;
      if(s.bounce&&!p.bounce&&p.age>=s.duration) {
        p.bounce=true;coach.bounce();sfx.playThrow(.84);sfx.haptic(18);
      }
      if(p.level===0&&p.r.event>=0&&p.age>=p.r.event&&!p.picked) {
        p.picked=true;sfx.playSpinTick(6);
      }
      if(p.age>=s.land&&p.level===ICE&&!p.stopped&&p.r.end>s.land){
        p.stopped=true;coach.contact();sfx.playImpact(.35,true);
      }
      const turns=Math.floor(core.rotation(s,Math.min(p.age,s.land),p.row).angle);
      if(turns>p.roll){p.roll=turns;sfx.playSpinTick(turns)}
      if(p.age>=p.r.end){p.age=p.r.end;settle()}
    }
    if(p.level===RUSH&&!run.practice&&run.started&&!remaining()&&(!p.s||p.noticeAt!==null)) {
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
  return {board,enter,close,help,pause,resume,prepare,flick,keyboard,frame,nextLevel,share,repeat};
}
