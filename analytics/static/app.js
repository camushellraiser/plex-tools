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
    text('crumb-current', {dashboard:'Resumen', catalog:'Mi biblioteca', subtitles:'Subtítulos', activity:'Actividad y usuarios', insights:'Análisis avanzado', system:'Estado del NAS'}[view]);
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
  function renderDashboard(d) {
    state.dashboard = d;
    text('metric-total', n(d.total)); text('metric-subs', n(d.with_subtitles));
    text('metric-missing', n(d.without_subtitles)); text('metric-storage', size(d.total_bytes));
    text('metric-subs-detail', 'Pistas internas o archivos externos');
    renderPlexAudit(d,state,e,n,text);
    text('nav-missing', n(d.missing_either));
    const bothCoverage=d.total?Math.round((d.with_both||0)*1000/d.total)/10:0;
    text('coverage-label', `${bothCoverage}%`); text('coverage-note', `${n(d.with_both)} de ${n(d.total)} con ES + EN`);
    $('coverage-ring').style.background = `conic-gradient(#ffc96c 0 ${bothCoverage}%, rgba(229,165,45,.15) ${bothCoverage}% 100%)`;
    text('insight-4k', n((d.quality.find(item => item.name === '4K') || {}).count));
    text('insight-latam', n(d.with_external)); text('insight-hdr', n(d.hdr_count));
    text('insight-mounted', `${n(d.filesystem_accessible)} / ${n(d.total)}`);
    
    const genres = (d.genres || []).slice(0,6), top = Math.max(1,...genres.map(g=>g.count));
    $('genre-chart').innerHTML = genres.length ? genres.map(g => `<div class="genre-item"><span class="genre-name" title="${e(g.name)}">${e(g.name)}</span><div class="bar-bg"><div class="bar-fill" style="width:${100*g.count/top}%"></div></div><span class="genre-value">${n(g.count)}</span></div>`).join('') : noResults('Aún no hay géneros', 'Aparecerán después del primer análisis.');
    const quality = (d.quality || []), qTotal = quality.reduce((a,b)=>a+b.count,0);
    $('quality-chart').innerHTML = `<div class="quality-total"><strong>${n(d.total)}</strong><span>películas clasificadas</span></div><div class="quality-segments">${quality.map(q=>`<div class="quality-segment" title="${e(q.name)}: ${n(q.count)}" style="width:${100*q.count/Math.max(1,qTotal)}%;background:${QUALITY_COLORS[q.name]||'#788198'}"></div>`).join('')}</div><div class="quality-legend">${quality.map(q=>`<div class="quality-legend-item"><span class="legend-dot" style="background:${QUALITY_COLORS[q.name]||'#788198'}"></span><span>${e(q.name)}</span><strong>${n(q.count)}</strong></div>`).join('')}</div>`;
    text('quality-extra', `${n(d.hdr_count)} películas con HDR identificado`);
    $('recent-movies').innerHTML = d.recent && d.recent.length ? d.recent.map(m => posterMarkup(m)).join('') : noResults('Todavía no hay películas', 'Al conectar Plex, aparecerán aquí automáticamente.');
    $('audit-list').innerHTML = d.need_subs && d.need_subs.length ? d.need_subs.slice(0,5).map(m => `<div class="audit-item" data-movie="${e(m.id)}" tabindex="0" role="button"><img class="audit-thumb" referrerpolicy="no-referrer" src="${e(m.poster)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><div class="audit-item-text"><div class="audit-item-title">${e(m.title)}</div><div class="audit-item-sub">${m.year||'—'} · ${e(m.resolution || '—')}</div></div><span class="audit-item-badge">${m.has_spanish?(m.has_english?'Completo':'Falta EN'):(m.has_english?'Falta ES':'Falta ES + EN')}</span></div>`).join('') : `<div class="empty-inline">${d.total ? '¡Excelente! No hay películas pendientes según los datos disponibles.' : 'No hay películas analizadas todavía.'}</div>`;
    const select = $('filter-genre'), selection = select.value;
    select.innerHTML = '<option value="all">Todos los géneros</option>' + (d.all_genres || []).map(g=>`<option value="${e(g)}">${e(g)}</option>`).join('');
    if ([...select.options].some(o=>o.value===selection)) select.value = selection;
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
    $('sys-message').className = failure ? 'failure' : 'good';
    if (failure) showAlert(`No se pudo completar la sincronización: ${s.error}. ${s.last_success ? 'Se mantienen las estadísticas de la última lectura exitosa.' : 'Revisa PLEX_TOKEN y la conexión en el archivo .env.'}`);
    if (oldSuccess && oldSuccess !== state.lastSuccess) {
      loadOverview();
      if (state.view === 'catalog') loadCatalog();
      if (state.view === 'subtitles') loadSubtitles();
      if (['insights','activity'].includes(state.view)) insightsUI.refresh();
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
    const params = new URLSearchParams({q:$('subs-search').value,subtitles:$('subs-filter').value,sort:'recent',page:String(state.subsPage),limit:'24'});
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
      $('movie-modal').classList.remove('hidden'); document.body.style.overflow='hidden'; $('modal-close').focus();
    } catch { toast('No pudimos abrir los detalles de esta película.'); }
  }
  function closeMovie() { $('movie-modal').classList.add('hidden'); document.body.style.overflow=''; }
  let searchTimer;
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
  document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.go)));
  $('menu-toggle').addEventListener('click', () => $('sidebar').classList.toggle('open'));
  $('refresh-button').addEventListener('click', async () => {
    try { const data = await getJSON('/api/refresh',{method:'POST'}); toast(data.message); if(window.PLEX_ANALYTICS_REMOTE){await Promise.all([loadStatus(),loadOverview(),loadActivity(),insightsUI.refresh()]);}else setTimeout(loadStatus,1100); }
    catch { toast('No se pudo solicitar la actualización.'); }
  });
  document.querySelectorAll('#filter-sub,#filter-quality,#filter-genre,#filter-sort').forEach(select => select.addEventListener('change', () => {state.catalogPage=1;loadCatalog();}));
  $('movie-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.catalogPage=1;loadCatalog();},280);});
  $('subs-filter').addEventListener('change',()=>{state.subsPage=1;loadSubtitles(true);});
  document.addEventListener('click',event=>{const button=event.target.closest('[data-sub-filter]');if(!button)return;$('subs-filter').value=button.dataset.subFilter;state.subsPage=1;navigate('subtitles');placeSubtitleResults(true);});
  $('subs-search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.subsPage=1;loadSubtitles();},280);});
  $('clear-filters').addEventListener('click',()=>{$('movie-search').value='';['filter-sub','filter-quality','filter-genre','filter-sort'].forEach(id=>$(id).selectedIndex=0);state.catalogPage=1;loadCatalog();});
  document.addEventListener('click',event=>{const card=event.target.closest('[data-movie]');if(card)openMovie(card.dataset.movie);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')closeMovie();if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-movie]')){event.preventDefault();openMovie(event.target.dataset.movie);}});
  $('modal-close').addEventListener('click',closeMovie);
  $('movie-modal').addEventListener('click',event=>{if(event.target===$('movie-modal'))closeMovie();});
  const activityUI=createPlexActivityUI(state,e,n,text,localDate);
  const insightsUI=createPlexInsightsUI(state,e,n,text,size,getJSON,items=>activityUI.setCatalog(items));
  async function loadActivity(){try{state.activity=await getJSON('/api/activity');activityUI.render(state.activity);if(state.view==='insights')insightsUI.render();}catch(err){ console.warn('Plex Analytics activity:',err); state.activity={...(state.activity||{}),sessions_error:'No se pudo consultar la actividad.',history_error:'No se pudo actualizar el historial.'}; activityUI.render(state.activity);if(state.view==='insights')insightsUI.render(); }}
  Promise.all([loadStatus(),loadOverview(),loadActivity()]).then(()=>{});
  setInterval(()=>{if(!document.hidden)loadStatus();},window.PLEX_ANALYTICS_REMOTE?30000:10000);
  setInterval(()=>{if(!document.hidden)loadOverview();},60000);
  setInterval(()=>{if(!document.hidden)loadActivity();},30000);
})();
