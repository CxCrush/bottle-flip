// The route lives inside a classic run. Its header doubles as the pause and
// score breakdown button so it never competes with a swipe on the canvas.
function createJourney({$,course,run,bottle,records,clearInput,blocked,reducedMotion,sfx,start,canStore}){
  const {s,stages,money,number,stage}=course;
  const main=$('routeBtn'),modal=$('routeDialog'),body=$('routeBody'),button=$('routeContinue');
  const toast=$('stageToast'),prize=$('routePrize'),canvas=$('routeFx'),g=canvas.getContext('2d');
  const shapes={
    bottle:'M9 2h6v5l3 4v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V11l3-4zM8 5h8M6 14h12M6 18h12',
    moon:'M19 15.7A8 8 0 0 1 8.3 5 8.2 8.2 0 1 0 19 15.7ZM16 2v6m-3-3h6m1 3v4m-2-2h4',
    wind:'M2 8h11a3 3 0 1 0-3-3M5 12h14a3 3 0 1 0 0-6M2 16h11a3 3 0 1 1-3 3',
    timer:'M9 2h6m-3 0v4m0 8 4-4m2-2 2-2M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0Z',
    ice:'M12 2v20M3.3 7 20.7 17M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4m10 12-1-4 4-1M4 13l4 1-1 4m10-12-1 4 4 1',
    gate:'M12 2c-9 0-9 20 0 20s9-20 0-20ZM2 12h20m-3-3 3 3-3 3',
    spring:'M3 21h18M4 10h16M6 18l12-3-12-3M8 6l4-4 4 4',
    move:'M2 8h20M6 4 2 8l4 4m12-8 4 4-4 4M5 17h14v3H5Z',
    cap:'M9 21h6v-5l3-4V3H6v9l3 4v5Zm0-3h6M6 7h12',
    crown:'M3 6l5 4 4-7 4 7 5-4-2 11H5ZM6 21h12'
  };
  const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shapes[k]}"/></svg>`;
  const text=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
  const selector=$('switchModal'),entry=$('entrySwitch');
  function refreshChoices(){
    const pick=$('newRunBtn');
    text('newRunBtn',run.practice?'重练':'选关');
    pick.title=run.practice?'重开自由练习':'选关与重开';
    pick.setAttribute('aria-haspopup',run.practice?'false':'dialog');
    const enabled=course.resumeIndex()!==null&&!run.started&&!run.practice&&!run.over&&!s.replay;
    entry.classList.toggle('hidden',!enabled);
    $('liveRankPill').classList.toggle('hidden',enabled);
    $('quickResume').setAttribute('aria-pressed',String(s.resuming));
    $('quickRank').setAttribute('aria-pressed',String(s.ranked&&!s.resuming));
    if(!selector.classList.contains('hidden'))populate();
  }
  const starTotal=()=>'★ '+course.starCount()+'/'+stages.length*3;
  const stars=n=>'<em class="stage-stars" aria-label="'+n+' 星">'+'★'.repeat(n)+'☆'.repeat(3-n)+'</em>';
  const personal=m=>m.best?course.grade(m.best)+' · '+m.best+' 分':'';
  function skillList(i){
    const m=course.mastery(i);
    return `<div class="stage-skills">
      <b>集星目标${m.best?'　·　最佳表现 '+personal(m):''}</b>
      ${m.goals.map((goal,n)=>`<div class="${n<m.stars?'earned':''}"><span>${'★'.repeat(n+1)}</span>${goal}</div>`).join('')}
    </div>`;
  }
  function populate(){
    const n=course.progress(),next=course.resumeIndex();
    text('pocketCount','慢镜 ×'+(records.slowStock||0)+' / 3');
    text('savedProgress','历史已过 '+n+' / '+stages.length+' 关');
    text('rankProgress',course.savedScore()?'存档 '+money(course.savedScore())+' 分':n?'旧档 · 仅关卡进度':'首次挑战');
    $('savedTrack').innerHTML=stages.map((v,i)=>'<i class="'+(i<n?'passed':i===next?'target':'')+'"></i>').join('');
    const rule=next===null?'从头冲榜可刷新表现分，保留历史通关纪录。':'续关和从头冲榜都参加全球五榜，3 颗心、0 连立起步。';
    text('switchDescription',!canStore()?'无法写入本机存档。关卡和慢镜仅在当前页面有效。':(run.started&&!run.over?'选择后结束本局。':'')+rule);
    $('resumeRunBtn').classList.toggle('hidden',next===null);
    if(next!==null){
      $('resumeRunBtn').firstElementChild.innerHTML=icon(stages[next].icon);
      text('resumeTarget','第 '+number(next)+' 关 · '+stages[next].name+(course.savedScore()?' · 接续存档分':' · 从 0 分起'));
    }
    $('confirmSwitch').firstElementChild.innerHTML=icon('crown');
    $('replayHeading').classList.toggle('hidden',!n);
    $('replayHeading').innerHTML=`重玩集星 <span>保留最佳表现，不上榜</span><b>${starTotal()}</b>`;
    $('replayList').innerHTML=n?stages.slice(0,n).map((item,i)=>{
      const m=course.mastery(i),goal=m.goals[m.stars];
      return `<button type="button" data-replay="${i}" aria-label="重玩第 ${i+1} 关 ${item.name}，${m.stars} 星 ${personal(m)} ${goal||''}">
        <b>${number(i)}</b>${item.name}
        <small>${stars(m.stars)} ${personal(m)}</small>
        ${goal?'<small>'+goal+'</small>':''}</button>`;
    }).join(''):'<p>通过第 1 关即可续关，也能随时重玩。</p>';
  }
  function choose(){
    if(blocked())return;
    clearInput();populate();
    selector.classList.remove('hidden');
    $('switchBody').scrollTop=0;
    $('cancelSwitch').focus({preventScroll:true});
  }
  $('cancelSwitch').onclick=()=>{
    selector.classList.add('hidden');
    $('newRunBtn').focus({preventScroll:true});
  };
  $('quickResume').onclick=()=>{
    const next=course.resumeIndex();
    if(!blocked()&&!run.started&&!s.resuming&&next!==null)start(course.resumeIndex());
  };
  $('quickRank').onclick=()=>{if(!blocked()&&!run.started&&s.resuming)start(null)};
  $('resumeRunBtn').onclick=()=>start(course.resumeIndex());
  $('confirmSwitch').onclick=()=>start(null);
  $('replayList').onclick=e=>{
    const target=e.target.closest('[data-replay]');
    if(target&&Number(target.dataset.replay)<course.progress())start(Number(target.dataset.replay));
  };
  let signature='',startedAt=0;
  function render(){
    const v=stage(),next=stages[s.cleared],r=s.result;
    const running=!!(v&&!r?.clear&&!s.practice);
    const timed=running&&v.seconds;
    const time=timed?Math.ceil(s.remaining*10)/10:0;
    const announcing=!!(running&&s.intro&&bottle.state==='ready');
    const p=s.tally;
    const key=[s.index,p.count,p.points,p.caps,p.capChain,s.cleared,s.practice,!!r?.clear,run.score,s.expired,run.over,announcing,course.progress()].join('/');
    if(signature!==key){
      signature=key;
      $('stageWrap').classList.toggle('ring-stage',!!v?.gate);
      const display=r?.clear?v:next||v;
      if(announcing){
        $('stageSymbol').innerHTML=icon(v.icon);
        text('stageName','第 '+number(s.index)+' 关 · '+v.name);
        text('stageExtra',course.extraReward(v));
        text('stageBase','过关保底 +'+money(v.bonus));
        text('stagePerformance','表现最高 +'+money(v.bonus));
      }
      toast.classList.toggle('hidden',!announcing);
      main.classList.toggle('playing',running);
      main.classList.toggle('complete',!!r?.clear||!next);
      $('routeIcon').innerHTML=icon(r?.clear||!next?'crown':v?.icon||display?.icon||'moon');
      text('routeName',s.practice?'自由练习'+(v?' · '+v.name:''):r?.clear?'第 '+number(s.index)+' 关通过':
        !next?(s.ranked?'全线通关 · 继续冲榜':'全线通关'):v?number(s.index)+' / '+stages.length+'　'+v.name:'普通重力 · 冲分');
      const amount=next?Math.max(0,next.at-run.score):0;
      const info=s.practice?'练习不上榜':r?.clear?'★'.repeat(r.stars)+' · 闯关 +'+money(r.bonus):
        !next?'查看战绩':running?course.scoreLine():'还差 '+money(amount)+' 分';
      text('routeCount',info);
      const action=s.practice?(v?course.objective():'自由翻瓶 · 练习不消耗道具'):
        r?.clear?'翻瓶 +'+money(r.points)+' · 保底 +'+money(r.base)+' · 表现 +'+money(r.performance):
        !next?(s.ranked?'全部 '+stages.length+' 关已完成，继续挑战总分':'本局不上榜，点「选关」可从头冲榜'):v?v.goal:'累计 '+money(next.at)+' 分开启第 '+number(s.cleared)+' 关 · '+next.name;
      const counts=running?course.requirements(v,true):[];
      const medal=running&&s.replay?course.mastery(s.index):null;
      const nextSkill=medal&&medal.goals[medal.stars];
      const detail=v?.opening&&running&&!course.progress()?'首通送慢镜 ×1':counts.join('  ')||
        (nextSkill?'★'.repeat(medal.stars+1)+' '+nextSkill:'');
      text('routeAction',action);
      text('routeGoals',detail);
      main.classList.toggle('many-goals',counts.length===3);
      const goal=[action,info,detail].filter(Boolean).join('，');
      main.setAttribute('aria-label',$('routeName').textContent+'，'+goal+'。查看闯关路线和得分');
      $('routeTrack').innerHTML=stages.map((item,i)=>{
        const base=stages[i-1]?.at||0;
        const fraction=run.practice?0:i<s.cleared?1:i===s.cleared?
          (running?course.fraction():Math.max(0,Math.min(1,(run.score-base)/Math.max(1,item.at-base)))):0;
        return `<i class="${i===s.cleared&&!run.practice?'here':''}"><b style="transform:scaleX(${fraction})"></b></i>`;
      }).join('');
      $('routeTime').classList.toggle('hidden',!timed);
    }
    if(announcing)toast.classList.toggle('fading',s.intro<.28);
    if(timed)text('routeTime',time?time.toFixed(1)+' 秒':'压哨');
    main.classList.toggle('urgent',!!timed&&s.started&&time<3);
    const title=v&&!r?.clear&&!s.practice;
    if(title&&!v.opening){
      const wantCap=course.aimCap();
      const label=bottle.state==='sliding'?'落冰点停':v.alternate?course.windLabel():
        v.seconds&&!s.started?'出手计时':timed&&!s.remaining?'压哨一投':
        v.spring&&!bottle.bounced?'踩弹簧':wantCap?'金区倒立':
        v.ice?'落冰点停':v.wind?'← 逆风':v.gate?'穿过光环':v.moon?'低重力':'限时挑战';
      text('liveRankPill',label);
    }
  }
  function present(kind,heading,content,action){
    clearInput();
    modal.dataset.kind=kind;
    text('routeTitle',heading);
    text('routeContinue',action);
    body.innerHTML=content;
    modal.classList.remove('hidden');
    body.scrollTop=0;
    button.focus({preventScroll:true});
    startedAt=performance.now();
  }
  function explain(v,i){
    const [spin,brake,pad,clock]=course.weights(v);
    return `<p class="rating-note">圈数 ${spin} · 立姿 ${brake} · 落点 ${pad}${clock?' · 余时 '+clock:''}</p>
      <p>满 ${course.maxTurns(i)} 圈拿满圈数分。精准锁转或自然立住，落点越靠近垫心越好。${v.need?'取达标各投的平均表现。':''}</p>`;
  }
  function carryLine(){
    return s.resuming?'<p class="rating-note">接续 '+money(s.carry)+' 分 · 本次新增 '+money(run.score-s.carry)+' 分</p>':'';
  }
  function details(){
    if(blocked()||run.over)return;
    const v=stage(),r=s.result;
    const summary=`${carryLine()}<div class="journey-sum"><div>翻瓶分<b>${money(course.newThrowPoints())}</b></div>
      <div>保底分<b>${money(s.bonus-s.performance)}</b></div>
      <div>表现分<b>${money(s.performance)}</b></div></div>`;
    const progress=v&&!s.practice&&v.need?['本关 '+money(s.tally.points)+' 分',...course.requirements(v,true)].join(' · '):'';
    const selected=v&&!r?.clear?`<div class="route-selected"><b>${v.name} · ${v.goal}</b><p class="rating-note">${course.goalLine(v)}</p>${progress?'<p>'+progress+'</p>':''}<p>${v.tip}</p>
      <strong>${course.reward(v)}</strong>${skillList(s.index)}${explain(v,s.index)}</div>`:'';
    present('map',run.practice?'练习与闯关':s.resuming?'续关 · 已通过 '+s.cleared+' 关':s.ranked?'冲榜 · 本局通过 '+s.cleared+' 关':'重玩 · 已通过 '+course.progress()+' / '+stages.length+' 关',`
      <button type="button" id="mapChoose">${course.progress()}/${stages.length} 关　${starTotal()} <b>选关与重开 ›</b></button>
      ${summary}${selected}
      <p class="rating-note">${s.practice?'练习不限次数，不消耗或补充慢镜。':s.ranked?'从头冲榜和续关都计入全球五榜。通关榜保留历史最远进度。续关接着上次过关的总分，未过关的分数不带入重试。':'选关重玩不计榜，不替换续关进度和分数。'}</p>
      <p>通关得一星，同次通关完成额外目标可得两星或三星。只看达标投，垫心指杯垫中间一半。重玩已过关卡能补星、刷新最佳表现，不累加存档总分。</p>
      <p>每投立住都加总分。关卡进度停滞时，立住却偏离动作目标从第 3 次起只加基础分。完成动作的投掷仍得全分。单投纪录和连立照算。只有达标投计入关卡目标，表现每得 1 分，多拿保底的 1%。</p>
      <p>连立关失手会清空本关分数和连立，已得总分保留。倒立可分开完成，连续倒立须连续命中。限时关首投出手计时，有效投可加时，超时重试本关。</p>
      <p>首次通过第 1 关或单投翻瓶达 1 万分可得慢镜，每投最多 1 个，跨局最多存 3 个。点慢镜预选近地减速，或等飞到空中再点立即减速。</p>
      <div class="route-stages">${stages.map((item,i)=>{
        const score=course.stageResult(i),m=course.mastery(i);
        return `<details class="${i===s.index&&!r?.clear?'current':m.stars?'done':''}">
          <summary><i>${number(i)}</i><span>${item.name} ${stars(m.stars)}
            ${m.best?'<small>最佳 '+personal(m)+'</small>':''}</span>
          <b>${score?'+'+money(score.bonus):i===s.index?'挑战中':s.ranked&&!s.resuming?money(item.at)+' 分':i<course.progress()?'已通过':'待解锁'}</b></summary>
          <p>${item.goal}</p><p class="rating-note">${course.goalLine(item)}</p><p>${item.tip}</p>
          ${skillList(i)}
          <strong>${score?'保底 +'+money(item.bonus)+' · 表现 '+score.score.value+' 分 +'+money(score.performance):course.reward(item)}</strong>
          ${score?.score.parts?`<p>圈数 ${score.score.parts[0]} · 立姿 ${score.score.parts[1]} · 落点 ${score.score.parts[2]}${item.seconds?' · 余时 '+score.score.parts[3]:''}</p>`:explain(item,i)}
        </details>`;
      }).join('')}</div>`,'继续游戏');
    $('mapChoose').onclick=()=>{close();choose()};
  }
  function finale(){
    sfx.playStickFanfare(10,true);sfx.haptic([50,40,80,50,110]);
    present('final','星海征服者',`<div class="route-seal">${icon('crown')}</div>
      <div class="route-kicker">${stages.length} / ${stages.length}　全部通关　${starTotal()}</div>
      <div class="final-grades">${stages.map((_,i)=>{
        const grade=course.stageResult(i)?.score.grade;
        return grade?'<i class="grade-'+grade+'">'+grade+'</i>':'<i aria-label="已通过">✓</i>';
      }).join('')}</div>
      <p>本次通过 ${s.history.length} 关 · 累计总分</p><div class="final-score">${money(run.score)}</div>
      ${carryLine()}<div class="journey-sum"><div>翻瓶分<b>${money(course.newThrowPoints())}</b></div>
        <div>保底分<b>${money(s.bonus-s.performance)}</b></div><div>表现分<b>${money(s.performance)}</b></div></div>
      <p>${s.ranked?'所有奖励已计入经典总分。保留当前生命和连立，继续冲击全球榜。':'全部关卡已解锁。可继续翻瓶，或点「选关」从头冲榜。'}</p>`,s.ranked?'继续冲榜':'继续游戏');
  }
  function close(){
    if(modal.classList.contains('hidden'))return;
    const keyboard=button.matches(':focus-visible');
    modal.classList.add('hidden');
    s.notice&&course.accept();clearInput();
    if(keyboard)main.focus({preventScroll:true});
    render();
  }
  function ready(){
    course.ready();render();
    if(s.notice==='final')finale();
  }
  function clear(){
    modal.classList.add('hidden');
    toast.classList.add('hidden');
    prize.classList.add('hidden');
    $('resultStack').classList.remove('with-stage');
    signature='';
  }
  function prizeBox(r,earned){
    if(!r?.clear)return;
    prize.innerHTML=`<i class="grade-${r.score.grade}">${r.score.grade}</i>
      <div><b>${r.v.name} ${stars(r.stars)}　${r.score.value} / 100</b>
      ${r.bestStars?`<span class="stage-gain">${r.newStars?'新获 '+r.newStars+' 星':'历史 '+r.bestStars+' 星'} · ${r.newBest?'刷新最佳':'最佳表现'} ${r.best} 分</span>`:''}
      <span>保底 +${money(r.base)}　表现 +${money(r.performance)}</span>
      ${r.unlock?'<span class="award-spin">新解锁　加旋 +'+r.unlock+' 圈</span>':r.slow&&earned?'<span class="award-spin">慢镜 +1 · 已入背包</span>':''}</div>`;
    prize.classList.remove('hidden');
    $('resultStack').classList.add('with-stage');
    sfx.haptic([25,38,45]);
    render();
  }
  function fireworks(now){
    if(modal.classList.contains('hidden')||modal.dataset.kind!=='final'||reducedMotion.matches)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio||1,2);
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);
    drawCelebration(g,w,h,(now-startedAt)/1000,true);
  }
  main.onclick=details;button.onclick=close;
  return {render,ready,clear,choose,refreshChoices,prizeBox,details,close,fireworks};
}
