// Side-view illustration and effects. Only the simulated runner drives the camera.
function createRaceArt(canvas, core, orange, reduced) {
  const c=canvas.getContext('2d',{alpha:false});
  const TAU=Math.PI*2, clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const palettes=[
    {sky:['#1767bd','#53c8eb','#ffedbb','#f9a688'],orb:'#ffefab',ridge:'#78b9cc',far:'#508baf',city:'#2e6590',ink:'#204164',water:'#2986b1',glow:'#a1f8ff',top:'#82d8e2',beam:'#2880a2'},
    {sky:['#443897','#a771cd','#ffa476','#ffe590'],orb:'#fff5bb',ridge:'#c87f9e',far:'#97609b',city:'#663e82',ink:'#402858',water:'#874b8e',glow:'#ffda86',top:'#ffbe8c',beam:'#b26268'},
    {sky:['#121348','#343992','#805bb3','#ee95b2'],orb:'#e0f7ff',ridge:'#674b94',far:'#473e81',city:'#2d2e67',ink:'#181e49',water:'#3b427b',glow:'#7ce6ff',top:'#77acff',beam:'#476bc0'}
  ];
  const ink=orange?'#ff8532':'#04b8f1', pale=orange?'#ffdb6a':'#acfaff', deep=orange?'#c74617':'#0660c4';
  let w=0,h=0,d=1,sx=1,sy=1,size=1,floor=0,tileW=0,theme=-1,sky,town,cacheKey='';
  let effects=[],trail=[],lastTick=-1,dirty=true;
  let previousX=0,lead=0;
  // Reading layout for both lanes after every HUD update stalls mobile
  // browsers. Re-measure only when the stage changes size or becomes visible.
  if(typeof ResizeObserver==='function'){
    new ResizeObserver(()=>{dirty=true}).observe(canvas);
  } else window.addEventListener('resize',()=>{dirty=true});
  function random(seed) {
    let n=seed;
    return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296};
  }
  function grad(g,a,b,cols,across=false) {
    const fill=across?g.createLinearGradient(a,0,b,0):g.createLinearGradient(0,a,0,b);
    cols.forEach((v,i)=>fill.addColorStop(i/(cols.length-1),v));return fill;
  }
  function path(g,pts,color,stroke,width=1) {
    g.beginPath();g.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)g.lineTo(pts[i],pts[i+1]);
    if(color){g.closePath();g.fillStyle=color;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  function disk(g,x,y,r,color) {
    g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
  }
  function box(g,x,y,ww,hh,r,color,stroke,sw=1) {
    g.beginPath();g.roundRect(x,y,ww,hh,r);g.fillStyle=color;g.fill();
    if(stroke){g.lineWidth=sw;g.strokeStyle=stroke;g.stroke()}
  }
  function halo(g,x,y,r,color) {
    const light=g.createRadialGradient(x,y,0,x,y,r);
    light.addColorStop(0,color);light.addColorStop(1,color.slice(0,7)+'00');
    disk(g,x,y,r,light);
  }
  function glint(g,x,y,r,color) {
    path(g,[x,y-r,x+r*.21,y-r*.21,x+r*.75,y,x+r*.21,y+r*.21,x,y+r,x-r*.21,y+r*.21,x-r*.75,y,x-r*.21,y-r*.21],color);
  }
  function layer(width,paint) {
    const buffer=document.createElement('canvas');
    buffer.width=Math.ceil(width*d);buffer.height=Math.ceil(h*d);
    const g=buffer.getContext('2d');g.scale(d,d);
    paint(g);return buffer;
  }
  function paintSky(g,p,leg) {
    const rng=random(203+leg),horizon=h*.72, night=leg===2;
    g.fillStyle=grad(g,0,horizon,p.sky);g.fillRect(0,0,w,h);
    const x=w*.77, y=h*.335, rad=Math.min(w*.073,h*.097);
    halo(g,x,y,rad*3.65,night?'#b0ddff66':'#fff5baae');
    disk(g,x,y,rad,p.orb);
    if(night) {
      for(let i=0;i<6;i++)disk(g,x+(rng()-.5)*rad*1.4,y+(rng()-.5)*rad*1.3,rad*(.055+rng()*.12),'#98c4ed63');
      for(let i=0;i<Math.round(w/5);i++){
        const xx=rng()*w, yy=rng()*h*.53;
        if (i%8===0) glint(g,xx,yy,1+rng()*3,'#fff8dfcc'); else disk(g,xx,yy,.2+rng()*.8,'#eee9ffbe');
      }
      path(g,[w*.48,h*.22,w*.39,h*.306,w*.414,h*.28],'#d6f5ff6b');
      glint(g,w*.39,h*.305,3,'white');
    } else {
      for(let i=0;i<4;i++){
        g.fillStyle=leg?'#ffba9099':'#ffdba177';g.fillRect(x-rad,y+rad*(.12+i*.23),rad*2,rad*.045*(i+1));
      }
      for(let i=0;i<4;i++) {
        const bx=w*.34+i*h*.046,by=h*(.29-.02*i)+Math.sin(i*3)*5;
        const q=h*(.01+rng()*.01);
        g.strokeStyle='#2144629e';g.lineWidth=1.15;
        g.beginPath();g.moveTo(bx-q*1.3,by);g.quadraticCurveTo(bx-q*.44,by-q*.2,bx,by+q*.56);
        g.quadraticCurveTo(bx+q*.33,by-q*.45,bx+q*1.6,by-q*.44);g.stroke();
      }
    }
    // Wisps and cloud banks, drawn behind the skyline.
    for(let i=0;i<(night?6:13);i++){
      const cx=rng()*w,cy=h*(.21+rng()*.36),q=(.04+rng()*.095)*Math.min(w,h*1.4);
      g.save();g.translate(cx,cy);g.scale(q,q*.34);g.globalAlpha=(night?.12:.36)*(.4+rng()*.6);
      g.fillStyle=night?'#f1dcff':'#fff5d8';
      g.beginPath();g.moveTo(-1.7,0);
      g.bezierCurveTo(-1,-.1,-.93,-.72,-.55,-.53);
      g.bezierCurveTo(-.33,-1.76,.36,-1.5,.53,-.51);
      g.bezierCurveTo(1,-.68,1.12,-.15,1.74,0);
      g.fill();g.restore();
    }
    for(let line=0;line<2;line++){
      const pts=[-3,horizon];
      for(let px=-3;px<w+30;px+=Math.max(10,h*.05)){
        pts.push(px,h*(.519+.066*line+.046*Math.sin(px/h*10+line)+rng()*.064));
      }
      pts.push(w+3,horizon);
      path(g,pts,line?p.far:p.ridge);
    }
    g.fillStyle=grad(g,horizon,h,[p.water,p.ink,'#08172c']);g.fillRect(0,horizon,w,h-horizon);
    for(let i=0;i<120;i++){
      const u=rng()*w;
      g.fillStyle=Math.abs(u-x)<rad*1.4?'#ffdc9877':'#aeecff44';
      g.fillRect(u,horizon+rng()*h*.23,2+rng()*h*.12,.45+rng());
    }
  }
  function paintTown(g,p,leg) {
    const rand=random(142+leg), unit=h/280, base=h*.718;
    g.save();g.translate(0,base);g.scale(unit,unit);
    const span=tileW/unit;
    // Harbour cranes, a suspension bridge and a lit observation tower.
    function crane(x,height) {
      const lattice=p.city;
      g.save();g.translate(x,0);
      path(g,[-8,0,-3,-height,4,-height,9,0],null,lattice,3);
      path(g,[-27,-height+10,0,-height-16,57,-height+10],null,lattice,1.3);
      path(g,[-27,-height+10,57,-height+10],null,lattice,4);
      path(g,[39,-height+10,39,-height+31,36,-height+34,40,-height+38,43,-height+35],null,lattice,1.7);
      g.fillStyle=lattice;g.fillRect(-24,-height+9,13,12);g.fillRect(2,-height+10,10,7);
      disk(g,0,-height-16,1.7,'#ff856f');g.restore();
    }
    if(leg===0) {crane(span*.17,71);crane(span*.57,58);crane(span*.84,78)}
    if(leg===1){
      const x=span*.29, y=x+170;
      g.lineWidth=2;g.strokeStyle=p.city;g.beginPath();
      g.moveTo(x-112,-19);g.quadraticCurveTo(x-67,-20,x,-103);g.quadraticCurveTo(x+85,19,y,-103);
      g.quadraticCurveTo(y+67,-20,y+112,-19);g.stroke();
      g.fillStyle=p.city;g.fillRect(x-127,-30,420,6);
      for(const a of [x,y]){g.fillRect(a-5,-106,10,106);disk(g,a,-106,2,'#ffcd91')}
      for(let i=1;i<17;i++)g.fillRect(x+i*10,-28,1,-75+244*(i/17)*(1-i/17));
    }
    if(leg===2){
      for(const x of [span*.21,span*.72]){
        const height=x<span*.4?107:79;
        path(g,[x-9,0,x-2,-height,x+2,-height,x+9,0],p.city);
        path(g,[x,-height,x,-height-25],null,p.city,2);
        box(g,x-12,-height+3,24,11,4,p.city);box(g,x-11,-height+5,22,2,1,p.glow);
        halo(g,x,-height-25,8,'#ff6786aa');disk(g,x,-height-25,1.8,'#ff7597');
      }
    }
    for(let k=0;k<2;k++){
      let x=0;
      while(x<span){
        const ww=9+rand()*25, hh=8+rand()*(k?26:51);
        g.fillStyle=k?p.ink:p.city;g.fillRect(x,-hh,ww,hh+2);
        if(rand()>.42)g.fillRect(x+4,-hh-5,ww*.4,7);
        if(rand()>.4){g.fillRect(x+ww*.4,-hh-12,1,14);disk(g,x+ww*.4,-hh-12,1,'#ffc58c')}
        g.fillStyle='#ace4ff16';g.fillRect(x,-hh,ww*.36,hh);
        for(let yy=-hh+4;yy<-1;yy+=5.7)for(let xx=x+3;xx<x+ww-3;xx+=5.2) {
          if(rand()<(leg===2?.6:.26)){g.fillStyle=rand()>.42?'#ffdf97b0':'#a8eaff77';g.fillRect(xx,yy,2.7,2.8)}
        }
        x+=ww+1+rand()*5;
      }
    }
    g.fillStyle=p.ink;g.fillRect(0,0,span,3);
    g.restore();
  }
  function resize(leg) {
    const resolution=Math.min(2,devicePixelRatio||1);
    if(!dirty && leg===theme && resolution===d)return;
    const rect=canvas.getBoundingClientRect();
    if(rect.width<2||rect.height<2)return;
    dirty=false;
    const key=[rect.width,rect.height,resolution,leg].join('/');
    if(key===cacheKey)return;
    cacheKey=key;theme=leg;
    w=rect.width;h=rect.height;d=resolution;
    canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    floor=h*.813;
    sx=Math.min(w/434,Math.max(.78,h/196),1.55);
    sy=Math.max(.19,Math.min(sx,(floor-(h<150?20:36))/185));
    size=Math.min(sx*1.18,sy*1.27,1.55);
    tileW=Math.ceil(Math.max(w,h*2.48));
    sky=layer(w,g=>paintSky(g,palettes[leg],leg));
    town=layer(tileW,g=>paintTown(g,palettes[leg],leg));
  }

  function platform(x0,x1,p) {
    if (x1<0||x0>w) return;
    const a=Math.max(-4,x0),b=Math.min(w+4,x1),span=b-a;
    c.save();c.translate(0,floor);
    c.beginPath();c.rect(a,0,span,h-floor);c.clip();
    c.fillStyle=grad(c,0,h-floor,[p.beam,p.ink,'#081426']);c.fillRect(a,0,span,h-floor);
    c.fillStyle=grad(c,0,12*size,[p.top,p.beam]);
    c.fillRect(a,0,span,11*size);
    c.fillStyle='#e2fff9';c.fillRect(a,0,span,2.3*size);
    c.fillStyle='#021b39';c.fillRect(a,11*size,span,3*size);
    for(let x=x0+Math.max(0,Math.floor(-x0/(74*sx)))*74*sx;x<x1 && x<w+80;x+=74*sx) {
      path(c,[x+6*sx,15*size,x+40*sx,h-floor,x+73*sx,15*size],null,'#061e3e9e',6*size);
      path(c,[x+6*sx,15*size,x+40*sx,h-floor,x+73*sx,15*size],null,p.beam,1.3*size);
      c.fillStyle='#0c335975';c.fillRect(x,3*size,1.6*size,8*size);
      box(c,x+7*sx,5*size,23*sx,3*size,size,'#0d3850');
      box(c,x+9*sx,5.5*size,18*sx,2*size,size,p.glow);
      disk(c,x+65*sx,7*size,1.6*size,p.ink);
    }
    for (const edge of [x0,x1-17*sx]) if (edge>-40 && edge<w+40) {
      c.fillStyle='#19304d';c.fillRect(edge,0,17*sx,h-floor);
      for(let j=0;j<6;j++)path(c,[edge,j*12*size+6*size,edge+17*sx,j*12*size],null,'#ffb342',4.2*size);
      c.fillStyle='#fff1b2';c.fillRect(edge,0,17*sx,2.4*size);
    }
    c.restore();
  }
  function hazard(o,x,t) {
    const width=o.w*sx, height=o.h*sy;
    if (!o.h) {
      const cx=x+width/2;
      const glow=grad(c,floor-15*size,h,['#fd276900','#cf2e6733','#fd265299']);
      c.fillStyle=glow;c.fillRect(x,floor-15*size,width,h-floor+15*size);
      for(let i=0;i<7;i++){
        const f=(t*.67+i*.37)%1;
        disk(c,x+((i*31.3)%100)/100*width,h-(h-floor)*f,(1-f)*2.4*size,'#ffe6a4');
      }
      c.save();c.translate(cx,floor+8*size);c.scale(size,size);
      for(let i=0;i<2;i++)path(c,[-8,i*7,0,5+i*7,8,i*7],null,i?'#ff8d7a':'#fff1cb',2.7);
      c.restore();return;
    }
    c.save();c.translate(x,floor-height);
    const st=Math.max(.95,size*1.4);
    c.lineJoin='round';
    box(c,-3*size,height-5*size,width+6*size,5*size,1.4*size,'#301b39');
    box(c,0,0,width,height-2*size,3*size,grad(c,0,height,['#ff9764','#fa4051','#aa1f47']),'#762442',st);
    c.save();c.beginPath();c.rect(2*size,7*size,width-4*size,height-14*size);c.clip();
    for(let j=-5;j<7;j++){
      const xx=j*17*size;
      path(c,[xx,0,xx+height*.66,height],null,'#ffefd8',7.5*size);
    }
    c.restore();
    box(c,size,size,width-2*size,3.5*size,size,'#ffe3a0');
    for (const xx of [4*size,width-4*size])disk(c,xx,height-5*size,1.3*size,'#57193c');
    c.restore();
  }
  function marker(o,X,active,armed,t) {
    const x=X(o.marker),a=X(o.start),b=X(o.end),span=b-a;
    const lit=active||armed;
    const col=o.wide?'#c49bff':'#51ffcf',edge=o.wide?'#402575':'#05485a';
    c.save();c.translate(a,floor);c.lineCap='round';c.lineJoin='round';
    if(lit) {
      c.fillStyle=grad(c,0,-47*size,[col+'bf',col+'00']);
      c.fillRect(0,-47*size,span,47*size);
    }
    box(c,0,-5*size,span,10*size,3*size,edge,lit?'white':col,1.5*size);
    const n=Math.max(3,Math.floor(span/(10*size)));
    for(let j=0;j<n;j++){
      const u=(j+.42)/n;
      c.globalAlpha=lit?1:.52+.45*Math.pow(Math.max(0,Math.cos(u*4-t*6)),2);
      path(c,[span*u-1.8*size,-2.4*size,span*u+1.8*size,0,span*u-1.8*size,2.4*size],
        null,lit&&j%2?'#ffffff':col,2*size);
    }
    c.globalAlpha=1;
    c.translate(x-a,(-18-Math.sin(t*6)*2)*size);
    c.scale(size,size);
    if(lit)halo(c,0,-3,30,col+'bd');
    if(o.wide)c.rotate(Math.PI*.235);
    for(let i=0;i<(o.wide||armed?2:1);i++){
      const pts=[-8,-i*8,0,-6-i*8,8,-i*8];
      path(c,pts,null,'#0f314e',6.4);path(c,pts,null,lit?'white':col,3.6);
    }
    c.restore();
  }
  function star(x,y,r,t) {
    c.save();c.translate(x,y);
    halo(c,0,0,r*2.3,'#ffdf6c88');
    c.rotate(Math.sin(t*3)*.12);
    const pts=[];
    for(let i=0;i<10;i++) {
      const a=-Math.PI/2+i*Math.PI/5,k=i%2?.52*r:r;
      pts.push(Math.cos(a)*k,Math.sin(a)*k);
    }
    c.lineJoin='round';
    path(c,pts,'#e58111','#a85721',3.2*size);
    c.translate(0,-size*1.5);
    path(c,pts,grad(c,-r,r,['#fff9a1','#ffda33','#ff9700']),'#fff8c4',1.15*size);
    path(c,[0,-r*.92,0,0,-.45*r,-.17*r],'#fff7b1');
    if (Math.cos(t*4)>.4)glint(c,r*.69,-r*.6,r*.36,'white');
    c.restore();
  }
  function landingPad(x,lit,t) {
    const half=core.padRadius*sx;
    c.save();c.translate(x,floor);
    halo(c,0,-4,half*1.8,lit?'#fff68adf':'#ffca4366');
    const gold=grad(c,-6*size,2*size,lit?['#ffffff','#fffa8b','#ffa00c']:['#fff5b0','#ffbb29','#c7670b']);
    box(c,-half,-5*size,half*2,8*size,3*size,gold,'#71461d',1.3*size);
    path(c,[-half+3,-4*size,half-3,-4*size],null,'#fffddd',1.6*size);
    for(const sign of [-1,1]) {
      const a=sign*half;
      path(c,[a,0,a,-12*size],null,'#6c371e',3*size);
      path(c,[a,0,a,-12*size],null,'#ffda64',1.8*size);
      glint(c,a,-12*size,(lit?5:3)*size,'#fff6aa');
    }
    if(lit) {
      c.fillStyle=grad(c,0,-46*size,['#ffdd5877','#ffdd5800']);
      c.fillRect(-half,-46*size,2*half,46*size);
    } else {
      const yy=(-12+Math.sin(t*4)*1.2)*size;
      disk(c,0,yy,6.2*size,'#7f481b');
      disk(c,0,yy,5.2*size,'#ffdf61');
      disk(c,0,yy,3.4*size,'#b2620b');
      disk(c,0,yy,1.6*size,'#ffffc2');
    }
    c.restore();
  }
  function trajectory(x,r,plan,t) {
    const collision=plan.status==='hit' || plan.status==='pit';
    const color=collision?'#ff7a72':plan.status==='gold'?'#ffe64d':'#aaffee';
    const duration=plan.stop/core.HZ;
    const ex=x+duration*plan.vx*sx;
    const ey=floor-Math.max(0,core.arc(plan.origin,plan.vy,duration))*sy;
    c.save();c.lineCap='round';
    c.beginPath();
    for(let j=0;j<=36;j++) {
      const time=duration*j/36;
      const py=floor-22*size-Math.max(0,core.arc(plan.origin,plan.vy,time))*sy;
      c.lineTo(x+time*plan.vx*sx,py);
    }
    c.lineWidth=3.7*size;c.strokeStyle='#112a509c';c.stroke();
    c.setLineDash([3.2*size,6.8*size]);c.lineDashOffset=-t*24;
    c.strokeStyle=color;c.lineWidth=2.8*size;c.stroke();c.setLineDash([]);
    c.translate(Math.min(w-11*size,ex),ey-22*size);c.scale(size,size);
    if(collision){
      disk(c,0,0,10.6,'#9d142b');path(c,[-4,-4,4,4],null,'white',2.4);path(c,[4,-4,-4,4],null,'white',2.4);
    } else {
      box(c,-9,-10,18,31,4,'#0e32599e',color,1.9);
      box(c,-5.4,-19,10.8,8,2,'#0e3259cc',color,1.7);
      c.beginPath();c.ellipse(0,22,15,3,0,0,TAU);c.lineWidth=1.9;c.strokeStyle=color;c.stroke();
      if(plan.status==='gold')path(c,[-5,6,-1,10,6,1],null,color,2.7);
    }
    c.restore();
  }
  function brakeDial(x,y,r) {
    const radius=30*size, angle=r.angle-Math.PI/2;
    c.save();c.translate(x,y);c.lineCap='round';
    c.beginPath();c.arc(0,0,radius,0,TAU);
    c.strokeStyle='#0d223ea0';c.lineWidth=5.4*size;c.stroke();
    c.beginPath();c.arc(0,0,radius,-Math.PI/2-.165*TAU,-Math.PI/2+.165*TAU);
    c.strokeStyle=r.angle<TAU*.18?'#a4dbd585':'#29f4ac';c.lineWidth=4*size;c.stroke();
    const dx=Math.cos(angle)*radius,dy=Math.sin(angle)*radius;
    disk(c,dx,dy,5.5*size,'#073945');
    disk(c,dx,dy,4*size,core.inGreen(r)?'#a2ff9b':'#ffffff');
    c.restore();
  }
  function brakeTarget(x,v) {
    const risk=v.status==='pit'||v.status==='hit';
    const color=risk?'#ff7769':v.status==='gold'?'#ffe74f':'#b5fff4';
    c.save();
    c.translate(x+v.vx*v.stop/core.HZ*sx,floor-6*size);
    c.scale(size,size);c.lineJoin='round';
    halo(c,0,-6,17,color+'8a');
    path(c,[-7,-13,7,-13,0,-3],color,'#193455',2);
    path(c,[-7,0,7,0],null,color,2.2);
    c.restore();
  }
  function linkArrows(x,y,wide,t) {
    // Place the cue behind the bottle so the next obstacle stays visible.
    const color=wide?'#d9b5ff':'#62ffdb';
    const radius=Math.max(9,11*size);
    c.save();
    c.translate(Math.max(radius*1.35,x-43*size),y-2-Math.sin(t*14)*2*size);
    c.scale(radius/11,radius/11);
    if(wide)c.rotate(Math.PI*.235);
    halo(c,0,0,23,color+'ab');
    c.lineJoin='round';c.lineCap='round';
    for(const dy of [-4,5]){
      const pts=[-7,dy+3,0,dy-3,7,dy+3];
      path(c,pts,null,'#082c4b',7);
      path(c,pts,null,dy<0?'#fff':color,3.7);
    }
    c.restore();
  }
  function gate(x,finish) {
    c.save();c.translate(x,floor);
    const hh=Math.min(floor-34,124*size);
    const hue=finish?'#ffdc63':'#72ffdc';
    path(c,[0,0,0,-hh],null,'#1c3658',5*size);
    path(c,[-size,0,-size,-hh],null,hue,1.6*size);
    disk(c,0,-hh,3.6*size,hue);
    c.translate(2,-hh+3);c.scale(size,size);
    if(finish) {
      for(let i=0;i<6;i++)for(let j=0;j<4;j++){
        c.fillStyle=(i+j)%2?'#192a49':'#fff9de';c.fillRect(i*6,j*6,6.3,6.3);
      }
    } else {
      path(c,[0,0,34,0,26,10,34,20,0,20],hue);
      path(c,[7,15,12,9,16,12,21,5],null,'#074963',2.8);
    }
    c.restore();
  }
  function bottle(x,y,r,t,fall,press) {
    const lift = r.jump ? 0 : Math.sin(t*15)*.045;
    const squash=fall?0:Math.max(0,1-(r.tick-r.landed)/13,press*.66);
    const a=r.angle+lift+fall*5.6-press*.105;
    if(r.jump && !fall && !reduced.matches) {
      if(r.tick>lastTick)trail.push({x:r.x,y:r.y,at:r.tick});
      while(trail.length && r.tick-trail[0].at>14)trail.shift();
      for(const pt of trail){
        const f=1-(r.tick-pt.at)/14;
        c.globalAlpha=.24*f;
        disk(c,x-(r.x-pt.x)*sx,y+(r.y-pt.y)*sy,(3+10*f)*size,
          r.chain>=3&&f<.68?'#ffec84':pale);
      }
      c.globalAlpha=1;
    } else trail.length=0;
    lastTick=r.tick;
    c.save();
    c.translate(x,y+squash*4*size);
    c.rotate(a);c.scale(size*(1+squash*.12),size*(1-squash*.16));
    const glass=new Path2D();
    glass.moveTo(-5.5,-17);glass.lineTo(-5.5,-13);
    glass.bezierCurveTo(-5.5,-9,-10,-10,-10,-5);
    glass.lineTo(-10,18);glass.quadraticCurveTo(-10,22,-6,22);
    glass.lineTo(6,22);glass.quadraticCurveTo(10,22,10,18);
    glass.lineTo(10,-5);glass.bezierCurveTo(10,-10,5.5,-9,5.5,-13);glass.lineTo(5.5,-17);glass.closePath();
    c.lineJoin='round';c.lineWidth=3;c.strokeStyle='#103257';c.stroke(glass);
    c.fillStyle=grad(c,-10,10,[ink,'#fcffff','#d4f3ff',pale,deep],true);c.fill(glass);
    c.save();c.clip(glass);
    c.fillStyle=grad(c,1,22,[pale,ink,deep]);c.beginPath();
    c.moveTo(-12,1);c.quadraticCurveTo(0,Math.cos(a)*4,12,0);c.lineTo(12,24);c.lineTo(-12,24);c.fill();
    path(c,[-11,16,11,16],null,'#ffffff8a',1);
    for(let j=0;j<3;j++)disk(c,j*4-3,17+Math.cos(t+j)*1.5,.82,'#fff6');
    c.fillStyle=grad(c,-10,10,[deep,ink,ink,deep],true);c.fillRect(-12,-3.5,24,14);
    path(c,[-11,-3.4,11,-3.4],null,'#ffffffbc',1);
    path(c,[-11,10.5,11,10.5],null,'#ffffffde',1);
    path(c,[1,-2,-5,4,0,4,-2,9,5,2,1,2,3,-2], '#fffbd4');
    box(c,-8.2,-8,2.7,27,1.3,'#ffffff92');
    c.restore();
    c.lineWidth=1.1;c.strokeStyle='white';c.stroke(glass);
    box(c,-6.8,-22,13.6,6.1,1.4,deep,'#163254',1.5);
    box(c,-6.8,-22,13.6,2.4,1.1,pale);
    for(let gx=-4.7;gx<=5;gx+=2.5)path(c,[gx,-20,gx,-17],null,'#fff9',.8);
    c.restore();
  }

  function effect(type,r,value) {
    if (!['star','land','finish','gate','fall','respawn','flip','brake','bank','link'].includes(type))return;
    const s=type==='star'?core.stars[value]:null;
    effects.push({type,at:r.tick,x:s?s.x:r.x,y:s?s.y:r.y+6,extra:value});
  }
  function paintEffects(r,cam) {
    effects=effects.filter(e=>r.tick-e.at<70);
    for(const e of effects){
      const f=Math.max(0,(r.tick-e.at)/70);
      const x=(e.x-cam)*sx,y=floor-e.y*sy;
      const star=e.type==='star'||e.type==='bank'&&e.extra.gold,bad=e.type==='fall',big=e.type==='finish'||e.type==='gate';
      if(!reduced.matches){
        if(e.type==='link'){
          const spread=Math.min(1,f*2.4);
          c.save();c.globalAlpha=1-spread;
          c.strokeStyle='#befff6';c.lineWidth=(3-2*spread)*size;
          c.beginPath();c.ellipse(x,y,(12+42*spread)*size,(4+10*spread)*size,0,0,TAU);c.stroke();
          c.restore();continue;
        }
        const count=big?27:star?9:6;
        c.globalAlpha=1-f;
        for(let i=0;i<count;i++){
          const a=TAU*i/count;
          const len=(6+f*(big?152:star?50:26))*size;
          const dx=Math.cos(a)*len,dy=Math.sin(a)*len*(big||star?1:.42)-f*12+f*f*16;
          const col=bad?'#ff7f72':star?(i%2?'#ffeb69':'white'):(i%2?pale:'white');
          glint(c,x+dx,y+dy,(1-f)*4.2*size,col);
        }
        c.globalAlpha=1;
      }
    }
  }
  // Extrapolate just the remaining fraction of a 10 ms tick for display.
  // Collision, scoring, inputs and peer replays stay on integer ticks.
  function pose(r,part) {
    if(r.fall||core.ended(r)||core.gripping(r))return r;
    if(!(part>0&&part<1))part=0;
    const tick=r.tick+part,age=tick-r.lift;
    const x=Math.min(core.FINISH,r.x+part*(r.jump?r.vx:core.legs[r.leg].speed)/core.HZ);
    const y=r.jump?Math.max(0,core.arc(r.origin,r.vy,age/core.HZ)):0;
    let angle=r.angle;
    if(r.jump&&!r.braked) angle=r.turnStart+(r.turns*TAU-r.turnStart)*age/r.airtime;
    if(r.braked&&!reduced.matches){
      const duration=Math.min(9,r.lift+r.airtime-r.brakeAt);
      const f=Math.min(1,(tick-r.brakeAt)/duration);
      angle+=(r.brakeFrom-angle)*(1-f)**2;
    }
    return {...r,tick,x,y,angle};
  }
  function draw(state,ms,{idle=false,plan=null,brake=null,link=null,part=0,cue=null,press=0}) {
    const r=pose(state,part);
    resize(r.leg);
    if (!sky)return;
    const t=reduced.matches ? .5 : ms/1000;
    const p=palettes[theme];
    // Follow changes of horizontal speed over a few frames. Ground motion
    // stays 1:1 and a rewind, resync or respawn resets the visual offset.
    const dt=(r.tick-lastTick)/core.HZ;
    if(lastTick<0||dt<0||dt>.25||r.x<previousX||r.fall||reduced.matches)lead=0;
    else if(dt>0) {
      const extra=r.x-previousX-core.legs[r.leg].speed*dt;
      lead=clamp((lead+extra)*Math.exp(-dt/.085),-7,12);
    }
    previousX=r.x;
    const origin=Math.min(.184*w,152);
    const cam=Math.min(r.x-lead-origin/sx,core.FINISH-w*.70/sx);
    const X=x=>(x-cam)*sx;
    c.setTransform(d,0,0,d,0,0);
    c.drawImage(sky,0,0,w,h);
    const shift=reduced.matches?0:((r.x-lead)*.23*sx)%tileW;
    c.drawImage(town,-shift,0,tileW,h);
    if(shift>tileW-w)c.drawImage(town,tileW-shift,0,tileW,h);
    let left=-400;
    for(const o of core.hazards)if(!o.h){
      platform(X(left),X(o.x),p);
      left=o.x+o.w;
    }
    platform(X(left),X(core.FINISH+1700),p);
    for (const end of [core.legs[1].at,core.legs[2].at,core.FINISH]) {
      const xx=X(end);
      if(xx>-65&&xx<w+40)gate(xx,end===core.FINISH);
    }
    for(const o of core.hazards){
      const x=X(o.x);
      if(X(o.goal)<-40 || X(o.start)>w+36)continue;
      if(X(o.end)>-22)marker(o,X,!r.fall&&!r.jump&&r.x>=o.start&&r.x<=o.end,
        link&&link.x>=o.start&&link.x<=o.end,t);
      if(X(o.goal)<w+40)landingPad(X(o.goal),plan?.status==='gold'&&Math.abs(o.goal-r.x-plan.distance)<=core.padRadius,t);
      if (x<w+8)hazard(o,x,t);
    }
    for(let i=r.starStart;i<core.stars.length;i++){
      const s=core.stars[i],x=X(s.x);
      if(x>w+40)break;
      if(x>-24&&!r.taken[i])star(x,floor-s.y*sy+Math.sin(t*4+i*.8)*2*size,10.8*size,t+i*.67);
    }
    const f=r.fall?(r.tick-r.fall.at)/70:0;
    const x=X(r.x);
    if(plan)trajectory(x,r,plan,t);
    if(brake && brake.distance>22)brakeTarget(x,brake);
    if(!r.fall?.pit) {
      c.fillStyle='#00163577';c.beginPath();
      c.ellipse(x,floor-1,(16-r.y*.056)*size,3.5*size,0,0,TAU);c.fill();
    }
    let bx=x,by=floor-r.y*sy-22*size;
    if(r.fall) {
      if(r.fall.pit){by+=f*f*215*size;bx+=f*27*size}
      else {bx-=f*50*size;by-=Math.sin(f*Math.PI)*37*size}
      c.globalAlpha=clamp(1.6-f*1.8,0,1);
    } else if (idle)by-=Math.max(0,Math.sin(t*3+(orange?2:0)))*1.9*size;
    if(!idle&&!r.jump&&!r.fall&&!reduced.matches) {
      c.save();c.translate(bx,by);c.scale(size,size);
      const glow=r.chain>1?'#ffea86':pale;
      for(let j=0;j<3;j++){
        const u=(t*3+j*.37)%1,len=(r.chain>1?38:22)*u;
        c.globalAlpha=(1-u)*.82;
        path(c,[-8-len,4+j*7,-25-len,4+j*7],null,glow,1.8);
      }
      c.restore();
    }
    if(link&&!r.fall) {
      const dest=X(link.x);
      c.save();c.translate(bx,floor);
      halo(c,0,-16*size,32*size,'#6affff91');
      if(dest-bx>22*size) {
        c.setLineDash([3*size,5*size]);c.lineDashOffset=-t*36;
        path(c,[10*size,-8*size,dest-bx,-8*size],null,'#e8fffd',2*size);
      }
      c.restore();
    }
    bottle(bx,by,r,t,f,reduced.matches?0:press);
    if(!orange && r.jump && !r.fall && !r.braked && !plan)brakeDial(bx,by,r);
    if(cue)linkArrows(bx,by,cue.wide,t);
    c.globalAlpha=1;
    paintEffects(r,cam);
    if(r.fall && !reduced.matches){
      const v=grad(c,0,h,['#fa405101','#fa405114','#fa405154']);
      c.fillStyle=v;c.fillRect(0,0,w,h);
    }
  }
  return { draw, effect, reset(){effects=[];trail=[];lastTick=-1;dirty=true} };
}
