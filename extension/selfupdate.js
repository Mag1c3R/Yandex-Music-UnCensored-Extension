'use strict';
// In-browser auto-update for "Load unpacked" installs, without any helper app.
//
// The user points the extension at its own folder once (File System Access).
// A new release is then fetched file by file from the GitHub tag, every file is
// checked against the git blob hash from the GitHub tree, written into the folder
// with manifest.json last, and the extension reloads itself.
// Shared by the service worker (importScripts) and extension pages (<script>).
const YMUCSelfUpdate=(()=>{
  const REPO='Mag1c3R/Yandex-Music-UnCensored-Extension';
  const API='https://api.github.com/repos/'+REPO;
  const RAW='https://raw.githubusercontent.com/'+REPO+'/';
  const SUB='extension/';
  const CHECK_FILE='ymuc-folder-check.txt';
  const SAFE_PATH=/^(?!\.)(?!.*\/\.)(?!.*\.\.)[A-Za-z0-9._\-\/]{1,200}$/;
  const MAX_FILES=300,MAX_BYTES=20*1024*1024;

  // --- stored folder handle (IndexedDB is the only store that keeps handles) ---
  function db(){
    return new Promise((res,rej)=>{
      const r=indexedDB.open('ymuc-selfupdate',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('kv');
      r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);
    });
  }
  async function kv(mode,fn){
    const d=await db();
    try{return await new Promise((res,rej)=>{const t=d.transaction('kv',mode);const q=fn(t.objectStore('kv'));
      t.oncomplete=()=>res(q?.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}
    finally{d.close()}
  }
  const getHandle=()=>kv('readonly',s=>s.get('dir')).catch(()=>null);
  const saveHandle=h=>kv('readwrite',s=>s.put(h,'dir'));
  const forget=()=>kv('readwrite',s=>s.delete('dir'));

  const supported=()=>typeof FileSystemHandle!=='undefined'&&typeof FileSystemHandle.prototype.queryPermission==='function';
  async function permission(h,request){
    const o={mode:'readwrite'};
    try{let p=await h.queryPermission(o);if(p!=='granted'&&request)p=await h.requestPermission(o);return p}
    catch{return 'denied'}
  }
  // 'off' (no folder chosen) | 'granted' | 'prompt' (needs one click) | 'denied' | 'unsupported'
  async function state(){
    if(!supported())return 'unsupported';
    const h=await getHandle();if(!h)return 'off';
    return permission(h,false);
  }

  // --- folder helpers ---
  async function fileAt(dir,path,create){
    const parts=path.split('/');const name=parts.pop();
    for(const p of parts)dir=await dir.getDirectoryHandle(p,{create});
    return dir.getFileHandle(name,{create});
  }
  async function read(dir,path){try{return new Uint8Array(await (await (await fileAt(dir,path,false)).getFile()).arrayBuffer())}catch{return null}}
  async function write(dir,path,bytes){
    const w=await (await fileAt(dir,path,true)).createWritable();
    await w.write(bytes);await w.close();
  }
  async function remove(dir,path){try{await dir.removeEntry(path)}catch{}}

  // The chosen folder must be the very folder the browser loaded the extension from:
  // a random token written there has to come back through chrome-extension://.
  async function verifyFolder(dir){
    const raw=await read(dir,'manifest.json');
    if(!raw)throw Error('В выбранной папке нет manifest.json. Выберите папку, которую вы загружали через «Загрузить распакованное».');
    let m;try{m=JSON.parse(new TextDecoder().decode(raw))}catch{throw Error('manifest.json в папке повреждён')}
    if(m.name!==chrome.runtime.getManifest().name)throw Error('Это папка другого расширения.');
    const token=crypto.randomUUID();
    await write(dir,CHECK_FILE,new TextEncoder().encode(token));
    let seen='';
    try{seen=await (await fetch(chrome.runtime.getURL(CHECK_FILE),{cache:'no-store'})).text()}catch{}
    await remove(dir,CHECK_FILE);
    if(seen.trim()!==token)throw Error('Это копия расширения, а не та папка, из которой оно загружено в браузер. Выберите папку, указанную на странице chrome://extensions.');
  }

  async function choose(){
    if(!supported()||typeof showDirectoryPicker!=='function')throw Error('Этот браузер не умеет давать расширениям доступ к папке.');
    const dir=await showDirectoryPicker({id:'ymuc-extension',mode:'readwrite'});
    if(await permission(dir,true)!=='granted')throw Error('Без разрешения на запись автообновление не сможет менять файлы.');
    await verifyFolder(dir);
    await saveHandle(dir);
    return dir;
  }

  // --- GitHub ---
  async function gh(url,type){
    const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),20000);
    try{
      const r=await fetch(url,{signal:ctrl.signal,credentials:'omit',cache:'no-store',headers:type==='json'?{Accept:'application/vnd.github+json'}:{}});
      if(!r.ok)throw Error('GitHub '+r.status+' ('+url.replace(/^https:\/\/[^/]+\//,'')+')');
      return type==='json'?r.json():new Uint8Array(await r.arrayBuffer());
    }finally{clearTimeout(t)}
  }
  async function gitBlobSha(bytes){
    const head=new TextEncoder().encode('blob '+bytes.length+'\0');
    const all=new Uint8Array(head.length+bytes.length);all.set(head);all.set(bytes,head.length);
    return [...new Uint8Array(await crypto.subtle.digest('SHA-1',all))].map(b=>b.toString(16).padStart(2,'0')).join('');
  }
  async function release(tag){
    const tree=await gh(API+'/git/trees/'+encodeURIComponent(tag)+'?recursive=1','json');
    if(tree.truncated)throw Error('Слишком большой релиз');
    const files=(tree.tree||[]).filter(e=>e.type==='blob'&&e.path.startsWith(SUB)).map(e=>({path:e.path.slice(SUB.length),sha:e.sha,size:e.size}));
    if(!files.some(f=>f.path==='manifest.json'))throw Error('В релизе '+tag+' нет manifest.json');
    if(files.length>MAX_FILES||files.reduce((n,f)=>n+(f.size||0),0)>MAX_BYTES)throw Error('Релиз '+tag+' слишком большой');
    for(const f of files)if(!SAFE_PATH.test(f.path))throw Error('Недопустимый путь в релизе: '+f.path);
    return files;
  }

  let busy=null;
  // Download release `tag` (expected manifest version `version`) into the stored folder.
  function install(tag,version,{request=false,dir:given=null}={}){
    if(busy)return busy;
    busy=(async()=>{
      const dir=given||await getHandle();
      if(!dir)throw Error('Папка расширения не выбрана');
      if(await permission(dir,request)!=='granted')throw Error('Нужно разрешение на запись в папку расширения');
      if(!given)await verifyFolder(dir);
      const files=await release(tag);
      const base=RAW+encodeURIComponent(tag)+'/'+SUB;
      const changed=[];
      for(const f of files){
        const old=await read(dir,f.path);
        if(old&&await gitBlobSha(old)===f.sha)continue;
        const bytes=await gh(base+f.path.split('/').map(encodeURIComponent).join('/'),'bytes');
        if(await gitBlobSha(bytes)!==f.sha)throw Error('Файл '+f.path+' не совпал с релизом, обновление отменено');
        changed.push({path:f.path,bytes});
      }
      const manifest=changed.find(f=>f.path==='manifest.json');
      if(manifest){
        let v='';try{v=JSON.parse(new TextDecoder().decode(manifest.bytes)).version}catch{}
        if(v!==version)throw Error('Версия в manifest.json ('+v+') не совпадает с релизом '+tag);
      }
      // Manifest last: until it changes, the running version never reloads into a half-written folder.
      for(const f of changed)if(f!==manifest)await write(dir,f.path,f.bytes);
      if(manifest)await write(dir,'manifest.json',manifest.bytes);
      await chrome.storage.local.set({ymucSelfUpdate:{at:Date.now(),version,files:changed.length,error:''}});
      return {ok:true,version,files:changed.length};
    })().catch(async e=>{
      const error=String(e?.message||e);
      await chrome.storage.local.set({ymucSelfUpdate:{at:Date.now(),version,error}}).catch(()=>{});
      throw Error(error);
    }).finally(()=>{busy=null});
    return busy;
  }

  return {state,choose,install,forget,getHandle,supported,_test:{release,gitBlobSha,verifyFolder,SAFE_PATH}};
})();
