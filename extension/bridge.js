/* Изолированный мир. Пропускаем только ID, никогда URL или команды страницы. */
(()=>{
  'use strict';
  const channel='fk-browser-v1', origin=location.origin;
  let catalogBusy=false, catalogAgain=false, revision=0, requests=0, searches=0;
  function post(type,data){window.postMessage({channel,side:'extension',type,...data},origin)}
  async function send(msg){try{return await chrome.runtime.sendMessage(msg)}catch{return {ok:false,error:'Расширение недоступно'}}}
  async function catalog(){
    if(catalogBusy){catalogAgain=true;return}
    catalogBusy=true;
    try{do{
      catalogAgain=false;
      const before=revision,r=await send({type:'catalog'});
      if(before===revision)post('catalog',{enabled:r?.ok&&r.enabled===true,ids:r?.ids||[],syntheticIds:r?.syntheticIds||[],meta:r?.meta||null,error:r?.error||''});
      else catalogAgain=true;
    }while(catalogAgain)}finally{catalogBusy=false}
  }
  window.addEventListener('message',async e=>{
    const d=e.data;if(e.source!==window||e.origin!==origin||d?.channel!==channel||d.side!=='page')return;
    if(d.type==='hello'){catalog();return}
    // The site's own search: the page asks which tracks of the base match its query; only IDs come back.
    if(d.type==='search'&&typeof d.token==='string'&&d.token.length<=50&&typeof d.query==='string'&&d.query.length<=160){
      if(searches>=2){post('search',{token:d.token,ids:[]});return}
      searches++;try{const before=revision,r=await send({type:'search',query:d.query});
        const ok=before===revision&&r?.ok===true&&r.enabled===true&&Array.isArray(r.results);
        post('search',{token:d.token,ids:ok?r.results.map(x=>String(x?.id??'')).filter(x=>/^\d{1,20}$/.test(x)).slice(0,10):[]});
      }finally{searches--}
      return;
    }
    if(d.type==='audio'&&typeof d.token==='string'&&d.token.length<=50&&/^\d{1,20}$/.test(d.id||'')){
      if(requests>=2){post('audio',{token:d.token,ok:false});return}
      requests++;try{const r=await send({type:'audio',id:d.id});post('audio',{token:d.token,ok:r?.ok===true,base64:r?.base64||'',mime:r?.mime||'',error:r?.error||''})}finally{requests--}
    }
  });
  chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes.enabled){revision++;if(changes.enabled.newValue!==true)post('catalog',{enabled:false,ids:[],syntheticIds:[],error:''});catalog()}else if(changes.catalog||changes.catalogV2){revision++;catalog()}});
  catalog();setInterval(catalog,5*60*1000);
})();
