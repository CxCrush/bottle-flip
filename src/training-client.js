// One timing display and practice journal for every ruleset. Replaying a
// shot restores the launch parameters, never the player's brake inputs.
function createCoach({$,run,bottle,course,records,saveRecords,mode,gear,blocked,clearInput,
  practice,repeat,sfx,metrics,core}){
  const rules=createTrainingCore(),clock=rules.createClock(records,saveRecords), c=clock.state;
  const data=records.trainingV1||={};
  const learning=rules.createLearningLog(records);
  const stats=data.all||=rules.createStats();
  data.stats||={};data.last||={};data.drills||={};
  const show=(el,on)=>el.classList.toggle('hidden',!on);
  const set=(el,t)=>{if(el.textContent!==t)el.textContent=t};
  const key=()=>mode();
  const validLast=()=>{
    const shot=data.last[key()];
    return shot&&course.canBoost(shot.extra)&&shot.power>=7&&shot.power<=100&&Math.abs(shot.aim)<=100&&
      shot.gear?.[0]>=0&&shot.gear[0]<=3&&shot.gear[1]>=10&&shot.gear[1]<=80?shot:null;
  };
  const slow=$('slowBtn'),spin=$('spinBtn'),study=$('practiceBtn'),again=$('repeatBtn');
  $('slowRule').textContent=rules.slowRule();
  const rail=$('coachRail'),panel=$('studyPanel'),pointer=$('rhythmDot'),readout=$('rhythmNote');
  const state={extra:0,flight:false,hit:null,phase:0,caption:'',gain:'',lastMode:'',result:null};
  const canBrake=()=>bottle.state==='air'&&state.flight&&!state.hit&&!state.landed;
  const waiting=()=>bottle.state==='ready'||bottle.state==='celebrating';
  const canSlow=locked=>!locked&&!run.over&&clock.canUse(canBrake(),waiting());
  const earlyGuide=()=>stats.sticks<2||stats.shots<4;
  const showScale=()=>!run.practice&&!!course.stage()?.opening&&(!stats.sticks||!stats.locked);
  const lesson=()=>run.practice||course.s.expired?'':rules.lesson(stats,{stage:course.s.index,streak:run.streak,
    aimCap:course.aimCap(),extra:state.extra,unlocked:course.unlocked()});
  const missTip=()=>state.result&&!state.result.success&&!course.s.expired?state.caption:'';
  function enter(){
    if(!course.canBoost(state.extra))state.extra=0;
    state.lastMode=mode();
    Object.assign(state,{hit:null,shot:null,flight:false,caption:'',gain:'',achievement:'',result:null,landed:false,phase:0});
    clock.reset(run.practice);learning.pause();
    $('stageWrap').classList.toggle('training',run.practice);
    show(panel,false);show(rail,false);refresh();
  }
  function refresh(){
    const locked=blocked(),free=waiting()||bottle.state==='finished',slowEnabled=canSlow(locked);
    // Contact can render during celebration before reward() ends the flight.
    // Even when inventory stays the same, the next tap now preselects.
    const signature=[mode(),locked,free,run.practice,run.over,c.flying,slowEnabled,c.stock,c.earned,c.active,c.armed,c.rate,c.used,
      course.s.index,course.progress(),state.extra,course.unlocked(),data.boostSeen,!!data.newSkin,!!validLast()].join('/');
    if(c.active)slow.style.setProperty('--remaining',clock.fraction().toFixed(3));
    if(signature===state.controls)return;
    state.controls=signature;
    slow.disabled=!slowEnabled;
    const [name,detail]=clock.label();
    const settling=c.flying&&c.stock>0&&!c.used&&!canBrake();
    set($('slowName'),name);
    set($('slowGoal'),!run.practice&&!c.stock&&!c.used&&!course.progress()&&course.stage()?.opening?'首通可得':settling?'落稳后预选':detail);
    slow.classList.toggle('stocked',!run.practice&&c.stock>0);
    slow.classList.toggle('earned',c.earned);
    slow.classList.toggle('active',c.active);
    slow.setAttribute('aria-pressed',String(c.armed||c.active));
    slow.title=run.practice?'切换练习速度，空中可按 F 减速':c.active?'慢镜生效中，轻点画面刹车':
      !c.stock?(course.progress()?'':'首通第 1 关或')+'单投达 1 万分可得，跨局最多存 3 个':
      settling?'落稳后可预选下一投的慢镜':c.flying&&c.used?'本投已用过慢镜':
      c.flying?'点按或按 F 立即减速':c.armed?'取消本投的落地慢镜 (F)':'预选本投的落地慢镜 (F)，也可在空中直接用';
    $('stageWrap').classList.toggle('in-focus',c.active);
    const max=course.unlocked(),fresh=max>(data.boostSeen||0);
    set($('spinText'),state.extra?'加旋 +'+state.extra:'加旋');
    spin.classList.toggle('unseen',fresh);
    spin.classList.toggle('spin-locked',!max);
    spin.title=!max?'首通第 '+core.requiredStage(course.nextBoost())+' 关解锁加旋':fresh?'新解锁加旋 +'+max+' 圈':'选择加旋档位';
    spin.setAttribute('aria-label',spin.title);
    spin.classList.toggle('boosted',state.extra>0);
    spin.disabled=locked||!free||run.over;
    study.disabled=(locked&&!run.over)||!free;
    $('growthBtn').disabled=(locked&&!run.over)||!free;
    study.classList.toggle('learning',run.practice);
    set($('practiceText'),run.practice?'回游戏':'练习');
    show(again,run.practice);show($('growthBtn'),!run.practice);
    again.disabled=!free||!validLast()||locked;
    $('growthBtn').classList.toggle('unseen',!!data.newSkin);
  }
  function aimHint(power,aim,tip='松开出手'){
    const heading=aim===0?'直上':(aim>0?'右偏 ':'左偏 ')+Math.abs(aim)+'%';
    if(showScale()&&!tip.startsWith('落点太')){
      tip=power<44?'上划到 50%':power>56?'回收到 50%':'松手后看白点';
    }
    return '力度 '+power+'% · '+heading+' · '+tip;
  }
  function start(params){
    clock.start();if(!run.practice)learning.launch();
    state.flight=true;state.landed=false;state.hit=null;state.phase=0;
    state.gain='';state.achievement='';state.caption='';state.result=null;state.inZone=false;state.milestone=0;
    spins.classList.remove('milestone');
    state.aimCap=!!params.aimCap;
    state.shot={...params,gear:gear().slice(0,2)};
    const last=validLast();
    state.ghost=run.practice&&last&&['power','aim','extra','at','target'].every(k=>last[k]===params[k])&&
      String(last.gear)===String(state.shot.gear)&&JSON.stringify(last.course)===JSON.stringify(params.course)?last.brake:null;
    metrics.launch(mode(),run.practice,params.extra,params.course?.stage);
    show(rail,true);
    refresh();
  }
  function speed(ms,toLand,available){
    if(!run.practice&&!run.over)learning.tick(ms);
    const active=c.active;
    const value=clock.advance(ms,toLand,available&&canBrake());
    if(!active&&c.active)sfx.haptic(15);
    if(active!==c.active)refresh();
    return value;
  }
  const spins=$('airTurns');
  spins.addEventListener('animationend',()=>spins.classList.remove('milestone'));
  function live(turns,hot,cap=false){
    if(!canBrake())return;
    const capOnly=state.aimCap||(!bottle.chased&&cap);
    const n=turns-(capOnly ? .5 : 0);
    const diff=(n-Math.round(n))*360;
    const previous=state.inZone;
    const target=bottle.chased?bottle.chaseGoal:0;
    const min=rules.minimum(course.stage(),bottle);
    const lead=rules.cue(turns,bottle.omega,capOnly,c.active?c.rate:1,course.timeToLand(),target,min);
    const hit=!lead.waiting&&(!target||Math.abs(turns-target)<.25)&&(capOnly?hot==='cap':hot==='upright');
    // In a normal throw the two ends of the strip meet at a half-turn.
    const dual=!capOnly&&!target&&!lead.waiting&&(run.practice||stats.locked>0);
    const rising=!capOnly&&turns<.5&&!dual;
    const gold=dual&&hot==='cap';
    state.inZone=hit;
    if(c.active&&hit&&!previous)sfx.haptic(8);
    rail.className=(capOnly?'cap ':dual?'dual ':'')+(hit?'hot':gold?'gold':lead.ready?'prepare':'');
    if(lead.ready)rail.style.setProperty('--approach',Math.round(7+17*(1-lead.progress))+'px');
    rail.style.setProperty('--goal',capOnly?'10.56%':'22.22%');
    pointer.style.left=(rising?0:50+diff/3.6)+'%';
    pointer.style.opacity=rising?'.5':'1';
    const ghost=$('lastTapDot');
    show(ghost,!!state.ghost&&state.ghost.phase===state.phase);
    if(!ghost.classList.contains('hidden')){
      const h=state.ghost.raw-(capOnly ? .5 : 0);
      ghost.style.left=(50+(h-Math.round(h))*100)+'%';
    }
    const cue=hit?'现在点！':gold?'倒立 ×3':lead.ready?'准备点':lead.waiting?'等 '+lead.center+' 圈':
      capOnly?'金区倒立':rising?'等转满一圈':'进绿区就点';
    set(readout,(c.active&&cue.length<=4?(c.rate===.5?'半速 · ':'慢镜 · '):'')+cue);
    const shown=hot?Math.round(turns*2)/2:Math.floor(turns*2)/2;
    if(Math.floor(shown/4)>state.milestone){
      state.milestone=Math.floor(shown/4);
      spins.classList.add('milestone');
    }
    set(spins,shown+' 圈');
  }
  function brake(turns,lock){
    state.hit=rules.timing(turns,bottle.chased?state.aimCap:course.aimCap(lock),lock);
    state.shot.brake={raw:turns,phase:state.phase};
    clock.stop();refresh();
    const h=state.hit;
    pointer.style.opacity='1';
    set(readout,rules.readout(h));
    rail.style.setProperty('--goal',h.cap?'10.56%':'22.22%');
    rail.className=(h.cap?'cap ':'')+(h.good?'hot':'miss');
    pointer.style.left=Math.max(1,Math.min(99,50+h.diff/3.6))+'%';
    set($('airTurns'),(h.good?h.center:Math.floor(turns*2)/2)+' 圈');
    show($('lastTapDot'),false);
  }
  function contact(){
    state.landed=true;clock.stop();show(rail,false);refresh();
  }
  function chase(){
    if(!state.flight||!state.shot)return false;
    state.hit=null;state.landed=false;state.inZone=false;
    state.aimCap=bottle.chased?!!(bottle.chaseTier%2):course.aimCap();
    delete state.shot.brake;
    rail.className=state.aimCap?'cap':'';
    show(rail,true);refresh();
    return true;
  }
  function bounce(){state.phase=1;chase()}
  function pickup(){
    if(!clock.grant())return false;
    refresh();return true;
  }
  function result(r){
    if(!state.flight)return;
    contact();state.flight=false;state.result=r;
    const k=key(),saved=data.last[k]=state.shot;
    const onTarget=state.hit?.good;
    const error=r.success?'':r.error||state.hit?.error||'unstable';
    clock.reward(r);if(!run.practice)learning.land(r.success);
    const was=rules.unlocked(stats);
    const drill=run.practice?rules.drill(data.drills,k,saved,c,r.success&&onTarget):null;
    const record={...r,error,extra:saved.extra,lock:!!onTarget,aimCap:state.aimCap,mastered:drill?.mastered};
    state.achievement=rules.milestone(stats,record);
    rules.count(stats,record);
    const group=run.practice?'practice':course.s.resuming||course.s.replay?'journey':mode();
    rules.count(data.stats[group]||=rules.createStats(),record);
    const newItems=rules.unlocked(stats).flatMap((yes,i)=>yes&&!was[i]?[rules.skins[i].name]:[]);
    if(newItems.length)data.newSkin=true;
    const unlock=newItems.length?'解锁 '+newItems.join('、'):'';
    state.gain=[state.achievement,unlock].filter(Boolean).join(' · ')||(r.success&&run.practice?'练习成功':'');
    state.caption=rules.correction(record,state.hit);
    if(run.practice&&state.hit&&state.ghost&&state.ghost.phase===state.phase){
      const before = rules.timing(state.ghost.raw,state.hit.cap,state.hit.cap?'cap':'upright');
      const delta=Math.abs(before.diff)-Math.abs(state.hit.diff);
      if(delta>0&&r.success&&!newItems.length)state.gain='比上次准了 '+delta+'°';
    }
    if(drill?.earned){
      if(drill.mastered)state.gain=newItems.includes('晴空')?'特训完成，解锁晴空':'三档全部达标';
      else state.gain=drill.speed+'达标 · 试试'+drill.next;
    }else if(drill&&r.success&&!onTarget)state.gain='立住了 · 精准刹车才算达标';
    saved.comment=state.caption;
    saveRecords();
    metrics.land({...record,braked:!!state.hit,slow:c.used,practice:run.practice});
    refresh();
  }
  function gain(){
    if(run.practice||!c.earned)return state.gain;
    return (state.gain?state.gain+' · ':'')+'慢镜 +1 · 已存 '+c.stock+'/'+rules.slowCapacity;
  }
  function feedback(){
    if(!state.result)return '';
    if(!run.practice&&(c.earned||state.achievement))return gain();
    if(run.practice&&state.gain&&/达标|特训/.test(state.gain))return state.gain;
    return state.gain&&state.result.success ? state.gain+' · '+(run.practice?'点「同投」再练':'在成长中换装') : state.caption;
  }
  function prompt(){
    if(run.over)return '';
    if(bottle.state==='ready'&&!state.result&&!run.practice){
      if(state.lastMode==='classic')return lesson();
    }
    if(canBrake()&&clock.state.active)return state.aimCap?'慢镜 · 白点到金区就轻点':'慢镜 · 白点移到绿区就轻点';
    if(bottle.state==='celebrating'||bottle.state==='ready'){
      if(run.practice&&validLast()&&!state.result)return '点「同投」重放 · 点左下角切换速度';
      if(!state.result&&run.practice)return '练习不限次数 · 慢镜不限量';
      if(missTip())return missTip();
      if(state.result&&(run.practice||c.earned||state.gain))return feedback();
      if(bottle.state==='ready')return lesson();
    }
    return '';
  }
  function applySlow(){
    if(!canSlow(blocked()))return;
    const changed=canBrake()?clock.use():clock.toggle();
    if(changed)sfx.haptic(15);
    refresh();
  }
  // In-flight touches take effect on contact, including a last-second save.
  // Ignore their later synthetic click even if the bottle has already landed.
  let pressedInAir=false;
  slow.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    pressedInAir=canBrake();
    if(pressedInAir)applySlow();
  };
  slow.onclick=e=>{
    if(!pressedInAir||!e.detail)applySlow();
    pressedInAir=false;
  };
  function close(){
    show(panel,false);
    refresh();
  }
  function modal(title,body,footer){
    clearInput();
    set($('studyTitle'),title);
    $('studyContent').innerHTML=body;
    set($('studyClose'),footer||'返回游戏');
    show(panel,true);
    $('studyContent').scrollTop=0;
    $('studyClose').focus({preventScroll:true});
    refresh();
  }
  spin.onclick=()=>{
    if(spin.disabled||blocked())return;
    const max=course.unlocked(),next=course.nextBoost(),required=core.requiredStage(next);
    data.boostSeen=max;saveRecords();
    const tiles=core.boosts.map(n=>{
      const open=course.canBoost(n),played=n===state.extra;
      const subtitle=played?'已选':open?'可用':'第 '+core.requiredStage(n)+' 关';
      return '<button class="btn" data-boost="'+n+'" aria-pressed="'+played+'" '+(open?'':'disabled')+'>'+
        '<b>'+(n?'+'+n:'原速')+'</b><span>'+subtitle+'</span></button>';
    }).join('');
    const progress=next?'首通第 '+required+' 关「'+course.stages[required-1].name+'」解锁 +'+next+' 圈':'全部加旋档位已解锁';
    modal('加旋档位','<div class="boost-next">'+progress+'</div>'+
      '<div class="spin-choices">'+tiles+'</div>'+
      '<p>首次通关永久解锁，重开和练习都能用。解锁后可自由切换档位。</p>'+
      '<p>加旋会延长滞空时间，提前刹车只算转过的圈数。限时关先看剩余时间，再选档位。</p>');
  };
  function practiceDialog(){
    if(run.practice){practice(false);return}
    if(!run.over&&blocked())return;
    const prev=validLast();
    const message=run.started&&!run.over?'进入练习会结束当前局，已保存的成绩保留。':'练习不限时，不扣心，不计入正式纪录和闯关进度。';
    modal('把这一投练熟',`<p>${message}</p>
      <div class="practice-details"><b>免费慢镜 · 同一投重练</b>
      <p>上划试投，或点「同投」复现上次的力度、方向、加旋和场地。刹车时机由你重新掌握。空心标记是上次刹车的位置。</p><p>出手前点左下角，切换慢镜、半速、原速。用同一投在三档各精准刹车立住一次，解锁「晴空」。慢镜和半速要等减速后再刹。</p></div>
      ${prev?`<p>上一投　力度 ${prev.power}% · ${prev.extra?'加旋 '+prev.extra+' 圈':'原速'}</p>`:''}
      <button data-study="start" class="btn btn-primary">${prev?'进入练习，保留上一投':'进入自由练习'}</button>`,'暂不练习');
  }
  function growth(){
    if(blocked()&&!run.over)return;
    const labels={classic:'从头冲榜',journey:'续关与重玩',practice:'自由练习'};
    const earned = rules.unlocked(stats);
    const pct=s=>s.shots?Math.round(100*s.sticks/s.shots)+'%':'—';
    const recent=stats.recent;
    const rate=n=>n.length?Math.round(100*n.reduce((sum,v)=>sum+v,0)/n.length)+'%':'—';
    const rows=Object.entries(labels).map(([name,label])=>{
      const r=data.stats[name]||rules.createStats();
      return `<div class="growth-line"><span>${label}</span><span>${r.sticks} / ${r.shots}</span><b>${pct(r)}</b></div>`;
    }).join('');
    const tip=stats.mastered?'你已完成同投三档训练，试试用原速刷新纪录。':stats.shots<2?'先练直上划到 50% 力度，白点到绿区再轻点。':stats.early>stats.late?'刹车偏早，等白点进目标区再点。':
      stats.late>stats.early?'刹车偏晚，看见「准备点」就准备，刚进目标区时点。':'试试同投练习，连续 2 次停在同一区域。';
    data.newSkin=false;saveRecords();
    modal('我的成长',`<div class="growth-target"><b>${rules.goal(stats)}</b><small>${earned.filter(Boolean).length} / ${earned.length} 款瓶身</small></div>
      <div id="skinGrid">${rules.skins.map((v,i)=>`<button class="skin" data-skin="${i}" ${earned[i]?'':'disabled'} aria-pressed="${(data.skin||0)===i}">
        <i style="--paint:${v.color}"></i><b>${v.name}</b><small>${earned[i]?((data.skin||0)===i?'使用中':'点按换装'):v.goal}</small></button>`).join('')}</div>
      <h3>闯关成长 · 本机</h3>
      <p>${learning.lines().join('<br>')}<br>从新版首次出手计时，练习和回放不计。</p>
      <h3>最近 ${recent.length} 投 · 立住率 ${rate(recent)}</h3>
      <div class="growth-dots">${recent.map(n=>`<i class="${n?'made':''}"></i>`).join('')}</div>
      <p>${tip} 刹车偏早 ${stats.early} 次，偏晚 ${stats.late} 次。</p>
      <div class="growth-line"><b>玩法</b><b>立住 / 投掷</b><b>立住率</b></div>${rows}
      <p>本机累计 · 最高 ${stats.maxTurns} 圈，最长 ${stats.maxChain} 连立。瓶身只改外观。</p>
      <label class="usage"><input type="checkbox" id="usageToggle" ${metrics.enabled()?'checked':''}> 允许匿名玩法统计</label>
      <small>用于分析上手、复玩和留存。使用随机标识，统计不含昵称、精确位置或操作轨迹。关闭后保留本机成长数据，排行榜和访问日志独立运行。</small>`);
    $('usageToggle').onchange=e=>metrics.setEnabled(e.target.checked);
  }
  $('studyClose').onclick=close;
  $('growthBtn').onclick=growth;
  study.onclick=()=>practiceDialog();
  again.onclick=()=>{if(!again.disabled&&run.practice&&validLast())repeat(validLast())};
  $('studyContent').addEventListener('click',e=>{
    const target=e.target.closest('button');if(!target||target.disabled)return;
    const {skin,boost,study}=target.dataset;
    if(boost!==undefined&&course.canBoost(+boost)){state.extra=+boost;close()}
    if(skin!==undefined&&rules.unlocked(stats)[+skin]){data.skin=+skin;saveRecords();close()}
    if(study==='start'){close();practice(true,validLast())}
  });
  let prepared=null,paint=null,style=null;
  function dress(v){
    const skin=rules.skins[data.skin];
    if(!skin||!data.skin)return v;
    if(v!==prepared||style!==skin){
      prepared=v;style=skin;
      paint={...v,liquidColor:skin.color+'b8',liquidTop:skin.color,labelColor:skin.color,capColor:skin.color,labelText:skin.label};
    }
    return paint;
  }
  function restore(shot){if(shot)state.extra=course.canBoost(shot.extra)?shot.extra:0;refresh()}
  return {enter,restoreStock:clock.restoreStock,start,aimHint,result,contact,bounce,speed,live,brake,feedback,prompt,refresh,close,dress,applySlow,restore,
    lesson,missTip,showScale,chase,pickup,milestone:()=>state.achievement,getShot:()=>state.shot,slowUsed:()=>c.used,
    active:()=>c.active,earned:()=>c.earned,reserved:()=>!c.practice&&c.armed,practiceDialog,extra:()=>state.extra,earlyGuide,last:validLast,
    trainingGuide:()=>rules.progress(validLast()&&data.drills[key()]),
    goal:()=>rules.goal(stats),gain};
}
