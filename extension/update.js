'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const ask=type=>chrome.runtime.sendMessage({type});
  let info=null;

  function say(text,kind=''){$('result').textContent=text;$('result').className=kind}
  function button(el,label,fn){el.hidden=!label;if(!label)return;el.textContent=label;el.onclick=async()=>{
    for(const b of [$('primary'),$('secondary')])b.disabled=true;
    try{await fn()}catch(e){if(e?.name!=='AbortError')say(String(e?.message||e),'err')}
    finally{for(const b of [$('primary'),$('secondary')])b.disabled=false}
  }}

  async function install(request){
    say('Скачиваем версию '+info.latest+' с GitHub…');
    let r;
    if(request){r=await YMUCSelfUpdate.install(info.tag||'v'+info.latest,info.latest,{request:true});setTimeout(()=>chrome.runtime.reload(),600)}
    else r=await ask('updateInstall');
    if(!r?.ok)throw Error(r?.error||'Не удалось обновить');
    say('Готово: установлена версия '+info.latest+' ('+r.files+' файлов). Расширение перезапускается, эта вкладка закроется.','ok');
  }

  async function render(){
    info=await ask('updateStatus');

    $('versions').textContent='версия '+info.running+(info.latest?' · на GitHub '+info.latest:'');
    const box=$('stateBox');
    const set=(state,title,text)=>{box.dataset.state=state;$('stateTitle').textContent=title;$('stateText').textContent=text};
    const choose=async()=>{
      await YMUCSelfUpdate.choose();
      say('Папка подтверждена.','ok');
      await ask('updateCheck');
      await render();
      if(info.available)await install(true);
    };
    const off=async()=>{await YMUCSelfUpdate.forget();say('Автообновление выключено.');await render()};
    switch(info.auto){
      case 'unsupported':
        set('unsupported','Браузер не поддерживает автообновление','Этому браузеру нельзя разрешить расширению менять свою папку. Обновляйте вручную: скачайте zip из релиза и замените им файлы в папке расширения. Расширение перезапустится само.');
        button($('primary'),'');button($('secondary'),'');break;
      case 'off':
        set('off','Автообновление выключено','Выберите папку, из которой расширение загружено в браузер. Это нужно сделать один раз.');
        button($('primary'),'Выбрать папку расширения',choose);button($('secondary'),'');break;
      case 'granted':
        set('on','Автообновление включено',info.available?'Доступна версия '+info.latest+'.':'Новые версии будут устанавливаться сами.');
        button($('primary'),info.available?'Обновить сейчас':'Проверить сейчас',async()=>{
          if(info.available)return install(false);
          const r=await ask('updateCheck');if(r?.reloading)return;await render();
          if(info.available)return install(false);
          say(r?.error?'Ошибка проверки: '+r.error:'У вас последняя версия.',r?.error?'err':'ok');
        });
        button($('secondary'),'Выключить',off);break;
      default:
        set('prompt','Нужно подтвердить доступ к папке','Браузер сбросил разрешение (обычно после перезапуска). Нажмите кнопку и разрешите доступ'+(info.available?', и версия '+info.latest+' сразу установится.':'.'));
        button($('primary'),info.available?'Разрешить и обновить':'Разрешить доступ',async()=>{
          if(info.available)return install(true);
          const h=await YMUCSelfUpdate.getHandle();
          if(h&&await h.requestPermission({mode:'readwrite'})==='granted'){say('Доступ разрешён.','ok');await render()}
          else say('Доступ не разрешён.','err');
        });
        button($('secondary'),'Выбрать другую папку',choose);
    }
    if(info.last?.error&&!$('result').textContent)say('Последняя попытка обновления: '+info.last.error,'err');
  }
  render().catch(e=>say(String(e?.message||e),'err'));
})();
