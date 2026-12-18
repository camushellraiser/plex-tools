/* Plex Analytics — zero-CDN, zero-third-party frontend. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const fmt = new Intl.NumberFormat('es-MX');
  const state = { view: 'dashboard', dashboard: null, status: null, activity: null, catalogPage: 1, subsPage: 1, lastSuccess: '', requests: 0 };
  const QUALITY_COLORS = { '4K': '#ffc96c', '1080p': '#e5a52d', '720p': '#67d8ae', 'SD': '#7a9aaf', 'Desconocida': '#576174' };
  const movieSort = (m) => m.title || 'Sin título';

  function e(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  function n(value) { return fmt.format(Number(value) || 0); }
  function size(value) {
    let v = Number(value) || 0;
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let unit = 0;
    while (v >= 1024 && unit < units.length - 1) { v /= 1024; unit++; }
    return `${v.toLocaleString('es-MX',{maximumFractionDigits:unit >= 4 ? 2 : 1})} ${units[unit]}`;
  }
  function localDate(value) {
    if (!value) return 'Sin sincronizar';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? 'No disponible' : d.toLocaleString('es-MX',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  }
  function text(id, value) { const el = $(id); if (el) el.textContent = value; }
  async function getJSON(path, opts = {}) {
    if (window.PLEX_ANALYTICS_REMOTE) return window.PLEX_ANALYTICS_REMOTE.getJSON(path, opts);
    const response = await fetch(path, {cache:'no-store',...opts});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
  function toast(message) {
    const el = $('toast'); el.textContent = message; el.classList.remove('hidden');
    clearTimeout(toast.timeout); toast.timeout = setTimeout(() => el.classList.add('hidden'), 4600);
  }
  function showAlert(message) { const el = $('global-alert'); el.textContent = message; el.classList.remove('hidden'); }
  function hideAlert() { $('global-alert').classList.add('hidden'); }
  function navigate(view) {
    if (!['dashboard','catalog','subtitles','activity','insights','system'].includes(view)) return;
    state.view = view;
    document.querySelectorAll('.nav-item[data-view]').forEach(el => el.classList.toggle('active', el.dataset.view === view));
    document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === `view-${view}`));
    text('crumb-current', {dashboard:'Resumen', catalog:'Mi biblioteca', subtitles:'Subtítulos', activity:'Actividad y usuarios', insights:'Análisis y pendientes', system:'Estado del NAS'}[view]);
    $('sidebar').classList.remove('open');
    if (view === 'catalog') loadCatalog();
    if (view === 'subtitles') loadSubtitles();
    if (view === 'activity') {loadActivity();insightsUI.refresh();}
    if (view === 'insights') {insightsUI.refresh();loadActivity();}
    window.scrollTo({top:0,behavior:'instant'});
  }
  function posterMarkup(movie, forCatalog = false) {
    const missing = !movie.has_subtitles;
    const langs = [...new Set(movie.subtitle_languages||[])];
    const chips = langs.map(l=>`<span class="language-pill">${e(l.toUpperCase())}</span>`).join('')+(movie.subtitle_unknown?'<span class="language-pill unknown">?</span>':'');
    const poster = movie.poster ? `<img loading="lazy" referrerpolicy="no-referrer" src="${e(movie.poster)}" alt="Póster de ${e(movie.title)}" onerror="this.classList.add('broken')">` : '';
    const badge = movie.resolution && movie.resolution !== 'Desconocida' ? `<span class="quality-badge">${e(movie.resolution)}</span>` : '';
    return `<article class="poster-card" tabindex="0" data-movie="${e(movie.id)}" role="button" aria-label="Ver detalles de ${e(movie.title)}"><div class="poster-cover">${poster}<div class="poster-fallback"><svg><use href="#icon-film"/></svg><span>${e(movie.title)}</span></div>${badge}${missing ? '<span class="missing-badge">SIN SUBTÍTULOS DETECTADOS</span>' : ''}</div><div class="poster-card-title" title="${e(movie.title)}">${e(movie.title)}</div><div class="poster-card-meta"><span>${movie.year || '—'} · ${e(movie.resolution || '—')}</span>${forCatalog ? `<span>${size(movie.file_size)}</span>` : ''}</div><div class="card-langs">${chips}</div></article>`;
  }
  function noResults(title, message) { return `<div class="empty-state"><svg><use href="#icon-film"/></svg><strong>${e(title)}</strong><span>${e(message)}</span></div>`; }
  function updateSpanishStrip(items){
    const model=plexLibraryModel(items,state.activity?.history);
    text('strip-audio',n(items.filter(model.audio).length));text('strip-ready',n(items.filter(model.ready).length));
  }
  function constMissing(d){
    const all=state.catalogItems;
    return Array.isArray(all)&&all.length===d.total?all.filter(m=>!m.has_spanish).sort((a,b)=>String(b.added_at||'').localeCompare(String(a.added_at||''))).slice(0,5):(d.need_subs||[]).filter(m=>!m.has_spanish);
  }
  function renderDashboard(d) {
    state.dashboard = d;
    text('metric-total', n(d.total)); text('metric-subs', n(d.with_subtitles));
    text('metric-missing', n(d.without_subtitles)); text('metric-storage', size(d.total_bytes));
    text('metric-subs-detail', 'Pistas internas o archivos externos');
    renderPlexAudit(d,state,e,n,text);
    text('nav-missing', n(d.without_spanish));
    const coverage=d.total?Math.round((d.with_spanish||0)*1000/d.total)/10:0;
    text('coverage-label', `${coverage}%`); text('coverage-note', `${n(d.with_spanish)} de ${n(d.total)} con subtítulos ES`);
    $('coverage-ring').style.background = `conic-gradient(#ffc96c 0 ${coverage}%, rgba(229,165,45,.15) ${coverage}% 100%)`;
    text('strip-spanish',n(d.with_spanish));text('strip-missing',n(d.without_spanish));
    text('strip-audio',d.audio_spanish==null?'—':n(d.audio_spanish));text('strip-ready',d.accessible_spanish==null?'—':n(d.accessible_spanish));
    if(state.catalogItems?.length===d.total)updateSpanishStrip(state.catalogItems);
    trendsUI.update(d.library_daily);

    text('insight-4k', n((d.quality.find(item => item.name === '4K') || {}).count));
    text('insight-latam', n(d.with_external)); text('insight-hdr', n(d.hdr_count));
    text('insight-mounted', `${n(d.filesystem_accessible)} / ${n(d.total)}`);
    
    const genres = (d.genres || []).slice(0,6), top = Math.max(1,...genres.map(g=>g.count));
    $('genre-chart').innerHTML = genres.length ? genres.map(g => `<button type="button" class="genre-item drilldown" data-catalog-jump="all" data-genre="${e(g.name)}"><span class="genre-name" title="${e(g.name)}">${e(g.name)}</span><div class="bar-bg"><div class="bar-fill" style="width:${100*g.count/top}%"></div></div><span class="genre-value">${n(g.count)}</span></button>`).join('') : noResults('Aún no hay géneros', 'Aparecerán después del primer análisis.');
    const quality = (d.quality || []), qTotal = quality.reduce((a,b)=>a+b.count,0);
    $('quality-chart').innerHTML = `<div class="quality-total"><strong>${n(d.total)}</strong><span>películas clasificadas</span></div><div class="quality-segments">${quality.map(q=>`<button type="button" class="quality-segment drilldown" data-catalog-jump="all" data-quality="${e(q.name)}" aria-label="${e(q.name)}: ${n(q.count)}" style="width:${100*q.count/Math.max(1,qTotal)}%;background:${QUALITY_COLORS[q.name]||'#788198'}"></button>`).join('')}</div><div class="quality-legend">${quality.map(q=>`<button type="button" class="quality-legend-item drilldown" data-catalog-jump="all" data-quality="${e(q.name)}"><span class="legend-dot" style="background:${QUALITY_COLORS[q.name]||'#788198'}"></span><span>${e(q.name)}</span><strong>${n(q.count)}</strong></button>`).join('')}</div>`;
    $('quality-extra').innerHTML=`<button type="button" class="user-manage" data-insight-jump="hdr">${n(d.hdr_count)} películas con HDR identificado</button>`;
    $('recent-movies').innerHTML = d.recent && d.recent.length ? d.recent.map(m => posterMarkup(m)).join('') : noResults('Todavía no hay películas', 'Al conectar Plex, aparecerán aquí automáticamente.');
    $('audit-list').innerHTML = constMissing(d).length ? constMissing(d).slice(0,5).map(m => `<div class="audit-item" data-movie="${e(m.id)}" tabindex="0" role="button"><img class="audit-thumb" referrerpolicy="no-referrer" src="${e(m.poster)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><div class="audit-item-text"><div class="audit-item-title">${e(m.title)}</div><div class="audit-item-sub">${m.year||'—'} · ${e(m.resolution || '—')}</div></div><span class="audit-item-badge">${(m.audio_languages||[]).includes('es')?'Audio ES':'Falta ES'}</span></div>`).join('') : `<div class="empty-inline">${d.total ? d.without_spanish?'Consulta el total de pendientes en la auditoría.':'No hay películas pendientes según los datos disponibles.' : 'No hay películas analizadas todavía.'}</div>`;
    for(const id of ['filter-genre','subs-genre']){
      const select=$(id),selection=select.value==='all'&&savedFilters[id]?savedFilters[id]:select.value;
      select.innerHTML='<option value="all">Todos los géneros</option>'+(d.all_genres||[]).map(g=>`<option value="${e(g)}">${e(g)}</option>`).join('');
      if([...select.options].some(o=>o.value===selection))select.value=selection;
    }
    const sub=$('subs-filter'),prev=savedFilters['subs-filter']?.startsWith('lang-')?savedFilters['subs-filter']:sub.value;sub.querySelectorAll('[data-dynamic-lang]').forEach(o=>o.remove());
    for(const l of d.subtitle_languages||[]){const o=document.createElement('option');o.value='lang-'+l.code;o.textContent='Subtítulos: '+l.name;o.dataset.dynamicLang='true';sub.append(o);}
    if([...sub.options].some(o=>o.value===prev))sub.value=prev;
    if (d.total && d.filesystem_accessible < d.total * .9) showAlert(`Atención: solo ${n(d.filesystem_accessible)} de ${n(d.total)} películas tienen sus archivos accesibles desde el contenedor. Las demás se analizan con los metadatos de Plex. Revisa MEDIA_HOST_PATH y el montaje en Container Manager.`);
    else if (!state.status || !state.status.error) hideAlert();
  }
  function renderStatus(s) {
    const oldSuccess = state.lastSuccess; state.status = s; state.lastSuccess = s.last_success || '';
    const active = s.scanning, failure = Boolean(s.error), okay = s.connected && !failure;
    const live = active ? 'Analizando...' : (okay ? 'Plex conectado' : (failure ? 'Revisar conexión' : 'Sin sincronizar'));
    text('live-label', live); text('sidebar-device-status', live);
    $('live-dot').className = 'live-dot '+(okay?'online':failure?'fail':'');
    $('sidebar-device-dot').className = 'dot '+(okay?'online':failure?'fail':'');
    $('refresh-button').classList.toggle('loading',active);
    text('last-updated', s.last_success ? `Actualizado: ${localDate(s.last_success)}` : 'Sin datos sincronizados');
    text('sys-plex', active ? 'Analizando...' : (okay ? 'Conectado' : (failure ? 'Error de conexión' : 'Pendiente')));
    $('sys-plex').className = okay ? 'good' : (failure?'failure':'');
    const total = state.dashboard?.total ?? s.stored_movies ?? 0;
    const mounted = state.dashboard?.filesystem_accessible ?? 0;
    text('sys-disk', total ? `${n(mounted)} / ${n(total)}` : 'Sin datos');
    text('sys-disk-note', 'Películas accesibles en la carpeta del NAS');
    text('sys-interval', `${s.refresh_minutes} min`);
    text('sys-last-success', localDate(s.last_success)); text('sys-last-attempt', localDate(s.last_attempt));
    text('sys-stored', n(s.stored_movies)); text('sys-new', n(s.new_count)); text('sys-errors', n(s.scan_failures));
    text('sys-message', s.error || 'Sin errores registrados');
    text('sys-cloud', window.PLEX_ANALYTICS_REMOTE ? (s.cloud_stale?'Última copia · NAS sin señal':'Copia remota activa') : s.cloud?.enabled ? (s.cloud.error|| (s.cloud.last_success?'Última: '+localDate(s.cloud.last_success):'Esperando primera sincronización')) : 'No habilitada');
    text('sys-backend',s.backend_version||'Anterior / sin reportar versión');
    text('sys-history-at',localDate(s.history_at));
    text('sys-history-cloud',s.history_sync_error||(s.history_synced_at?localDate(s.history_synced_at)+(s.history_schema===2?' · completo':' · versión anterior'):'Sin confirmar'));
    $('sys-message').className = failure ? 'failure' : 'good';
    if (failure) showAlert(`No se pudo completar la sincronización: ${s.error}. ${s.last_success ? 'Se mantienen las estadísticas de la última lectura exitosa.' : 'Revisa PLEX_TOKEN y la conexión en el archivo .env.'}`);
    if (oldSuccess && oldSuccess !== state.lastSuccess) {
      loadOverview();
      if (state.view === 'catalog') loadCatalog();
      if (state.view === 'subtitles') loadSubtitles();
      insightsUI.refresh();
    } else if (!oldSuccess && state.lastSuccess) loadOverview();
  }
  async function loadStatus() { try { renderStatus(await getJSON('/api/status')); } catch (err) { text('live-label','Dashboard desconectado'); $('live-dot')?.classList.remove('online'); } }
  async function loadOverview() { try { renderDashboard(await getJSON('/api/dashboard')); } catch (err) { showAlert(`No se pudieron cargar las estadísticas: ${err.message}`); } }
  function pagination(target, current, pages, callback) {
    $(target).innerHTML = pages <= 1 ? '' : `<button data-page="${current-1}" ${current<=1?'disabled':''}>← Anterior</button><span>Página ${current} de ${pages}</span><button data-page="${current+1}" ${current>=pages?'disabled':''}>Siguiente →</button>`;
    $(target).querySelectorAll('button:not(:disabled)').forEach(el => el.addEventListener('click',()=>callback(Number(el.dataset.page))));
  }
  async function loadCatalog() {
    const number = ++state.requests;
    const params = new URLSearchParams({q:$('movie-search').value,subtitles:$('filter-sub').value,quality:$('filter-quality').value,genre:$('filter-genre').value,sort:$('filter-sort').value,page:String(state.catalogPage),limit:'24'});
    $('catalog-grid').classList.toggle('compact-list',$('catalog-layout').value==='list');
    $('catalog-grid').innerHTML = noResults('Buscando en tu colección...', '');
    try {
      const d = await getJSON(`/api/movies?${params}`);
      if (number !== state.requests) return;
      text('catalog-count', `${n(d.total)} películas`);
      text('catalog-subtitle', d.total ? 'Haz clic en cualquier carátula para ver sus detalles.' : 'No encontramos coincidencias con estos filtros.');
      $('catalog-grid').innerHTML = d.items.length ? d.items.map(m=>posterMarkup(m,true)).join('') : noResults('No hay resultados','Prueba otros términos o limpia los filtros.');
      pagination('catalog-pagination', d.page, d.pages, p => {state.catalogPage=p;loadCatalog();window.scrollTo({top:180,behavior:'smooth'});});
    } catch (err) { $('catalog-grid').innerHTML = noResults('Error al cargar','No se pudo leer el catálogo de Plex.'); }
  }
  function placeSubtitleResults(scroll=false){
    const panel=$('subs-results'),filter=$('subs-filter').value;
    const anchor=filter.startsWith('file-')?$('file-audit-note').closest('.audit-info'):$('language-breakdown');
    if(anchor.nextElementSibling!==panel)anchor.after(panel);
    if(scroll)requestAnimationFrame(()=>panel.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  async function loadSubtitles(scroll=false) {
    placeSubtitleResults(scroll);
    const number = ++state.requests;
    const params = new URLSearchParams({q:$('subs-search').value,subtitles:$('subs-filter').value,quality:$('subs-quality').value,genre:$('subs-genre').value,sort:$('subs-sort').value,page:String(state.subsPage),limit:'24'});
    $('subs-grid').classList.toggle('compact-list',$('subs-layout').value==='list');
    $('subs-grid').innerHTML = noResults('Revisando subtítulos...', '');
    try {
      const d = await getJSON(`/api/movies?${params}`);
      if (number !== state.requests) return;
      text('subs-count', `${n(d.total)} películas`); syncPlexAuditSelection(state);
      $('subs-grid').innerHTML = d.items.length ? d.items.map(m=>posterMarkup(m,true)).join('') : noResults('No hay películas pendientes','No encontramos películas que coincidan con este filtro.');
      pagination('subs-pagination',d.page,d.pages,p=>{state.subsPage=p;loadSubtitles(true);});
    } catch (err) { $('subs-grid').innerHTML = noResults('Error al cargar','No fue posible consultar los subtítulos.'); }
  }
  async function openMovie(id) {
    try {
      const m = await getJSON(`/api/movie/${encodeURIComponent(id)}`);
      const duration = m.duration_ms ? `${Math.round(m.duration_ms/60000)} min` : 'Duración desconocida';
      const tracks = (m.subtitles || []).map(t=>`<div class="subtitle-row"><div><strong>${e(t.label)} ${t.forced ? '· Forzado' : ''}</strong><small>${e(t.codec || 'Formato desconocido')} · ${e(t.origin)} · ${e(({contenido:'Idioma detectado por contenido',metadatos_plex:'Idioma de Plex',etiqueta:'Etiqueta del archivo',incierto:'Idioma incierto',insuficiente:'Muestra insuficiente',no_verificado:'Archivo no verificado'})[t.method]||'Sin verificar')}${t.label_conflict?' · Etiqueta incorrecta':''}${t.plex_name_compatible===false?' · Nombre no asociado automáticamente':''}${t.timing?.status==='review'?' · Revisar tiempos: '+e((t.timing.flags||[]).map(k=>timingNames[k]||k).join(', ')):''}</small></div><span class="subtitle-type">${t.language==='es'?'ESPAÑOL':e((t.language||'UND').toUpperCase())}</span></div>`).join('');
      const mediaTags = [m.resolution,m.hdr?'HDR':null,m.video_codec,m.container,m.content_rating].filter(Boolean);
      $('modal-content').innerHTML = `<div class="detail-top"><div class="detail-poster${m.poster?"":" no-poster"}">${m.poster?`<img referrerpolicy="no-referrer" src="${e(m.poster)}" alt="Póster de ${e(m.title)}">`:''}</div><div class="detail-info"><div class="detail-kicker">EN TU COLECCIÓN / ${e(m.library)}</div><h2 class="detail-title">${e(m.title)}</h2><div class="detail-meta"><span>${m.year||'—'}</span><span>◷ ${duration}</span>${m.rating?`<span>★ ${Number(m.rating).toFixed(1)}/10</span>`:''}</div><p class="detail-summary">${e(m.summary || 'No hay una descripción disponible para esta película.')}</p><div class="detail-pills">${mediaTags.map(x=>`<span class="detail-pill">${e(x)}</span>`).join('')}</div></div></div><div class="detail-body"><div class="detail-section-title">Subtítulos identificados (${n(m.subtitle_count)})</div>${tracks?`<div class="subtitle-list">${tracks}</div>`:'<div class="no-subtitles">No se detectaron pistas de subtítulos. Revisa también si las etiquetas de idioma están completas.</div>'}<div class="detail-section-title">Información técnica</div><div class="detail-tech"><div class="tech-box"><span>ALMACENAMIENTO</span><strong>${size(m.file_size)}</strong></div><div class="tech-box"><span>AUDIO</span><strong>${e((m.audio_codecs||[]).join(' · ')||'Sin identificar')}</strong></div><div class="tech-box"><span>ARCHIVO EN NAS</span><strong>${m.filesystem_access?'Accesible ✓':'No montado / no accesible'}</strong></div></div><div class="file-list"><div class="detail-section-title">Archivos de origen</div>${(m.files||[]).map(file=>`<div class="file-path">${e(file)}</div>`).join('')||'<div class="file-path">Ruta no disponible en Plex</div>'}</div></div>`;
      const copy=document.createElement('button');copy.type='button';copy.className='user-manage copy-title';copy.textContent='Copiar título';copy.addEventListener('click',()=>copyTitle(m.title,m.year));
      $('modal-content').querySelector('.detail-info').append(copy);
      $('movie-modal').classList.remove('hidden'); document.body.style.overflow='hidden'; $('modal-close').focus();
    } catch { toast('No pudimos abrir los detalles de esta película.'); }
  }
  async function copyTitle(title,year){
    const value=String(title||'')+(year?' ('+year+')':'');
    try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);else{const t=document.createElement('textarea');t.value=value;t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)throw Error();}toast('Título copiado');}
    catch{toast('No se pudo copiar automáticamente. Selecciona el título.');}
  }
  function closeMovie() { $('movie-modal').classList.add('hidden'); document.body.style.overflow=''; }
  let searchTimer;
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
  document.addEventListener('click',ev=>{
    const go=ev.target.closest('[data-go]');if(go)navigate(go.dataset.go);
    const c=ev.target.closest('[data-catalog-jump]');if(c){
      $('movie-search').value='';$('filter-sub').value='all';$('filter-quality').value=c.dataset.quality||'all';$('filter-genre').value=c.dataset.genre||'all';$('filter-sort').value=c.dataset.catalogSort||'recent';state.catalogPage=1;saveFilters();navigate('catalog');
    }
    const a=ev.target.closest('[data-insight-jump]');if(a){insightsUI.open(a.dataset.insightJump);saveFilters();navigate('insights');requestAnimationFrame(()=>$('insight-count').scrollIntoView({block:'center',behavior:'smooth'}));}
  });
  $('menu-toggle').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  $('refresh-button').addEventListener('click', async () => {
    try { const data = await getJSON('/api/refresh',{method:'POST'}); toast(data.message); if(window.PLEX_ANALYTICS_REMOTE){await Promise.all([loadStatus(),loadOverview(),loadActivity(),insightsUI.refresh()]);}else {setTimeout(()=>{loadStatus();loadActivity();},1100);setTimeout(loadActivity,5000);} }
    catch { toast('No se pudo solicitar la actualización.'); }
  });
  document.querySelectorAll('#filter-sub,#filter-quality,#filter-genre,#filter-sort,#catalog-layout').forEach(select => select.addEventListener('change', () => {state.catalogPage=1;loadCatalog();}));
  $('movie-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.catalogPage=1;loadCatalog();},280);});
  $('subs-filter').addEventListener('change',()=>{state.subsPage=1;loadSubtitles(true);});
  document.addEventListener('click',event=>{const button=event.target.closest('[data-sub-filter]');if(!button)return;const value=button.dataset.subFilter;if(![...$('subs-filter').options].some(o=>o.value===value))return;$('subs-filter').value=value;$('subs-search').value='';$('subs-quality').value='all';$('subs-genre').value='all';$('subs-sort').value='recent';state.subsPage=1;saveFilters();navigate('subtitles');placeSubtitleResults(true);});
  ['subs-quality','subs-genre','subs-sort','subs-layout'].forEach(id=>$(id).addEventListener('change',()=>{state.subsPage=1;loadSubtitles();}));
  $('subs-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.subsPage=1;loadSubtitles();},280);});
  $('clear-filters').addEventListener('click',()=>{$('movie-search').value='';['filter-sub','filter-quality','filter-genre','filter-sort'].forEach(id=>$(id).selectedIndex=0);state.catalogPage=1;saveFilters();loadCatalog();});
  document.addEventListener('click',event=>{const card=event.target.closest('[data-movie]');if(card)openMovie(card.dataset.movie);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')closeMovie();if((event.key==='Enter'||event.key===' ')&&event.target.matches('[role=button]:not([data-movie])')){event.preventDefault();event.target.click();}if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-movie]')){event.preventDefault();openMovie(event.target.dataset.movie);}});
  $('modal-close').addEventListener('click',closeMovie);
  $('movie-modal').addEventListener('click',event=>{if(event.target===$('movie-modal'))closeMovie();});
  const prefIds=['movie-search','filter-sub','filter-quality','filter-genre','filter-sort','catalog-layout','subs-search','subs-filter','subs-quality','subs-genre','subs-sort','subs-layout','insight-mode','insight-audio','insight-size','insight-genre','insight-quality','insight-sort','insight-layout','insight-search','history-range','inactivity-filter'];
  let savedFilters={};try{savedFilters=JSON.parse(localStorage.getItem('plex.analytics.filters.v23')||'{}')||{};}catch{}
  function saveFilters(){try{for(const id of prefIds)savedFilters[id]=$(id).value;localStorage.setItem('plex.analytics.filters.v23',JSON.stringify(savedFilters));}catch{}}
  for(const id of prefIds){const el=$(id),v=savedFilters[id];if(v!=null&&(!el.options||[...el.options].some(o=>o.value===v)))el.value=v;el.addEventListener('change',saveFilters);el.addEventListener('input',saveFilters);}
  const trendsUI=createPlexTrendsUI(e,n,size,text);
  const activityUI=createPlexActivityUI(state,e,n,text,localDate);
  const insightsUI=createPlexInsightsUI(state,e,n,text,size,getJSON,items=>{state.catalogItems=items;activityUI.setCatalog(items);updateSpanishStrip(items);if(state.dashboard)renderDashboard(state.dashboard);const g=$('insight-genre');if(savedFilters['insight-genre']&&[...g.options].some(o=>o.value===savedFilters['insight-genre']))g.value=savedFilters['insight-genre'];});
  async function loadActivity(){try{state.activity=await getJSON('/api/activity');activityUI.render(state.activity);if(['dashboard','insights'].includes(state.view))insightsUI.render();}catch(err){ console.warn('Plex Analytics activity:',err); state.activity={...(state.activity||{}),sessions_error:'No se pudo consultar la actividad.',history_error:'No se pudo actualizar el historial.'}; activityUI.render(state.activity);if(['dashboard','insights'].includes(state.view))insightsUI.render(); }}
  Promise.all([loadStatus(),loadOverview(),loadActivity(),insightsUI.refresh()]).then(()=>{});
  setInterval(()=>{if(!document.hidden)loadStatus();},window.PLEX_ANALYTICS_REMOTE?30000:10000);
  setInterval(()=>{if(!document.hidden)loadOverview();},60000);
  setInterval(()=>{if(!document.hidden)loadActivity();},30000);
  let resumed=0;
  function resumeData(){if(document.hidden||Date.now()-resumed<3000)return;resumed=Date.now();loadStatus();loadOverview();loadActivity();}
  document.addEventListener('visibilitychange',resumeData);
  window.addEventListener('pageshow',resumeData);
  window.addEventListener('focus',resumeData);

})();
