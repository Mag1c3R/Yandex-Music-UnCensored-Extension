/* Native Atmosphere • in-place enhancement of existing player artwork only.
   No panel, duplicate image, body overlay, audio ownership or page API hooks. */
(()=>{
 'use strict';
 const FULL='[class*="FullscreenPlayerDesktop_root__"], [data-test-id="FULLSCREEN_PLAYER_MODAL"], [data-testid="FULLSCREEN_PLAYER_MODAL"]';
 const FULL_ART='[class*="FullscreenPlayerDesktopPoster_cover__"]';
 const VIBE='[class*="VibePage_root__"], [class*="VibeBlock_root__"]';
 const VIBE_ART='[class*="VibePage_albumCover__"]:not([class*="VibePage_albumCover_hidden__"]), [data-test-id="VIBE_ALBUM_COVER"], [data-testid="VIBE_ALBUM_COVER"]';
 const BAR='[data-test-id="PLAYERBAR_DESKTOP_COVER_CONTAINER"], [data-testid="PLAYERBAR_DESKTOP_COVER_CONTAINER"], [class*="PlayerBarDesktop_coverContainer__"], [class*="PlayerBarDesktopWithBackgroundProgressBar_coverContainer__"], [class*="VibePlayerBar_root__"], [data-test-id="VIBE_PLAYERBAR"]';
 const FULL_WRAPPER='[class*="FullscreenPlayerDesktopPoster_root__"]';
 const CONTROL='button,a[href],input,select,textarea,[role="button"],[role="link"],[role="slider"],[contenteditable="true"],h1,h2,h3,[role="heading"],[class*="FullscreenPlayerDesktopContent_title__"],[class*="FullscreenPlayerDesktopContent_artists__"],[class*="FullscreenPlayerDesktopContent_syncLyricsContent__"],[class*="FullscreenPlayerDesktopControls_root__"],[class*="FullscreenPlayerDesktopContent_slider__"],[class*="VibePage_entityMetaBody__"],[class*="VibePlayerbarTimecodeContent_trackName__"],[class*="VibePlayerbarTrackName_trackNameText__"],[class*="VibePlayerbarMeta_trackNameText__"],[class*="VibePlayerControls_root__"]';
 const CDN=new Set(['music-avatars.music.yandex.net','avatars.yandex.net','avatars.mds.yandex.net','avatars.mdst.yandex.net','avatars.mds.yandex.com','avatars.mdst.yandex.com']);
 const unit=v=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):0;
 let timer=null,stale=null,last=null,enabled=false,suspended=false,particles=false,changed=new Set(),observer=null,scrollTimer=null,lastPath=null,lastPreset=null;
 let decorated=new Map(),ring=null,blurSurface=null,blurClass=null;
 let motion,forced;try{motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');forced=globalThis.matchMedia?.('(forced-colors: active)')}catch{}
 const html=()=>document.documentElement;
 const visible=()=>!document.hidden&&!suspended;
 const desktop=()=>Number(globalThis.innerWidth)>=800&&Number(globalThis.innerHeight)>=460;
 const active=()=>enabled&&visible()&&desktop()&&forced?.matches!==true&&html()?.getAttribute('data-fc-theme')==='on';
 function approvedCover(value){
  if(typeof value!=='string'||value.length>2048||/[\u0000-\u001f\u007f\\]/.test(value))return '';
  try{const u=new URL(value,location.href||location.origin);if(u.protocol!=='https:'||u.port||u.username||u.password||(!CDN.has(u.hostname)&&u.origin!==location.origin))return '';
   if(!/^\/get-music-(?:content|user|misc)\//i.test(u.pathname)&&!(u.origin===location.origin&&/^\/(?:cover|covers|images\/covers)\//i.test(u.pathname)))return '';
   u.hash='';return u.href;
  }catch{return ''}
 }
 const assetKey=url=>url.replace(/\/\d{1,5}x\d{1,5}(?=\?|$)/,'').split('?')[0];
 function current(){
  let track=null;try{track=globalThis.FKThemeState?.getCurrentTrack?.()||null}catch{}
  const raw=html()?.style.getPropertyValue('--fc-cover')||'',m=/^url\((?:"([^"\n]+)"|'([^'\n]+)'|([^\s()]+))\)$/.exec(raw.trim());
  const url=approvedCover(track?.url)||approvedCover(m&&(m[1]||m[2]||m[3]));return {url,trusted:typeof track?.url==='string'&&track.url.length>0,img:track?.img||null,node:track?.node||track?.img||null,kind:track?.kind||'',source:track?.source||''};
 }
 function rect(el,allowDecorative=false){
  try{if(!el||el.hidden||el.isConnected===false||(!allowDecorative&&el.getAttribute('aria-hidden')==='true')||(el.getClientRects&&!el.getClientRects().length))return null;
   const style=globalThis.getComputedStyle?.(el);if(style&&(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0))return null;
   const {left,top,width,height}=el.getBoundingClientRect();if(![left,top,width,height].every(Number.isFinite)||width<1||height<1)return null;
   return {left,top,width,height,right:left+width,bottom:top+height};
  }catch{return null}
 }
 const viewport=()=>({left:0,top:0,right:innerWidth,bottom:innerHeight});
 const fits=(a,b,pad=0)=>a.left>=b.left+pad&&a.right<=b.right-pad&&a.top>=b.top+pad&&a.bottom<=b.bottom-pad;
 const intersects=(a,b,pad=0)=>a.left<b.right+pad&&a.right>b.left-pad&&a.top<b.bottom+pad&&a.bottom>b.top-pad;
 const square=(x,y,n)=>({left:x-n/2,top:y-n/2,right:x+n/2,bottom:y+n/2,width:n,height:n});
 function find(selector,scope=document,limit=120){try{return Array.from(scope.querySelectorAll(selector)).slice(0,limit)}catch{return []}}
 function exactArtwork(scope,selector,track,kind){
  const choices=[];
  for(const slot of find(selector,scope,18)){
   if(!rect(slot,selector!==BAR)||String(slot.className||'').includes('albumCover_hidden__'))continue;
   const isImage=String(slot.tagName).toUpperCase()==='IMG';const images=isImage?[slot]:find('img',slot,8);
   // Explicit poster/album-cover slots can be background images. They are
   // styled in place only; their own URL is never copied, replaced, or loaded.
   if(!images.length&&selector!==BAR){const st=globalThis.getComputedStyle?.(slot);if(st?.backgroundImage&&st.backgroundImage!=='none'&&!slot.matches?.(CONTROL)&&!find(CONTROL,slot,1).length)images.push(slot)}
   for(const node of images){
    let r=rect(node,selector!==BAR);if(r&&node.getAttribute('data-fc-native-scale')==='on'&&mode()==='pulse'&&node.offsetWidth>0&&node.offsetHeight>0){const w=node.offsetWidth,h=node.offsetHeight,left=r.left+(r.width-w)/2,top=r.top+(r.height-h)/2;r={left,top,width:w,height:h,right:left+w,bottom:top+h}}if(!r||r.width<28||r.height<28||r.width/r.height<.8||r.width/r.height>1.25||!fits(r,viewport()))continue;
    if(node.closest?.('[class*="VibePage_artistCover__"],[class*="VibeArtistCover_root__"],[class*="VibePage_wheel__"]'))continue;
    const src=approvedCover(node.currentSrc||node.src),match=node===track.img||!!(src&&track.url&&assetKey(src)===assetKey(track.url));
    // Generic bar may include recommendation art. Only decorate its matching
    // current artwork unless we have the exact native desktop cover container.
    if(selector===BAR&&!match&&slot.getAttribute('data-test-id')!=='PLAYERBAR_DESKTOP_COVER_CONTAINER')continue;
    const score=(match?1000000:0)+r.width*r.height;
    choices.push({node,slot,scope,r,kind:r.width>=140&&r.height>=140&&kind!=='compact'?'large':'compact',score})
   }
  }
  choices.sort((a,b)=>b.score-a.score);return choices[0]||null
 }
 function snapshotArtwork(track){
  const node=track.node;if(!node||!track.trusted||node.isConnected===false)return null;
  try{
   if(node.closest?.('[class*="VibePage_artistCover__"],[class*="VibeArtistCover_root__"],[class*="VibePage_wheel__"],[data-test-id="VIBE_ARTIST_COVER"],[data-testid="VIBE_ARTIST_COVER"],[data-fc-owned]'))return null;
   const tag=String(node.tagName||'').toUpperCase();if(!['IMG','DIV','SPAN'].includes(tag)||tag!=='IMG'&&(node.matches?.(CONTROL)||find(CONTROL,node,1).length||String(node.textContent||'').trim()))return null;
   let r=rect(node,true);if(r&&node.getAttribute('data-fc-native-scale')==='on'&&mode()==='pulse'&&node.offsetWidth>0&&node.offsetHeight>0){const w=node.offsetWidth,h=node.offsetHeight,left=r.left+(r.width-w)/2,top=r.top+(r.height-h)/2;r={left,top,width:w,height:h,right:left+w,bottom:top+h}}
   if(!r||r.width<28||r.height<28||r.width/r.height<.8||r.width/r.height>1.25||!fits(r,viewport()))return null;
   let scope=null;const api=globalThis.FKThemeState;
   for(const surface of [api?.getFullscreenRoot?.(),api?.getWaveRoot?.(),api?.getWaveShell?.()])if(surface&&surface.contains?.(node)){scope=surface;break}
   if(!scope){scope=node.closest?.(FULL)||node.closest?.(VIBE)||node.closest?.(BAR);}
   if(!scope||!rect(scope))return null;
   // Theme's selected native node (incl. background/lazy variants) is preferred
   // to guessing from classes. No URL is assigned to it, and no DOM is added.
   return {node,slot:node,scope,r,kind:r.width>=140&&r.height>=140&&track.kind!=='player'?'large':'compact',score:2000000}
  }catch{return null}
 }
 function nativeArtwork(){
  const track=current(),chosen=snapshotArtwork(track);if(chosen)return [chosen];const full=find(FULL,document,10).filter(n=>!!rect(n));
  if(full.length){for(const scope of full){const selected=exactArtwork(scope,FULL_ART,track,'large')||exactArtwork(scope,FULL_WRAPPER,track,'large');if(selected)return [selected]}return []}
  for(const scope of find(VIBE,document,12)){if(!rect(scope))continue;const selected=exactArtwork(scope,VIBE_ART,track,'large');if(selected)return [selected]}
  const compact=exactArtwork(document,BAR,track,'compact');return compact?[compact]:[]
 }
 // Apply blur only on the existing native surface with an unused pseudo and
 // a verified local containing block. No native position/size/overflow is edited.
 function clearBlur(){if(blurSurface?.getAttribute('data-fc-art-blur')==='on'){blurSurface.removeAttribute('data-fc-art-blur');blurSurface.removeAttribute('data-fc-art-blur-position')}blurSurface=null;blurClass=null}
 function sameArea(a,b){return !!a&&!!b&&Math.abs(a.left-b.left)<=4&&Math.abs(a.top-b.top)<=4&&Math.abs(a.right-b.right)<=4&&Math.abs(a.bottom-b.bottom)<=4}
 function canBlur(el){
  try{
   const r=rect(el),st=globalThis.getComputedStyle?.(el);if(!r||!st||r.width<300||r.height<240||r.width>innerWidth*1.35||r.height>innerHeight*1.35||r.width*r.height>innerWidth*innerHeight*1.5)return false;
   // Existing native pseudo content is never replaced. Once our own marker is
   // active its generated pseudo is expected; class changes force revalidation.
   if(el!==blurSurface){const pseudo=globalThis.getComputedStyle?.(el,'::before');const value=pseudo?.content;if(value&&value!=='none'&&value!=='normal')return false;}
   const transformed=ps=>!!(ps.transform&&ps.transform!=='none'||ps.filter&&ps.filter!=='none'||ps.perspective&&ps.perspective!=='none'||/(?:layout|paint|strict|content)/.test(ps.contain||''));
   if(['relative','absolute','fixed','sticky'].includes(st.position)||transformed(st))return 'absolute';
   if(st.position!=='static')return false;
   // A static native shell can use a fixed pseudo only for a viewport-sized
   // surface with a matching fixed containing block; do not make it relative.
   let absBlock=null,fixedBlock=null;
   for(let p=el.parentElement||el.parentNode,pn=0;p&&pn<12;p=p.parentElement||p.parentNode,pn++){
    const ps=globalThis.getComputedStyle?.(p);if(!ps)break;
    if(!fixedBlock&&transformed(ps))fixedBlock=p;
    if(!absBlock&&(ps.position&&ps.position!=='static'||transformed(ps)))absBlock=p;
   }
   if(sameArea(r,viewport())&&(!fixedBlock||sameArea(r,rect(fixedBlock))))return 'fixed';
   return absBlock&&sameArea(r,rect(absBlock))?'absolute':false;
  }catch{return false}
 }
 function syncBlur(){
  if(!active()||html()?.getAttribute('data-fc-has-cover')!=='on'){clearBlur();return}
  const api=globalThis.FKThemeState;let desired=null;try{desired=api?.getFullscreenRoot?.()||api?.getWaveShell?.()||find('[data-fc-fullscreen="on"], [data-fc-wave-shell="on"]',document,2)[0]||null}catch{}
  if(blurSurface&&(blurSurface!==desired||blurClass!==String(blurSurface.className||'')))clearBlur();
  const placement=desired&&canBlur(desired);if(!placement){clearBlur();return}
  if(blurSurface!==desired){clearBlur();desired.setAttribute('data-fc-art-blur','on');blurSurface=desired;blurClass=String(desired.className||'')}
  if(desired.getAttribute('data-fc-art-blur-position')!==placement)desired.setAttribute('data-fc-art-blur-position',placement)
 }
 function removeRing(){if(!ring)return;try{ring.visual?.destroy()}catch{}ring.canvas?.remove();if(ring.promoted&&ring.host?.getAttribute('data-fc-native-ring-host')==='on')ring.host.removeAttribute('data-fc-native-ring-host');ring=null}
 function removeMarks(){for(const [node,kind] of decorated){if(node.getAttribute('data-fc-native-cover')===kind)node.removeAttribute('data-fc-native-cover');if(node.getAttribute('data-fc-native-scale')==='on')node.removeAttribute('data-fc-native-scale')}decorated.clear()}
 function drop(){removeRing();removeMarks()}
 function neutral(){last=null;if(stale!==null){clearTimeout(stale);stale=null}html()?.style.removeProperty('--fc-native-energy')}
 function mode(){const m=html()?.getAttribute('data-fc-stage-mode');return m==='orbit'||m==='pulse'?m:'cover'}
 function safeRingHost(candidate){
  if(candidate.kind!=='large')return null;
  // Compact spectral contour follows the existing image's inside edge. No
  // gutter is required, so tight native lyrics/title layouts remain intact.
  const {node,slot,scope,r}=candidate;let parent=node.parentElement||node.parentNode;
  const size=Math.round(Math.min(r.width,r.height)),area=square(r.left+r.width/2,r.top+r.height/2,size);
  if(size>980||!fits(area,viewport(),0))return null;
  for(let i=0;parent&&parent!==scope&&i<4;i++,parent=parent.parentElement||parent.parentNode){
   if(parent===document.body||parent===html()||String(parent.tagName).toUpperCase()==='PICTURE')continue;
   const structural=String(parent.className||'').includes('FullscreenPlayerDesktopPoster_root__')||String(parent.className||'').includes('VibePage_albumCover__');
   if(parent!==slot&&!structural)continue;
   const b=rect(parent),st=globalThis.getComputedStyle?.(parent);if(!b||!st||parent.matches?.(CONTROL))continue;
   if(Math.abs(b.width-r.width)>6||Math.abs(b.height-r.height)>6||Math.abs(b.left-r.left)>3||Math.abs(b.top-r.top)>3)continue;
   if(find(CONTROL,parent,16).length)continue;
   let promoted=ring?.host===parent&&ring.promoted===true;
   if(st.position==='static'){
    // An exact structural wrapper may be made relative in-place, but only
    // when it is a simple artwork slot with no prepositioned descendants.
    if(!structural||find('*',parent,48).some(el=>el!==ring?.canvas&&globalThis.getComputedStyle?.(el)?.position!=='static'))continue;
    promoted=true;
   }else if(!['relative','absolute','fixed','sticky'].includes(st.position))continue;
   const blocks=find(CONTROL,scope,180).filter(el=>el!==node&&el!==parent&&!(el.contains?.(node)&&rect(el)?.width<=r.width+10&&rect(el)?.height<=r.height+10));
   if(blocks.some(el=>{const box=rect(el);return box&&intersects(area,box,1)}))return null;
   return {host:parent,size,node,promoted}
  }return null
 }
 function render(){
  if(!active()){neutral();drop();clearBlur();return}
  const root=html(),preset=mode(),raw=root.style.getPropertyValue('--fc-stage-intensity'),intensity=raw===''?.65:unit(Number(raw)),accent=root.style.getPropertyValue('--fc-accent').trim();
  const live=last&&Date.now()-last.time<=850&&motion?.matches!==true&&preset!=='cover';
  const energy=live?last.energy*intensity:0;
  if(energy>.002)root.style.setProperty('--fc-native-energy',energy.toFixed(3));else root.style.removeProperty('--fc-native-energy');
  if(!ring?.visual)return;
  try{ring.visual.render({mode:preset,bins:live?last.bins:[],energy:live?last.energy:0,accent:/^#[a-f\d]{6}$/i.test(accent)?accent:'#c5efa1',intensity:intensity*100,particles:particles&&motion?.matches!==true,nativeEdge:true,active:!!live})}catch{}
 }
 function mountRing(candidate){
  const target=safeRingHost(candidate);if(!target||!globalThis.FKStageVisual?.create){removeRing();return}
  if(ring&&ring.canvas?.isConnected&&ring.host===target.host&&ring.node===target.node&&ring.size===target.size)return;
  removeRing();if(target.promoted){target.host.setAttribute('data-fc-native-ring-host','on');if(globalThis.getComputedStyle?.(target.host)?.position!=='relative'){target.host.removeAttribute('data-fc-native-ring-host');return}}const canvas=document.createElement('canvas');canvas.setAttribute('data-fc-owned','native-spectrum');canvas.setAttribute('aria-hidden','true');canvas.setAttribute('inert','');canvas.style.setProperty('width',target.size+'px');canvas.style.setProperty('height',target.size+'px');
  target.host.append(canvas);const cleanup=()=>{canvas.remove();if(target.promoted&&target.host.getAttribute('data-fc-native-ring-host')==='on')target.host.removeAttribute('data-fc-native-ring-host')};try{const visual=globalThis.FKStageVisual.create(canvas);if(!visual){cleanup();return}ring={...target,canvas,visual}}catch{cleanup()}
 }
 function inspect(){
  if(!active()){neutral();drop();clearBlur();return}
  syncBlur();const preset=mode();if(lastPath!==location.pathname||lastPreset!==preset){if(lastPath!==location.pathname)neutral();lastPath=location.pathname;lastPreset=preset}
  if(preset==='cover'){drop();render();return}
  const selected=nativeArtwork(),next=selected[0];
  for(const [node,kind] of decorated)if(!next||node!==next.node||kind!==next.kind){if(node.getAttribute('data-fc-native-cover')===kind)node.removeAttribute('data-fc-native-cover');if(node.getAttribute('data-fc-native-scale')==='on')node.removeAttribute('data-fc-native-scale');decorated.delete(node)}
  if(next){if(!decorated.has(next.node)){next.node.setAttribute('data-fc-native-cover',next.kind);decorated.set(next.node,next.kind);
   // Individual scale property does not overwrite native transform. Preserve
   // existing scale effects and do not scale a native interactive wrapper.
   const st=globalThis.getComputedStyle?.(next.node),isImg=String(next.node.tagName).toUpperCase()==='IMG';
   if(isImg&&(!st?.scale||st.scale==='none'||st.scale==='1'))next.node.setAttribute('data-fc-native-scale','on')
   }if(preset==='orbit'||preset==='pulse'&&particles)mountRing(next);else removeRing()
  }else removeRing();
  render()
 }
 function pause(){if(timer!==null){clearInterval(timer);timer=null}if(scrollTimer!==null){clearTimeout(scrollTimer);scrollTimer=null}lastPath=null;lastPreset=null;neutral();drop();clearBlur()}
 function resume(){if(!enabled||!visible()){pause();return}inspect();if(timer===null)timer=setInterval(inspect,400)}
 function handleVisibility(){if(visible())resume();else pause()}
 function onPageHide(){suspended=true;pause()}
 function onPageShow(){suspended=false;resume()}
 function onFrame(message){
  if(!active()){neutral();drop();clearBlur();return}
  if(message?.active!==true||!Array.isArray(message.bins)||!message.bins.length){neutral();render();return}
  last={bins:message.bins.slice(0,48).map(unit),energy:unit(message.energy),time:Date.now()};
  if(stale!==null)clearTimeout(stale);stale=setTimeout(()=>{stale=null;neutral();render()},850);render()
 }
 function apply(values){
  if(Object.prototype.hasOwnProperty.call(values,'themeEnabled'))enabled=values.themeEnabled===undefined||values.themeEnabled===true;
  if(Object.prototype.hasOwnProperty.call(values,'stageParticles'))particles=values.stageParticles===true;
  if(enabled)resume();else pause()
 }
 globalThis.FKNativeAtmosphere=Object.freeze({active,onFrame});
 document.addEventListener('visibilitychange',handleVisibility);window.addEventListener('pagehide',onPageHide);window.addEventListener('pageshow',onPageShow);
 window.addEventListener('resize',()=>{if(enabled)inspect()});window.addEventListener('scroll',()=>{if(decorated.size&&scrollTimer===null)scrollTimer=setTimeout(()=>{scrollTimer=null;inspect()},100)},{passive:true,capture:true});
 motion?.addEventListener?.('change',()=>render());forced?.addEventListener?.('change',()=>inspect());
 function attach(){if(observer||!html())return;try{observer=new MutationObserver(()=>{if(enabled)resume();else pause()});observer.observe(html(),{attributes:true,attributeFilter:['data-fc-theme','data-fc-stage-mode','data-fc-has-cover']})}catch{}}
 attach();document.addEventListener('DOMContentLoaded',()=>{attach();if(enabled)resume()},{once:true});
 chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;const patch={};for(const k of ['themeEnabled','stageParticles'])if(Object.prototype.hasOwnProperty.call(changes,k)){changed.add(k);patch[k]=changes[k].newValue}if(Object.keys(patch).length)apply(patch)});
 chrome.storage.local.get(['themeEnabled','stageParticles']).then(values=>{const patch={};for(const k of ['themeEnabled','stageParticles'])if(!changed.has(k))patch[k]=values?.[k];apply(patch)}).catch(()=>{});
})();
