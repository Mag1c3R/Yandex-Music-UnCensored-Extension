/* Изолированный поиск восстановленных записей. Не подменяет каталог и DOM Яндекс Музыки. */
(()=>{
  'use strict';
  const CHANNEL='fk-browser-v1', MAX_QUERY=160, MAX_BASE64=32*1024*1024;
  const css=`
  :host{all:initial;--ink:#fff;--muted:rgba(255,255,255,.6);--base:#121212;--layer:#1d1d1d;--edge:rgba(255,255,255,.1);--lime:#ff0;position:fixed;right:18px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:2147483646;color:var(--ink);font:14px/1.45 "YS Text",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color-scheme:dark;display:flex;flex-direction:column;align-items:flex-end;gap:9px;max-width:calc(100vw - 36px);pointer-events:none}
  *{box-sizing:border-box}button,input,audio{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible{outline:2px solid var(--lime);outline-offset:3px}button:disabled,input:disabled{cursor:default;opacity:.5}[hidden]{display:none!important}.launcher,.panel{pointer-events:auto}
  .launcher{border:1px solid #3a3a33;color:var(--ink);background:var(--base);border-radius:11px;box-shadow:0 6px 24px #0009;padding:7px 10px 7px 7px;display:flex;align-items:center;gap:9px;font-weight:650;font-size:12px;transition:border-color .15s,background .15s}.launcher:hover{background:#22221a;border-color:#6b6b1f}.launcher[aria-expanded=true]{border-color:#66662a}.launch-text{line-height:1.15}.launch-count{font:700 10px/1.2 system-ui;background:#3a3a10;color:var(--lime);border-radius:5px;padding:3px 6px;min-width:20px;text-align:center}.launch-chevron{display:block;width:7px;height:7px;border:solid #a6a8ad;border-width:2px 2px 0 0;transform:rotate(-45deg);margin:0 1px 0 2px}.launcher[aria-expanded=true] .launch-chevron{transform:rotate(135deg)}
  .mark svg,.brandmark svg{display:block;width:72%;height:72%}.mark,.brandmark{display:grid;place-items:center;flex:none;border-radius:8px;background:#000;color:var(--lime);overflow:hidden} .mark{width:29px;height:29px}.brandmark{width:36px;height:36px;border-radius:10px;box-shadow:inset 0 0 0 1px #ffffff22}.waves{display:flex;align-items:center;gap:2px;transform:skewX(-11deg)}.waves i{display:block;width:2.5px;border-radius:5px;background:currentColor;height:9px}.waves i:nth-child(2){height:15px}.waves i:nth-child(3){height:19px}.waves i:nth-child(4){height:12px}.brandmark .waves{gap:3px}.brandmark .waves i{width:3px;height:13px}.brandmark .waves i:nth-child(2){height:22px}.brandmark .waves i:nth-child(3){height:26px}.brandmark .waves i:nth-child(4){height:16px}
  .panel{width:374px;max-width:100%;max-height:min(65vh,560px,calc(100dvh - 156px));display:flex;flex-direction:column;border:1px solid var(--edge);border-radius:14px;background:var(--base);box-shadow:0 14px 54px #000b;overflow:hidden}.panel.with-player{max-height:min(72vh,620px,calc(100dvh - 156px))}
  header{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:15px 15px 13px}.identity{display:flex;align-items:center;gap:10px;min-width:0}.title{margin:0;font-size:15px;line-height:1.25;font-weight:760;letter-spacing:-.3px}.sub{color:var(--muted);font-size:10px;margin:4px 0 0;line-height:1.2;letter-spacing:.1px;overflow-wrap:anywhere}.close,.native-toggle{border:1px solid #303237;background:#17191c;color:#bcc0c6;border-radius:7px;width:34px;height:34px;display:grid;place-items:center;flex:none;transition:background .15s,color .15s}.close:hover,.native-toggle:hover{background:#292c30;color:#fff}.close-symbol{font-size:20px;line-height:1;font-family:Arial,sans-serif}
  .search{display:flex;flex:none;gap:7px;padding:0 15px 11px}.search-wrap{display:flex;align-items:center;gap:9px;min-width:0;flex:1;background:var(--layer);border:1px solid #303237;border-radius:9px;padding:0 10px}.search-wrap:focus-within{border-color:#e6e600}.search-icon{width:12px;height:12px;border:1.5px solid #9fa4aa;border-radius:50%;position:relative;flex:none;margin-right:2px;margin-bottom:2px}.search-icon:after{content:'';position:absolute;right:-5px;bottom:-3px;width:6px;height:1.5px;background:#9fa4aa;transform:rotate(45deg);border-radius:2px}.field{min-width:0;flex:1;background:transparent;border:0;color:var(--ink);padding:10px 0;outline:none!important;font-size:12px}.field::placeholder{color:#8e9299}.find{border:0;border-radius:8px;background:var(--lime);color:#161d0f;font-weight:780;padding:8px 13px;font-size:11px;transition:background .15s}.find:hover{background:#ffff99}
  .route{margin:0 15px 10px;align-self:flex-start;border:1px solid #34393a;border-radius:6px;background:#17191c;color:var(--lime);padding:5px 8px;font-size:10px;text-align:left}.route:hover{background:#262622}.resultsbar{display:flex;align-items:center;gap:8px;justify-content:space-between;min-height:30px;padding:0 15px 8px;flex:none}.status{color:var(--muted);font-size:11px;min-width:0;line-height:1.3;overflow-wrap:anywhere}.status.error,.play-status.error{color:#ffb5a1}.result-count{font-size:10px;line-height:1.4;font-weight:700;border-radius:6px;padding:3px 7px;border:1px solid #3a3a1c;background:#171e12;color:var(--lime);white-space:nowrap;flex:none}
  .empty{color:var(--muted);margin:2px 15px 13px;padding:13px 10px;border:1px dashed #303237;border-radius:9px;text-align:center;font-size:11px;line-height:1.5}.empty strong{display:block;color:var(--ink);font-size:12px;margin-bottom:2px}
  .list{min-height:0;flex:0 1 auto;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#373a40 transparent;padding:0 9px 8px}.row{display:flex;align-items:center;gap:10px;border-radius:9px;padding:9px 6px;min-height:61px;border:1px solid transparent;transition:background .12s,border-color .12s}.row+.row{box-shadow:0 -1px 0 #222428}.row:hover{background:#17191c;border-color:#26292e;box-shadow:none}.row:has(.play.active){background:#181d15;border-color:#3a3a1a;box-shadow:none}
  .play{width:40px;height:40px;border:1px solid #33363b;border-radius:9px;background:#202226;color:var(--lime);font-weight:bold;flex:none;font-size:13px;display:grid;place-items:center;transition:background .15s,color .15s}.play:hover,.play.active{background:var(--lime);color:#111b09;border-color:var(--lime)}.glyph{display:inline-block;width:12px;height:12px;position:relative;flex:none}.glyph:before,.glyph:after{content:'';position:absolute}.glyph-play:before{left:3px;top:0;width:0;height:0;border-style:solid;border-width:6px 0 6px 9px;border-color:transparent transparent transparent currentColor}.glyph-pause:before,.glyph-pause:after{width:3px;height:12px;background:currentColor;border-radius:1px;left:2px;top:0}.glyph-pause:after{left:8px}.glyph-stop:before{inset:2px;border-radius:1px;background:currentColor}.glyph-volume:before{width:5px;height:5px;background:currentColor;left:0;top:4px}.glyph-volume:after{width:0;height:0;top:0;left:3px;border-width:6px 6px 6px 0;border-style:solid;border-color:transparent currentColor transparent transparent}.glyph-volume-mute:before{width:5px;height:5px;background:currentColor;left:0;top:4px}.glyph-volume-mute:after{width:13px;height:1.5px;border-radius:2px;background:currentColor;left:-1px;top:6px;transform:rotate(-45deg)}.glyph-native:before{left:0;right:0;top:1px;bottom:1px;border:1px solid currentColor;border-radius:2px}.glyph-native:after{left:4px;top:4px;width:0;height:0;border-width:2px 0 2px 4px;border-style:solid;border-color:transparent transparent transparent currentColor}
  .track{overflow:hidden;flex:1;min-width:0}.track-name,.artist{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.track-name{font-weight:680;font-size:12.5px;letter-spacing:-.1px}.artist{font-size:11px;color:var(--muted);margin-top:3px}.meta{display:flex;align-items:flex-end;flex-direction:column;flex:none;gap:4px}.tag{display:flex;align-items:center;gap:4px;font-size:9px;font-weight:700;letter-spacing:.15px;line-height:1.3;border-radius:5px;padding:3px 5px;color:#c3c5ca;background:#23252a;border:1px solid #303237;white-space:nowrap}.tag.synthetic{color:var(--lime);background:#333310;border-color:#3d3d14}.tag.synthetic:before{content:'';width:5px;height:5px;border-radius:50%;background:var(--lime)}.duration{font-size:10px;color:#a6a8ad;font-variant-numeric:tabular-nums}
  .now{border-top:1px solid #303237;padding:12px 15px 10px;background:var(--layer);flex:none}.now-head{display:flex;align-items:center;gap:8px;min-width:0}.now-info{min-width:0;flex:1}.now-kicker{font-size:9px;font-weight:750;letter-spacing:.7px;color:var(--lime);margin:0 0 3px}.now-name{margin:0;font-weight:720;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.play-status{font-size:10px;line-height:1.35;color:var(--muted);margin:5px 0 8px;overflow-wrap:anywhere}
  .player-controls{display:flex;align-items:center;gap:9px}.main-play{display:grid;place-items:center;background:var(--lime);color:#17200f;border:0;border-radius:8px;width:40px;height:40px;flex:none}.main-play:hover{background:#ffff99}.timeline{display:flex;flex-direction:column;flex:1;min-width:0;gap:3px}.seek,.volume{width:100%;min-width:0;accent-color:var(--lime);cursor:pointer;height:10px;margin:0;padding:0}.time{display:flex;justify-content:space-between;color:var(--muted);font-size:9px;font-variant-numeric:tabular-nums}.control-icon{width:25px;height:25px;border:1px solid #34363b;border-radius:6px;background:#222428;color:#b9bdc2;display:grid;place-items:center;padding:0;flex:none}.control-icon:hover{color:var(--lime);background:#2e2e26}.volume-group{display:flex;align-items:center;justify-content:center;gap:6px;flex:none}.volume-panel{display:flex;align-items:center;width:45px}.control-icon{width:30px;height:30px}.audio{display:block;width:100%;height:34px;margin-top:8px}.stop{width:34px;height:34px;padding:0;display:grid;place-items:center;border:1px solid #303237;background:#212328;border-radius:7px;color:#c2c5ca;flex:none}.stop:hover{color:#fff;background:#34363b}.note{display:flex;align-items:flex-start;gap:7px;font-size:10px;line-height:1.4;color:#a6a8ad;padding:9px 15px;border-top:1px solid #282a2d;flex:none}.info-mark{display:grid;place-items:center;border:1px solid #61666d;width:13px;height:13px;border-radius:50%;font-size:9px;font-weight:700;line-height:1;flex:none;margin-top:1px}
  @media(max-width:480px){:host{right:8px;bottom:calc(72px + env(safe-area-inset-bottom,0px));max-width:calc(100vw - 16px)}.panel{width:calc(100vw - 16px);max-height:min(58vh,calc(100dvh - 136px))}.panel.with-player{max-height:min(70vh,calc(100dvh - 136px))}.row{gap:8px}.tag{font-size:8px}.play{width:38px;height:38px}.brandmark{width:32px;height:32px}header{padding:12px 12px 10px}.search{padding:0 12px 9px}.resultsbar{padding:0 12px 7px}.now{padding:10px 12px}.note{padding:7px 12px}}
  @media(max-height:500px){.panel{overflow-y:auto}.list{min-height:110px;flex-shrink:0}.panel.with-player .list{min-height:90px}}
  @media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
  `;
  let host,ui,enabled=false,opened=false,dismissed=false,lastRoute='',lastSiteQuery='',lastDirectId='',querySeq=0,playSeq=0,debounce,blobUrl='',currentId='',playingRow=null,activeQuery='',nativeOpen=false,lastVolume=1;
  let remote=false;
  function remoteState(){
    if(!ui)return {ok:true,enabled:false,id:''};
    const playing=Boolean(blobUrl&&currentId&&!ui.audio.paused&&!ui.audio.ended);
    return {ok:true,enabled,id:currentId,title:ui.nowName.textContent,playing,loading:Boolean(currentId&&!blobUrl&&!ui.playStatus.classList.contains('error')),
      status:ui.playStatus.textContent,error:ui.playStatus.classList.contains('error')}
  }
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n};
  const logo=cls=>{const box=el('span',cls);box.setAttribute('aria-hidden','true');box.innerHTML='<svg viewBox="16 16 76 76"><g transform="translate(54 54) scale(.85) translate(-54 -54)"><path fill="currentColor" d="M56 26h18a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H62v28a13 13 0 1 1-10-12.6V30a4 4 0 0 1 4-4z"/><rect x="8" y="44.5" width="98" height="5" fill="#000" transform="rotate(-30 57 47)"/></g></svg>';return box};
  function glyph(button,name){if(button.dataset.glyph===name)return;button.dataset.glyph=name;const icon=el('span','glyph glyph-'+name);icon.setAttribute('aria-hidden','true');button.replaceChildren(icon)}
  function iconButton(cls,icon,label){const b=el('button',cls);b.type='button';b.setAttribute('aria-label',label);b.title=label;glyph(b,icon);return b}
  const clean=v=>String(v??'').trim().slice(0,MAX_QUERY);
  const isId=v=>/^\d{1,20}$/.test(String(v??''));
  function routeInfo(){
    try{
      const u=new URL(location.href), match=u.pathname.match(/(?:^|\/)track\/(\d{1,20})(?:\/|$)/);
      if(/^\/search(?:\/|$)/.test(u.pathname))return {query:clean(u.searchParams.get('text')??u.searchParams.get('query')??u.searchParams.get('q')??''),id:''};
      return {query:'',id:match?.[1]||''};
    }catch{return {query:'',id:''}}
  }
  function isSearchField(n){
    if(!(n instanceof HTMLInputElement)||n.disabled||n.readOnly||['password','email','tel','url','number','hidden'].includes(n.type))return false;
    const hint=[n.type,n.getAttribute('role'),n.name,n.id,n.getAttribute('placeholder'),n.getAttribute('aria-label'),n.getAttribute('data-testid')].filter(Boolean).join(' ').toLowerCase();
    return /search|поиск|искать/.test(hint)||(/^\/search(?:\/|$)/.test(location.pathname)&&(n.name==='text'||n.name==='q'))
  }
  function setStatus(s,error=false){ui.status.textContent=s;ui.status.classList.toggle('error',error)}
  function setPlayStatus(s,error=false){ui.playStatus.textContent=s;ui.playStatus.classList.toggle('error',error)}
  function setOpened(on){opened=Boolean(on&&enabled);ui.panel.hidden=!opened;ui.launcher.setAttribute('aria-expanded',String(opened))}
  function updateLauncher(n){
    n=Math.max(0,Number(n)||0);ui.launchCount.hidden=!n;ui.launchCount.textContent=String(n);
    ui.resultCount.hidden=!n;ui.resultCount.textContent=n.toLocaleString('ru-RU');ui.launcher.setAttribute('aria-label',n?'Восстановленные треки — найдено '+n:'Восстановленные треки')
  }
  function showEmpty(show,primary='Запись не найдена',secondary='Попробуй другое название, исполнителя или ID.'){
    ui.empty.hidden=!show;ui.emptyTitle.textContent=primary;ui.emptyBody.textContent=secondary
  }
  function formatTime(s){s=Number(s);s=Number.isFinite(s)?Math.max(0,Math.floor(s)):0;return s>=3600?Math.floor(s/3600)+':'+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0'):Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
  function selectPlayer(show){ui.now.hidden=!show;ui.panel.classList.toggle('with-player',show)}
  function nativeControls(show){
    nativeOpen=Boolean(show&&blobUrl&&enabled);ui.audio.hidden=!nativeOpen;ui.nativeToggle.setAttribute('aria-pressed',String(nativeOpen));ui.nativeToggle.title=nativeOpen?'Свернуть стандартный плеер':'Стандартный аудиоплеер';ui.nativeToggle.setAttribute('aria-label',ui.nativeToggle.title)
  }
  function updateControls(){
    const available=Boolean(enabled&&blobUrl&&currentId),playing=available&&!ui.audio.paused&&!ui.audio.ended;
    ui.playerControls.hidden=!available;ui.nativeToggle.disabled=!available;ui.mainPlay.disabled=!available;
    glyph(ui.mainPlay,playing?'pause':'play');ui.mainPlay.setAttribute('aria-label',playing?'Пауза':'Воспроизвести');
    ui.mainPlay.setAttribute('aria-pressed',String(playing));
    if(playingRow){glyph(playingRow,playing?'pause':'play');playingRow.setAttribute('aria-label',(playing?'Пауза: ':'Воспроизвести: ')+(playingRow.dataset.trackTitle||'трек'));playingRow.setAttribute('aria-pressed',String(playing))}
    const total=Number(ui.audio.duration),current=Number(ui.audio.currentTime)||0,seekable=available&&Number.isFinite(total)&&total>0;
    ui.seek.disabled=!seekable;ui.seek.value=seekable?String(Math.round(Math.min(1,Math.max(0,current/total))*1000)):'0';
    ui.timeCurrent.textContent=formatTime(current);ui.timeTotal.textContent=seekable?formatTime(total):'0:00';
    const volume=Number(ui.audio.volume),muted=!!ui.audio.muted||volume===0;
    ui.volume.value=String(Number.isFinite(volume)?Math.round(volume*100):100);
    glyph(ui.mute,muted?'volume-mute':'volume');ui.mute.setAttribute('aria-label',muted?'Включить звук':'Выключить звук');ui.mute.setAttribute('aria-pressed',String(muted))
  }
  async function toggleAudio(){
    if(!enabled||!blobUrl||!currentId)return;
    const seq=playSeq;
    if(!ui.audio.paused&&!ui.audio.ended){ui.audio.pause();return}
    if(ui.audio.ended){try{ui.audio.currentTime=0}catch{}}
    try{await ui.audio.play()}catch{if(seq===playSeq&&enabled){if(remote&&!opened){setPlayStatus('Браузер не дал включить звук: кликни по вкладке Яндекс Музыки и нажми ▶ ещё раз.',true)}else{nativeControls(true);setPlayStatus('Нажми ▶ в стандартном плеере.');ui.audio.focus()}}}
    if(seq===playSeq)updateControls()
  }
  function seekAudio(){
    if(!enabled||!blobUrl||!currentId)return;
    const duration=Number(ui.audio.duration),v=Number(ui.seek.value);
    if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(v))return;
    try{ui.audio.currentTime=duration*Math.min(1000,Math.max(0,v))/1000}catch{}
    updateControls()
  }
  function setVolume(){
    if(!enabled||!blobUrl||!currentId)return;
    const value=Number(ui.volume.value);if(!Number.isFinite(value))return;
    try{ui.audio.volume=Math.max(0,Math.min(100,value))/100;if(ui.audio.volume>0){lastVolume=ui.audio.volume;ui.audio.muted=false}}catch{}
    updateControls()
  }
  function toggleMute(){
    if(!enabled||!blobUrl||!currentId)return;
    try{if(ui.audio.muted||ui.audio.volume===0){if(ui.audio.volume===0)ui.audio.volume=lastVolume||1;ui.audio.muted=false}else{lastVolume=ui.audio.volume;ui.audio.muted=true}}catch{}
    updateControls()
  }
  function stopAudio(message='',keepNow=false){
    playSeq++;currentId='';
    if(playingRow){playingRow.classList.remove('active');glyph(playingRow,'play');playingRow.setAttribute('aria-pressed','false');playingRow.setAttribute('aria-label','Воспроизвести: '+(playingRow.dataset.trackTitle||'трек'))}playingRow=null;
    ui.audio.pause();ui.audio.removeAttribute('src');ui.audio.load();
    if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=''}
    nativeControls(false);selectPlayer(keepNow);updateControls();
    if(message)setPlayStatus(message)
  }
  function onAudioReady(){
    if(!enabled||!blobUrl||!currentId||ui.audio.paused)return;
    // Отправляется только после начала реального воспроизведения, не при загрузке.
    window.postMessage({channel:CHANNEL,side:'page',type:'pause-native'},location.origin);
    setPlayStatus('Локальная версия · воспроизведение');updateControls()
  }
  function binary(base64,mime){
    if(typeof base64!=='string'||!base64.length||base64.length>MAX_BASE64)throw new Error('Некорректный размер аудио');
    if(typeof mime!=='string'||!/^audio\/[a-z0-9.+-]{1,30}$/i.test(mime))throw new Error('Неподдерживаемый тип аудио');
    const raw=atob(base64),chunks=[];
    for(let i=0;i<raw.length;i+=65536){
      const size=Math.min(65536,raw.length-i),chunk=new Uint8Array(size);
      for(let j=0;j<size;j++)chunk[j]=raw.charCodeAt(i+j);
      chunks.push(chunk)
    }
    return new Blob(chunks,{type:mime})
  }
  async function send(msg){
    try{return await chrome.runtime.sendMessage(msg)}catch{return {ok:false,error:'Расширение недоступно. Обнови вкладку.'}}
  }
  async function play(record,button){
    if(!enabled||!isId(record.id))return;
    if(currentId===record.id&&blobUrl){
      await toggleAudio();
      return
    }
    if(currentId===record.id&&!blobUrl)return;
    stopAudio();
    const seq=playSeq;currentId=record.id;playingRow=button;button.classList.add('active');
    selectPlayer(true);updateControls();ui.nowName.textContent=record.title+(record.artists?' · '+record.artists:'');
    setPlayStatus('Загружается аудио…');
    const r=await send({type:'audio',id:record.id});
    if(seq!==playSeq||!enabled)return;
    if(!r?.ok){stopAudio('',true);setPlayStatus(r?.error||'Не удалось загрузить аудио.',true);return}
    try{
      blobUrl=URL.createObjectURL(binary(r.base64,r.mime||'audio/mpeg'));ui.audio.src=blobUrl;nativeControls(false);updateControls();
      setPlayStatus('Аудио готово');
      await toggleAudio()
    }catch(e){if(seq===playSeq){stopAudio('',true);setPlayStatus(e.message||'Аудио повреждено.',true)}}
  }
  function duration(ms){
    const sec=Math.floor(Number(ms)/1000);
    return Number.isFinite(sec)&&sec>0&&sec<36000?Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'):''
  }
  function renderResults(results){
    ui.list.replaceChildren();
    for(const item of results){
      if(!item||!isId(item.id))continue;
      const rec={id:String(item.id),title:clean(item.title)||'Трек '+item.id,artists:clean(Array.isArray(item.artists)?item.artists.join(', '):item.artists),synthetic:item.synthetic===true,durationMs:item.durationMs};
      const row=el('div','row'),button=iconButton('play','play','Воспроизвести '+rec.title),track=el('div','track'),name=el('span','track-name',rec.title),artist=el('span','artist',rec.artists||'Неизвестный исполнитель'),meta=el('div','meta'),tag=el('span','tag'+(rec.synthetic?' synthetic':''),rec.synthetic?'ВОССТАНОВЛЕН':'ИЗ БАЗЫ');
      button.dataset.trackTitle=rec.title;button.setAttribute('aria-pressed','false');tag.title=rec.synthetic?'Восстановленная запись из внешней базы, не часть каталога Яндекса':'Альтернативная версия из внешней базы';
      name.title=rec.title;artist.title=rec.artists;track.append(name,artist);meta.append(tag);
      const time=duration(rec.durationMs);if(time)meta.append(el('span','duration',time));
      row.append(button,track,meta);ui.list.append(row);
      if(currentId===rec.id){if(playingRow)playingRow.classList.remove('active');button.classList.add('active');playingRow=button;updateControls()}
      button.addEventListener('click',()=>{remote=false;play(rec,button)})
    }
  }
  async function search(q,{automatic=false,force=false}={}){
    q=clean(q);if(!enabled||(!opened&&!automatic))return;
    clearTimeout(debounce);
    if(!force&&activeQuery===q&&ui.list.childElementCount>0){if(automatic&&!dismissed)setOpened(true);return}
    activeQuery=q;const seq=++querySeq;
    setStatus('Поиск в базе…');showEmpty(false);ui.list.replaceChildren();updateLauncher(0);
    const r=await send({type:'search',query:q});
    if(seq!==querySeq||!enabled)return;
    if(!r?.ok){setStatus(r?.error||'База недоступна.',true);showEmpty(true,'Не удалось выполнить поиск','Проверь соединение и повтори запрос.');return}
    const rows=Array.isArray(r.results)?r.results.slice(0,50):[],total=Math.max(rows.length,Number.isFinite(r.total)?r.total:0);
    renderResults(rows);updateLauncher(total);
    setStatus(total>0?(total>rows.length?'Показано '+rows.length+' из '+total:'Результаты из локальной базы'):q?'Ничего не найдено':'Каталог пуст');
    showEmpty(!total,q?'Запись не найдена':'Нет доступных записей',q?'Попробуй другое название, исполнителя или ID.':'Обнови базу расширения и повтори поиск.');
    if(automatic&&total>0&&rows.length>0&&!dismissed)setOpened(true)
  }
  function queueSearch(q,automatic=false,force=false){clearTimeout(debounce);querySeq++;debounce=setTimeout(()=>search(q,{automatic,force}),250)}
  function manualOpen(allowEmpty=false){
    if(!enabled)return;
    dismissed=false;setOpened(true);
    const route=routeInfo(),q=clean(ui.input.value)||(!allowEmpty?route.id:'')||route.query;
    ui.input.value=q;search(q,{force:true});ui.input.focus({preventScroll:true})
  }
  function syncSite(force=false){
    if(!enabled)return;
    const href=location.href;if(!force&&href===lastRoute)return;lastRoute=href;
    const route=routeInfo();lastDirectId=route.id;
    ui.route.hidden=!lastDirectId;
    if(route.query!==lastSiteQuery||force){
      lastSiteQuery=route.query;
      if(route.query){ui.input.value=route.query;queueSearch(route.query,true,true)}
      else if(opened&&force)queueSearch(ui.input.value,false,true)
      else {clearTimeout(debounce);querySeq++;updateLauncher(0);activeQuery='';ui.list.replaceChildren();if(opened){setStatus('Введи название или артиста');showEmpty(false)}}
    }
  }
  function applyEnabled(on){
    on=on===true;if(on===enabled)return;enabled=on;
    host.hidden=!enabled;
    if(!enabled){setOpened(false);clearTimeout(debounce);querySeq++;activeQuery='';updateLauncher(0);ui.list.replaceChildren();stopAudio();return}
    syncSite(true)
  }
  function mount(){
    if(host||!document.documentElement)return;
    host=el('div');host.dataset.fkRestoreRoot='true';host.hidden=true;host.style.setProperty('display','none','important');
    const root=host.attachShadow({mode:'closed'}), style=el('style',null,css);
    const launcher=el('button','launcher'),mark=logo('mark'),launcherText=el('span','launch-text','Восстановленные треки'),launchCount=el('span','launch-count'),chevron=el('span','launch-chevron');
    launcher.type='button';launcher.setAttribute('aria-expanded','false');launcher.setAttribute('aria-label','Восстановленные треки');launchCount.hidden=true;chevron.setAttribute('aria-hidden','true');launcher.append(mark,launcherText,launchCount,chevron);
    const panel=el('section','panel');panel.hidden=true;panel.setAttribute('aria-label','Восстановленные треки');panel.setAttribute('role','region');
    const header=el('header'),identity=el('div','identity'),brand=logo('brandmark'),heading=el('div'),title=el('h2','title','Восстановленные треки'),sub=el('p','sub','Yandex-Music-UnCensored · локальный каталог'),close=el('button','close');
    close.type='button';close.setAttribute('aria-label','Свернуть');close.title='Свернуть (Esc)';const closeSign=el('span','close-symbol','×');closeSign.setAttribute('aria-hidden','true');close.append(closeSign);heading.append(title,sub);identity.append(brand,heading);header.append(identity,close);
    const form=el('form','search'),searchWrap=el('div','search-wrap'),searchIcon=el('span','search-icon'),input=el('input','field'),find=el('button','find','Найти');searchIcon.setAttribute('aria-hidden','true');input.type='search';input.maxLength=MAX_QUERY;input.placeholder='Трек, артист или ID';input.setAttribute('aria-label','Поиск в базе');find.type='submit';searchWrap.append(searchIcon,input);form.append(searchWrap,find);
    const route=el('button','route','Найти текущий трек по ID');route.type='button';route.hidden=true;
    const resultsBar=el('div','resultsbar'),status=el('div','status','Введи название или артиста'),resultCount=el('span','result-count');status.setAttribute('aria-live','polite');resultCount.hidden=true;resultCount.setAttribute('aria-label','Число результатов');resultsBar.append(status,resultCount);
    const list=el('div','list'),empty=el('div','empty'),emptyTitle=el('strong'),emptyBody=el('span');empty.hidden=true;empty.append(emptyTitle,emptyBody);
    const now=el('div','now'),nowHead=el('div','now-head'),nowInfo=el('div','now-info'),nowKicker=el('p','now-kicker','ЛОКАЛЬНЫЙ ПЛЕЕР'),nowName=el('p','now-name'),playStatus=el('p','play-status'),nativeToggle=iconButton('native-toggle','native','Стандартный аудиоплеер'),stop=iconButton('stop','stop','Остановить');
    now.hidden=true;playStatus.setAttribute('aria-live','polite');nativeToggle.setAttribute('aria-pressed','false');nativeToggle.disabled=true;nowInfo.append(nowKicker,nowName);nowHead.append(nowInfo,nativeToggle,stop);
    const playerControls=el('div','player-controls'),mainPlay=iconButton('main-play','play','Воспроизвести'),timeline=el('div','timeline'),seek=el('input','seek'),time=el('div','time'),timeCurrent=el('span','time-current','0:00'),timeTotal=el('span','time-total','0:00'),volumeGroup=el('div','volume-group'),mute=iconButton('control-icon mute','volume','Выключить звук'),volumePanel=el('div','volume-panel'),volume=el('input','volume');
    mainPlay.disabled=true;mainPlay.setAttribute('aria-pressed','false');seek.type='range';seek.min='0';seek.max='1000';seek.step='1';seek.value='0';seek.disabled=true;seek.setAttribute('aria-label','Позиция воспроизведения');time.append(timeCurrent,timeTotal);timeline.append(seek,time);volume.type='range';volume.min='0';volume.max='100';volume.step='1';volume.value='100';volume.setAttribute('aria-label','Громкость');volumePanel.append(volume);mute.setAttribute('aria-pressed','false');volumeGroup.append(mute,volumePanel);playerControls.append(mainPlay,timeline,volumeGroup);playerControls.hidden=true;
    const audio=el('audio','audio');audio.controls=true;audio.preload='auto';audio.hidden=true;audio.dataset.fkRestored='true';now.append(nowHead,playStatus,playerControls,audio);
    const note=el('footer','note'),info=el('span','info-mark','i'),noteText=el('span',null,'Внешняя база — треки не добавляются в официальный каталог Яндекса.');info.setAttribute('aria-hidden','true');note.append(info,noteText);
    panel.append(header,form,route,resultsBar,list,empty,now,note);launcher.hidden=true;root.append(style,panel,launcher);document.documentElement.append(host);
    ui={panel,launcher,launcherText,launchCount,resultCount,input,route,status,list,empty,emptyTitle,emptyBody,now,nowName,playStatus,audio,playerControls,mainPlay,seek,timeCurrent,timeTotal,volume,mute,nativeToggle};
    launcher.addEventListener('click',()=>{if(opened){dismissed=true;setOpened(false)}else manualOpen()});
    close.addEventListener('click',()=>{dismissed=true;setOpened(false);launcher.focus({preventScroll:true})});
    form.addEventListener('submit',e=>{e.preventDefault();search(input.value,{force:true})});
    input.addEventListener('input',()=>queueSearch(input.value,false,true));
    route.addEventListener('click',()=>{if(lastDirectId){input.value=lastDirectId;search(lastDirectId,{force:true})}});
    stop.addEventListener('click',()=>stopAudio());mainPlay.addEventListener('click',()=>toggleAudio());seek.addEventListener('input',seekAudio);volume.addEventListener('input',setVolume);mute.addEventListener('click',toggleMute);nativeToggle.addEventListener('click',()=>nativeControls(!nativeOpen));
    audio.addEventListener('playing',onAudioReady);
    audio.addEventListener('pause',()=>{if(enabled&&blobUrl&&currentId){setPlayStatus('Пауза');updateControls()}});
    audio.addEventListener('ended',()=>{if(currentId){setPlayStatus('Воспроизведение завершено');updateControls()}});
    for(const event of ['timeupdate','durationchange','loadedmetadata','seeked','volumechange'])audio.addEventListener(event,updateControls);
    audio.addEventListener('error',()=>{if(currentId&&blobUrl){stopAudio('',true);setPlayStatus('Браузер не смог воспроизвести запись.',true)}});
    panel.addEventListener('keydown',e=>{if(e.key==='Escape'){dismissed=true;setOpened(false);launcher.focus({preventScroll:true})}});
    // Прямые стили не дают странице случайно переопределить видимость изолированного корня.
    const realApply=applyEnabled;function toggle(on){realApply(on);if(enabled)host.style.removeProperty('display');else host.style.setProperty('display','none','important')}
    chrome.storage.local.get(['enabled']).then(v=>toggle(v.enabled)).catch(()=>toggle(false));
    chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes.enabled)toggle(changes.enabled.newValue);if(changes.catalog&&enabled&&(opened||lastSiteQuery))queueSearch(ui.input.value,!!lastSiteQuery,true)});
    chrome.runtime.onMessage.addListener((msg,sender,respond)=>{if(msg?.kind!=='open-restored')return;if(enabled)manualOpen(true);respond?.({ok:enabled})});
    // Мини-плеер в попапе расширения: поиск там, звук здесь, на вкладке Яндекс Музыки.
    chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
      if(sender?.id!==chrome.runtime.id||sender.tab)return;
      if(msg?.kind==='restored-state'){respond(remoteState());return}
      if(msg?.kind==='restored-play'){
        const r=msg.record||{};if(!enabled||!isId(r.id)){respond({ok:true,enabled,id:'',error:true});return}
        remote=true;const rec={id:String(r.id),title:clean(r.title)||'Трек '+r.id,artists:clean(r.artists)};
        play(rec,iconButton('play','play',rec.title)).finally(()=>respond(remoteState()));return true}
      if(msg?.kind==='restored-control'){
        if(msg.action==='stop'){stopAudio();respond(remoteState());return}
        if(msg.action==='toggle'){remote=true;toggleAudio().finally(()=>respond(remoteState()));return true}
      }
    });
    document.addEventListener('input',e=>{if(!enabled||!isSearchField(e.target))return;const q=clean(e.target.value);if(!q){lastSiteQuery='';clearTimeout(debounce);querySeq++;activeQuery='';ui.input.value='';ui.list.replaceChildren();updateLauncher(0);if(opened){setStatus('Введи название или артиста');showEmpty(false)};return}lastSiteQuery=q;ui.input.value=q;queueSearch(q,true,true)},true);
    window.addEventListener('message',e=>{const d=e.data;if(e.source===window&&e.origin===location.origin&&d?.channel===CHANNEL&&d.side==='page'&&d.type==='native-started'&&blobUrl&&!ui.audio.paused)ui.audio.pause()});
    window.addEventListener('popstate',()=>syncSite());window.addEventListener('hashchange',()=>syncSite());
    window.addEventListener('pagehide',()=>stopAudio());
    setInterval(()=>{if(!host.isConnected&&document.documentElement)document.documentElement.append(host);syncSite()},850);
  }
  if(document.documentElement)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
