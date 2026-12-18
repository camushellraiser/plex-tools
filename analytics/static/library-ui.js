/* Spanish-first catalog analytics, shared by local and remote clients. */
function plexLibraryModel(items,history){
  const norm=v=>String(v||'').normalize('NFKD').replace(/\p{M}+/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const groups=new Map();
  for(const m of items){
    const k=m.year&&norm(m.title)?norm(m.title)+'|'+m.year:'';
    if(k)groups.set(k,(groups.get(k)||0)+1);
  }
  const audio=m=>(m.audio_languages||[]).includes('es'), spanish=m=>!!m.has_spanish, ready=m=>spanish(m)||audio(m);
  const checked=m=>m.subtitle_audit_version===3&&m.filesystem_access;
  const joined=m=>history?.catalog_activity?.by_movie?.[String(m.id)];
  const recent=m=>{const a=Date.parse(m.added_at);return Number.isFinite(a)&&a<=Date.now()&&a>=Date.now()-30*86400000;};
  const names=m=>!!m.subtitle_conflict||(m.subtitles||[]).some(t=>t.label_conflict||t.plex_name_compatible===false);
  const duplicate=m=>(m.year&&groups.get(norm(m.title)+'|'+m.year)>1)||(m.media_file_count||0)>1||(m.media_versions||0)>1;
  const translation=m=>checked(m)&&!m.file_unknown&&(m.file_languages||[]).includes('en')&&!(m.file_languages||[]).includes('es');
  const modes={
    'translation':translation,'missing':m=>checked(m)&&!m.sidecar_count,'no-spanish':m=>!spanish(m),
    'spanish':spanish,'spanish-ready':ready,'spanish-uncovered':m=>!ready(m),'audio-spanish':audio,
    'recent-missing':m=>!spanish(m)&&recent(m),'popular-missing':m=>!spanish(m)&&(joined(m)?.plays90||0)>0,
    names,duplicates:duplicate,never:m=>joined(m)?.plays===0,timing:m=>m.timing_version===1&&m.timing_review===true,
    storage:m=>joined(m)?.plays===0&&Number(m.file_size)>=4*1024**3,
    hdr:m=>!!m.hdr,mounted:m=>!!m.filesystem_access,external:m=>!!m.sidecar_count,'all':()=>true,
  };
  return {modes, norm, joined, ready,audio,spanish,duplicate,names,checked,groups};
}
function createPlexTrendsUI(e,n,size,text){
  const $=id=>document.getElementById(id);
  let history=[],selected=null;
  function selectDay(day){
    const x=history.find(r=>r.day===day);if(!x)return;
    selected=day;
    text('trend-detail',x.day+' · '+n(x.total)+' películas · '+size(x.bytes)+' · '+n(x.spanish)+' con subtítulos ES · '+n(x.accessible_spanish)+' con audio o subtítulos ES');
    $('trend-bars').querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b.dataset.trendDay===day));
  }
  function render(){
    const range=Number($('trend-range').value)||30,metric=$('trend-metric').value;
    if(!history.length){$('trend-bars').innerHTML='<div class="empty-inline">El historial de biblioteca comenzará con el primer escaneo completo de la versión 2.3.</div>';text('trend-detail','Sin datos históricos de biblioteca.');return;}
    const cutoff=Date.parse(history[history.length-1].day+'T00:00:00Z')-(range-1)*86400000;
    const points=history.filter(x=>Date.parse(x.day+'T00:00:00Z')>=cutoff);
    const step=Math.max(1,Math.ceil(points.length/14)),sample=points.filter((x,i)=>(i+1)%step===0||i===points.length-1);
    const val=x=>metric==='coverage'?(x.total?x.spanish/x.total*100:0):metric==='bytes'?x.bytes:x.total;
    const label=x=>metric==='coverage'?val(x).toFixed(1)+'%':metric==='bytes'?size(val(x)):n(val(x));
    const max=Math.max(1,...sample.map(val),metric==='coverage'?100:0);
    const first=points[0],last=points[points.length-1],delta=val(last)-val(first);
    text('trend-summary',points.length>1?(metric==='coverage'?(delta>=0?'+':'')+delta.toFixed(1)+' puntos porcentuales':metric==='bytes'?(delta>=0?'+':'−')+size(Math.abs(delta)):(delta>=0?'+':'')+n(delta)+' películas')+' desde '+first.day:'Primer registro: '+last.day);
    $('trend-bars').innerHTML=sample.map(x=>`<button type="button" class="trend-col" data-trend-day="${e(x.day)}" aria-label="${e(x.day)}: ${e(label(x))}"><b>${e(label(x))}</b><span><i style="height:${Math.max(2,100*val(x)/max)}%"></i></span><small>${e(x.day.slice(5))}</small></button>`).join('');
    selectDay(sample.some(x=>x.day===selected)?selected:last.day);
  }
  $('trend-range').addEventListener('change',render);$('trend-metric').addEventListener('change',render);
  $('trend-bars').addEventListener('click',ev=>{const b=ev.target.closest('[data-trend-day]');if(b)selectDay(b.dataset.trendDay);});
  return {update:rows=>{history=Array.isArray(rows)?rows.slice().sort((a,b)=>a.day.localeCompare(b.day)):[];render();}};
}
