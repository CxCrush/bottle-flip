// All dimensions here are in screen pixels, independent of the camera zoom.
function createEffects(g){
  const tau=Math.PI*2;
  function path(vertices,color,width=0){
    g.beginPath();
    vertices.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    if(width){g.strokeStyle=color;g.lineWidth=width;g.stroke()}
    else {g.closePath();g.fillStyle=color;g.fill()}
  }
  function dot(x,y,r,color){
    g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
  }
  function spark(x,y,r,color){
    path([[x,y-r],[x+r*.28,y-r*.28],[x+r,y],[x+r*.28,y+r*.28],
      [x,y+r],[x-r*.28,y+r*.28],[x-r,y],[x-r*.28,y-r*.28]],color);
  }
  function gem(x,y,r,crown=false){
    g.save();g.translate(x,y);g.scale(r/20,r/20);
    if(crown){
      path([[-17,-9],[-8,-3],[0,-15],[8,-3],[17,-9],[12,9],[-12,9]],'#ffe481');
      path([[-12,9],[0,-15],[12,9]],'#ffb52f');
      path([[-11,13],[11,13]],'#fff4b0',3);
      for(const [x,y] of [[-17,-10],[0,-16],[17,-10]])dot(x,y,2.5,'#fffbc3');
      spark(0,2,5,'#fff6b5');
    }else{
      const hex=(s,c)=>path([[0,-18],[16,-9],[16,9],[0,18],[-16,9],[-16,-9]].map(([x,y])=>[x*s,y*s]),c);
      hex(1,'#63ffde');hex(.78,'#167eab');hex(.64,'#152e68');
      spark(0,0,10,'#bfffee');spark(15,-11,6,'#fff');
    }
    g.restore();
  }
  function heart(x,y,r,on=true,hot=false){
    g.save();g.translate(x,y);g.scale(r/8,r/8);
    g.beginPath();g.moveTo(0,7);
    g.bezierCurveTo(-16,-4,-5,-12,0,-5);
    g.bezierCurveTo(5,-12,16,-4,0,7);g.closePath();
    g.fillStyle=on?(hot?'#ffba36':'#ff526f'):'#283850';g.fill();
    g.lineWidth=1;g.strokeStyle=on?(hot?'#fff398':'#ffc4cb'):'#b08875';g.stroke();
    if(on)dot(-3.8,-3.7,1.5,'#fff4ed');
    g.restore();
  }
  function flight(life,age,x,y,start,step,top){
    const fromX=x,fromY=y+18;
    for(let i=0;i<life.gain;i++){
      const t=(age-i*.13)/.68;
      if(t<0||t>=1)continue;
      const k=t*t*(3-2*t),end=start+(life.from+i)*step;
      const cx=fromX+(end-fromX)*k-Math.sin(t*Math.PI)*(16+i*2);
      const cy=fromY+(top-fromY)*k-Math.sin(t*Math.PI)*46;
      for(let j=0;j<3;j++)spark(cx+j*5,cy+9+j*4,4-j,'#ffdf76');
      heart(cx,cy,8+Math.sin(t*Math.PI)*6,true,true);
    }
  }
  function burst(x,y,age,scale=1,hot=false){
    if(age<0||age>1.4)return;
    const colors=hot?['#ffc239','#fff8ac','#ff8463']:['#58f4d2','#6adfff','#ffffff'];
    g.save();g.globalAlpha=1-Math.pow(age/1.4,2);
    for(let i=0;i<23;i++){
      const angle=i*2.4,velocity=(50+(i*29)%110)*scale;
      const dx=Math.sin(angle)*velocity*age,dy=(Math.cos(angle)*velocity-50)*age+87*age*age;
      spark(x+dx,y+dy,1.6+i%4,colors[i%3]);
    }
    g.restore();
  }
  function vessel(v,x,y,scale=1){
    const w=v.isCan?7:v.isFlask?6:6.3;
    g.save();g.translate(x,y);g.scale(scale,scale);
    const top=v.isCan?-8:v.isFlask?-11:-6;
    const bottom=v.isCan?10:13;
    g.fillStyle=v.labelColor;g.fillRect(-w,top,w*2,bottom-top);
    if(!v.isCan&&!v.isFlask)path([[-w,top],[-3,-10],[-3,-12],[3,-12],[3,-10],[w,top]],v.labelColor);
    const cap=v.isCan?7:v.isFlask?5:3.6;
    g.fillStyle=v.isCan?'#ffcec9':v.liquidTop;g.fillRect(-cap,v.isCan?-10:-14,cap*2,2.5);
    g.fillStyle='#ffffff62';g.fillRect(-w+1,top+1,1.6,bottom-top-3);
    g.fillStyle='#ffffffa8';g.fillRect(-w,0,w*2,4);
    g.restore();
  }
  return {heart,gem,spark,flight,burst,vessel,dot,path};
}

// Short synthesized action sounds. No files or network are needed.
function createFoley(wx,muted){
  let audio;
  function unlock(){
    if(muted()||!wx.createWebAudioContext)return;
    try{
      if(!audio)audio=wx.createWebAudioContext();
      if(audio.state==='suspended')audio.resume?.()?.catch?.(()=>{});
    }catch{}
  }
  const sounds={
    throw:[190,485,.13,.04],impact:[152,50,.07,.10],lock:[925,1310,.075,.048],
    turn:[680,800,.033,.018],bounce:[210,740,.16,.06],miss:[220,111,.08,.05],
    clear:[665,1430,.22,.06],stand:[445,825,.14,.057],life:[490,1535,.29,.06],
    slow:[570,270,.11,.045],fail:[171,69,.16,.066],first:[730,1725,.24,.065]
  };
  function play(type){
    if(!audio||muted()||!sounds[type])return;
    try{
      const [from,to,duration,volume]=sounds[type];
      const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
      osc.type=type==='impact'||type==='miss'?'triangle':'sine';
      osc.frequency.setValueAtTime(from,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
      gain.gain.setValueAtTime(.0001,t);gain.gain.linearRampToValueAtTime(volume,t+.006);
      gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
      osc.connect(gain);gain.connect(audio.destination);osc.start(t);osc.stop(t+duration+.015);
      osc.onended=()=>{osc.disconnect?.();gain.disconnect?.()};
    }catch{}
  }
  return {unlock,play};
}
module.exports={createEffects,createFoley};
