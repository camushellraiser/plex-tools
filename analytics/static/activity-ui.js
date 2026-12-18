/* Rendered by the existing dashboard, no external data access aside from its API. */
function renderPlexAudit(d, state, e, n, text) {
  const $=id=>document.getElementById(id);
  const tile=(label,count,filter)=>filter ? `<button type="button" class="sub-tile" data-sub-filter="${e(filter)}"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></button>`:`<div class="sub-tile"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></div>`;
  const fileTiles=[
    ["Con archivo externo",d.file_with,"file-with"],["Archivo en español",d.file_spanish,"file-spanish"],
    ["Archivo en inglés",d.file_english,"file-english"],["Archivos ES + EN",d.file_both,"file-both"],
    ["Archivos solo inglés",d.file_only_english,"file-only-english"],["Archivos solo español",d.file_only_spanish,"file-only-spanish"],
    ["Sin archivo externo",d.file_without,"file-without"],["Idioma del archivo incierto",d.file_unknown,"file-unknown"],
    ["No verificadas en NAS",d.file_unavailable,"file-unavailable"]];
  $('overview-sub-tiles').innerHTML=[fileTiles[1],fileTiles[2],fileTiles[4],fileTiles[6]].map(x=>tile(...x)).join('');
  $('file-tiles').innerHTML=fileTiles.map(x=>tile(...x)).join('');
  $('all-sub-tiles').innerHTML=[
    ["Con subtítulos",d.with_subtitles,"with"],["Español + inglés",d.with_both,"both"],["Con español",d.with_spanish,"spanish"],["Con inglés",d.with_english,"english"],
    ["Solo inglés",d.only_english,"only-english"],["Solo español",d.only_spanish,"only-spanish"],["Sin subtítulos detectados",d.without_subtitles,"without"],["Idioma incierto",d.unknown_language,"unknown"],["Etiqueta no coincide",d.label_conflicts,"conflict"],["Falta ES o EN",d.missing_either,"missing-either"]
  ].map(x=>tile(...x)).join('');
  $('language-breakdown').innerHTML=(d.subtitle_languages||[]).map(l=>`<span class="lang-chip">${e(l.name)} <b>${n(l.count)}</b></span>`).join('');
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
    const m=findFilm(r);const content=cover(r)+`<span class="activity-film-copy"><strong>${e(r.title)}</strong><small>${kind==='top'?(m?.year||r.year||''):(e(r.user)+' · '+e(localDate(r.viewed_at)))}</small>${kind==='top'?`<b>${plural(r.plays,'reproducción','reproducciones')}</b>`:''}</span>`;
    return m?`<button type="button" class="activity-film ${kind}" data-movie="${e(m.id)}">${content}</button>`:`<div class="activity-film ${kind}">${content}</div>`;
  }
  function localHidden(){try{return JSON.parse(localStorage.getItem('plex_analytics_hidden_users')||'[]');}catch{return [];}}

  const $=id=>document.getElementById(id);
  const tile=(label,count)=>`<div class="sub-tile"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></div>`;
  function resolution(value){const v=String(value||'');return v==='4k'||v==='2160'?'4K':/^\d+$/.test(v)?v+'p':v;}
  let managingUsers=false,savingUser=false;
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

    $('activity-metrics').innerHTML=[tile('Reproducciones de películas',w.plays),tile('Películas diferentes',w.unique_movies),tile(hidden.size?'Usuarios visibles con actividad':'Usuarios con actividad',users.filter(u=>u.plays>0).length),tile(hidden.size?'Cuentas visibles':'Cuentas registradas',users.length)].join('');
    const select=$('history-user'),prev=select.value;
    select.innerHTML='<option value="all">Todos</option>'+users.map(u=>`<option value="${e(u.user_id)}">${e(u.user)}</option>`).join('');
    if([...select.options].some(o=>o.value===prev))select.value=prev;
    const selected=select.value, chosen=users.find(u=>String(u.user_id)===selected),max=Math.max(1,...users.map(u=>u.plays||0));
    $('user-ranking').innerHTML=users.length?users.map(u=>`<div class="profile-card ${selected===String(u.user_id)?'selected':''}"><button class="profile-main" type="button" data-profile="${e(u.user_id)}" aria-pressed="${selected===String(u.user_id)}"><span class="profile-head">${avatar(u)}<span><strong>${e(u.user)}</strong><small>${u.last_activity?'Última: '+e(localDate(u.last_activity)):'Sin actividad en el periodo'}</small></span></span><span class="profile-stats"><span><b>${n(u.movies)}</b><small>Películas</small></span><span><b>${n(u.plays)}</b><small>Reproducciones</small></span></span><span class="profile-meter"><span style="width:${Math.round(100*(u.plays||0)/max)}%"></span></span>${u.top_genres?.length?`<small class="profile-genre">${e(u.top_genres[0].genre)}</small>`:''}</button>${managingUsers?`<button type="button" class="user-manage" data-hide-user="${e(u.user_id)}">Ocultar</button>`:''}</div>`).join(''):'<div class="empty-inline">Sin cuentas visibles.</div>';
    text('audience-selection',chosen?'Actividad de '+chosen.user:'Todos los usuarios');
    const top=selected==='all'?w.top_movies:w.top_by_user?.[selected];
    $('top-played').innerHTML=(top||[]).map((m,i)=>movieCard(m,'top',i)).join('')||'<div class="empty-inline">'+(selected!=='all'&&!w.top_by_user?'Ranking individual disponible tras sincronizar el NAS.':'Sin películas reproducidas.')+'</div>';
    const list=selected==='all'?w.recent:(w.recent_by_user?.[selected]||[]);
    $('play-history').innerHTML=(list||[]).filter(r=>!hidden.has(String(r.user_id))).map(r=>movieCard(r,'recent')).join('')||'<div class="empty-inline">Sin registros para esta selección.</div>';
    const months=h?.monthly||[];
    const values=months.map(m=>selected==='all'?m.plays:m.by_user?.[selected]||0);
    const peak=Math.max(1,...values),fmtMonth=new Intl.DateTimeFormat('es-MX',{month:'short',timeZone:'UTC'});
    $('monthly-bars').innerHTML=months.length?months.map((m,i)=>`<div class="month-col" title="${e(m.month)}: ${n(values[i])}"><b>${n(values[i])}</b><span class="month-track"><span style="height:${Math.max(2,100*values[i]/peak)}%;opacity:${values[i]===0?.18:1}"></span></span><small>${e(fmtMonth.format(new Date(m.month+'-01T00:00:00Z')))}</small></div>`).join(''):'<div class="empty-inline">Disponible tras actualizar el NAS.</div>';
    const genres=chosen?chosen.top_genres:w.top_genres;
    const maxGenre=Math.max(1,...(genres||[]).map(g=>g.plays));
    $('genre-preferences').innerHTML=genres?.length?genres.slice(0,8).map(g=>`<div class="genre-line"><span>${e(g.genre)}</span><span class="profile-meter"><span style="width:${100*g.plays/maxGenre}%"></span></span><b>${n(g.plays)}</b></div>`).join(''):'<div class="empty-inline">'+(genres?'Sin géneros asociados en el periodo.':'Disponible tras actualizar el NAS.')+'</div>';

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
  $('history-range').addEventListener('change',renderHistory);
  $('history-user').addEventListener('change',renderHistory);
  return {render,setCatalog};
}
