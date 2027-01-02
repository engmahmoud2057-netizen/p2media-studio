// Parse only direct channel addresses. No lookups or outbound requests while typing.
export function channelAddress(value){
  let path=value.trim();
  if(!path.startsWith('@')&&!/^UC[\w-]{22}$/.test(path)){
    try{
      const u=new URL(/^https?:\/\//i.test(path)?path:'https://'+path);
      if(!['www.youtube.com','youtube.com','m.youtube.com'].includes(u.host)||u.username||u.password)return null;
      const match=decodeURIComponent(u.pathname).match(/^\/(channel\/UC[\w-]{22}|@[^/]+)(?:\/(?:videos|shorts|featured|streams|about))?\/?$/);
      if(!match)return null;
      path=match[1].replace(/^channel\//,'');
    }catch{return null}
  }
  if(/^UC[\w-]{22}$/.test(path))return {youtube_channel_id:path};
  if(/^@[\p{L}\p{N}][\p{L}\p{M}\p{N}_.-]{0,58}$/u.test(path)&&path.length<=60)return {handle:path};
  return null;
}

const DIALECTS={egyptian:'المصرية',fusha:'الفصحى',gulf:'الخليجية',levantine:'الشامية',english:'الإنجليزية'};

export function registration({openBox,dialog,e,icon,preview,save}){
  const find=sel=>dialog.querySelector(sel);
  const heading=(step,title)=>`<div class="register"><div class="yt"><svg viewBox="0 0 32 23" width="31" aria-hidden="true"><rect width="32" height="23" rx="7" fill="#f12640"/><path d="M13 6.5v10l8-5z" fill="#fff"/></svg></div>
  <small>الخطوة ${step} من 2${preview?' · معاينة فقط':''}</small><h2>${title}</h2>`;
  function edit(draft={}){
    openBox(heading(1,'إضافة قناة يوتيوب')+`
      <label>رابط القناة أو معرّفها<input type="text" required id="address" dir="ltr" autocomplete="off" spellcheck="false" placeholder="youtube.com/@channel" value="${e(draft.url)}"></label>
      <label>اسم العرض<input required maxlength="80" dir="auto" id="channelName" placeholder="اسم القناة في أسترا" value="${e(draft.name)}"></label>
      <label>عن ماذا تتحدث القناة؟<input maxlength="200" dir="auto" id="niche" placeholder="مثال: علوم مبسطة للشباب" value="${e(draft.niche)}"></label>
      <label>لهجة التعليق الصوتي<select id="dialect">${Object.entries(DIALECTS).map(([key,label])=>`<option value="${key}" ${key===draft.dialect?'selected':''}>${label}</option>`).join('')}</select></label>
      <details><summary>معرّف إضافي اختياري</summary><label>اسم المستخدم أو رمز القناة<input id="extra" dir="ltr" placeholder="@channel / UC…" value="${e(draft.extra)}"></label></details>
      <p class="hint">${icon('pause',17)}ستبدأ القناة متوقفة. ربط حساب يوتيوب خطوة منفصلة.</p>
      <button class="primary" data-next>مراجعة البيانات ${icon('arrow',18)}</button></div>`);
    const address=find('#address'),name=find('#channelName'),extra=find('#extra');
    let suggested=draft.suggested||'';
    for(const el of [address,name,extra])el.oninput=()=>el.setCustomValidity('');
    address.oninput=()=>{
      address.setCustomValidity('');
      if(!name.value||name.value===suggested){
        suggested=channelAddress(address.value)?.handle?.slice(1).replace(/[_.-]/g,' ')||'';
        name.value=suggested;name.setCustomValidity('');
      }
    };
    address.focus();
    find('[data-next]').onclick=()=>{
      const primary=channelAddress(address.value),other=extra.value.trim()?channelAddress(extra.value):null;
      if(!primary)address.setCustomValidity('اكتب رابط قناة يوتيوب أو @اسم_المستخدم أو معرّف UC.');
      if(!address.reportValidity())return;
      if(!name.value.trim())name.setCustomValidity('اكتب اسم العرض.');
      if(!name.reportValidity())return;
      if(extra.value.trim()&&(!other||!!primary.handle===!!other.handle)){
        find('details').open=true;
        extra.setCustomValidity(primary.handle?'أدخل معرّف القناة الذي يبدأ بـ UC.':'أدخل اسم المستخدم الذي يبدأ بـ @.');
        extra.reportValidity();return;
      }
      const niche=find('#niche').value.trim(),dialect=find('#dialect').value;
      const values={name:name.value.trim(),...primary,...other,default_dialect:dialect,...(niche?{niche_ar:niche}:{})};
      review(values,{url:address.value,name:name.value,extra:extra.value,suggested,niche,dialect});
    };
  }
  function review(data,draft){
    const row=(label,value)=>`<div class="pair"><small>${label}</small><bdi>${e(value)}</bdi></div>`;
    openBox(heading(2,'راجع القناة الجديدة')+
      row('اسم العرض',data.name)+(data.handle?row('اسم المستخدم',data.handle):'')+
      row('معرّف يوتيوب',data.youtube_channel_id||'بانتظار إدخال معرّف UC')+
      (data.niche_ar?row('موضوع القناة',data.niche_ar):'')+row('اللهجة',DIALECTS[data.default_dialect])+row('التشغيل التلقائي','متوقف')+
      `<p class="hint">${icon('alert',18)}${preview?'لن تُحفظ أي بيانات في هذه المعاينة.':'تُضاف القناة متوقفة. بعدها تربط حساب يوتيوب.'}</p>
      <button class="primary" data-create>${preview?'إنهاء المعاينة':'تأكيد إضافة القناة'}${icon('check',18)}</button><button data-edit>تعديل البيانات</button></div>`);
    find('[data-edit]').onclick=()=>edit(draft);
    find('[data-create]').onclick=()=>{
      if(find('[data-create]').disabled)return;
      find('[data-create]').disabled=find('[data-edit]').disabled=true;
      if(preview)return openBox('<h2>انتهت المعاينة</h2><p>لم تُضف قناة ولم يُربط أي حساب.</p>');
      save(data);
    };
  }
  edit();
}
