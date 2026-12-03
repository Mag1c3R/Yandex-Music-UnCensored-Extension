'use strict';
// Self-update for developer-mode ("Load unpacked") installs.
//
// Chrome never updates unpacked extensions by itself, so:
//  1. Every minute the worker compares the manifest on disk with the running one.
//     When the folder has been replaced by a newer version (by auto-update,
//     `git pull`, or by hand) the extension reloads itself — no ↻ click needed.
//  2. Every few hours it asks GitHub for the latest release. If it is newer and
//     the user has enabled auto-update (selfupdate.js: write access to this very
//     folder), the new files are written in place and the extension reloads.
//     Otherwise a badge and a banner with a one-click «Обновить» are shown.
const YMUCUpdater=(()=>{
  const REPO='Mag1c3R/Yandex-Music-UnCensored-Extension';
  const API='https://api.github.com/repos/'+REPO+'/releases/latest';
  const RELEASES='https://github.com/'+REPO+'/releases/latest';
  const KEY='ymucUpdate';
  const REMOTE_MINUTES=60;
  const running=chrome.runtime.getManifest().version;

  // Chrome versions: up to four dot-separated integers.
  function parse(v){return typeof v==='string'&&/^\d{1,9}(\.\d{1,9}){0,3}$/.test(v)?v.split('.').map(Number):null}
  function newer(a,b){
    const x=parse(a),y=parse(b);if(!x||!y)return false;
    for(let i=0;i<4;i++){const d=(x[i]||0)-(y[i]||0);if(d)return d>0}
    return false;
  }

  async function diskJSON(name){
    const r=await fetch(chrome.runtime.getURL(name),{cache:'no-store'});
    if(!r.ok)throw Error(name);return r.json();
  }
  async function checkDisk(){
    try{
      const m=await diskJSON('manifest.json');
      if(newer(m.version,running)){chrome.runtime.reload();return true}
    }catch{}
    return false;
  }

  async function checkRemote(){
    const saved=(await chrome.storage.local.get(KEY))[KEY]||{};
    const state={...saved,checkedAt:Date.now(),error:''};
    try{
      const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),10000);
      const r=await fetch(API,{signal:ctrl.signal,credentials:'omit',cache:'no-store',headers:{Accept:'application/vnd.github+json'}});
      clearTimeout(t);
      if(!r.ok)throw Error('GitHub '+r.status);
      const rel=await r.json();
      const v=String(rel.tag_name||'').replace(/^v/,'');
      if(!parse(v))throw Error('Неверная версия релиза');
      state.latest=v;state.tag=String(rel.tag_name);
      state.url=typeof rel.html_url==='string'&&rel.html_url.startsWith('https://github.com/'+REPO+'/')?rel.html_url:RELEASES;
    }catch(e){state.error=String(e?.message||e)}
    await chrome.storage.local.set({[KEY]:state});
    await badge(state);
    if(!state.error&&newer(state.latest,running)&&await YMUCSelfUpdate.state()==='granted'){
      try{await installLatest(false)}catch{}
    }
    return state;
  }

  // Write the latest release into the extension folder and reload into it.
  async function installLatest(request){
    const s=(await chrome.storage.local.get(KEY))[KEY]||{};
    if(!newer(s.latest,running))return {ok:true,upToDate:true};
    const r=await YMUCSelfUpdate.install(s.tag||'v'+s.latest,s.latest,{request});
    setTimeout(()=>chrome.runtime.reload(),300);
    return {...r,reloading:true};
  }

  async function badge(state){
    const available=newer(state?.latest,running);
    try{
      await chrome.action.setBadgeBackgroundColor({color:'#E3FF5C'});
      if(chrome.action.setBadgeTextColor)await chrome.action.setBadgeTextColor({color:'#111'});
      await chrome.action.setBadgeText({text:available?'NEW':''});
    }catch{}
  }

  async function status(){
    const state=(await chrome.storage.local.get(KEY))[KEY]||{};
    const last=(await chrome.storage.local.get('ymucSelfUpdate')).ymucSelfUpdate||null;
    return {ok:true,running,latest:state.latest||'',tag:state.tag||'',url:state.url||RELEASES,checkedAt:state.checkedAt||0,
      error:state.error||'',available:newer(state.latest,running),auto:await YMUCSelfUpdate.state(),last};
  }

  async function check(){
    if(await checkDisk())return {ok:true,reloading:true};
    await checkRemote();
    return status();
  }

  function schedule(){
    chrome.alarms.create('ymuc-disk',{periodInMinutes:1});
    chrome.alarms.create('ymuc-remote',{delayInMinutes:1,periodInMinutes:REMOTE_MINUTES});
  }
  chrome.alarms.onAlarm.addListener(a=>{
    if(a.name==='ymuc-disk')void checkDisk();
    if(a.name==='ymuc-remote')void checkRemote();
  });
  chrome.runtime.onInstalled.addListener(()=>{schedule();void checkRemote()});
  chrome.runtime.onStartup.addListener(()=>{schedule();void checkDisk()});
  // Restore the badge whenever the worker wakes up.
  chrome.storage.local.get(KEY).then(v=>badge(v[KEY])).catch(()=>{});

  return {check,status,installLatest,newer,running};
})();
