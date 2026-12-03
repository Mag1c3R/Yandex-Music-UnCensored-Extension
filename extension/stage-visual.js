/* Atmosphere Stage: original local-only canvas renderer.
   Spectrum values are supplied by the tab-audio analyser. This module owns no
   audio, network, DOM mutation except canvas size, timers, or animation loop. */
(()=>{
 'use strict';
 const TAU=Math.PI*2, N=120, MAX_BINS=48, MAX_PIXELS=3200000;
 const clamp=(n,min=0,max=1)=>typeof n==='number'&&Number.isFinite(n)?Math.min(max,Math.max(min,n)):min;
 const lerp=(a,b,t)=>a+(b-a)*t;
 const circle=Array.from({length:N},(_,i)=>{const a=i/N*TAU-Math.PI/2;return [Math.cos(a),Math.sin(a)]});
 const getColor=value=>typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)?value:'#c5efa1';
 const rgba=(hex,alpha)=>`rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${clamp(alpha)})`;
 const white=(alpha)=>`rgba(255,255,255,${clamp(alpha)})`;
 const sample=(values,t)=>{
  const count=values.length;if(!count)return 0;
  const x=clamp(t)*(count-1),index=Math.floor(x);
  return lerp(values[index],values[Math.min(count-1,index+1)],x-index);
 };
 // Decorative dust placement uses a fixed seed; it never simulates a beat.
 const dust=Array.from({length:42},(_,i)=>{
  const fract=n=>n-Math.floor(n);
  return {a:TAU*fract(Math.sin((i+1)*127.1)*43758.5453),
   r:.335+.146*fract(Math.sin((i+7)*311.7)*19487.123),
   d:.65+1.25*fract(Math.sin((i+9)*61.7)*35812.736),
   alpha:.13+.29*fract(Math.sin((i+13)*91.9)*15894.31)};
 });
 function create(canvas){
  let ctx;try{ctx=canvas?.getContext?.('2d',{alpha:true})}catch{}
  let destroyed=false,prevTime=null,phase=0,smoothEnergy=0,previousMode='',lastWidth=0,lastHeight=0;
  const smooth=new Float32Array(MAX_BINS);
  let motion;try{motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')}catch{}
  function resetResponse(){smooth.fill(0);smoothEnergy=0;phase=0;prevTime=null}
  function ring(x,y,r,width,color){
   if(!(r>0))return;
   ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  }
  function bloom(x,y,innerR,r,color,a){
   if(!(r>innerR&&r>0))return;
   const g=ctx.createRadialGradient(x,y,innerR,x,y,r);
   g.addColorStop(0,rgba(color,a*.26));g.addColorStop(.48,rgba(color,a));g.addColorStop(1,rgba(color,0));
   ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function particles(cx,cy,s,color,amount,live){
   for(let i=0;i<dust.length;i++){
    const p=dust[i],band=sample(smooth,i/(dust.length-1));
    const radius=s*(p.r+(live?band*.013*amount:0));
    const angle=p.a+(live?phase*(i%2===0?1:-1)*.025:0);
    const x=cx+Math.cos(angle)*radius,y=cy+Math.sin(angle)*radius;
    ctx.beginPath();ctx.arc(x,y,p.d*(s/600)*(1+(live?band*.55*amount:0)),0,TAU);
    ctx.fillStyle=rgba(color,p.alpha*(.55+amount*.36)+(live?band*.24:0));ctx.fill();
   }
  }
  // Curved closed paths from a mirrored FFT profile. Mirroring keeps both
  // sides balanced while actual input frequencies still determine each peak.
  function spectrumPath(cx,cy,base,range){
   const points=new Array(N);
   for(let i=0;i<N;i++){
    const folded=i<N/2?i/(N/2):(N-i)/(N/2);
    const power=sample(smooth,folded);
    // Slight adjacent-bin smoothing removes needle spikes without inventing motion.
    const p=(power*.68+sample(smooth,folded-.013)*.16+sample(smooth,folded+.013)*.16);
    const r=base+range*p;
    points[i]=[cx+circle[i][0]*r,cy+circle[i][1]*r];
   }
   const last=points[N-1];ctx.beginPath();ctx.moveTo((last[0]+points[0][0])*.5,(last[1]+points[0][1])*.5);
   for(let i=0;i<N;i++){
    const a=points[i],b=points[(i+1)%N];ctx.quadraticCurveTo(a[0],a[1],(a[0]+b[0])*.5,(a[1]+b[1])*.5);
   }
   ctx.closePath();
  }
  function orbit(cx,cy,s,color,amount,live){
   const base=s*.32,e=live?smoothEnergy*amount:0,amp=live?amount:0;
   const unit=Math.max(.7,s/620);
   bloom(cx,cy,s*.25,s*.495,color,.12+.17*e);
   ring(cx,cy,s*.304,.8*unit,rgba(color,.20));
   ring(cx,cy,s*.332,.8*unit,rgba(color,.17));
   ring(cx,cy,s*.407,.6*unit,white(.10));
   // Luminous, softly tapering spectral band. It stays circular without audio.
   const range=s*.075*amp;
   spectrumPath(cx,cy,base+.008*s,range);
   ctx.fillStyle=rgba(color,.08+e*.07);ctx.fill();
   ctx.lineWidth=(5.5+e*5)*unit;ctx.strokeStyle=rgba(color,.09+e*.08);ctx.stroke();
   ctx.lineWidth=(1.9+e*.8)*unit;ctx.strokeStyle=rgba(color,.68+e*.25);ctx.stroke();
   spectrumPath(cx,cy,base-.007*s,range*.62);ctx.lineWidth=.85*unit;ctx.strokeStyle=white(.30+e*.20);ctx.stroke();
   // Sparse spectral rays are linked to bins and only emerge with a real signal.
   if(live){
    for(let i=0;i<48;i++){
     const t=i<=24?i/24:(48-i)/24,p=sample(smooth,t)*amount;
     if(p<.08)continue;
     const a=i/48*TAU-Math.PI/2,r1=s*(.356+.066*p),r2=r1+s*.022*p;
     ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1);ctx.lineTo(cx+Math.cos(a)*r2,cy+Math.sin(a)*r2);
     ctx.lineWidth=unit;ctx.strokeStyle=rgba(color,.12+.43*p);ctx.stroke();
    }
   }
  }
  // Native artwork has little or no surrounding gutter. This compact variant
  // draws the true spectral contour within the existing circular edge, with
  // no filled center or extra artwork; it fits a canvas the size of the cover.
  function nativeOrbit(cx,cy,s,color,amount,live){
   const e=live?smoothEnergy*amount:0,amp=live?amount:0,unit=Math.max(.7,s/450);
   const base=s*.421,range=s*.048*amp;
   ring(cx,cy,s*.489,.85*unit,rgba(color,.36));
   spectrumPath(cx,cy,base,range);
   ctx.lineWidth=(5.4+e*3.1)*unit;ctx.strokeStyle='rgba(0,0,0,.42)';ctx.stroke();
   ctx.lineWidth=(4.2+e*2.7)*unit;ctx.strokeStyle=rgba(color,.22+e*.25);ctx.stroke();
   ctx.lineWidth=(1.65+e*.8)*unit;ctx.strokeStyle=rgba(color,.88+e*.1);ctx.stroke();
   spectrumPath(cx,cy,base+.009*s,range*.90);ctx.lineWidth=.65*unit;ctx.strokeStyle=white(.55+e*.23);ctx.stroke();
  }
  function edgeDust(cx,cy,s,color,amount,live,mode){
   for(let i=0;i<24;i++){
    const p=dust[i],band=sample(smooth,i/23),a=p.a+(live?phase*.018*(i%2?1:-1):0);
    const dx=Math.cos(a),dy=Math.sin(a),edge=mode==='pulse'?1/Math.max(Math.abs(dx),Math.abs(dy)):1;
    const r=s*(.466+(p.r-.335)*.10+(live?band*.009*amount:0))*edge;
    ctx.beginPath();ctx.arc(cx+dx*r,cy+dy*r,Math.max(.5,s/450)*p.d*(live?1+band*.4:1),0,TAU);
    ctx.fillStyle=rgba(color,p.alpha*.6+(live?band*.35:0));ctx.fill();
   }
  }
  function pulse(cx,cy,s,color,amount,live){
   const e=live?smoothEnergy*amount:0;
   bloom(cx,cy,s*.19,s*.495,color,.13+.24*e);
   // Four delicate corner brackets avoid the central square artwork, gently
   // opening and intensifying with the measured signal (not wall-clock time).
   const half=s*(.35+.027*e),len=s*(.055+.013*e),round=s*.018,unit=Math.max(.7,s/620);
   for(const [sx,sy] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    const x=cx+sx*half,y=cy+sy*half;
    ctx.beginPath();ctx.moveTo(x-sx*len,y);ctx.lineTo(x-sx*round,y);ctx.quadraticCurveTo(x,y,x,y-sy*round);ctx.lineTo(x,y-sy*len);
    ctx.lineWidth=3.5*unit;ctx.strokeStyle=rgba(color,.07+.11*e);ctx.stroke();
    ctx.lineWidth=1.1*unit;ctx.strokeStyle=rgba(color,.42+.43*e);ctx.stroke();
   }
  }
  function clear(){if(!ctx)return;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width||0,canvas.height||0)}
  function render(frame={}){
   if(destroyed||!ctx||!canvas)return false;
   const rect=canvas.getBoundingClientRect?.(),w=rect?.width,h=rect?.height;
   if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return false;
   const dpr=clamp(globalThis.devicePixelRatio||1,1,2);
   const ratio=Math.min(dpr,Math.sqrt(MAX_PIXELS/(w*h)),4096/w,4096/h);
   const width=Math.max(1,Math.floor(w*ratio)),height=Math.max(1,Math.floor(h*ratio));
   if(width!==lastWidth||height!==lastHeight){canvas.width=width;canvas.height=height;lastWidth=width;lastHeight=height}
   frame=frame&&typeof frame==='object'?frame:{};
   const mode=frame.mode==='pulse'||frame.mode==='orbit'?frame.mode:'cover';
   const color=getColor(frame.accent),amount=clamp(frame.intensity??65,0,100)/100;
   const supplied=frame.bins;
   const bins=Array.isArray(supplied)||(ArrayBuffer.isView(supplied)&&typeof supplied.slice==='function')
    ?Array.from(supplied.slice(0,MAX_BINS),v=>clamp(v)):[];
   const energy=clamp(frame.energy),reduced=motion?.matches===true;
   const live=frame.active===true&&!reduced&&amount>0&&(energy>.002||bins.some(v=>v>.002));
   if(previousMode!==mode){resetResponse();previousMode=mode}
   if(live){
    const t=globalThis.performance?.now?.()??Date.now(),dt=prevTime===null?16:clamp(t-prevTime,0,100);
    for(let i=0;i<smooth.length;i++){
     const target=sample(bins,i/(smooth.length-1)),current=smooth[i];
     smooth[i]=prevTime===null?target:lerp(current,target,1-Math.exp(-dt/(target>current?40:140)));
    }
    smoothEnergy=prevTime===null?energy:lerp(smoothEnergy,energy,1-Math.exp(-dt/(energy>smoothEnergy?48:155)));
    phase=(phase+Math.max(energy,0)*amount*dt/1000)%1000;prevTime=t;
   }else resetResponse();
   clear();ctx.setTransform(width/w,0,0,height/h,0,0);ctx.lineJoin='round';ctx.lineCap='round';
   const cx=w/2,cy=h/2,s=Math.min(w,h);
   if(mode==='orbit'){if(frame.nativeEdge===true)nativeOrbit(cx,cy,s,color,amount,live);else orbit(cx,cy,s,color,amount,live)}
   else if(mode==='pulse'&&frame.nativeEdge!==true)pulse(cx,cy,s,color,amount,live);
   // Cover-only remains a calm, unanimated background; particles are optional.
   else if(frame.particles===true&&!reduced)bloom(cx,cy,s*.26,s*.495,color,.065);
   if(frame.particles===true&&!reduced){if(frame.nativeEdge===true&&mode!=='cover')edgeDust(cx,cy,s,color,amount,live,mode);else if(frame.nativeEdge!==true)particles(cx,cy,s,color,amount,mode==='cover'?false:live)}
   return true;
  }
  function destroy(){if(destroyed)return;clear();resetResponse();destroyed=true;ctx=null;}
  return Object.freeze({render,destroy});
 }
 globalThis.FKStageVisual=Object.freeze({create});
})();
