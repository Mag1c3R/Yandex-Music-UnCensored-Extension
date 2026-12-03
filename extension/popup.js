'use strict';
const $=id=>document.getElementById(id);
let busy=false, opening=false, last={enabled:false,count:0,restored:0,updated:0};
const formatCount=value=>new Intl.NumberFormat('ru-RU').format(Math.max(0,Number(value)||0));
function status(text,state){$('state').textContent=text;$('statusIndicator').dataset.state=state}
function buttons(){
  $('enabled').disabled=busy||opening;
  $('refresh').disabled=busy||opening||!last.enabled;
  $('open').disabled=busy||opening||!last.enabled;
  $('open').setAttribute('aria-busy',String(opening));
}
function error(message=''){$('error').hidden=!message;$('error').textContent=message}
function renderOwnData(){
  const metric=value=>Number.isSafeInteger(value)&&value>=0?formatCount(value):'—';
  $('ownIndex').textContent=metric(last.ownIndexCount);
  $('ownAudio').textContent=metric(last.ownAudioCount);
  $('ownVersion').textContent=typeof last.ownVersion==='string'&&/^\d+\.\d+\.\d+$/.test(last.ownVersion)&&last.ownVersion.length<=30?'v'+last.ownVersion:'—';
  const ownState={ready:'База подключена',partial:'Загружена частично',cached:'Используется кэш',unavailable:'База недоступна'}[last.ownState];
  if(!ownState||(!last.enabled&&last.ownState==='unavailable'&&!last.ownUpdated)){
    $('ownStatus').textContent='База ещё не проверена';return;
  }
  $('ownStatus').textContent=ownState+(last.ownAudioCount>0?' · свои записи в приоритете':' · аудио из старых источников (резерв)');
}
function render(s){
  last={...last,...s,enabled:s.enabled===true};
  $('enabled').checked=last.enabled;
  $('count').textContent=formatCount(last.count);
  $('restored').textContent=formatCount(last.restored);
  renderOwnData();
  const updated=new Date(last.updated);
  if(last.updated&&Number.isFinite(updated.getTime())){
    $('updated').textContent=updated.toLocaleDateString('ru-RU',{day:'numeric',month:'short'})+', '+updated.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    $('updated').dateTime=updated.toISOString();
  }else {$('updated').textContent='—';$('updated').removeAttribute('datetime')}
  if(!last.enabled)status('Выключено','inactive');
  else if(last.count)status('Активно','active');
  else status('Активно · база пока пуста','warning');
  error(last.error||'');
  buttons();
}
async function run(msg){
  if(busy||opening)return;
  busy=true;
  $('refresh').setAttribute('aria-busy',String(msg.type==='refresh'));
  status(msg.type==='refresh'?'Обновляем каталог…':'Загрузка…','loading');
  error();buttons();
  let r;
  try{
    r=await chrome.runtime.sendMessage(msg);
    if(!r?.ok)throw Error(r?.error||'Нет ответа');
  }catch(e){r={...last,error:e?.message||'Не удалось выполнить запрос'}}
  finally {
    busy=false;
    $('refresh').setAttribute('aria-busy','false');
    render(r);
  }
}
$('enabled').addEventListener('change',()=>run({type:'toggle',enabled:$('enabled').checked}));
$('refresh').addEventListener('click',()=>run({type:'refresh'}));
$('open').addEventListener('click',async()=>{
  if(opening||busy||!last.enabled)return;
  opening=true;buttons();error();
  try{
    try{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
      if(tab?.id!==undefined){
        const res=await chrome.tabs.sendMessage(tab.id,{kind:'open-restored'});
        if(res?.ok){window.close();return}
      }
    }catch{}
    await chrome.tabs.create({url:'https://music.yandex.ru/'});
    window.close();
  }catch(e){error(e?.message||'Не удалось открыть Яндекс Музыку')}
  finally{opening=false;buttons()}
});

// Atmosphere and stage preferences are independent of the catalog/anti-censor state.
const modes={cover:'modeCover',pulse:'modePulse',orbit:'modeOrbit'};
const prefKeys=['themeEnabled','stageMode','stageIntensity','stageParticles'];
const prefs={themeEnabled:true,stageMode:'cover',stageIntensity:65,stageParticles:false};
const revisions=Object.fromEntries(prefKeys.map(key=>[key,0]));
const pending=new Set();
let prefsLoading=true, stageBusy=false, captureActive=false, activeTabId=null, checkingTab=true;
let nativeState=null, nativeQueried=false, nativeRevision=0, diagnosticsBusy=false, nativePoll=null;
function normalizePref(key,value){
  if(key==='themeEnabled')return value===true||value===undefined;
  if(key==='stageMode')return Object.prototype.hasOwnProperty.call(modes,value)?value:'cover';
  if(key==='stageIntensity'){
    const number=typeof value==='number'||typeof value==='string'&&value.trim()!==''?Number(value):NaN;
    return Number.isFinite(number)?Math.max(0,Math.min(100,Math.round(number))):65;
  }
  return value===true;
}
function themeStatus(text,state){
  $('themeState').textContent=text;
  $('themeStatusIndicator').dataset.state=state;
}
function stageError(message=''){$('stageError').hidden=!message;$('stageError').textContent=message}
function renderTheme(message){
  $('themeEnabled').checked=prefs.themeEnabled;
  $('themeEnabled').disabled=prefsLoading||pending.has('themeEnabled')||stageBusy;
  themeStatus(message||(prefs.themeEnabled?'Включено':'Выключено'),message?'warning':prefs.themeEnabled?'active':'inactive');
  renderNativeCaption();
}
function renderSettings(){
  for(const [mode,id] of Object.entries(modes)){
    $(id).disabled=prefsLoading||stageBusy||pending.has('themeEnabled')||pending.has('stageMode');
    $(id).setAttribute('aria-pressed',String(mode===prefs.stageMode));
  }
  if(!pending.has('stageIntensity')){
    $('stageIntensity').value=String(prefs.stageIntensity);
    $('intensityValue').textContent=prefs.stageIntensity+'%';
  }
  $('stageIntensity').disabled=prefsLoading||pending.has('stageIntensity');
  $('stageParticles').checked=prefs.stageParticles;
  $('stageParticles').disabled=prefsLoading||pending.has('stageParticles');
}
function renderStage(){
  const blocked=checkingTab||stageBusy||activeTabId===null||prefsLoading||pending.has('themeEnabled');
  $('stageCapture').disabled=blocked;
  $('waveDiagnostics').disabled=checkingTab||activeTabId===null||diagnosticsBusy;
  $('waveDiagnostics').setAttribute('aria-busy',String(diagnosticsBusy));
  $('stageCapture').textContent=captureActive?'Отключить звук':'Подключить звук';
  $('stageCapture').setAttribute('aria-pressed',String(captureActive));
  $('stageCapture').setAttribute('aria-busy',String(stageBusy));
  $('stageHint').hidden=!checkingTab&&!stageBusy&&activeTabId!==null&&!captureActive;
  $('stageHint').textContent=checkingTab?'Проверяем вкладку…':stageBusy?'Выполняем…':activeTabId===null?'Открой Яндекс Музыку в активной вкладке.':captureActive?'Звук подключён.':'Звук не подключён.';
}
chrome.storage?.onChanged?.addListener((changes,area)=>{
  if(area!=='local')return;
  let changed=false, themeChanged=false, modeChanged=false;
  for(const key of prefKeys){
    if(!Object.prototype.hasOwnProperty.call(changes,key))continue;
    revisions[key]++;
    prefs[key]=normalizePref(key,changes[key].newValue);
    changed=true;
    if(key==='themeEnabled')themeChanged=true;
    if(key==='stageMode')modeChanged=true;
  }
  if(themeChanged&&!prefs.themeEnabled)captureActive=false;
  if(changed&&!prefsLoading){
    if(themeChanged&&!pending.has('themeEnabled'))renderTheme();
    renderSettings();renderStage();
    if((themeChanged&&!pending.has('themeEnabled')||modeChanged&&!pending.has('stageMode'))&&activeTabId!==null)void readNativeStatus(activeTabId);
  }
});
async function loadTheme(){
  const initialRevisions={...revisions};
  let warning='';
  try {
    const saved=await chrome.storage.local.get(prefKeys);
    for(const key of prefKeys){
      if(initialRevisions[key]===revisions[key])prefs[key]=normalizePref(key,saved?.[key]);
    }
  }catch{warning='Не удалось прочитать'}
  finally{prefsLoading=false;renderTheme(warning);renderSettings();renderStage()}
}
async function savePrefs(values){
  const keys=Object.keys(values);
  if(prefsLoading||keys.some(key=>pending.has(key)))return false;
  const desired=Object.fromEntries(keys.map(key=>[key,normalizePref(key,values[key])]));
  const initialRevisions={...revisions};
  const changesTheme=keys.includes('themeEnabled');
  const changesStage=keys.some(key=>key!=='themeEnabled');
  for(const key of keys)pending.add(key);
  if(changesTheme){
    $('themeEnabled').disabled=true;
    themeStatus('Сохранение…','loading');
  }
  if(changesStage)stageError();
  renderSettings();renderStage();
  let saved=false;
  try{
    await chrome.storage.local.set(desired);
    for(const key of keys){
      if(initialRevisions[key]===revisions[key])prefs[key]=desired[key];
    }
    saved=true;
  }catch{
    if(changesStage)stageError('Не удалось сохранить настройку');
  }finally{
    for(const key of keys)pending.delete(key);
    if(changesTheme){
      if(saved&&!prefs.themeEnabled)captureActive=false;
      renderTheme(saved?'':'Не удалось сохранить');
    }
    renderSettings();renderStage();
  }
  if(saved&&(changesTheme||keys.includes('stageMode'))&&activeTabId!==null)void readNativeStatus(activeTabId);
  return saved;
}
const savePref=(key,value)=>savePrefs({[key]:value});
$('themeEnabled').addEventListener('change',()=>{if(!stageBusy)return savePref('themeEnabled',$('themeEnabled').checked)});
for(const [mode,id] of Object.entries(modes)){
  $(id).addEventListener('click',()=>{if(!stageBusy)return savePrefs({stageMode:mode,themeEnabled:true})});
}
$('stageIntensity').addEventListener('input',()=>{$('intensityValue').textContent=normalizePref('stageIntensity',$('stageIntensity').value)+'%'});
$('stageIntensity').addEventListener('change',()=>savePref('stageIntensity',$('stageIntensity').value));
$('stageParticles').addEventListener('change',()=>savePref('stageParticles',$('stageParticles').checked));

function validMusicTab(tab){
  if(!Number.isInteger(tab?.id)||tab.id<0||typeof tab?.url!=='string')return false;
  try {
    const url=new URL(tab.url);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&/^music\.yandex\.(ru|com|by|kz|uz)$/.test(url.hostname);
  }catch{return false}
}
async function currentMusicTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  return validMusicTab(tab)?tab:null;
}
async function requestCapture(type,tabId){
  const res=await chrome.runtime.sendMessage({type,tabId});
  if(res?.tabId===tabId&&typeof res.active==='boolean')captureActive=res.active;
  if(!res?.ok||res.tabId!==tabId||typeof res.active!=='boolean')throw Error(res?.error||'Не удалось проверить звук');
}
function renderNativeCaption(){
  let caption='Обложка трека → фон всей страницы', attention=false;
  if(nativeQueried&&!nativeState){
    caption='Обнови вкладку Яндекс Музыки';attention=prefs.themeEnabled;
  }
  if(nativeState){
    const s=nativeState;
    if(!prefs.themeEnabled)caption='Тема выключена';
    else if(!s.theme){caption='Тема пока не применена';attention=true}
    else if(s.wave&&!s.backdrop&&s.cover){caption='Моя волна: фон не распознан';attention=true}
    else if(s.cover)caption='Обложка на фоне';
    else{
      caption=s.backdrop?'Нейтральный фон · обложка не найдена':'Обложку не удалось определить';
      attention=true;
    }
  }
  if($('themeCaption').textContent!==caption)$('themeCaption').textContent=caption;
  $('waveDiagnostics').dataset.attention=String(attention);
}
async function sendNative(tabId,type){
  let timer;
  try{
    return await Promise.race([
      chrome.tabs.sendMessage(tabId,{type}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Нет ответа от вкладки')),2500)})
    ]);
  }finally{clearTimeout(timer)}
}
async function readNativeStatus(tabId){
  const revision=++nativeRevision;
  let state=null;
  try{
    const response=await sendNative(tabId,'native-theme-status');
    if(response?.ok&&['fullscreen','wave','cover','theme','backdrop'].every(key=>typeof response[key]==='boolean'))state=response;
  }catch{}
  if(activeTabId===tabId&&revision===nativeRevision){
    nativeState=state;nativeQueried=true;renderNativeCaption();
  }
}
// A visible popup can stay open across automatic track changes. Read only the
// existing local status booleans, and serialize against storage/capture work.
function queueNativeRefresh(){
  clearTimeout(nativePoll);nativePoll=null;
  if(document.visibilityState!=='visible'||activeTabId===null)return;
  nativePoll=setTimeout(async()=>{
    nativePoll=null;
    try{
      if(document.visibilityState!=='visible'||checkingTab||stageBusy||pending.has('themeEnabled')||pending.has('stageMode'))return;
      const tab=await currentMusicTab();
      if(tab?.id!==activeTabId)await checkStageTab();
      else await readNativeStatus(tab.id);
    }catch{}
    finally{queueNativeRefresh()}
  },1800);
}
document.addEventListener?.('visibilitychange',queueNativeRefresh);
window.addEventListener?.('pagehide',()=>{clearTimeout(nativePoll);nativePoll=null});
function diagnosticsStatus(message=''){
  $('diagnosticsState').textContent=message;
  $('diagnosticsState').hidden=!message;
}
async function diagnoseWave(){
  if(checkingTab||diagnosticsBusy||activeTabId===null)return;
  diagnosticsBusy=true;renderStage();
  const reportBox=$('diagnosticReport');
  reportBox.hidden=true;reportBox.value='';
  diagnosticsStatus('Проверяем фон…');
  try{
    const tab=await currentMusicTab();
    if(tab?.id!==activeTabId)throw Error('Активная вкладка изменилась');
    const result=await sendNative(tab.id,'native-wave-diagnostics');
    const report=result?.report;
    if(!result?.ok||typeof report!=='string'||!report.trim()||report.length>3500)throw Error('Отчёт недоступен. Обнови вкладку');
    try{
      await navigator.clipboard.writeText(report);
      diagnosticsStatus('Скопировано');
    }catch{
      reportBox.value=report;reportBox.hidden=false;
      reportBox.focus();reportBox.select();
      diagnosticsStatus('Нажми Ctrl+C');
    }
  }catch(e){diagnosticsStatus(e?.message||'Не удалось проверить фон')}
  finally{diagnosticsBusy=false;renderStage()}
}
async function checkStageTab(){
  checkingTab=true;activeTabId=null;captureActive=false;renderStage();
  nativeRevision++;nativeState=null;nativeQueried=false;renderNativeCaption();
  try{
    const tab=await currentMusicTab();
    activeTabId=tab?.id??null;
    captureActive=false;
    if(tab){
      try{await requestCapture('stage-capture-status',tab.id)}
      catch(e){stageError(e?.message||'Не удалось проверить звук')}
      await readNativeStatus(tab.id);
    }
  }catch(e){stageError(e?.message||'Не удалось проверить вкладку')}
  finally{checkingTab=false;renderStage();queueNativeRefresh()}
}
async function ensureTheme(){
  if(!prefs.themeEnabled){
    if(!await savePref('themeEnabled',true)||!prefs.themeEnabled)throw Error('Не удалось включить Атмосферу');
  }
}
async function captureAction(){
  if(checkingTab||stageBusy||prefsLoading||pending.has('themeEnabled')||activeTabId===null)return;
  const wasActive=captureActive;
  stageBusy=true;stageError();renderTheme();renderSettings();renderStage();
  try{
    const tab=await currentMusicTab();
    if(tab?.id!==activeTabId){
      // A stale button cannot start capture on a different tab.
      await checkStageTab();
      throw Error('Активная вкладка изменилась. Повтори действие.');
    }
    const tabId=tab.id;
    if(wasActive)await requestCapture('stage-capture-stop',tabId);
    else{
      // Native page effects use the tab audio directly.
      await ensureTheme();
      await requestCapture('stage-capture-start',tabId);
    }
  }catch(e){stageError(e?.message||'Не удалось выполнить действие')}
  finally{stageBusy=false;renderTheme();renderSettings();renderStage()}
}
$('stageCapture').addEventListener('click',captureAction);
$('waveDiagnostics').addEventListener('click',diagnoseWave);
run({type:'status'});
loadTheme();
checkStageTab();

// --- Self-update (Mag1c3R build) ---
(()=>{
  const fmt=t=>t?new Date(t).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
  const v=chrome.runtime.getManifest().version;
  $('headVersion').textContent=v;$('headVersion').setAttribute('aria-label','Версия '+v);
  const openSetup=()=>{chrome.tabs.create({url:chrome.runtime.getURL('update.html')});window.close()};
  const AUTO={granted:'включено',off:'выключено',prompt:'нужно подтвердить доступ',denied:'нет доступа к папке',unsupported:'не поддерживается браузером'};
  let last=null;
  function show(u){
    if(!u?.ok)return;last=u;
    $('updateVersion').textContent='Версия '+u.running;
    $('updateVersion').title=u.checkedAt?'Проверено '+fmt(u.checkedAt)+(u.error?' · '+u.error:''):'';
    $('autoState').textContent='Автообновление: '+(AUTO[u.auto]||u.auto);
    $('autoState').dataset.state=u.auto;
    $('autoSetup').textContent=u.auto==='granted'?'Настроить':u.auto==='unsupported'?'Подробнее':'Включить';
    $('updateLink').href=u.url;
    $('updateBanner').hidden=!u.available;
    if(u.available)$('updateText').textContent=u.auto==='granted'?
      'Доступна версия '+u.latest+'. Она установится сама в течение часа, или нажмите «Обновить».':
      'Доступна версия '+u.latest+'. Нажмите «Обновить», расширение скачает её и перезапустится само.';
  }
  $('autoSetup').addEventListener('click',openSetup);
  $('updateNow').addEventListener('click',async()=>{
    if(last?.auto!=='granted')return openSetup();
    $('updateNow').disabled=true;$('updateNow').textContent='Скачиваем…';
    try{const r=await chrome.runtime.sendMessage({type:'updateInstall'});if(!r?.ok)throw Error(r?.error);window.close()}
    catch{openSetup()}
  });
  chrome.runtime.sendMessage({type:'updateStatus'}).then(show).catch(()=>{});
  $('updateCheck').addEventListener('click',async()=>{
    $('updateCheck').disabled=true;$('updateCheck').textContent='Проверяем…';
    try{const u=await chrome.runtime.sendMessage({type:'updateCheck'});if(u?.reloading){window.close();return}show(u);
      $('updateCheck').textContent=u?.error?'Ошибка проверки':u?.available?'Есть обновление':'Последняя версия'}
    catch{$('updateCheck').textContent='Ошибка проверки'}
    finally{setTimeout(()=>{$('updateCheck').disabled=false;$('updateCheck').textContent='Проверить обновления'},2500)}
  });
})();
