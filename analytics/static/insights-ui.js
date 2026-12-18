/* Shared read-only insights. All filtering and CSV generation stay in the browser. */
const timingNames={invalid_interval:'Intervalo inválido',out_of_order:'Tiempos fuera de orden',past_duration:'Termina después de la película',short_coverage:'Cobertura temporal corta',late_start:'Inicio muy tardío'};
function createPlexInsightsUI(state,e,n,text,size,getJSON,onCatalog){
  const $=id=>document.getElementById(id), norm=v=>String(v||'').normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase();
  let items=[], loaded=false, pending=null, page=1, filtered=[];
  const modeDescriptions={
    translation:'Archivos externos en inglés sin español verificado. Prioridad: sin ES detectado en Plex, reproducciones recientes y tamaño. Solo lectura.',
    missing:'Películas con carpeta verificada pero sin archivo externo. Pueden tener subtítulos integrados.',
    never:'Sin reproducciones asociadas en el historial disponible. No demuestra que nadie las haya visto.',
    audio:'Idiomas de pistas de audio según Plex. Una película puede contar en varios idiomas.',
    timing:'Anomalías de los tiempos escritos en subtítulos de texto. No comprueba sincronía con el diálogo ni modifica los archivos.',
     'no-spanish':'Sin subtítulos en español detectados; pueden contar con audio ES o pistas sin identificar.',
    'spanish':'Películas con subtítulos completos en español detectados por Plex o archivos externos.',
    'audio-spanish':'Pistas de audio en español según los metadatos de Plex.',
    'spanish-ready':'Audio o subtítulos en español; cada película cuenta solo una vez.',
    'spanish-uncovered':'No se detectó audio ni subtítulos en español; verifica los elementos de idioma incierto.',
    'recent-missing':'Agregadas en los últimos 30 días, sin subtítulos ES detectados.',
    'popular-missing':'Con reproducciones asociadas en los últimos 90 días y sin subtítulos ES detectados.',
    names:'Etiquetas discordantes con el contenido o nombres de archivos no asociados automáticamente. No se modifican archivos.',
    duplicates:'Coincidencias de título y año o entradas con varios archivos/versiones. Pueden ser ediciones legítimas o películas divididas; no se confirma que sean duplicados.',
    hdr:'Películas con HDR detectado por Plex.',mounted:'Archivos accesibles desde el NAS.',external:'Películas con al menos un archivo externo localizado.',
    storage:'Candidatas para revisión: archivos grandes sin reproducciones asociadas. No es una recomendación de borrar.',
    all:'Catálogo completo con los filtros aplicados.'
  };
  const joined=m=>state.activity?.history?.catalog_activity?.by_movie?.[String(m.id)];
  const checked=m=>m.subtitle_audit_version===3&&m.filesystem_access;
  const has=m=>m.file_languages||[];
  const modes=()=>({...plexLibraryModel(items,state.activity?.history).modes,
    audio:m=>{const l=m.audio_languages||[],v=$('insight-audio').value;return v==='all'||(v==='other'?l.some(x=>!['en','es'].includes(x)):v==='unknown'?!l.length:l.includes(v));},
    storage:m=>joined(m)?.plays===0&&Number(m.file_size)>=Number($('insight-size').value)*1024**3
  });
  function overviewPending(model,hasTiming){
    const h=state.activity?.history?.catalog_activity;
    const pending=[['no-spanish','Sin subtítulos ES'],['translation','Cola de traducción'],['recent-missing','Recientes sin ES'],['popular-missing','Populares sin ES'],['missing','Sin archivo externo'],['names','Nombres por revisar'],['duplicates','Posibles duplicados'],['storage','Archivos grandes sin registros'],['timing','Tiempos por revisar']];
    const output=pending.map(([key,label])=>[key,label,(['popular-missing','storage'].includes(key)&&!h)||(key==='timing'&&!hasTiming)?null:items.filter(model[key]).length]);
    $('overview-pending').innerHTML=output.map(([key,label,count])=>`<button class="pending-card" type="button" data-insight-jump="${key}"><span>${e(label)}</span><strong>${count==null?'—':n(count)}</strong><svg><use href="#icon-arrow"/></svg></button>`).join('');
  }
  function open(mode){
    const sel=$('insight-mode');sel.value=[...sel.options].some(o=>o.value===mode)?mode:'all';
    $('insight-search').value='';$('insight-quality').value='all';$('insight-genre').value='all';$('insight-sort').value='auto';$('insight-size').value='4';$('insight-audio').value='all';
    page=1; render();
  }
  function render(){
    if(!loaded)return;
    const mode=$('insight-mode').value,model=modes(),h=state.activity?.history?.catalog_activity,hasTiming=items.some(m=>m.timing_version===1);
    overviewPending({...model,storage:m=>joined(m)?.plays===0&&Number(m.file_size)>=4*1024**3},hasTiming);
    const tiles=[['no-spanish','Sin subtítulos ES',items.filter(model['no-spanish']).length],['recent-missing','Recientes sin ES',items.filter(model['recent-missing']).length],['popular-missing','Populares sin ES',h?items.filter(model['popular-missing']).length:null],['names','Nombres y etiquetas',items.filter(model.names).length],['duplicates','Posibles duplicados',items.filter(model.duplicates).length],['translation','Cola de traducción',items.filter(model.translation).length],['missing','Sin archivo externo',items.filter(model.missing).length],['never','Sin reproducciones registradas',h?items.filter(model.never).length:null],['timing','Tiempos por revisar',hasTiming?items.filter(model.timing).length:null],['storage','Archivos grandes sin reproducciones',h?items.filter(model.storage).length:null],['audio','Auditoría de audio',items.length]];
    $('insight-tiles').innerHTML=tiles.map(([key,label,count])=>`<button class="sub-tile ${mode===key?'selected':''}" data-insight-mode="${key}" type="button"><strong>${count==null?'—':n(count)}</strong><span>${e(label)}</span></button>`).join('');
    $('insight-audio-label').hidden=mode!=='audio';$('insight-size-label').hidden=mode!=='storage';
    const q=norm($('insight-search').value.trim());
    filtered=items.filter(model[mode]||model.all).filter(m=>(!q||norm([m.title,m.year,...(m.genres||[])].join(' ')).includes(q))&&($('insight-quality').value==='all'||m.resolution===$('insight-quality').value)&&($('insight-genre').value==='all'||(m.genres||[]).includes($('insight-genre').value)));
    const sort=$('insight-sort').value;
    const sorters={popularity:(a,b)=>(joined(b)?.plays90||0)-(joined(a)?.plays90||0),recent:(a,b)=>String(b.added_at||'').localeCompare(String(a.added_at||'')),size:(a,b)=>(b.file_size||0)-(a.file_size||0),year:(a,b)=>(b.year||0)-(a.year||0),title:(a,b)=>String(a.title).localeCompare(String(b.title),'es')};

    if(sorters[sort])filtered.sort(sorters[sort]);
    else if(mode==='popular-missing')filtered.sort(sorters.popularity);
    else if(mode==='recent-missing')filtered.sort(sorters.recent);
    else if(mode==='translation')filtered.sort((a,b)=>Number(!!a.has_spanish)-Number(!!b.has_spanish)||(joined(b)?.plays90||0)-(joined(a)?.plays90||0)||(joined(b)?.plays||0)-(joined(a)?.plays||0)||(b.file_size||0)-(a.file_size||0));
    else if(mode==='storage')filtered.sort((a,b)=>(b.file_size||0)-(a.file_size||0));
    else filtered.sort((a,b)=>String(a.title).localeCompare(String(b.title),'es'));
    const unavailable=(['never','storage','popular-missing'].includes(mode)&&!h)||(mode==='timing'&&!hasTiming);
    let note=modeDescriptions[mode]||'';
    if(unavailable)note+=' Disponible después de actualizar y sincronizar el NAS.';
    if(['never','storage','translation'].includes(mode)&&h)note+=` ${n(h.matched)} reproducciones asociadas, ${n(h.unmatched)} sin coincidencia${h.capped?' · historial limitado':''}.`;
    if(mode==='timing'&&hasTiming)note+=` ${n(items.filter(m=>m.timing_checked>0).length)} películas con al menos un archivo de tiempos leído.`;
    if(sort==='popularity'&&!h)note+=' La popularidad requiere historial sincronizado.';
    if(mode==='audio')note+=` ES: ${n(items.filter(m=>m.audio_languages?.includes('es')).length)} · EN: ${n(items.filter(m=>m.audio_languages?.includes('en')).length)} · Otros: ${n(items.filter(m=>(m.audio_languages||[]).some(l=>!['en','es'].includes(l))).length)} · Sin identificar: ${n(items.filter(m=>!m.audio_languages?.length).length)}.`;
    text('insight-note',note);
    text('insight-count',unavailable?'Pendiente de datos':`${n(filtered.length)} películas · ${size(filtered.reduce((sum,m)=>sum+(Number(m.file_size)||0),0))}`);
    $('insight-export').disabled=unavailable||!filtered.length;
    const pages=Math.max(1,Math.ceil(filtered.length/24));page=Math.min(page,pages);
    $('insight-results').classList.toggle('compact-list',$('insight-layout').value==='list');
    $('insight-results').innerHTML=filtered.slice((page-1)*24,page*24).map(m=>{
      const a=joined(m), info=mode==='timing'?(m.timing_issues||[]).map(k=>timingNames[k]||k).join(' · '):mode==='audio'?((m.audio_languages||[]).map(x=>x.toUpperCase()).join(' · ')||'Audio sin identificar'):mode==='translation'?(m.has_spanish?'ES detectado en Plex · falta externo ES':'Sin español detectado'):mode==='names'?(m.subtitle_conflict?'Etiqueta no coincide':'Nombre por revisar'):mode==='duplicates'?([m.media_versions>1?m.media_versions+' versiones':null,m.media_file_count>1?m.media_file_count+' archivos':null].filter(Boolean).join(' · ')||'Coincide título y año'):'';
      return `<button class="insight-film" data-movie="${e(m.id)}" type="button"><span class="mini-cover">${m.poster?`<img loading="lazy" referrerpolicy="no-referrer" src="${e(m.poster)}" alt="" onerror="this.remove()">`:''}<svg><use href="#icon-film"/></svg></span><span class="insight-film-copy"><strong>${e(m.title)}</strong><small>${m.year||'—'} · ${e(m.resolution||'—')} · ${size(m.file_size)}</small>${info?`<small class="insight-reason">${e(info)}</small>`:''}<small>${a?`${n(a.plays)} reproducciones registradas`:'Historial sin asociar'}</small></span></button>`;
    }).join('')||`<div class="empty-inline">${unavailable?'Esperando la nueva sincronización.':'No hay coincidencias con estos filtros.'}</div>`;
    $('insight-pagination').innerHTML=pages>1?`<button data-insight-page="${page-1}" ${page<=1?'disabled':''}>Anterior</button><span>Página ${page} de ${pages}</span><button data-insight-page="${page+1}" ${page>=pages?'disabled':''}>Siguiente</button>`:'';
  }
  function csv(){
    const escape=v=>{let t=String(v??'');if(/^[\s\uFEFF]*[=+@-]/.test(t)||/^[\t\r\n]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';};
    const rows=[['Película','Año','Géneros','Tamaño (bytes)','Audio','Subtítulos externos','Subtítulos Plex y NAS','NAS verificado','Idioma incierto','Reproducciones registradas','Reproducciones 90 días','Anomalías de tiempo'],...filtered.map(m=>[m.title,m.year,(m.genres||[]).join(' / '),m.file_size,(m.audio_languages||[]).join(' / '),has(m).join(' / '),(m.subtitle_languages||[]).join(' / '),checked(m)?'Sí':'No',m.file_unknown?'Sí':'No',joined(m)?.plays??'',joined(m)?.plays90??'',(m.timing_issues||[]).map(x=>timingNames[x]||x).join(' / ')])];
    const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='plex-analytics-'+$('insight-mode').value+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function refresh(){
    if(pending)return pending;
    pending=(async()=>{try{const d=await getJSON('/api/insights/catalog');items=d.items||[];loaded=true;const g=$('insight-genre'),old=g.value;g.innerHTML='<option value="all">Todos</option>'+[...new Set(items.flatMap(m=>m.genres||[]))].sort((a,b)=>a.localeCompare(b,'es')).map(x=>`<option value="${e(x)}">${e(x)}</option>`).join('');if([...g.options].some(o=>o.value===old))g.value=old;onCatalog(items);render();}catch{if(!loaded)text('insight-note','No se pudo consultar el catálogo. Actualiza e intenta otra vez.');}finally{pending=null;}})();
    return pending;
  }
  $('insight-tiles').addEventListener('click',ev=>{const b=ev.target.closest('[data-insight-mode]');if(b){$('insight-mode').value=b.dataset.insightMode;page=1;$('insight-mode').dispatchEvent(new Event('change'));$('insight-count').scrollIntoView({behavior:'smooth',block:'center'});}});
  ['insight-mode','insight-audio','insight-size','insight-search','insight-genre','insight-quality','insight-sort','insight-layout'].forEach(id=>$(id).addEventListener(id==='insight-search'?'input':'change',()=>{page=1;render();}));
  $('insight-pagination').addEventListener('click',ev=>{const b=ev.target.closest('[data-insight-page]');if(b&&!b.disabled){page=Number(b.dataset.insightPage);render();$('insight-count').scrollIntoView({block:'center'});}});
  $('insight-export').addEventListener('click',csv);
  return {refresh,render,open};
}
