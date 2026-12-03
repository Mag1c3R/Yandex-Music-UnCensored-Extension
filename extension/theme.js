/* Original isolated-world visual theme. No changes to playback, catalog or page APIs. */
(()=>{
  'use strict';
  const ATTR='data-fc-theme', FULLSCREEN_ATTR='data-fc-fullscreen', WAVE_ATTR='data-fc-wave', WAVE_SHELL_ATTR='data-fc-wave-shell', COVER_ATTR='data-fc-has-cover', MODE_ATTR='data-fc-stage-mode', INTENSITY='--fc-stage-intensity', HOST='fc-atmosphere', VARS=['--fc-accent','--fc-accent-rgb','--fc-cover',INTENSITY,'--fc-cover-fallback','--fc-cover-prev'];
  // An empty cover is a transparent image, not 'none', so -webkit-cross-fade() always has two images.
  const BLANK='linear-gradient(transparent,transparent)', FADE_ATTR='data-fc-fade', FADING_ATTR='data-fc-cover-fade';
  const SETTINGS=['themeEnabled','stageMode','stageIntensity'], changedKeys=new Set();
  let stageMode='cover',stageIntensity=65;
  const PLAYER='[class*="PlayerBar"], [class*="playerBar"], [class*="PlayerControls"], [class*="player-controls"], [data-testid="player" i], [data-testid="player-bar" i], [data-testid="player-controls" i], [data-test-id="player-bar" i], [data-test-id="PLAYERBAR_DESKTOP"]';
  // Known native My Wave surfaces: use the actual album cover, not the artist promo or wheel thumbnails.
  const VIBE='[class*="VibePage_root__"]', VIBE_COVER='[class*="VibePage_albumCover"]:not([class*="VibePage_albumCover_hidden"])', VIBE_BAR='[class*="VibePlayerBar_root"],[data-test-id="VIBE_PLAYERBAR"],[data-testid="VIBE_PLAYERBAR"]';
  const VIBE_TEST_COVER='[data-test-id="VIBE_ALBUM_COVER"],[data-testid="VIBE_ALBUM_COVER"]';
  const BAR_COVER='[data-test-id="PLAYERBAR_DESKTOP_COVER_CONTAINER"],[data-testid="PLAYERBAR_DESKTOP_COVER_CONTAINER"],[class*="PlayerBarDesktop_coverContainer__"],[class*="PlayerBarDesktopWithBackgroundProgressBar_coverContainer__"]';
  const ENTITY_IMAGE='[data-test-id="ENTITY_COVER_IMAGE"],[data-testid="ENTITY_COVER_IMAGE"]';
  const WAVE_ROOTS=[VIBE,'[class*="VibePage_root"]','[class*="VibeWidget_root"]','[class*="MainPage_vibeWidgetContainer"]','[class*="MainPage_vibe__"]','[class*="VibeBlock_root__"]'];
  const WAVE_LAYOUT='[class*="DefaultLayout_rootNewVibe"],[class*="DefaultLayout_rootNewWave"],[class*="DefaultLayout_root__"],[class*="CommonLayout_root__"]';
  const WAVE_KNOWN_SHELL='[class*="DefaultLayout_rootNewVibe"],[class*="DefaultLayout_rootNewWave"]';
  const WAVE_WRAP='[class*="MainPage_vibeWidgetContainer"],[class*="MainPage_vibe__"],[class*="CommonLayout_content__"]';
  const WAVE_PLAY_AREA='[class*="VibePage_playerBlock"],[class*="VibePage_player__"],[class*="VibePlayerBar_root"]';
  const WAVE_EXCLUDE='[class*="VibePage_artistCover"],[class*="VibeArtistCover_root"],[class*="VibePage_wheel"],[class*="VibeCardView_root"],[class*="VibeContext_root"],[class*="VibePage_albumCover_hidden"],[class*="VibePage_player_hidden"],[data-test-id="VIBE_ARTIST_COVER"],[data-testid="VIBE_ARTIST_COVER"]';
  const VIBE_TITLE='[data-test-id="VIBE_PLAYERBAR_TRACK_NAME"],[data-testid="VIBE_PLAYERBAR_TRACK_NAME"],[class*="VibePlayerbarMeta_trackNameText"], [class*="VibePlayerbarTrackName_trackNameText__"], [class*="VibePlayerbarTimecodeContent_trackName__"]';
  const VIBE_ARTIST='[class*="VibePlayerbarMeta_author"], [class*="VibePlayerbarMeta_artists__"]';
  const FULLSCREEN='[class*="FullscreenPlayerDesktop_root__"],[data-test-id="FULLSCREEN_PLAYER_MODAL"],[data-testid="FULLSCREEN_PLAYER_MODAL"]', FULLSCREEN_COVER='[class*="FullscreenPlayerDesktopPoster_cover__"]', FULLSCREEN_POSTER='[class*="FullscreenPlayerDesktopPoster_root__"]';
  const FULLSCREEN_TITLE='[class*="FullscreenPlayerDesktopContent_title__"]', FULLSCREEN_ARTIST='[class*="FullscreenPlayerDesktopContent_artists__"]';
  const CDN=new Set(['avatars.yandex.net','avatars.mds.yandex.net','avatars.mdst.yandex.net','avatars.mds.yandex.com','avatars.mdst.yandex.com','avatars.yandex.ru','avatars.mds.yandex.ru','avatars.mdst.yandex.ru','avatars.yandex.com','music-avatars.music.yandex.net']);
  const FALLBACK=['#d9ff65','#8fe8ff','#b8adff','#ffb4bc','#ffd58a','#8cf2c5','#f4acff','#a2c6ff'];
  let enabled=false,suspended=false,generation=0,interval=null,root=null,host=null,key=null,pending=null,currentTrack=null,fullscreenRoot=null,waveRoot=null,waveShell=null,coverLoad=null,fadeStep='b',fadeTimer=null;
  const paletteCache=new Map();let localTried=new WeakMap();
  function safeCover(raw,visual=false,loaded=false,depth=0){
    // Metadata/lazy candidates never gain the trust of a verified visible native
    // cover. Local blob/raster data and broadened same-origin routes are allowed
    // only for already-displayed artwork, never arbitrary external hosts.
    if(typeof raw!=='string'||!raw.trim()||/[\u0000-\u001f\u007f\\]/.test(raw))return '';
    let value=raw.trim();
    if(/^data:/i.test(value))return visual&&loaded&&value.length>=64&&value.length<=393216&&/^data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value)?value:'';
    if(value.length>4096)return '';
    try{
      if(/^blob:/i.test(value)){
        const u=new URL(value);return visual&&loaded&&u.origin===location.origin?u.href:'';
      }
      const host=/^([A-Za-z0-9.-]+)\//.exec(value);if(host&&CDN.has(host[1].toLowerCase()))value='https://'+value;
      const u=new URL(value,location.href||location.origin),cdn=CDN.has(u.hostname),same=u.origin===location.origin;
      if(u.protocol!=='https:'||u.port||u.username||u.password||(!cdn&&!same))return '';
      const path=u.pathname;
      if(same&&path==='/_next/image'){
        // Next's same-origin image proxy must not be used to cause a request to
        // an arbitrary external URL. Validate the embedded target independently.
        const target=u.searchParams.get('url');if(depth||!target||!safeCover(target,visual,loaded,depth+1))return '';
      }else if(!/^\/get-music-(?:content|user|misc)\//i.test(path)&&!(same&&/^\/(?:cover|covers|images\/covers)\//i.test(path))){
        if(!visual)return '';
        const raster=/\.(?:png|jpe?g|webp|gif|avif)(?:$|\/)/i.test(path);
        const avatar=cdn&&(/^\/get-[a-z0-9-]+\//i.test(path)||path==='/i'&&u.searchParams.has('id'));
        if(!(raster||avatar||loaded===true&&(same||cdn)))return '';
      }
      u.hash='';return u.href;
    }catch{return ''}
  }
  function metadata(){try{return navigator.mediaSession?.metadata||null}catch{return null}}
  function text(v){return typeof v==='string'?v.slice(0,200):''}
  function metadataCover(meta){
    let best='',score=-1;
    // Prefer a moderate-size existing image over huge album-art files.
    for(const entry of Array.isArray(meta?.artwork)?meta.artwork.slice(0,12):[]){
      const url=safeCover(entry?.src);if(!url)continue;
      const size=/^(\d{1,5})x(\d{1,5})$/.exec(entry.sizes||'');
      const extent=size?Math.max(Number(size[1]),Number(size[2])):0;
      const next=extent?2000-Math.abs(400-extent):0;
      if(!best||next>score){best=url;score=next}
    }return best
  }
  function visible(el,art=false){
    try{
      if(!el||el.hidden||el.isConnected===false||(!art&&el.getAttribute('aria-hidden')==='true')||el.getClientRects?.().length===0||el.closest?.(art?'[hidden]':'[hidden],[aria-hidden="true"]'))return false;
      if(typeof getComputedStyle==='function'){
        const style=getComputedStyle(el);if(style.visibility==='hidden'||style.display==='none'||style.opacity==='0')return false;
      }
      return true;
    }catch{return false}
  }
  function identity(raw){
    // Yandex supplies the same CDN cover with different dimension suffixes.
    // Compare those asset identities without treating unrelated hosts as equal.
    if(/^(?:blob:|data:)/i.test(raw))return raw;
    try{const u=new URL(raw);return (CDN.has(u.hostname)?'ym-cover':u.origin)+u.pathname.replace(/\/(?:\d{1,5}x\d{1,5}|orig)\/?$/i,'')+u.search}catch{return raw}
  }
  function resolution(raw){if(/\/orig(?:[/?#]|$)/i.test(raw))return 100000;const size=/\/(\d{1,5})x(\d{1,5})(?:[/?#]|$)/i.exec(raw);return size?Math.max(Number(size[1]),Number(size[2])):0}
  function largerTrackCover(url,kind){
    // CDN's terminal WxH variant is a size selector, not part of the track ID.
    // Only upgrade small, unsigned, square get-music-content artworks; leave
    // other resources/hosts/paths untouched. Reuse the already loaded local img.
    try{const u=new URL(url),size=/\/(\d{2,3})x(\d{2,3})$/i.exec(u.pathname);
      if(!CDN.has(u.hostname)||!/^\/get-music-content\//i.test(u.pathname)||u.search||!size||size[1]!==size[2]||Number(size[1])<24||Number(size[1])>(kind==='fullscreen'?400:200))return url;
      u.pathname=u.pathname.slice(0,-size[0].length)+(kind==='fullscreen'?'/800x800':'/600x600');return safeCover(u.href)||url;
    }catch{return url}
  }
  function srcsetPick(value){
    if(typeof value!=='string'||value.length>16384)return '';
    let best='',weight=-1;
    for(const entry of value.split(',').slice(0,16)){
      const parts=entry.trim().split(/\s+/),raw=parts[0];if(!raw||/^(?:blob:|data:)/i.test(raw))continue;
      const url=safeCover(raw,true,false);if(!url)continue;
      const size=/^(\d+(?:\.\d+)?)([wx])$/.exec(parts[1]||'');const n=size?Number(size[1])*(size[2]==='x'?100:1):resolution(url);
      if(n>weight){weight=n;best=url}
    }return best
  }
  function imgUrl(img){
    const loaded=img.complete===true&&img.naturalWidth>=24&&img.naturalHeight>=24;
    const shown=img.currentSrc||img.src;
    const lazyCandidates=[img.getAttribute?.('data-src'),img.getAttribute?.('data-original'),img.getAttribute?.('data-lazy-src')];
    if(/^data:/i.test(shown||'')){for(const raw of lazyCandidates){const url=safeCover(raw,true,false);if(url)return {url,source:'lazy'}}}
    for(const raw of [img.currentSrc,img.src,img.getAttribute?.('src')]){const url=safeCover(raw,true,loaded&&raw===shown);if(url)return {url,source:'img'}}
    for(const raw of lazyCandidates){const url=safeCover(raw,true,false);if(url)return {url,source:'lazy'}}
    for(const raw of [img.srcset,img.getAttribute?.('srcset'),img.getAttribute?.('data-srcset')]){const url=srcsetPick(raw);if(url)return {url,source:'srcset'}}
    try{for(const src of Array.from(img.closest?.('picture')?.querySelectorAll('source[srcset]')||[]).slice(0,8)){
      const media=src.getAttribute?.('media');if(media&&typeof matchMedia==='function'&&!matchMedia(media).matches)continue;
      const url=srcsetPick(src.srcset||src.getAttribute?.('srcset'));if(url)return {url,source:'srcset'}
    }}catch{}return null
  }
  function eligibleBox(node,kind){
    if(!visible(node,true)||node.closest?.(WAVE_EXCLUDE))return null;
    const box=node.getBoundingClientRect?.(),w=box?.width||node.naturalWidth,h=box?.height||node.naturalHeight;
    if(w<24||h<24||w/h<.65||w/h>1.55)return null;
    if(kind.startsWith('vibe-')&&(w>200||h>200))return null;
    if(typeof getComputedStyle==='function'){try{let parent=node.parentElement||node.parentNode;for(let n=0;parent&&n<6;n++,parent=parent.parentElement||parent.parentNode){const s=getComputedStyle(parent);if(s.display==='none'||s.visibility==='hidden'||s.opacity==='0')return null}}catch{}}
    if(box&&Number.isFinite(box.bottom)&&typeof innerHeight==='number'&&(box.bottom<=0||box.top>=innerHeight||(kind==='player'&&box.bottom<innerHeight*.55)))return null;
    if(box&&Number.isFinite(box.right)&&typeof innerWidth==='number'&&(box.right<=0||box.left>=innerWidth))return null;
    return box||{width:w,height:h}
  }
  function addCandidate(found,candidate){
    const id=identity(candidate.url),prior=found.get(id);
    if(!prior||(candidate.score||0)>(prior.score||0)||((candidate.score||0)===(prior.score||0)&&(!prior.img?.complete&&candidate.img?.complete||resolution(candidate.url)>resolution(prior.url))))found.set(id,candidate)
  }
  function collectImage(found,img,kind,score=0){
    if(!eligibleBox(img,kind))return;const item=imgUrl(img);if(!item)return;
    addCandidate(found,{...item,img,node:img,kind,score});
  }
  function imagesIn(roots,kind){
    const found=new Map();let count=0;
    try{for(const area of roots){
      if(count++>=20)break;if(!visible(area,true)||area.closest?.(WAVE_EXCLUDE))continue;
      if(area.tagName==='IMG')collectImage(found,area,kind);
      let inspected=0;for(const img of area.querySelectorAll('img')){if(inspected++>=20)break;collectImage(found,img,kind)}
    }}catch{}return found
  }
  function cssImage(value){
    if(typeof value!=='string'||value.length>400000||value==='none')return '';
    const urls=[];const re=/url\(\s*(?:"([^"\\]+)"|'([^'\\]+)'|([^()"'\\\s]+))\s*\)/gi;let m;
    while((m=re.exec(value))&&urls.length<12){const url=safeCover(m[1]||m[2]||m[3],true,'css');if(url)urls.push(url)}
    if(!urls.length)return '';
    const ids=new Set(urls.map(identity));if(ids.size===1)return urls.sort((a,b)=>resolution(b)-resolution(a))[0];
    // Different layer images are ambiguous. A CSS image-set is a list of
    // alternate renditions; choose its first valid candidate if identities vary.
    if(/^(?:-webkit-)?image-set\(/i.test(value.trim()))return urls[0];
    return ''
  }
  function collectBackground(found,node,kind,score=0){
    if(typeof getComputedStyle!=='function'||!eligibleBox(node,kind))return;
    try{
      const style=getComputedStyle(node),url=cssImage(style.backgroundImage);
      if(url){addCandidate(found,{url,img:null,node,kind,source:'background',score});return}
      for(const pseudo of ['::before','::after']){
        const p=getComputedStyle(node,pseudo);if(!p||!p.content||p.content==='none'||p.content==='normal'||p.display==='none'||p.visibility==='hidden'||p.opacity==='0')continue;
        const u=cssImage(p.backgroundImage)||cssImage(p.content);if(u){addCandidate(found,{url:u,img:null,node,kind,source:'pseudo',score});return}
      }
    }catch{}
  }
  function backgroundImages(roots,kind,nested=true){
    const found=new Map();let inspected=0;
    for(const area of Array.from(roots).slice(0,16)){try{
      if(!visible(area,true)||area.closest?.(WAVE_EXCLUDE))continue;
      collectBackground(found,area,kind);if(!nested)continue;
      // Actual cover slot can be a wrapper, with the background image on a
      // nested visual span/div or a pseudo-element of that nested element.
      for(const node of area.querySelectorAll('*')){if(inspected++>=80)break;collectBackground(found,node,kind)}
    }catch{}}return found
  }
  function allIn(roots,selector,limit=24){
    const out=[];for(const area of roots){try{if(!area||!visible(area))continue;if(area.matches?.(selector)&&!out.includes(area))out.push(area);for(const node of area.querySelectorAll(selector)){if(out.length>=limit)break;if(!out.includes(node))out.push(node)}}catch{}}
    return out.slice(0,limit)
  }
  function waveScopes(wave){
    if(!wave)return [];
    let shell=wave;try{shell=wave.closest?.(WAVE_LAYOUT)||wave.closest?.(WAVE_WRAP)||wave}catch{}
    return shell===wave?[wave]:[wave,shell]
  }
  function geometryAnchor(scopes){
    const title=allIn(scopes,VIBE_TITLE,12);for(const el of title){const b=el.getBoundingClientRect?.();if(visible(el)&&Number.isFinite(b?.left)&&Number.isFinite(b?.right)&&Number.isFinite(b?.top)&&Number.isFinite(b?.bottom)&&b.width>4&&b.height>4)return {x:(b.left+b.right)/2,y:(b.top+b.bottom)/2,kind:'title'}}
    for(const el of allIn(scopes,VIBE_BAR,12)){const b=el.getBoundingClientRect?.();if(visible(el)&&Number.isFinite(b?.left)&&Number.isFinite(b?.right)&&Number.isFinite(b?.top)&&b.width>20)return {x:(b.left+b.right)/2,y:b.top,kind:'bar'}}
    return null
  }
  function geometryScore(node,box,anchor){
    const b=node.getBoundingClientRect?.();if(!b||b.width<30||b.height<30||b.width>200||b.height>200||b.width/b.height<.70||b.width/b.height>1.42)return null;
    const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2;
    const viewportWidth=typeof innerWidth==='number'?innerWidth:box.width,screenLeft=typeof innerWidth==='number'?0:box.left;
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<screenLeft+viewportWidth*.46||x>box.right-box.width*.025||x<box.left||y<box.top+box.height*.28||y>box.bottom-box.height*.04)return null;
    if(!anchor)return 0; // Without a native anchor, do not guess between two different covers.
    const dx=Math.abs(x-anchor.x),dy=anchor.y-y,expected=Math.max(42,b.height*.72);
    if(dx>Math.max(180,box.width*.18)||dy < -Math.min(35,b.height*.35)||dy>box.height*.32)return null;
    return 100-Math.min(60,dx*.32)-Math.min(42,Math.abs(dy-expected)*.22)+(node.closest?.(WAVE_PLAY_AREA)?12:0)
  }
  function scopedGeometryImages(wave){
    const found=new Map(),scopes=waveScopes(wave);if(!scopes.length)return found;
    const shell=scopes.at(-1),box=shell.getBoundingClientRect?.();if(!box||box.width<300||box.height<200)return found;
    const anchor=geometryAnchor(scopes);let inspected=0;
    // The current player may be a sibling of VibePage root. Exact shell is
    // bounded here: no document-wide image or arbitrary URL scan.
    try{for(const node of shell.querySelectorAll('img,div,span,a,picture')){
      if(inspected++>=900)break;if(!visible(node,true)||node.closest?.(WAVE_EXCLUDE))continue;
      const score=geometryScore(node,box,anchor);if(score===null)continue;
      if(node.tagName==='IMG')collectImage(found,node,'vibe-geometry',score);else collectBackground(found,node,'vibe-geometry',score)
    }}catch{}
    // A decisive native title/player proximity wins; close ties remain neutral.
    if(found.size>1&&anchor){const order=[...found.values()].sort((a,b)=>b.score-a.score);if(order[0].score>=55&&order[0].score-order[1].score>=20)return new Map([[identity(order[0].url),order[0]]])}
    return found
  }
  function vibeImages(wave){
    let scopes=waveScopes(wave);if(!scopes.length){try{scopes=Array.from(document.querySelectorAll(VIBE)).slice(0,8)}catch{scopes=[]}}
    let slots=allIn(scopes,VIBE_TEST_COVER,16);
    if(wave&&!slots.length){try{slots=Array.from(document.querySelectorAll(VIBE_TEST_COVER)).filter(el=>visible(el,true)&&!el.closest?.(WAVE_EXCLUDE)).slice(0,16)}catch{}}
    // Native web contract: VIBE_ALBUM_COVER is the actual small album link,
    // while VIBE_ARTIST_COVER is a separate promotional portrait.
    for(const roots of [slots,allIn(scopes,VIBE_COVER,16)]){
      const exact=imagesIn(roots,'vibe-cover');if(exact.size)return exact;
      const styled=backgroundImages(roots,'vibe-cover');if(styled.size)return styled;
    }
    try{
      const localBars=allIn(scopes,VIBE_BAR,16),known=allIn(localBars,ENTITY_IMAGE,16);
      const exact=imagesIn(known,'vibe-player');if(exact.size)return exact;
      const local=imagesIn(localBars,'vibe-player');if(local.size)return local;
      const localBg=backgroundImages(localBars,'vibe-player');if(localBg.size)return localBg;
      const bars=document.querySelectorAll(VIBE_BAR),bar=imagesIn(bars,'vibe-player');if(bar.size)return bar;
      const barBg=backgroundImages(bars,'vibe-player');if(barBg.size)return barBg;
      if(wave){const area=imagesIn(allIn(scopes,WAVE_PLAY_AREA,16),'vibe-player');if(area.size)return area}
    }catch{}
    return scopedGeometryImages(wave)
  }
  function barImages(){try{const exact=Array.from(document.querySelectorAll(BAR_COVER)).slice(0,12),images=imagesIn(exact,'player');if(images.size)return images;const styled=backgroundImages(exact,'player');if(styled.size)return styled;return imagesIn(document.querySelectorAll(PLAYER),'player')}catch{return new Map()}}
  function firstText(roots,selector){
    try{for(const area of roots){if(!visible(area))continue;for(const el of area.querySelectorAll(selector)){if(!visible(el))continue;const value=text(el.textContent).trim();if(value)return value}}}catch{}return ''
  }
  function findFullscreen(){
    // The native desktop modal stays on the playlist/album URL. Never infer
    // fullscreen from URL, body size, or an arbitrary page image.
    let best=null,area=0,count=0;
    try{for(const panel of document.querySelectorAll(FULLSCREEN)){
      if(count++>=8)break;if(!visible(panel))continue;
      const box=panel.getBoundingClientRect?.();if(!box||box.width<300||box.height<200)continue;
      if(typeof innerWidth==='number'&&(box.width<innerWidth*.45||box.right<=0||box.left>=innerWidth))continue;
      if(typeof innerHeight==='number'&&(box.height<innerHeight*.45||box.bottom<=0||box.top>=innerHeight))continue;
      if(box.width*box.height>=area){area=box.width*box.height;best=panel}
    }}catch{}return best
  }
  function markFade(el){
    if(!el||el.hasAttribute(FADE_ATTR))return;
    // The cover fade is a short CSS animation: use it only where the site runs none of its own.
    try{if(getComputedStyle(el).animationName==='none')el.setAttribute(FADE_ATTR,'on')}catch{}
  }
  function updateFullscreen(panel){
    if(panel!==fullscreenRoot){fullscreenRoot?.removeAttribute(FULLSCREEN_ATTR);fullscreenRoot?.removeAttribute(FADE_ATTR);fullscreenRoot=panel}
    if(panel&&panel.getAttribute(FULLSCREEN_ATTR)!=='on')panel.setAttribute(FULLSCREEN_ATTR,'on');
    markFade(panel);
  }
  function fullscreenImages(panel){
    if(!panel)return new Map();
    let coverRoots=[],posterRoots=[];
    try{coverRoots=Array.from(panel.querySelectorAll(FULLSCREEN_COVER)).slice(0,12);posterRoots=Array.from(panel.querySelectorAll(FULLSCREEN_POSTER)).slice(0,12)}catch{}
    const direct=imagesIn(coverRoots,'fullscreen');if(direct.size)return direct;
    const nested=imagesIn(posterRoots,'fullscreen');if(nested.size)return nested;
    return backgroundImages(coverRoots,'fullscreen');
  }
  function waveRegion(el){
    if(!visible(el))return false;const b=el.getBoundingClientRect?.();if(!b||b.width<300||b.height<200)return false;
    if(typeof innerWidth==='number'&&(b.width<innerWidth*.30||b.right<=0||b.left>=innerWidth))return false;
    if(typeof innerHeight==='number'&&(b.height<innerHeight*.30||b.bottom<=0||b.top>=innerHeight))return false;
    return true
  }
  function findWave(){
    // Exact known My Wave component, never inferred from generic home route or artwork.
    for(const selector of WAVE_ROOTS){try{let best=null,size=0,count=0;
      for(const node of document.querySelectorAll(selector)){if(count++>=12)break;if(!waveRegion(node))continue;const b=node.getBoundingClientRect();if(b.width*b.height>=size){best=node;size=b.width*b.height}}
      if(best)return best;
    }catch{}}
    // Newer versions may rename the internal component, but the explicit wave
    // layout plus a native current-player control remains adequate evidence.
    try{for(const shell of Array.from(document.querySelectorAll(WAVE_KNOWN_SHELL)).slice(0,8)){
      if(!waveRegion(shell))continue;
      if(shell.querySelector?.(VIBE_BAR+', [data-test-id="MY_VIBE_PAUSE_BUTTON"], [data-test-id="MY_VIBE_PLAY_BUTTON"]'))return shell;
    }}catch{}return null
  }
  function updateWave(wave){
    let shell=null;
    if(wave){try{shell=wave.closest?.(WAVE_LAYOUT)||wave.closest?.(WAVE_WRAP)||wave}catch{shell=wave}}
    if(waveRoot!==wave){waveRoot?.removeAttribute(WAVE_ATTR);waveRoot=wave}
    if(waveShell!==shell){waveShell?.removeAttribute(WAVE_SHELL_ATTR);waveShell?.removeAttribute(FADE_ATTR);waveShell=shell}
    if(wave&&wave.getAttribute(WAVE_ATTR)!=='on')wave.setAttribute(WAVE_ATTR,'on');
    if(shell&&shell.getAttribute(WAVE_SHELL_ATTR)!=='on')shell.setAttribute(WAVE_SHELL_ATTR,'on');
    markFade(shell);
  }
  function readCover(panel=findFullscreen(),wave=panel?null:findWave()){
    const meta=metadata(),preferred=metadataCover(meta),vibes=panel?fullscreenImages(panel):vibeImages(wave),bars=barImages(),metaIdentity=identity(preferred);
    const exact=vibes.size===1?vibes.values().next().value:null;
    const match=vibes.get(metaIdentity)||bars.get(metaIdentity);
    let title='',artist='';
    try{const roots=panel?[panel]:wave?[...waveScopes(wave),...document.querySelectorAll(VIBE_BAR)]:document.querySelectorAll(VIBE_BAR);title=firstText(roots,panel?FULLSCREEN_TITLE:VIBE_TITLE);artist=firstText(roots,panel?FULLSCREEN_ARTIST:VIBE_ARTIST)}catch{}
    const titleMatches=!(panel||wave)||!title||!text(meta?.title)||title.trim().toLowerCase()===text(meta?.title).trim().toLowerCase();
    // A visible native fullscreen poster is authoritative, even if the media
    // session or background My Wave player still describes the former track.
    let candidate=null;
    if(exact){candidate=exact;if(preferred&&identity(exact.url)===metaIdentity&&resolution(preferred)>resolution(exact.url))candidate={...exact,url:preferred}}
    else if(preferred&&titleMatches)candidate={url:preferred,img:match?.img||null,node:match?.node||null,source:match?.source||'metadata',kind:match?.kind||'metadata'};
    else if(!panel&&!wave&&!vibes.size&&bars.size===1&&titleMatches)candidate=bars.values().next().value;
    const metaMatches=titleMatches&&(!exact||!preferred||identity(exact.url)===metaIdentity);
    title=title||(metaMatches?text(meta?.title):'');artist=artist||(metaMatches&&(!title||title===text(meta?.title))?text(meta?.artist):'');
    const original=candidate?.url||'',kind=candidate?.kind||'none';
    const url=(kind==='fullscreen'||kind.startsWith('vibe-'))?largerTrackCover(original,kind):original;
    const fallbackUrl=url!==original?original:'';return {url,fallbackUrl,img:candidate?.img||null,node:candidate?.node||candidate?.img||null,source:candidate?.source||'none',kind,title,artist,key:url?'image:'+url:'track:'+title+'|'+artist+'|'+text(meta?.album),fullscreen:!!panel,wave:!!wave}
  }
  function fallback(seed){
    if(seed==='track:||')return FALLBACK[0];
    let hash=2166136261;for(let i=0;i<seed.length;i++){hash=Math.imul(hash^seed.charCodeAt(i),16777619)}
    return FALLBACK[(hash>>>0)%FALLBACK.length]
  }
  function brighten(rgb){
    let [r,g,b]=rgb.map(v=>v/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    if(d<.08)return '';
    let h=(max===r?(g-b)/d+(g<b?6:0):max===g?(b-r)/d+2:(r-g)/d+4)*60;
    const l=.76,s=.68,c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h/60%2-1)),m=l-c/2;
    const values=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
    return '#'+values.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('')
  }
  function sample(img){
    try{
      if(!img||!img.naturalWidth||!img.naturalHeight)return '';
      const canvas=document.createElement('canvas');canvas.width=canvas.height=24;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return '';
      ctx.drawImage(img,0,0,24,24);
      const data=ctx.getImageData(0,0,24,24).data,bins=new Map();
      for(let i=0;i+3<data.length;i+=4){
        const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo;
        if(data[i+3]<160||hi<45||lo>228||delta<25)continue;
        const id=(r>>5)*64+(g>>5)*8+(b>>5),w=.4+delta/255;
        let bin=bins.get(id);if(!bin){bin=[0,0,0,0];bins.set(id,bin)}
        bin[0]+=w;bin[1]+=r*w;bin[2]+=g*w;bin[3]+=b*w;
      }
      let best=null;for(const bin of bins.values())if(!best||bin[0]>best[0])best=bin;
      return best?brighten(best.slice(1).map(v=>v/best[0])):''
    }catch{return ''} // Cross-origin canvas taint and unsupported images are normal.
  }
  function setAccent(hex){
    if(!root||!enabled)return;
    root.style.setProperty(VARS[0],hex);
    root.style.setProperty(VARS[1],[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(','));
  }
  function applyPreset(){
    if(!enabled||!root)return;
    if(root.getAttribute(MODE_ATTR)!==stageMode)root.setAttribute(MODE_ATTR,stageMode);
    const normalized=String(stageIntensity/100);
    if(root.style.getPropertyValue(INTENSITY)!==normalized)root.style.setProperty(INTENSITY,normalized);
  }
  function clearRoot(target){if(target){clearTimeout(fadeTimer);fadeTimer=null;target.removeAttribute(FADING_ATTR);target.removeAttribute(ATTR);target.removeAttribute(MODE_ATTR);target.removeAttribute(COVER_ATTR);for(const v of VARS)target.style.removeProperty(v)}}
  function ensureHost(nativeSurface){
    const target=document.documentElement;if(!target)return false;
    if(root!==target){clearRoot(root);root=target;key=null;root.setAttribute(ATTR,'on')}
    if(root.getAttribute(ATTR)!=='on')root.setAttribute(ATTR,'on');
    applyPreset();
    // Native fullscreen/Wave is painted directly; no redundant fixed wallpaper DOM.
    if(nativeSurface){host?.remove();host=null;return true}
    if(document.body&&host?.parentNode!==document.body){
      host?.remove();host=null;
      if(!document.getElementById(HOST)){host=document.createElement('div');host.id=HOST;host.setAttribute('aria-hidden','true');host.setAttribute('data-fc-owned','atmosphere');document.body.append(host)}
    }
    return true
  }
  function cancelSample(){
    if(!pending)return;
    const p=pending;pending=null;clearTimeout(p.timer);p.image.onload=p.image.onerror=null;
    // Stop only our detached sampling image, never an image owned by the web player.
    try{p.image.removeAttribute('src')}catch{}
  }
  // Track change: load the next cover first, then blend old -> new for 0.9 s
  // (theme.css, data-fc-cover-fade) instead of switching in one frame.
  // A cover that is slow or fails still applies after 1.6 s.
  function cancelCover(){if(coverLoad){clearTimeout(coverLoad.timer);coverLoad.image.onload=coverLoad.image.onerror=null;coverLoad=null}}
  function setCover(css){
    const old=root.style.getPropertyValue(VARS[2]);
    root.style.setProperty(VARS[5],old||BLANK);root.style.setProperty(VARS[2],css);
    if(!old||old===css)return;
    // Alternate the animation name so a new track during a fade restarts it.
    fadeStep=fadeStep==='a'?'b':'a';root.setAttribute(FADING_ATTR,fadeStep);
    clearTimeout(fadeTimer);const target=root;fadeTimer=setTimeout(()=>{fadeTimer=null;target.removeAttribute(FADING_ATTR)},1000);
  }
  function showCover(url){
    const css=url?'url('+JSON.stringify(url)+')':BLANK;
    if(coverLoad?.css===css)return;cancelCover();
    if(!root||root.style.getPropertyValue(VARS[2])===css)return;
    // The first cover (nothing to blend from) and "no cover" apply at once.
    if(!url||!root.style.getPropertyValue(VARS[2])){setCover(css);return}
    const image=new Image(),apply=()=>{if(coverLoad?.image!==image)return;cancelCover();if(enabled&&root)setCover(css)};
    coverLoad={css,image,timer:setTimeout(apply,1600)};
    image.onload=()=>{(image.decode?image.decode().catch(()=>{}):Promise.resolve()).then(apply)};image.onerror=apply;
    try{image.decoding='async';image.src=url}catch{apply()}
  }
  function cache(key,accent){paletteCache.delete(key);paletteCache.set(key,accent);while(paletteCache.size>20)paletteCache.delete(paletteCache.keys().next().value)}
  function sampleLocal(current){
    const img=current.img;const shown=img?safeCover(img.currentSrc||img.src,true,img.complete===true&&img.naturalWidth>=24&&img.naturalHeight>=24):'';if(!shown||identity(shown)!==identity(current.url)||!img?.complete||!img.naturalWidth||!img.naturalHeight||localTried.get(img)===current.url)return false;
    localTried.set(img,current.url);const accent=sample(img);if(!accent)return false;
    generation++;cancelSample();cache(current.key,accent);setAccent(accent);return true
  }
  function inspect(){
    if(!enabled||suspended||document.hidden)return;
    const panel=findFullscreen(),wave=panel?null:findWave();updateFullscreen(panel);updateWave(wave);if(!ensureHost(panel||wave))return;
    const current=readCover(panel,wave);currentTrack=current;if(current.url){if(root.getAttribute(COVER_ATTR)!=='on')root.setAttribute(COVER_ATTR,'on')}else root.removeAttribute(COVER_ATTR);const fallbackCss=current.fallbackUrl?'url('+JSON.stringify(current.fallbackUrl)+')':BLANK;if(root.style.getPropertyValue('--fc-cover-fallback')!==fallbackCss)root.style.setProperty('--fc-cover-fallback',fallbackCss);if(current.key===key){if(current.url)sampleLocal(current);return}
    key=current.key;generation++;cancelSample();const gen=generation;
    showCover(current.url);
    const base=fallback(key);setAccent(paletteCache.get(key)||base);
    if(!current.url||sampleLocal(current)||paletteCache.has(key))return;
    // Try CORS once per cover using a small bounded independent image request.
    // This needs no extension host permissions and sends no extra token/header.
    try{
      const image=new Image();image.crossOrigin='anonymous';image.referrerPolicy='no-referrer';
      const finish=(loaded)=>{
        if(!enabled||suspended||document.hidden||gen!==generation||pending?.image!==image)return;
        const accent=loaded?sample(image):'';cancelSample();
        if(readCover().key!==current.key){key=null;inspect();return}
        cache(current.key,accent||base);if(accent)setAccent(accent)
      };
      pending={image,timer:setTimeout(()=>finish(false),4500)};image.onload=()=>finish(true);image.onerror=()=>finish(false);image.src=current.fallbackUrl||current.url;
    }catch{cancelSample();cache(key,base)}
  }
  function stopPolling(){if(interval!==null){clearInterval(interval);interval=null}if(pending){generation++;cancelSample();key=null}}
  function resume(){
    if(!enabled||suspended||document.hidden)return;
    inspect();if(interval===null)interval=setInterval(inspect,1500)
  }
  function visibility(){if(document.hidden)stopPolling();else resume()}
  function pagehide(){suspended=true;stopPolling()}
  function pageshow(){suspended=false;resume()}
  function setEnabled(on){
    on=on===true;if(on===enabled)return;enabled=on;
    if(on){
      suspended=false;key=null;document.addEventListener('visibilitychange',visibility);
      window.addEventListener('pagehide',pagehide);window.addEventListener('pageshow',pageshow);resume();return
    }
    generation++;stopPolling();cancelCover();key=null;currentTrack=null;updateFullscreen(null);updateWave(null);paletteCache.clear();localTried=new WeakMap();host?.remove();host=null;clearRoot(root);root=null;
    document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pagehide);window.removeEventListener('pageshow',pageshow)
  }
  function updatePreset(values){
    const has=(k)=>Object.prototype.hasOwnProperty.call(values,k);
    if(has('stageMode'))stageMode='cover';
    if(has('stageIntensity'))stageIntensity=typeof values.stageIntensity==='number'&&Number.isFinite(values.stageIntensity)?Math.max(0,Math.min(100,values.stageIntensity)):65;
    // Keep mode changes independent of cover selection and rendering lifecycle.
    // In particular, changing presets does not recreate the host or resample artwork.
    if(has('themeEnabled'))setEnabled(values.themeEnabled===undefined||values.themeEnabled===true);
    applyPreset();
  }
  // Shared within this content script's isolated world only; external pages cannot call it.
  globalThis.FKThemeState=Object.freeze({getCurrentTrack:()=>enabled&&currentTrack?{...currentTrack}:null,getFullscreenRoot:()=>enabled?fullscreenRoot:null,getWaveRoot:()=>enabled?waveRoot:null,getWaveShell:()=>enabled?waveShell:null});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    const values={};
    for(const k of SETTINGS)if(Object.prototype.hasOwnProperty.call(changes,k)){changedKeys.add(k);values[k]=changes[k].newValue}
    updatePreset(values);
  });
  chrome.storage.local.get(SETTINGS).then(value=>{
    // A settings change may arrive before storage.get resolves. Merge untouched
    // keys only: a quick mode change must not accidentally discard themeEnabled.
    const values={};
    for(const k of SETTINGS)if(!changedKeys.has(k))values[k]=value?.[k];
    updatePreset(values);
  }).catch(()=>{});
})();
