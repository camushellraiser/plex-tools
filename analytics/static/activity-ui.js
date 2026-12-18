/* Rendered by the existing dashboard, no external data access aside from its API. */
function renderPlexAudit(d, state, e, n, text) {
  const $=id=>document.getElementById(id);
  const tile=(label,count,filter)=>filter ? `<button type="button" class="sub-tile" data-sub-filter="${e(filter)}"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></button>`:`<div class="sub-tile"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></div>`;
  const fileTiles=[
    ["Archivo en español",d.file_spanish,"file-spanish"],["Archivos solo español",d.file_only_spanish,"file-only-spanish"],
    ["Archivos solo inglés",d.file_only_english,"file-only-english"],["Archivo en inglés",d.file_english,"file-english"],
    ["Con archivo externo",d.file_with,"file-with"],["Archivos ES + EN",d.file_both,"file-both"],
    ["Sin archivo externo",d.file_without,"file-without"],["Idioma del archivo incierto",d.file_unknown,"file-unknown"],
    ["No verificadas en NAS",d.file_unavailable,"file-unavailable"]];
  $('overview-sub-tiles').innerHTML=[['Con subtítulos ES',d.with_spanish,'spanish'],['Sin español detectado',d.without_spanish,'no-spanish'],fileTiles[2],fileTiles[6]].map(x=>tile(...x)).join('');
  $('file-tiles').innerHTML=fileTiles.map(x=>tile(...x)).join('');
  $('all-sub-tiles').innerHTML=[
    ["Con subtítulos",d.with_subtitles,"with"],["Español + inglés",d.with_both,"both"],["Con español",d.with_spanish,"spanish"],["Con inglés",d.with_english,"english"],
    ["Solo inglés",d.only_english,"only-english"],["Solo español",d.only_spanish,"only-spanish"],["Sin subtítulos detectados",d.without_subtitles,"without"],["Idioma incierto",d.unknown_language,"unknown"],["Etiqueta no coincide",d.label_conflicts,"conflict"],["Falta ES o EN",d.missing_either,"missing-either"]
  ].map(x=>tile(...x)).join('');
  $('language-breakdown').innerHTML=(d.subtitle_languages||[]).map(l=>`<button class="lang-chip" type="button" data-sub-filter="lang-${e(l.code)}">${e(l.name)} <b>${n(l.count)}</b></button>`).join('');
  const pending=d.audit_pending||0;
  text('file-audit-note', `${n(d.file_audited)} de ${n(d.total)} películas verificadas en NAS. ${pending ? n(pending)+' pendientes de reclasificar. ' : ''}Se lee el diálogo de los subtítulos de texto; pistas integradas o no textuales conservan metadatos. Los idiomas inciertos no se atribuyen a ES/EN; los archivos forzados no cuentan como cobertura completa.`);
  syncPlexAuditSelection(state);
}
function syncPlexAuditSelection(state) {
  document.querySelectorAll('[data-sub-filter]').forEach(b=>b.classList.toggle('selected',state.view==='subtitles' && b.dataset.subFilter===document.getElementById('subs-filter').value));
}
function createPlexActivityUI(state,e,n,text,localDate) {
  let catalog=[],byId=new Map(),byTitle=new Map(),byName=new Map();
  const normalize=v=>String(v||'').normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function setCatalog(items){
    catalog=items;byId=new Map(items.map(m=>[String(m.id),m]));byTitle=new Map();byName=new Map();
    for(const m of items){
      for(const [index,key] of [[byTitle,normalize(m.title)+'|'+m.year],[byName,normalize(m.title)]]){
        if(index.has(key))index.set(key,null);else index.set(key,m);
      }
    }
    if(state.activity)render(state.activity);
  }
  function findFilm(r){
    const m=byId.get(String(r.movie_id||r.rating_key||''));
    if(m&&normalize(m.title)===normalize(r.title)&&(!r.year||m.year===r.year))return m;
    return r.year?byTitle.get(normalize(r.title)+'|'+r.year):byName.get(normalize(r.title));
  }
  function cover(r){
    const m=findFilm(r);
    return `<span class="mini-cover">${m?.poster?`<img loading="lazy" src="${e(m.poster)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:''}<svg><use href="#icon-film"/></svg></span>`;
  }
  function avatar(u){
    const url=String(u?.avatar||'');
    const safe=/^https:\/\/(?:www\.)?plex\.tv\/[A-Za-z0-9_./%~-]+$|^https:\/\/(?:images|metadata-static)\.plex\.tv\/[A-Za-z0-9_./%~-]+$/.test(url);
    const initials=String(u?.user||'?').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
    return `<span class="profile-avatar"><span>${e(initials)}</span>${safe?`<img src="${e(url)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">`:''}</span>`;
  }
  const plural=(count,one,many)=>n(count)+' '+(count===1?one:many);
  function movieCard(r,kind,i=0){
    const m=findFilm(r);const content=cover(r)+`<span class="activity-film-copy"><strong>${e(r.title)}</strong><small>${kind==='top'?(m?.year||r.year||''):(e(r.user)+' · '+e(localDate(r.viewed_at))+(r.device?' · '+e(r.device):''))}</small>${kind==='top'?`<b>${plural(r.plays,'reproducción','reproducciones')}</b>`:''}</span>`;
    return m?`<button type="button" class="activity-film ${kind}" data-movie="${e(m.id)}">${content}</button>`:`<div class="activity-film ${kind}">${content}</div>`;
  }
  function localHidden(){try{return JSON.parse(localStorage.getItem('plex_analytics_hidden_users')||'[]');}catch{return [];}}

  const $=id=>document.getElementById(id);
  const tile=(label,count,target)=>`<button type="button" class="sub-tile" data-activity-jump="${e(target)}"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></button>`;
  function resolution(value){const v=String(value||'');return v==='4k'||v==='2160'?'4K':/^\d+$/.test(v)?v+'p':v;}
  let managingUsers=false,savingUser=false,showMore=false;
  const pref=$('user-pref-message');
  function renderHistory(){
    const a=state.activity||{},h=a.history,range=$('history-range').value,w=h?.windows?.[range];
    text('history-note',(a.history_error?a.history_error+' ':'')+(a.history_at?'Actualizado: '+localDate(a.history_at)+'. ':'')+(h?.capped?'Historial limitado a los registros recuperados. ':'')+(h?.oldest?'Datos disponibles desde '+localDate(h.oldest)+'. ':'')+'Películas registradas por Plex; no se estiman horas.');
    if(!w){$('activity-metrics').innerHTML='';['user-ranking','top-played','play-history'].forEach(id=>$(id).innerHTML='<div class="empty-inline">Historial no disponible todavía.</div>');return;}
    const allUsers=w.users||[],remote=window.PLEX_ANALYTICS_REMOTE;
    const hidden=new Set(remote?.hiddenUsers?.()||localHidden());
    const users=allUsers.filter(u=>!hidden.has(String(u.user_id)));
    const hiddenList=[...hidden].map(id=>allUsers.find(u=>String(u.user_id)===id)||(h?.windows?.all?.users||[]).find(u=>String(u.user_id)===id)||{user_id:id,user:'Cuenta '+id});
    if(hidden.size)text('history-note',$('history-note').textContent+' Los totales históricos incluyen cuentas ocultas.');
    $('manage-users').textContent=managingUsers?'Listo':hidden.size?'Gestionar ('+n(hidden.size)+' ocultas)':'Gestionar';
    $('manage-users').setAttribute('aria-expanded',String(managingUsers));
    $('hidden-users').innerHTML=managingUsers&&hiddenList.length?'<div class="hidden-user-heading">Cuentas ocultas</div>'+hiddenList.map(u=>`<div class="hidden-user-row"><span>${e(u.user)}</span><button type="button" class="user-manage" data-show-user="${e(u.user_id)}">Restaurar</button></div>`).join(''):'';

    $('activity-metrics').innerHTML=[tile('Reproducciones de películas',w.plays,'play-history'),tile('Películas diferentes',w.unique_movies,'top-played'),tile(hidden.size?'Usuarios visibles con actividad':'Usuarios con actividad',users.filter(u=>u.plays>0).length,'active'),tile(hidden.size?'Cuentas visibles':'Cuentas registradas',users.length,'all')].join('');
    const select=$('history-user'),prev=select.value;
    select.innerHTML='<option value="all">Todos</option>'+users.map(u=>`<option value="${e(u.user_id)}">${e(u.user)}</option>`).join('');
    if([...select.options].some(o=>o.value===prev))select.value=prev;
    const selected=select.value, chosen=users.find(u=>String(u.user_id)===selected),max=Math.max(1,...users.map(u=>u.plays||0));
    const inactivity=$('inactivity-filter').value;
    const latest=(h?.windows?.all?.users||[]);
    const last=u=>u.last_activity_all??latest.find(x=>String(x.user_id)===String(u.user_id))?.last_activity;
    const visible=users.filter(u=>inactivity==='all'||(inactivity==='active'?u.plays>0:!last(u)||Date.parse(last(u))<Date.now()-Number(inactivity)*86400000));

    $('user-ranking').innerHTML=visible.length?visible.map(u=>`<div class="profile-card ${selected===String(u.user_id)?'selected':''}"><button class="profile-main" type="button" data-profile="${e(u.user_id)}" aria-pressed="${selected===String(u.user_id)}"><span class="profile-head">${avatar(u)}<span><strong>${e(u.user)}</strong><small>${last(u)?'Última: '+e(localDate(last(u))):'Sin registros disponibles'}</small></span></span><span class="profile-stats"><span><b>${n(u.movies)}</b><small>Películas</small></span><span><b>${n(u.plays)}</b><small>Reproducciones</small></span></span><span class="profile-meter"><span style="width:${Math.round(100*(u.plays||0)/max)}%"></span></span>${u.top_genres?.length?`<small class="profile-genre">${e(u.top_genres[0].genre)}</small>`:''}</button>${managingUsers?`<button type="button" class="user-manage" data-hide-user="${e(u.user_id)}">Ocultar</button>`:''}</div>`).join(''):'<div class="empty-inline">Sin cuentas visibles.</div>';
    text('audience-selection',chosen?'Actividad de '+chosen.user:'Todos los usuarios');
    const top=selected==='all'?w.top_movies:w.top_by_user?.[selected];
    $('top-played').innerHTML=(top||[]).map((m,i)=>movieCard(m,'top',i)).join('')||'<div class="empty-inline">'+(selected!=='all'&&!w.top_by_user?'Ranking individual disponible tras sincronizar el NAS.':'Sin películas reproducidas.')+'</div>';
    const list=selected==='all'?w.recent:(w.recent_by_user?.[selected]||[]);
    const events=(list||[]).filter(r=>!hidden.has(String(r.user_id)));
    $('play-history').innerHTML=events.slice(0,showMore?100:10).map(r=>movieCard(r,'recent')).join('')||'<div class="empty-inline">Sin registros para esta selección.</div>';
    $('history-more').hidden=events.length<=10;$('history-more').textContent=showMore?'Ver últimas 10':'Ver hasta 100 registros';
    const current=chosen?chosen.plays:w.plays,prior=chosen?chosen.previous_plays:w.previous_plays,change=prior==null?null:current-prior;
    $('period-comparison').innerHTML=prior==null?'<div class="empty-inline">'+(!w.pattern?'Esperando el historial actualizado del NAS.':range==='all'?'Selecciona un periodo de días para comparar.':'No hay cobertura suficiente del periodo anterior.')+'</div>':`<div class="comparison-value"><strong>${change>=0?'+':''}${n(change)}</strong><span>reproducciones frente al periodo anterior</span></div><div class="comparison-pair"><span>Actual <b>${n(current)}</b></span><span>Anterior <b>${n(prior)}</b></span></div>`;
    const pattern=chosen?chosen.pattern:w.pattern;
    if(!pattern)text('history-note',$('history-note').textContent+' La copia del historial aún no incluye las nuevas gráficas. Revisa Estado del NAS.');
    const drawPattern=(id,labels,values)=>{const prior=$(id+'-detail');if(prior)prior.remove();const el=$(id);if(!Array.isArray(values)){el.innerHTML='<div class="empty-inline">Esperando que el NAS publique el historial actualizado.</div>';return;}const peak=Math.max(1,...values);el.innerHTML=labels.map((label,i)=>`<button class="pattern-cell" type="button" data-pattern-label="${e(label)}" data-pattern-count="${values[i]||0}" title="${e(label)}: ${n(values[i])}" style="--heat:${(values[i]||0)/peak}"><b>${n(values[i])}</b><small>${e(label)}</small></button>`).join('');};
    drawPattern('weekday-bars',['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'],pattern?.weekdays);
    drawPattern('hour-bars',Array.from({length:24},(_,i)=>String(i).padStart(2,'0')+':00'),pattern?.hours);
    $('device-ranking').innerHTML=pattern?.devices?.length?pattern.devices.map(x=>`<div class="genre-line"><span>${e(x.name)}</span><span class="profile-meter"><span style="width:${100*x.plays/Math.max(1,current)}%"></span></span><b>${n(x.plays)}</b></div>`).join(''):'<div class="empty-inline">'+(!pattern?'Esperando el historial actualizado del NAS.':'Sin dispositivos identificados para este periodo.')+'</div>';

    const detail=$('monthly-detail');if(detail)detail.remove();
    const months=h?.monthly||[];
    const values=months.map(m=>selected==='all'?m.plays:m.by_user?.[selected]||0);
    const peak=Math.max(1,...values),fmtMonth=new Intl.DateTimeFormat('es-MX',{month:'short',timeZone:'UTC'});
    $('monthly-bars').innerHTML=months.length?months.map((m,i)=>`<button type="button" class="month-col" data-month="${e(m.month)}" data-count="${values[i]}" title="${e(m.month)}: ${n(values[i])}"><b>${n(values[i])}</b><span class="month-track"><span style="height:${Math.max(2,100*values[i]/peak)}%;opacity:${values[i]===0?.18:1}"></span></span><small>${e(fmtMonth.format(new Date(m.month+'-01T00:00:00Z')))}</small></button>`).join(''):'<div class="empty-inline">Esperando que el NAS publique el historial actualizado.</div>';
    const genres=chosen?chosen.top_genres:w.top_genres;
    const maxGenre=Math.max(1,...(genres||[]).map(g=>g.plays));
    $('genre-preferences').innerHTML=genres?.length?genres.slice(0,8).map(g=>`<div class="genre-line"><span>${e(g.genre)}</span><span class="profile-meter"><span style="width:${100*g.plays/maxGenre}%"></span></span><b>${n(g.plays)}</b></div>`).join(''):'<div class="empty-inline">'+(genres?'Sin géneros asociados en el periodo.':'Esperando que el NAS publique el historial actualizado.')+'</div>';

  }
  function render(a){
    const stamp=a.sessions_at,age=stamp?Date.now()-Date.parse(stamp):Infinity,current=a.sessions;
    const fresh=Array.isArray(current)&&age<100000&&!a.sessions_error, total=Array.isArray(current)?current.length:null;
    text('nav-active',fresh?n(total):'—');
    text('activity-message',fresh?`Sesiones actualizadas: ${localDate(stamp)} · ${n(total)} reproducción(es).`:`Sesiones sin verificar en tiempo real. ${stamp?'Última lectura: '+localDate(stamp)+'. ':''}${a.sessions_error||'Esperando al servidor.'}`);
    $('overview-live').innerHTML=fresh?`<span class="overview-live-count">${n(total)}</span> <span class="muted">${total===1?'reproducción activa':'reproducciones activas'}</span>`:'<span class="muted">Sin señal reciente de Plex</span>';
    $('activity-live').innerHTML=Array.isArray(current)&&current.length?current.map(x=>`<article class="live-card"><span class="playing-state">${fresh?(x.state==='paused'?'PAUSADO':x.state==='buffering'?'CARGANDO':'REPRODUCIENDO'):'ÚLTIMA SESIÓN CONOCIDA'}</span><div class="live-film">${cover(x)}<div><h3>${e(x.title)}</h3><p class="muted">${e(x.user)} · ${e(x.device)}${x.series?' · '+e(x.series):''}</p></div></div><p class="muted">${[resolution(x.resolution),x.decision].filter(Boolean).map(e).join(' · ')}</p>${x.progress!=null?`<div class="play-progress"><div style="width:${Math.max(0,Math.min(100,Number(x.progress)||0))}%"></div></div><small class="muted">${n(x.progress)}%</small>`:'<small class="muted">Progreso no disponible</small>'}</article>`).join(''):`<div class="panel empty-inline">${fresh?'No hay reproducciones activas.':'Esperando datos de sesiones.'}</div>`;
    renderHistory();
  }
  $('manage-users').addEventListener('click',()=>{
    managingUsers=!managingUsers;
    text('user-pref-message',managingUsers?'Oculta las cuentas que ya no existen. Su historial no se elimina.':'');
    renderHistory();
  });
  async function changeUser(ev){
    const button=ev.target.closest('[data-hide-user],[data-show-user]');
    if(!button||savingUser)return;
    savingUser=true;button.disabled=true;
    try{
      const hide=button.hasAttribute('data-hide-user');
      const id=hide?button.dataset.hideUser:button.dataset.showUser;
      if(window.PLEX_ANALYTICS_REMOTE)await window.PLEX_ANALYTICS_REMOTE.setHiddenUser(id,hide);
      else {const ids=new Set(localHidden());hide?ids.add(id):ids.delete(id);localStorage.setItem('plex_analytics_hidden_users',JSON.stringify([...ids]));}
      text('user-pref-message',hide?'Cuenta ocultada. Puedes restaurarla en cualquier momento.':'Cuenta restaurada.');
      renderHistory();
    }catch{ text('user-pref-message','No se pudo guardar. Intenta nuevamente.'); }
    finally{savingUser=false;button.disabled=false;}
  }
  $('user-ranking').addEventListener('click',ev=>{
    const b=ev.target.closest('[data-profile]');
    if(b){$('history-user').value=b.dataset.profile;renderHistory();$('audience-selection').scrollIntoView({behavior:'smooth',block:'center'});}
    else changeUser(ev);
  });
  $('audience-reset').addEventListener('click',()=>{$('history-user').value='all';renderHistory();});
  $('hidden-users').addEventListener('click',changeUser);
  $('activity-metrics').addEventListener('click',ev=>{const b=ev.target.closest('[data-activity-jump]');if(!b)return;const target=b.dataset.activityJump;if(target==='active'||target==='all'){$('inactivity-filter').value=target;renderHistory();$('user-ranking').scrollIntoView({block:'center',behavior:'smooth'});}else $(target).scrollIntoView({block:'start',behavior:'smooth'});});
  $('monthly-bars').addEventListener('click',ev=>{const b=ev.target.closest('[data-month]');if(!b)return;let d=$('monthly-detail');if(!d){d=document.createElement('p');d.id='monthly-detail';d.className='muted';$('monthly-bars').after(d);}d.textContent=b.dataset.month+': '+n(b.dataset.count)+' reproducciones disponibles.';});
  $('history-range').addEventListener('change',()=>{showMore=false;renderHistory();});
  $('inactivity-filter').addEventListener('change',renderHistory);
  $('history-more').addEventListener('click',()=>{showMore=!showMore;renderHistory();});
  for(const id of ['weekday-bars','hour-bars'])$(id).addEventListener('click',ev=>{const b=ev.target.closest('[data-pattern-label]');if(!b)return;$(id).querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));let d=$(id+'-detail');if(!d){d=document.createElement('p');d.id=id+'-detail';d.className='muted';$(id).after(d);}d.textContent=b.dataset.patternLabel+': '+n(b.dataset.patternCount)+' reproducciones registradas en el periodo.';});

  $('history-user').addEventListener('change',()=>{showMore=false;renderHistory();});
  return {render,setCatalog};
}
