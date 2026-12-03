/* Native My Wave background cleanup. Suppress only verified native decoration;
   never replace artwork, add DOM, alter hit targets or touch the audio player. */
(()=>{
 'use strict';
 const WAVE='[data-fc-wave="on"]',SHELL='[data-fc-wave-shell="on"]',ATTR='data-fc-wave-decoration';
 const EXACT='[class*="VibePage_vibeAnimation"], [class*="VibePage_bigCardPanelBackground__"], [class*="VibePage_bigCardPanelBackground_visible__"], [class*="VibeWidgetAnimation_root"], [class*="VibeCanvas"], [class*="VibeAnimation_root__"], [class*="VibeAnimation_root_visible__"]';
 const FALLBACK='canvas, svg, [class*="Background"], [class*="background"], [class*="Backdrop"], [class*="backdrop"], [class*="Animation"], [class*="Gradient"], [class*="gradient"], [class*="Shader"], [class*="shader"], [aria-hidden="true"], [style*="pointer-events"]';
 const PROTECTED='button, a, input, select, textarea, video, audio, [role="button"], [role="link"], [role="slider"], [role="menuitem"], [role="switch"], [role="checkbox"], [contenteditable="true"], [tabindex]:not([tabindex="-1"]), [data-fc-owned], [class*="VibeArtistCover_root"], [class*="VibePage_artistCover__"], [class*="VibePage_albumCover__"], [class*="VibePlayerBar_root"], [class*="VibePlayerControls_root"], [class*="VibePage_wheel__"], [class*="PlayerBarDesktop_root"], [class*="PlayerBarDesktopWithBackgroundProgressBar_root"], [data-test-id="VIBE_PLAYERBAR"], [data-test-id="PLAYERBAR_DESKTOP"], [class*="FullscreenPlayerDesktop_root"], [data-test-id="FULLSCREEN_PLAYER_MODAL"]';
 const PLAYER_BLOCK='[class*="VibePage_playerBlock__"]';
 let marked=new Set(),timer=null,suspended=false,observer=null;
 let forced;try{forced=globalThis.matchMedia?.('(forced-colors: active)')}catch{}
 const active=()=>!suspended&&!document.hidden&&forced?.matches!==true&&document.documentElement?.getAttribute('data-fc-theme')==='on';
 function find(selector,scope=document,limit=180){try{return Array.from(scope.querySelectorAll(selector)).slice(0,limit)}catch{return []}}
 function rect(el){
  try{if(!el||el.hidden||el.isConnected===false||el.getClientRects&&!el.getClientRects().length)return null;
   const st=globalThis.getComputedStyle?.(el);if(!st||st.display==='none'||st.visibility==='hidden')return null;
   const {left,top,width,height}=el.getBoundingClientRect();if(![left,top,width,height].every(Number.isFinite)||width<1||height<1)return null;
   return {left,top,right:left+width,bottom:top+height,width,height};
  }catch{return null}
 }
 function coverage(a,b){if(!a||!b)return 0;return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))/(b.width*b.height)}
 function inPositionedLayer(node,scope){for(let el=node,i=0;el&&el!==scope&&i<5;el=el.parentElement||el.parentNode,i++){const pos=globalThis.getComputedStyle?.(el)?.position;if(pos==='absolute'||pos==='fixed')return true}return false}
 function canDecorate(node,scope,waveBox,scopeBox,known){
  if(node===scope||node===document.body||node===document.documentElement)return false;
  try{
   if(node.matches?.(WAVE)||node.matches?.(SHELL)||node.closest?.(PROTECTED)||find(PROTECTED,node,1).length)return false;
   // A confirmed background may sit inside the broad playerBlock layout,
   // but the wrapper itself and unknown children are never hidden.
   if(node.matches?.(PLAYER_BLOCK)||find(PLAYER_BLOCK,node,1).length||!known&&node.closest?.(PLAYER_BLOCK))return false;
   const tag=String(node.tagName||'').toUpperCase(),box=rect(node),st=globalThis.getComputedStyle?.(node);
   if(!box||!st||box.width<48||box.height<48)return false;
   // Meaningful copy cannot be a purely decorative background. A canvas has
   // no visible DOM text; a decorative SVG may have only title/desc metadata.
   if(tag!=='CANVAS'&&String(node.textContent||'').trim()!=='')return false;
   const positioned=inPositionedLayer(node,scope),inert=st.pointerEvents==='none';
   const large=box.width>=220&&box.height>=180&&(coverage(box,waveBox)>=.64||coverage(box,scopeBox)>=.58);
   // Exact VibePage background/animation slots are confirmed native CSS
   // decoration (including pseudo-elements). Their class never licenses
   // hiding controls, text or a clickable artist portrait.
   if(known){
    const name=String(node.className?.baseVal||node.className||'');
    if(/VibePage_(?:vibeAnimation|bigCardPanelBackground(?:_visible)?__)/.test(name))return positioned||inert;
    return (positioned||inert)&&large;
   }
   // Conservative fallback for class-hash churn: full-sized, positioned,
   // already pointer-transparent art only. Never infer from an arbitrary IMG,
   // interactive wrapper, controls or a small canvas (e.g. our spectrum).
   if(!large||!inert||!positioned)return false;
   if(tag==='CANVAS'||tag==='SVG')return true;
   return tag==='DIV'&&typeof st.backgroundImage==='string'&&st.backgroundImage!=='none'&&st.backgroundImage.trim()!=='';
  }catch{return false}
 }
 function clear(){for(const node of marked){if(node.getAttribute(ATTR)==='hidden')node.removeAttribute(ATTR)}marked.clear()}
 function scopes(){
  const roots=find(WAVE,document,8),result=[];
  for(const wave of roots){const box=rect(wave);if(!box||box.width<200||box.height<180)continue;
   const shell=wave.closest?.(SHELL)||wave;const shellBox=rect(shell)||box;
   result.push({scope:wave,waveBox:box,scopeBox:box});if(shell!==wave)result.push({scope:shell,waveBox:box,scopeBox:shellBox})
  }return result
 }
 function inspect(){
  if(!active()){stop();return}
  const next=new Set(),areas=scopes();if(!areas.length){stop();return}
  for(const {scope,waveBox,scopeBox} of areas){
   const known=find(EXACT,scope,80),candidates=find(FALLBACK,scope,220);
   for(const node of known)if(canDecorate(node,scope,waveBox,scopeBox,true))next.add(node);
   for(const node of candidates)if(!next.has(node)&&canDecorate(node,scope,waveBox,scopeBox,false))next.add(node);
  }
  for(const node of marked)if(!next.has(node)&&node.getAttribute(ATTR)==='hidden')node.removeAttribute(ATTR);
  for(const node of next)if(node.getAttribute(ATTR)!=='hidden')node.setAttribute(ATTR,'hidden');
  marked=next;
 }
 function stop(){if(timer!==null){clearInterval(timer);timer=null}clear()}
 function sync(){if(!active()||!scopes().length){stop();return}inspect();if(timer===null)timer=setInterval(inspect,800)}
 function visibility(){if(document.hidden)stop();else sync()}
 function pagehide(){suspended=true;stop()}
 function pageshow(){suspended=false;sync()}
 // Listen only to our theme/surface markers, not the site's per-frame DOM
 // updates. Bounded polling exists only on a visible themed My Wave surface.
 try{observer=new MutationObserver(sync);observer.observe(document,{subtree:true,attributes:true,attributeFilter:['data-fc-theme','data-fc-wave','data-fc-wave-shell']})}catch{}
 document.addEventListener('DOMContentLoaded',sync,{once:true});document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',pagehide);window.addEventListener('pageshow',pageshow);window.addEventListener('resize',sync);forced?.addEventListener?.('change',sync);sync();
})();
