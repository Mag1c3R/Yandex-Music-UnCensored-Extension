/* Native atmosphere spectrum bridge only: no UI, modal, DOM injection or media access. */
(()=>{
  'use strict';
  let enabled=false,revision=0,suspended=false;
  const unit=value=>typeof value==='number'&&Number.isFinite(value)?Math.min(1,Math.max(0,value)):0;
  const inactive=()=>({type:'stage-spectrum',active:false,bins:[],energy:0});
  function trusted(sender){
    return sender?.id===chrome.runtime.id&&!sender.tab&&(!sender.url||sender.url===chrome.runtime.getURL('worker.js'))
  }
  function stopCapture(){
    try{globalThis.FKNativeAtmosphere?.onFrame(inactive())}catch{}
    try{chrome.runtime.sendMessage({type:'stage-capture-stop'}).catch(()=>{})}catch{}
  }
  function apply(value,changed=false){
    const next=value===undefined||value===true;
    if(!next&&(enabled||changed))stopCapture();enabled=next
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local'||!Object.prototype.hasOwnProperty.call(changes,'themeEnabled'))return;
    revision++;apply(changes.themeEnabled.newValue,true)
  });
  const initial=revision;
  chrome.storage.local.get(['themeEnabled']).then(value=>{if(initial===revision)apply(value.themeEnabled)}).catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCapture()});
  window.addEventListener('pagehide',()=>{suspended=true;stopCapture()});
  window.addEventListener('pageshow',()=>{suspended=false});
  // Requested by our popup only. Structural diagnostic output never includes page text,
  // resource URLs, account attributes, CSS values, full class strings or markup.
  const DIAG_LIMIT=3500;
  const popupSender=s=>s?.id===chrome.runtime.id&&!s.tab&&s.url===chrome.runtime.getURL('popup.html');
  function attr(node,name){try{return node?.getAttribute(name)==='on'}catch{return false}}
  function styleOf(node,pseudo){try{return globalThis.getComputedStyle?.(node,pseudo)||null}catch{return null}}
  function markerNodes(name){
    const selector='['+name+'="on"]',nodes=[];
    if(attr(document.documentElement,name))nodes.push(document.documentElement);
    try{if(document.querySelectorAll){let n=0;for(const node of document.querySelectorAll(selector)){if(n++>=12)break;if(!nodes.includes(node))nodes.push(node)}}else{const node=document.querySelector(selector);if(node&&!nodes.includes(node))nodes.push(node)}}catch{}
    return nodes
  }
  function visibleNode(node,style=styleOf(node)){
    try{return !!node&&!node.hidden&&node.isConnected!==false&&(!node.getClientRects||node.getClientRects().length>0)&&style?.display!=='none'&&style?.visibility!=='hidden'&&style?.visibility!=='collapse'&&!(style?.opacity!==undefined&&Number(style.opacity)===0)}catch{return false}
  }
  function routeKind(){
    // Classify only the known home/wave routes; never return a pathname or URL.
    try{const p=globalThis.location?.pathname;return ['/','/home','/vibe','/my-wave'].includes(p)?'wave-home':'other'}catch{return 'other'}
  }
  function knownWave(){
    if(routeKind()==='wave-home')return true;
    try{let count=0;for(const node of document.querySelectorAll('[class*="VibePage_root__"], [class*="VibePage_rootNewVibe"], [class*="VibePage_rootNewWave"], [class*="VibeBlock_root__"]')){if(count++>=12)break;if(visibleNode(node))return true}}catch{}return false
  }
  function shellPainted(node){
    const style=styleOf(node);if(!visibleNode(node,style))return false;
    // Enabled shell CSS always uses an image or a neutral gradient. A marker
    // with an unstyled/default solid background is not sufficient evidence.
    const bg=bgType(style);return bg==='image'||bg==='gradient'
  }
  function nativeStatus(){
    const visible=!suspended&&!document.hidden,live=enabled&&visible,theme=attr(document.documentElement,'data-fc-theme'),fullscreen=!!visible&&markerNodes('data-fc-fullscreen').some(n=>visibleNode(n));
    return {ok:true,fullscreen:!!live&&fullscreen,wave:!!visible&&!fullscreen&&(markerNodes('data-fc-wave').some(n=>visibleNode(n))||knownWave()),cover:attr(document.documentElement,'data-fc-has-cover'),theme,backdrop:!!live&&theme&&markerNodes('data-fc-wave-shell').some(shellPainted)}
  }
  function dim(value){return typeof value==='number'&&Number.isFinite(value)?Math.min(99999,Math.max(0,Math.round(value))):0}
  function size(node){try{const box=node?.getBoundingClientRect?.();return [dim(box?.width),dim(box?.height)]}catch{return [0,0]}}
  const fixedClasses=new Set(['ym-dark-theme','ym-light-theme','theme-dark','theme-light','dark','light','dark-theme','light-theme']);
  const knownComponent=/^(VibePage|VibeBlock|VibePlayerBar|VibePlayerbarMeta|VibePlayerbarTrackName|VibePlayerControls|VibeArtistCover|VibeWidget(?:Animation)?|Cover(?:Image|Picture|Container)?|Artwork|AlbumCover|TrackCover|Poster|VibeAnimation|VibeCanvas|DefaultLayout|CommonLayout|MainPage|Content|FullscreenPlayerDesktop(?:Poster|Content|Controls)?|PlayerBarDesktop(?:WithBackgroundProgressBar)?|AnimatedBackground|DynamicBackground|GradientBackground|Background|Backdrop|Layout|App|Root)(?:_([A-Za-z][A-Za-z0-9]{0,40}(?:_(?:withBarBelow|visible))?)(?:__[A-Za-z0-9_-]+)?)?$/i;
  const knownField=/^(?:root|rootNewVibe(?:_withBarBelow)?|rootNewWave|vibeAnimation|bigCardPanelBackground(?:_visible)?|artistCover|background(?:Image|Video|Gradient|Color|Canvas|Wrapper|Container)?|backdrop|canvas|gradient|wrapper|container|content|albumCover|cover|poster|player|color|overlay|artwork|wave|wheel|gradientOverlay|shell)$/i;
  function classes(node){
    try{
      const raw=typeof node?.className==='string'?node.className:typeof node?.className?.baseVal==='string'?node.className.baseVal:'';
      const tokens=raw.slice(0,2048).trim().split(/\s+/).filter(Boolean).slice(0,30),labels=[];
      for(const token of tokens){
        if(fixedClasses.has(token)){if(!labels.includes(token))labels.push(token);continue}
        const m=knownComponent.exec(token);if(!m)continue;const label=m[1]+(m[2]&&knownField.test(m[2])?'_'+m[2]:'');if(!labels.includes(label))labels.push(label)
      }
      return (labels.slice(0,4).join(',')||'-')+(tokens.length>labels.length?' (other classes)':'')
    }catch{return '-'}
  }
  function bgType(style){
    if(!style)return 'none';const image=String(style.backgroundImage||'').trim();
    if(/(?:url\(|image-set\(|cross-fade\(|image\()/i.test(image))return 'image';
    if(/gradient\(/i.test(image))return 'gradient';
    if(image&&image!=='none')return 'image';
    const color=String(style.backgroundColor||'').trim();
    if(color&&color!=='transparent'&&!/^rgba\(.*?,\s*0(?:\.0+)?\s*\)$/i.test(color)&&!/^rgb\(.*?\/\s*0(?:\.0+)?%?\s*\)$/i.test(color))return 'color';
    return 'none'
  }
  const knownIds=new Set(['VIBE_ALBUM_COVER','VIBE_ARTIST_COVER','VIBE_PLAYERBAR_TRACK_NAME','PLAYERBAR_DESKTOP','PLAYERBAR_DESKTOP_COVER_CONTAINER']);
  const knownCDN=new Set(['avatars.yandex.net','avatars.mds.yandex.net','avatars.mdst.yandex.net','avatars.mds.yandex.com','avatars.mdst.yandex.com','music-avatars.music.yandex.net']);
  const selectionKinds=new Set(['vibe-cover','vibe-player','vibe-geometry','metadata','player','fullscreen','none']);
  const selectionSources=new Set(['img','lazy','srcset','background','pseudo','metadata','none']);
  function knownId(node){try{for(const key of ['data-test-id','data-testid']){const value=node?.getAttribute?.(key);if(knownIds.has(value))return value}}catch{}return ''}
  // Classification only: neither origin hostname, path fragments, query, hash,
  // URL itself, data URI, nor artwork identity are ever returned to the popup.
  function sourceKind(raw){
    if(typeof raw!=='string'||!raw.trim())return 'none/none';
    const v=raw.trim(),prefix=v.slice(0,5).toLowerCase();if(prefix==='data:')return 'data/inline';if(prefix==='blob:')return 'blob/opaque';
    if(v.length>4096)return 'none/none';
    try{
      const u=new URL(v,globalThis.location?.origin);if(u.protocol!=='https:')return 'none/none';
      const kind=u.origin===globalThis.location?.origin?'same-origin':knownCDN.has(u.hostname)?'yandex-cdn':'https-other';
      const path=/^\/get-music-content\//i.test(u.pathname)?'music-content':/^\/get-music-user\//i.test(u.pathname)?'music-user':/^\/get-music-misc\//i.test(u.pathname)?'music-misc':/^\/(?:covers?|images\/covers)\//i.test(u.pathname)?'cover':/^\/get-yapic\//i.test(u.pathname)?'avatar':'other';
      return kind+'/'+path
    }catch{return 'none/none'}
  }
  function ariaHidden(node){try{return node?.getAttribute?.('aria-hidden')==='true'?'1':'0'}catch{return '0'}}
  function loaded(node){return node?.tagName==='IMG'?(node.complete===true&&Number(node.naturalWidth)>0&&Number(node.naturalHeight)>0?'1':'0'):'-'}
  function cssSource(style){
    try{const m=/url\(\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^)]*))\s*\)/i.exec(String(style?.backgroundImage||''));return m?.[1]||m?.[2]||m?.[3]||''}catch{return ''}
  }
  function nodeSource(node){
    try{
      if(node?.tagName==='IMG'){
        const raw=node.currentSrc||node.getAttribute?.('src')||node.src;if(raw)return {kind:sourceKind(raw),via:'img'};
        for(const key of ['data-src','data-lazy-src','data-original']){const lazy=node.getAttribute?.(key);if(lazy)return {kind:sourceKind(lazy),via:'lazy'}}
        const srcset=node.getAttribute?.('srcset')||node.getAttribute?.('data-srcset');if(srcset){const first=srcset.trim().split(/\s+/)[0];return {kind:sourceKind(first),via:'srcset'}}
      }
      const direct=cssSource(styleOf(node));if(direct)return {kind:sourceKind(direct),via:'background'};
      for(const pseudo of ['::before','::after']){const raw=cssSource(styleOf(node,pseudo));if(raw)return {kind:sourceKind(raw),via:'pseudo'}}
    }catch{}return {kind:'none/none',via:'none'}
  }
  function selectionLine(){
    try{
      const track=globalThis.FKThemeState?.getCurrentTrack?.(),kind=selectionKinds.has(track?.kind)?track.kind:'none';
      const via=selectionSources.has(track?.source)?track.source:track?.img?'img':kind==='metadata'?'metadata':'none';
      const selected=track?.node||track?.img,known=knownId(selected);
      return 'selected kind='+kind+' via='+via+' source='+sourceKind(track?.url)+' fallback='+sourceKind(track?.fallbackUrl)+' loaded='+loaded(track?.img||selected)+' ariaHidden='+ariaHidden(track?.img||selected)+(known?' slot='+known:'')
    }catch{return 'selected kind=none via=none source=none/none fallback=none/none loaded=- ariaHidden=0'}
  }
  function rightSquares(width,height){
    const selector='img,canvas,svg,[data-test-id="VIBE_ALBUM_COVER"],[data-test-id="VIBE_ARTIST_COVER"],[data-test-id="VIBE_PLAYERBAR_TRACK_NAME"],[data-test-id="PLAYERBAR_DESKTOP_COVER_CONTAINER"],[class*="Cover"],[class*="cover"],[class*="Artwork"],[class*="artwork"],[class*="Poster"],[class*="poster"],[style*="background-image"]';
    const selected=[],seen=new Set();let scanned=0;
    function inspect(node){
      if(seen.has(node)||scanned++>=1000)return;seen.add(node);
      try{
        const rect=node.getBoundingClientRect?.(),{left,top,width:w,height:h}=rect||{};
        if(![left,top,w,h].every(Number.isFinite)||w<24||h<24||w>420||h>420||w/h<.68||w/h>1.47)return;
        if(left+w<=0||left>=width||top+h<=0||top>=height||left+w/2<width*.55)return;
        const style=styleOf(node);if(!visibleNode(node,style))return;
        const src=nodeSource(node),id=knownId(node),tag=node.tagName,bg=bgType(style);
        if(!['IMG','CANVAS','SVG'].includes(tag)&&src.via==='none'&&bg==='none'&&!id)return;
        const x=left+w/2,y=top+h/2,place=(x>=width*2/3?'right':'center')+'-'+(y<height/3?'top':y>=height*2/3?'bottom':'middle');
        const score=(id==='VIBE_ALBUM_COVER'?80:0)+(id==='VIBE_ARTIST_COVER'?20:0)+(src.via!=='none'?16:0)+(tag==='IMG'?8:0)+Math.max(0,8-Math.abs(w-96)/16)+(x>width*.66?2:0);
        selected.push({node,src,place,score});
      }catch{}
    }
    let root=null;try{root=globalThis.FKThemeState?.getWaveRoot?.()||null}catch{}
    for(const scope of [root,document]){if(!scope)continue;try{for(const node of scope.querySelectorAll(selector)){if(scanned>=1000)break;inspect(node)}}catch{}}
    selected.sort((a,b)=>b.score-a.score);return {total:selected.length,items:selected.slice(0,9)}
  }
  function describe(label,node){
    const [w,h]=size(node),style=styleOf(node),op=style?.opacity!==undefined?Number(style.opacity):NaN;
    const opacity=Number.isFinite(op)?String(Math.round(unit(op)*100)/100):'?';
    const before=bgType(styleOf(node,'::before')),after=bgType(styleOf(node,'::after'));
    const tag=['HTML','BODY','DIV','SECTION','MAIN','CANVAS','SVG','VIDEO','IMG','ARTICLE','ASIDE'].includes(node?.tagName)?node.tagName.toLowerCase():'element';
    return label+' '+tag+' '+classes(node)+(knownId(node)?' slot='+knownId(node):'')+' '+w+'x'+h+' visible='+(visibleNode(node,style)?'1':'0')+' opacity='+opacity+' bg='+bgType(style)+(before!=='none'?' before='+before:'')+(after!=='none'?' after='+after:'')
  }
  function diagnosticReport(){
    const status=nativeStatus(),width=dim(globalThis.innerWidth),height=dim(globalThis.innerHeight),lines=[];
    let length=0,truncated=false;const append=line=>{if(length+line.length+1>DIAG_LIMIT-30){truncated=true;return false}lines.push(line);length+=line.length+1;return true};
    const bit=v=>v?'1':'0';
    append('Native atmosphere diagnostics v2');append('viewport '+width+'x'+height+' hidden='+bit(document.hidden)+' enabled='+bit(enabled)+' route='+routeKind());
    append('markers theme='+bit(status.theme)+' cover='+bit(status.cover)+' fullscreen='+bit(status.fullscreen)+' wave='+bit(status.wave)+' backdrop='+bit(status.backdrop));
    let decorations=0;try{decorations=Math.min(9999,Number(document.querySelectorAll('[data-fc-wave-decoration="hidden"]').length)||0)}catch{}
    append('marker presence fullscreen='+bit(markerNodes('data-fc-fullscreen').length)+' wave='+bit(markerNodes('data-fc-wave').length)+' shell='+bit(markerNodes('data-fc-wave-shell').length)+' decoration-hidden='+decorations+' artBlur='+bit(markerNodes('data-fc-art-blur').length));
    append(selectionLine());
    const squares=rightSquares(width,height);append('right square candidates='+squares.total+' shown='+squares.items.length);
    for(const c of squares.items)append(describe('square',c.node)+' place='+c.place+' loaded='+loaded(c.node)+' source='+c.src.kind+' via='+c.src.via+' ariaHidden='+ariaHidden(c.node));
    if(document.documentElement)append(describe('html',document.documentElement));if(document.body)append(describe('body',document.body));
    const groups=[
      ['wave-root','[data-fc-wave="on"], [class*="VibePage_root__"], [class*="VibePage_rootNewVibe"], [class*="VibePage_rootNewWave"], [class*="VibeBlock_root__"]',6,false],
      ['wave-bar','[data-test-id="VIBE_PLAYERBAR_TRACK_NAME"], [class*="VibePlayerBar_root"], [class*="VibePlayerbarMeta_root"]',4,false],
      ['shell','[data-fc-wave-shell="on"], [class*="DefaultLayout_root"], [class*="CommonLayout_root"], [class*="MainPage_root"], [class*="VibePage_background"], [class*="VibeBlock_background"], [class*="VibePage_gradient"], [class*="VibeBlock_gradient"]',8,false],
      ['cover-slot','[data-test-id="VIBE_ALBUM_COVER"], [data-test-id="VIBE_ARTIST_COVER"], [data-test-id="PLAYERBAR_DESKTOP_COVER_CONTAINER"], [class*="VibePage_albumCover"], [class*="VibePage_artistCover"], [class*="VibeArtistCover_root"], [class*="FullscreenPlayerDesktopPoster_cover"]',5,false],
      ['wave-animation','[class*="VibeWidgetAnimation"], [class*="VibeAnimation"], [class*="VibeCanvas"], [class*="vibeAnimation"], [class*="bigCardPanelBackground"]',6,false],
      ['fullscreen','[data-fc-fullscreen="on"], [class*="FullscreenPlayerDesktop_root__"], [class*="FullscreenPlayerDesktopPoster_root__"]',4,false],
      ['large-layer','canvas, [class*="Background"], [class*="background"], [class*="Backdrop"], [class*="backdrop"], [class*="Gradient"], [class*="gradient"], [class*="Canvas"], [class*="canvas"]',10,true]
    ];
    const seen=new Set();
    for(const [label,selector,limit,large] of groups){
      try{
        const nodes=document.querySelectorAll(selector);let scanned=0,shown=0;
        for(const node of nodes){
          if(scanned++>=100||shown>=limit||truncated)break;if(seen.has(node))continue;
          const [w,h]=size(node);if(large&&(w<Math.max(120,width*.35)||h<Math.max(120,height*.35)))continue;
          seen.add(node);if(append(describe(label,node)))shown++
        }
        append(label+' candidates='+Math.min(9999,Number(nodes.length)||0)+' shown='+shown)
      }catch{append(label+' unavailable')}
    }
    if(truncated)lines.push('[report truncated]');return lines.join('\n')
  }
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(message?.type==='native-theme-status'||message?.type==='native-wave-diagnostics'){
      if(!popupSender(sender))return false;
      if(message.type==='native-theme-status')respond?.(nativeStatus());
      else{let report;try{report=diagnosticReport()}catch{report='Native atmosphere diagnostics unavailable'}respond?.({ok:true,report})}
      return false
    }
    if(message?.type!=='stage-spectrum'||!trusted(sender))return false;
    let ok=false;
    try{
      const native=globalThis.FKNativeAtmosphere;
      if(enabled&&!suspended&&!document.hidden&&native?.active()===true&&typeof native.onFrame==='function'){
        if(message.active===false){native.onFrame(inactive());ok=true}
        else if(message.active===true&&Array.isArray(message.bins)&&message.bins.length){
          native.onFrame({type:'stage-spectrum',active:true,bins:Array.from(message.bins.slice(0,48),unit),energy:unit(message.energy)});ok=true
        }
      }
    }catch{} // A failed native consumer must not keep an audible capture alive.
    respond?.({ok});return false
  });
})();
