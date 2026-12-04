/* Main world. Tracks the mod can play stop looking unavailable: Yandex Music's own data is
 * corrected on the way to the page (available, no RKN disclaimer, original title and cover),
 * and tracks cut out of albums and artist pages are put back in their places.
 * Approach and v2 data format: FckCensor by Hazzz895 (MIT). Only api.music.yandex.* JSON is
 * touched; no account data is read and nothing is sent anywhere. */
(()=>{
  'use strict';
  // Optional layer: whatever happens here must never stop the player integration after it.
  try{
  if(typeof window==='undefined'||typeof document==='undefined'||window.__ymucRestoreInstalled)return;
  Object.defineProperty(window,'__ymucRestoreInstalled',{value:true});
  const channel='fk-browser-v1', origin=location.origin;
  const RKN='65256e7f0ec8594f3459e3fa';
  const API=/^https:\/\/api\.music\.yandex\.(?:ru|net|com|by|kz|uz)\//;
  const SKIP=/\/(?:get-file-info|file-info|plays|feedback|account|settings|permission-alerts|disclaimers|lyrics|tags\/|rotor\/session\/[^/]+\/feedback)/;
  const COVER=/^avatars\.yandex\.net\/get-music-content\/[0-9]{1,12}\/[A-Za-z0-9._-]{1,120}\/%%$/;
  const ID=/^\d{1,20}$/;
  const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const keyOf=v=>/^(\d{1,20})(?::\d{1,20})?$/.exec(String(v??''))?.[1]||'';
  const text=v=>typeof v==='string'&&v.length<=320?v:'';
  const EMPTY=Object.freeze({tracks:{},albums:{},artistsInsertions:{},names:{},durations:{}});
  let enabled=false, ids=new Set(), meta=EMPTY, trackAlbum=new Map(), patched=0;
  const albumInfo=new Map();
  // The first API answers of a page may come before the catalogue: wait for it briefly once.
  let ready=false;const waiting=[];
  const settle=()=>{if(ready)return;ready=true;for(const f of waiting.splice(0))f()};
  setTimeout(settle,3000);
  const whenReady=()=>ready?Promise.resolve():new Promise(r=>waiting.push(r));

  // Answers of the mod's base search (IDs only), by request token.
  const searchWait=new Map();let searchSeq=0,searched=0;
  window.addEventListener('message',e=>{
    const d=e.data;
    if(e.source!==window||e.origin!==origin||d?.channel!==channel||d.side!=='extension')return;
    if(d.type==='search'){const done=typeof d.token==='string'&&searchWait.get(d.token);if(done)done(Array.isArray(d.ids)?d.ids:[]);return}
    if(d.type!=='catalog')return;
    enabled=d.enabled===true;
    ids=new Set(enabled&&Array.isArray(d.ids)?d.ids.slice(0,30000).filter(x=>typeof x==='string'&&ID.test(x)):[]);
    const m=enabled&&plain(d.meta)?d.meta:EMPTY;
    meta={tracks:plain(m.tracks)?m.tracks:{},albums:plain(m.albums)?m.albums:{},artistsInsertions:plain(m.artistsInsertions)?m.artistsInsertions:{},names:plain(m.names)?m.names:{},durations:plain(m.durations)?m.durations:{}};
    trackAlbum=new Map();
    for(const [aid,a] of Object.entries(meta.albums)){
      if(!ID.test(aid)||!Array.isArray(a?.volumes))continue;
      a.volumes.forEach((vol,vi)=>Array.isArray(vol)&&vol.forEach((tid,ii)=>{if(typeof tid==='string'&&ID.test(tid)&&!trackAlbum.has(tid))trackAlbum.set(tid,{albumId:aid,volume:vi+1,index:ii+1})}));
    }
    settle();scheduleRows();if(storeRoot)scheduleStore();
  });

  // ---- Titles -------------------------------------------------------------------------
  function escape(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}
  // «так по***» fits «так похуй»: every masked run stands for a few non-space characters.
  function fitsMask(masked,original){
    if(!masked.includes('*')||!original||original.includes('*'))return false;
    try{return new RegExp('^'+masked.split(/(\*+)/).map(p=>p[0]==='*'?'\\S{1,'+(p.length+3)+'}':escape(p)).join('')+'$','iu').test(original)}catch{return false}
  }
  function originalTitle(id,current){
    const m=meta.tracks[id],own=text(m?.title);
    if(own)return own;
    const name=text(meta.names[id]);
    return typeof current==='string'&&fitsMask(current,name)?name:'';
  }

  // ---- Tracks and albums ----------------------------------------------------------------
  const isTrack=o=>typeof o.title==='string'&&o.id!=null&&('realId' in o||Array.isArray(o.albums))&&!('trackCount' in o)&&!('volumes' in o);
  const isAlbum=o=>typeof o.title==='string'&&o.id!=null&&('trackCount' in o||Array.isArray(o.volumes))&&!('realId' in o);
  const cover=v=>typeof v==='string'&&COVER.test(v)?v:'';
  function rememberAlbum(a){
    const id=keyOf(a.id);if(!id)return;
    const old=albumInfo.get(id)||{};
    albumInfo.set(id,{...old,id:a.id,title:a.title||old.title,coverUri:a.coverUri||a.cover?.uri||old.coverUri,
      artists:Array.isArray(a.artists)&&a.artists.length?a.artists:old.artists,year:a.year||old.year,genre:a.genre||old.genre,
      metaType:a.metaType||old.metaType,contentWarning:a.contentWarning||old.contentWarning});
  }
  function artistStub(a){return {id:Number(a.id),name:a.name,various:false,composer:false,available:true,cover:undefined,genres:[],disclaimers:[]}}
  function albumStub(id,position){
    const info=albumInfo.get(id)||{},m=meta.albums[id]||{};
    const coverUri=cover(m.coverUri)||info.coverUri||'';
    const artists=info.artists||(Array.isArray(m.artists)?m.artists.filter(a=>ID.test(a?.id)&&text(a?.name)).map(artistStub):[]);
    return {id:Number(id),title:text(m.title)||info.title||'',metaType:info.metaType||'music',year:info.year,genre:info.genre,
      coverUri,cover:coverUri?{uri:coverUri}:undefined,ogImage:coverUri||undefined,artists,available:true,availableForPremiumUsers:true,
      labels:[],disclaimers:[],trackPosition:position?{volume:position.volume,index:position.index}:undefined};
  }
  // Returns true when the track object was changed.
  function fixTrack(t,context){
    const id=keyOf(t.id);if(!id)return false;
    const playable=ids.has(id),m=plain(meta.tracks[id])?meta.tracks[id]:null;
    let changed=false;const set=(k,v)=>{if(t[k]!==v){t[k]=v;changed=true}};
    const title=originalTitle(id,t.title);
    if(title&&title!==t.title)set('title',title);
    if(!playable&&!m)return changed;
    if(playable){
      set('available',true);
      if('isAvailable' in t)set('isAvailable',true);
      if(t.availableForPremiumUsers===false)set('availableForPremiumUsers',true);
      if(t.availableFullWithoutPermission===false)set('availableFullWithoutPermission',true);
      if('error' in t){delete t.error;changed=true}
      if(Array.isArray(t.disclaimers)){const keep=t.disclaimers.filter(x=>!String(x).includes(RKN));if(keep.length!==t.disclaimers.length)set('disclaimers',keep)}
      const ms=Number(m?.durationMs||meta.durations[id]);
      if(!t.durationMs&&ms>0&&ms<=86400000)set('durationMs',ms);
      if(!Array.isArray(t.albums)||!t.albums.length){
        const where=context?.albumId?{albumId:context.albumId,volume:context.volume,index:context.index}:trackAlbum.get(id);
        if(where)set('albums',[albumStub(where.albumId,where)]);
      }
    }
    if(m&&Array.isArray(m.artists)&&(!Array.isArray(t.artists)||!t.artists.length)){
      const list=m.artists.filter(a=>ID.test(a?.id)&&text(a?.name)).map(artistStub);
      if(list.length)set('artists',list);
    }
    const own=cover(m?.coverUri);
    if(own){set('coverUri',own);set('ogImage',own)}
    else if(playable&&!t.coverUri){
      const a=Array.isArray(t.albums)?t.albums[0]:null,uri=a?.coverUri||a?.cover?.uri;
      if(uri){set('coverUri',uri);if(!t.ogImage)set('ogImage',uri)}
    }
    return changed;
  }
  function fixAlbum(a){
    const id=keyOf(a.id);if(!id)return false;
    const m=plain(meta.albums[id])?meta.albums[id]:null;let changed=false;
    if(m){
      const title=text(m.title);if(title&&a.title.includes('*')&&a.title!==title){a.title=title;changed=true}
      const uri=cover(m.coverUri);
      if(uri&&a.coverUri!==uri){a.coverUri=uri;a.ogImage=uri;if(plain(a.cover))a.cover={...a.cover,uri};changed=true}
    }
    rememberAlbum(a);
    return changed;
  }
  function walk(node,depth,state){
    if(depth>16||!node||typeof node!=='object')return;
    if(Array.isArray(node)){for(const x of node)walk(x,depth+1,state);return}
    if(isTrack(node)){if(fixTrack(node))state.changed=true}
    else if(isAlbum(node)){if(fixAlbum(node))state.changed=true}
    for(const k in node){const v=node[k];if(v&&typeof v==='object')walk(v,depth+1,state)}
  }

  // ---- Inserting cut-out tracks ----------------------------------------------------------
  const nativeFetch=window.fetch;
  function requestHeaders(input,init){
    const h=new Headers(input instanceof Request?input.headers:undefined);
    if(init?.headers)new Headers(init.headers).forEach((v,k)=>h.set(k,v));
    for(const k of ['content-type','content-length'])h.delete(k);
    h.set('content-type','application/x-www-form-urlencoded');
    return h;
  }
  // Full track objects for the given IDs, through Yandex's own API with the page's own headers.
  async function fetchTracks(list,request){
    const out=new Map();if(!list.length)return out;
    try{
      const res=await nativeFetch.call(window,request.base+'tracks',{method:'POST',headers:requestHeaders(request.input,request.init),
        credentials:request.init?.credentials||(request.input instanceof Request?request.input.credentials:'same-origin'),
        body:'track-ids='+list.slice(0,100).join(',')+'&with-positions=true'});
      const data=res.ok?await res.json():null;
      const tracks=Array.isArray(data)?data:Array.isArray(data?.result)?data.result:[];
      for(const t of tracks)if(plain(t)&&keyOf(t.id))out.set(keyOf(t.id),t);
    }catch{}
    return out;
  }
  function insertAt(list,item,index){
    const at=index>=0?Math.min(index,list.length):Math.max(0,list.length+index+1);
    list.splice(at,0,item);
  }
  function sameIdType(sample,id){return typeof sample==='number'?Number(id):id}
  async function fillAlbum(a,request){
    const aid=keyOf(a.id),m=meta.albums[aid];
    if(!Array.isArray(a.volumes)||!Array.isArray(m?.volumes))return false;
    const present=new Set(a.volumes.flat().map(t=>keyOf(plain(t)?t.id:t)));
    const missing=[];
    m.volumes.forEach((vol,vi)=>Array.isArray(vol)&&vol.forEach((tid,ii)=>{if(ID.test(tid)&&!present.has(tid)&&ids.has(tid))missing.push({tid,vi,ii})}));
    if(!missing.length)return false;
    rememberAlbum(a);
    const sample=a.volumes.flat()[0];
    const rich=plain(sample)&&typeof sample.title==='string';
    const full=rich?await fetchTracks(missing.map(x=>x.tid),request):null;
    let added=0;
    for(const {tid,vi,ii} of missing){
      let item;
      if(rich){
        item=full.get(tid);if(!item)continue;
        fixTrack(item,{albumId:aid,volume:vi+1,index:ii+1});
      }else item={id:sameIdType(plain(sample)?sample.id:sample,tid)};
      while(a.volumes.length<=vi)a.volumes.push([]);
      const vol=a.volumes[vi],order=m.volumes[vi];
      // Right after the nearest earlier track of the original order that is already there.
      let at=0;
      for(let j=ii-1;j>=0;j--){const k=vol.findIndex(t=>keyOf(plain(t)?t.id:t)===order[j]);if(k>=0){at=k+1;break}}
      vol.splice(at,0,item);present.add(tid);added++;
    }
    if(!added)return false;
    if(Number.isSafeInteger(a.trackCount))a.trackCount=a.volumes.reduce((n,v)=>n+(Array.isArray(v)?v.length:0),0);
    if(a.available===false)a.available=true;
    return true;
  }
  async function fillArtistTracks(list,artistId,request){
    const ins=meta.artistsInsertions[artistId]?.tracks;
    if(!Array.isArray(ins)||!Array.isArray(list))return 0;
    const present=new Set(list.map(t=>keyOf(plain(t)?t.id:t)));
    const wanted=ins.filter(x=>ID.test(x?.releaseId)&&ids.has(x.releaseId)&&!present.has(x.releaseId));
    if(!wanted.length)return 0;
    const sample=list[0],rich=list.length?plain(sample):true;
    const full=rich?await fetchTracks(wanted.map(x=>x.releaseId),request):null;
    let added=0;
    for(const x of wanted){
      let item;
      if(rich){item=full.get(x.releaseId);if(!item)continue;fixTrack(item)}
      else item=sameIdType(sample,x.releaseId);
      insertAt(list,item,Number.isSafeInteger(x.index)?x.index:-1);added++;
    }
    return added;
  }
  // ---- The site's own search ---------------------------------------------------------------
  // Yandex leaves restricted tracks out of its search. The mod's base is searched with the same
  // query (title and artist, every word must match) and the tracks it can play are put at the
  // top of the track results, as ordinary Yandex tracks.
  function baseSearch(query){
    return new Promise(resolve=>{
      const token='s'+(++searchSeq)+'.'+Math.random().toString(36).slice(2,10);
      const timer=setTimeout(()=>{searchWait.delete(token);resolve([])},2500);
      searchWait.set(token,list=>{clearTimeout(timer);searchWait.delete(token);resolve(list)});
      window.postMessage({channel,side:'page',type:'search',token,query},origin);
    });
  }
  const SEARCH_LIMIT=5;
  async function fillSearch(root,request){
    if(!plain(root)||Number(request.query.get('page'))>0)return false;
    const types=String(request.query.get('type')||'');
    if(types&&!/(?:^|,)(?:track|tracks|all)(?:,|$)/.test(types))return false;
    const query=String(request.query.get('text')||'').trim();
    if(query.length>160||query.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,'').length<2)return false;
    // Mixed results [{type:'track',track}] or a tracks block {tracks:{results:[track]}}.
    const mixed=Array.isArray(root.results)?root.results:null;
    const block=!mixed&&plain(root.tracks)&&Array.isArray(root.tracks.results)?root.tracks:null;
    if(!mixed&&!block)return false;
    const present=new Set();
    for(const r of mixed||block.results){const t=mixed?r?.track:r;const id=keyOf(plain(t)?t.id:'');if(id)present.add(id)}
    for(const b of Array.isArray(root.bestResults)?root.bestResults:[]){const id=keyOf(b?.best_result_track?.id);if(id)present.add(id)}
    const found=(await baseSearch(query)).filter(id=>typeof id==='string'&&ID.test(id)&&ids.has(id)&&!present.has(id)).slice(0,SEARCH_LIMIT);
    if(!found.length)return false;
    const full=await fetchTracks(found,request);
    const items=[];for(const id of found){const t=full.get(id);if(t){fixTrack(t);items.push(t)}}
    if(!items.length)return false;
    if(mixed){const first=mixed.findIndex(r=>r?.type==='track');mixed.splice(first<0?0:first,0,...items.map(track=>({type:'track',track})))}
    else{block.results.unshift(...items);if(Number.isFinite(Number(block.total)))block.total=Number(block.total)+items.length}
    searched+=items.length;
    return true;
  }
  async function patch(data,request){
    const state={changed:false},root=plain(data)&&'result' in data?data.result:data;
    walk(root,0,state);
    const path=request.path;
    let m=/^albums\/(\d{1,20})(?:\/with-tracks)?$/.exec(path);
    if(m&&plain(root)&&keyOf(root.id)===m[1]&&await fillAlbum(root,request))state.changed=true;
    m=/^artists\/(\d{1,20})\/(tracks|track-ids)$/.exec(path);
    if(m&&!(Number(request.query.get('page'))>0)){
      const list=Array.isArray(root)?root:root?.tracks,before=Array.isArray(list)?list.length:0;
      const added=await fillArtistTracks(list,m[1],request);
      if(added){state.changed=true;if(plain(root?.pager)&&Number.isFinite(Number(root.pager.total)))root.pager.total=Number(root.pager.total)+added}
      void before;
    }
    if(/^search(?:\/instant(?:\/mixed)?)?$/.test(path)&&await fillSearch(root,request))state.changed=true;
    // Popular tracks block of an artist page.
    if(/^artists\/\d{1,20}\//.test(path)||/^landing/.test(path)){
      const blocks=[];(function find(n,d){if(d>10||!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(x=>find(x,d+1));return}
        if(n.type==='ARTIST_POPULAR_TRACKS'&&Array.isArray(n.tracks))blocks.push(n);for(const k in n)find(n[k],d+1)})(root,0);
      const artist=/^artists\/(\d{1,20})\//.exec(path)?.[1];
      for(const b of blocks){
        const id=artist||/artist[:/](\d{1,20})/.exec(String(b.source?.uri||b.uri||''))?.[1];
        if(id&&await fillArtistTracks(b.tracks,id,request))state.changed=true;
      }
    }
    return state.changed;
  }

  // ---- fetch -----------------------------------------------------------------------------
  async function rewrite(res,request){
    try{
      if(ready&&!enabled)return res;
      if(!res.ok||res.type==='opaque'||!/json/i.test(res.headers.get('content-type')||''))return res;
      if(Number(res.headers.get('content-length'))>8*1024*1024)return res;
      await whenReady();
      if(!enabled||!ids.size&&!Object.keys(meta.names).length)return res;
      let data;try{data=await res.clone().json()}catch{return res}
      if(!await patch(data,request))return res;
      const headers=new Headers(res.headers);headers.delete('content-length');headers.delete('content-encoding');
      const out=new Response(JSON.stringify(data),{status:res.status,statusText:res.statusText,headers});
      for(const k of ['url','redirected','type'])try{Object.defineProperty(out,k,{value:res[k],configurable:true})}catch{}
      patched++;
      return out;
    }catch{return res}
  }
  function patchedFetch(input,init){
    const result=nativeFetch.apply(window,arguments);
    let url='';
    try{url=typeof input==='string'?input:input instanceof URL?input.href:input instanceof Request?input.url:String(input?.url||'')}catch{}
    if(!API.test(url))return result;
    let parsed;try{parsed=new URL(url)}catch{return result}
    const path=parsed.pathname.replace(/^\/+/,'');
    if(SKIP.test('/'+path))return result;
    const request={input,init,base:parsed.origin+'/',path,query:parsed.searchParams};
    return result.then(res=>rewrite(res,request));
  }
  if(typeof nativeFetch==='function'&&typeof Response==='function'&&typeof Headers==='function'){
    try{Object.defineProperty(patchedFetch,'name',{value:'fetch'});window.fetch=patchedFetch}catch{}
  }

  // ---- Data already in the page (server-rendered first page, data loaded before this script)
  // Rows show tracks of the page's MobX-State-Tree store. A model is corrected in place and
  // the site redraws the row itself: coloured, with its link, playable from album queues.
  let storeRoot=null,storeTimer=0,storeAt=0,rowTimer=0,lastHref='',fixed=0;
  function fiberTrack(el){
    const key=Object.keys(el).find(k=>k.startsWith('__reactFiber'));let f=key?el[key]:null;
    for(let i=0;f&&i<8;i++,f=f.return){const t=f.memoizedProps?.track;if(t&&typeof t==='object'&&t.id!=null&&t.$treenode)return t}
    return null;
  }
  function editModel(model,fn){
    const root=model?.$treenode?.root;if(!root||!('isProtectionEnabled' in root))return false;
    const was=root.isProtectionEnabled;
    try{root.isProtectionEnabled=false;fn();return true}catch{return false}finally{root.isProtectionEnabled=was}
  }
  function fixModel(t){
    const id=keyOf(t.id);if(!id)return false;
    const playable=ids.has(id),title=originalTitle(id,t.title);
    const disclaimers=Array.isArray(t.disclaimers)||t.disclaimers?.slice?[...t.disclaimers]:null;
    const rkn=!!disclaimers?.some(x=>String(x).includes(RKN));
    const ms=Number(meta.tracks[id]?.durationMs||meta.durations[id]),duration=playable&&!t.durationMs&&ms>0&&ms<=86400000;
    const needed=playable&&(t.isAvailable===false||t.isRemoved===true||rkn||duration)||title&&title!==t.title;
    if(!needed)return false;
    const ok=editModel(t,()=>{
      if(playable){
        if(t.isAvailable===false)t.isAvailable=true;
        if(t.isRemoved===true)t.isRemoved=false;
        if(duration)t.durationMs=ms;
        // Without the RKN entry the bare "modal" flag has nothing to show.
        if(rkn)t.disclaimers=disclaimers.filter(x=>!String(x).includes(RKN)&&x!=='modal');
      }
      if(title&&title!==t.title)t.title=title;
    });
    if(ok)fixed++;
    return ok;
  }
  function fixStore(){
    const root=storeRoot;if(!root||!enabled)return;
    lastHref=location.href;
    const stack=[root];let seen=0;
    while(stack.length&&seen<60000){
      const node=stack.pop();seen++;
      const v=node.value;
      if(v&&typeof v==='object'&&'isAvailable' in v&&typeof v.title==='string'&&v.id!=null)fixModel(v);
      if(typeof node.getChildren==='function'){try{for(const c of node.getChildren())stack.push(c)}catch{}}
    }
  }
  function scheduleStore(){
    if(storeTimer)return;
    storeTimer=setTimeout(()=>{storeTimer=0;storeAt=Date.now();fixStore()},Math.max(150,1500-(Date.now()-storeAt)));
  }
  function scheduleRows(){if(!rowTimer)rowTimer=setTimeout(()=>{rowTimer=0;fixRows()},120)}
  function fixRows(){
    if(!enabled||!document.body)return;
    let changed=false;
    for(const row of document.querySelectorAll('[class*="CommonTrack_root"]')){
      const model=fiberTrack(row);if(!model)continue;
      if(!storeRoot){storeRoot=model.$treenode.root;changed=true}
      if(fixModel(model))changed=true;
    }
    // Rows outside the visible part of a list (album queues) are checked in the whole tree,
    // but only when something was found or the page changed.
    if(storeRoot&&(changed||location.href!==lastHref))scheduleStore();
  }
  if(typeof MutationObserver==='function')new MutationObserver(list=>{if(enabled&&list.some(m=>[...m.addedNodes].some(n=>n.nodeType===1)))scheduleRows()}).observe(document,{subtree:true,childList:true});
  Object.defineProperty(window,'__ymucRestoreStatus',{value:()=>({enabled,ids:ids.size,metaTracks:Object.keys(meta.tracks).length,names:Object.keys(meta.names).length,patched,fixed,searched,store:!!storeRoot,hooked:window.fetch===patchedFetch}),configurable:true});
  // Ask for the catalogue in case it was announced before this script ran.
  window.postMessage({channel,side:'page',type:'hello'},origin);
  }catch{}
})();
