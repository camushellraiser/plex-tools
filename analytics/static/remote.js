/* Read-only remote adapter. All data is protected by Supabase Auth + server-side RLS. */
(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  let supa,user=null,cache={},inflight={},authReady;
  const config=window.IP_PULSE_CONFIG;
  const fail=msg=>{const node=$('remote-message');if(node)node.textContent=msg;};
  const locked=()=>{document.querySelector('.app-shell').classList.add('remote-shell-locked');$('remote-login').classList.remove('hidden');cache={};};
  async function init(){
    locked();
    if(!config?.supabaseUrl?.startsWith('https://')||!config.publishableKey||!window.supabase){fail('No se cargó la configuración de IP Monitor.');$('remote-submit').disabled=true;return;}
    supa=window.supabase.createClient(config.supabaseUrl,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
    try{
      const {data,error}=await supa.auth.getSession();
      if(error)throw error;
      user=data.session?.user||null;
      if(user){$('remote-login').classList.add('hidden');document.querySelector('.app-shell').classList.remove('remote-shell-locked');}
    }catch{fail('No se pudo verificar la sesión.');}
    supa.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(!session&&user)){user=null;locked();window.location.reload();}
    });
  }
  async function row(kind,ttl=15000){
    await authReady;
    if(!user)throw Error('Inicia sesión');
    if(cache[kind]&&Date.now()-cache[kind].time<ttl)return cache[kind].payload;
    if(inflight[kind])return inflight[kind];
    const owner=user.id;
    inflight[kind]=(async()=>{
      // Cheap revision check for unchanged, potentially large catalog/history snapshots.
      const {data:meta,error:err}=await supa.from('plex_analytics_snapshots').select('updated_at').eq('owner_id',owner).eq('kind',kind).maybeSingle();
      if(err)throw Error('Configuración de sincronización pendiente o sin acceso');
      if(!user||user.id!==owner)throw Error('Sesión cerrada');
      if(!meta){return null;}
      if(cache[kind]?.updated_at===meta.updated_at){cache[kind].time=Date.now();return cache[kind].payload;}
      const {data,error}=await supa.from('plex_analytics_snapshots').select('updated_at,payload').eq('owner_id',owner).eq('kind',kind).maybeSingle();
      if(error||!data)throw Error('No se pudo consultar la copia remota');
      if(!user||user.id!==owner)throw Error('Sesión cerrada');
      cache[kind]={updated_at:data.updated_at,time:Date.now(),payload:data.payload};
      return data.payload;
    })();
    try{return await inflight[kind];}finally{delete inflight[kind];}
  }
  function filtered(items,params){
    let result=items.slice();const sub=params.get('subtitles')||'all',q=(params.get('q')||'').trim().toLocaleLowerCase();
    if(q)result=result.filter(m=>[m.title,m.year,...(m.genres||[])].some(s=>String(s||'').toLocaleLowerCase().includes(q)));
    const checks={
      with:m=>m.has_subtitles,without:m=>!m.has_subtitles,spanish:m=>m.has_spanish,english:m=>m.has_english,
      'no-spanish':m=>!m.has_spanish,'no-english':m=>!m.has_english,latam:m=>m.has_latam,spain:m=>m.has_spain,
      both:m=>m.has_spanish&&m.has_english,'missing-either':m=>!(m.has_spanish&&m.has_english),
      'only-english':m=>(m.subtitle_languages||[]).join(',')==='en'&&!m.subtitle_unknown,
      'only-spanish':m=>(m.subtitle_languages||[]).join(',')==='es'&&!m.subtitle_unknown,
      unknown:m=>m.subtitle_unknown,conflict:m=>m.subtitle_conflict,other:m=>m.subtitle_languages?.length&&!m.has_spanish&&!m.has_english,
      'file-with':m=>m.subtitle_audit_version===3&&m.filesystem_access&&m.sidecar_count,'file-without':m=>m.subtitle_audit_version===3&&m.filesystem_access&&!m.sidecar_count,
      'file-spanish':m=>m.subtitle_audit_version===3&&m.filesystem_access&&m.file_languages?.includes('es'),'file-english':m=>m.subtitle_audit_version===3&&m.filesystem_access&&m.file_languages?.includes('en'),
      'file-both':m=>m.subtitle_audit_version===3&&m.filesystem_access&&m.file_languages?.includes('es')&&m.file_languages?.includes('en'),
      'file-only-english':m=>m.subtitle_audit_version===3&&m.filesystem_access&&(m.file_languages||[]).join(',')==='en'&&!m.file_unknown,
      'file-only-spanish':m=>m.subtitle_audit_version===3&&m.filesystem_access&&(m.file_languages||[]).join(',')==='es'&&!m.file_unknown,
      'file-unknown':m=>m.subtitle_audit_version===3&&m.filesystem_access&&m.file_unknown,'file-unavailable':m=>!m.filesystem_access||m.subtitle_audit_version!==3
    };
    if(checks[sub])result=result.filter(checks[sub]);
    const quality=params.get('quality')||'all',genre=params.get('genre')||'all';
    if(quality!=='all')result=result.filter(m=>m.resolution===quality);
    if(genre!=='all')result=result.filter(m=>(m.genres||[]).includes(genre));
    const sort=params.get('sort')||'recent';
    result.sort(sort==='title'?(a,b)=>(a.title||'').localeCompare(b.title||''):sort==='year'?(a,b)=>(b.year||0)-(a.year||0):sort==='size'?(a,b)=>(b.file_size||0)-(a.file_size||0):sort==='rating'?(a,b)=>(b.rating||0)-(a.rating||0):(a,b)=>String(b.added_at||'').localeCompare(String(a.added_at||'')));
    const page=Math.max(1,Number(params.get('page'))||1),limit=Math.max(1,Math.min(60,Number(params.get('limit'))||24));
    return {total:result.length,page,pages:Math.max(1,Math.ceil(result.length/limit)),items:result.slice((page-1)*limit,page*limit)};
  }
  async function getJSON(path){
    const url=new URL(path,'https://local.invalid');
    if(url.pathname==='/api/status'){
      const status=await row('status',15000);
      if(!status)throw Error('Esperando la primera sincronización del NAS');
      const stale=!status.heartbeat||Date.now()-Date.parse(status.heartbeat)>100000;
      return {...status,connected:!!status.connected&&!stale,cloud_stale:stale,error:stale?'NAS sin señal reciente; se conserva la última copia':status.error||''};
    }
    if(url.pathname==='/api/activity'){
      const [a,h]=await Promise.all([row('activity',15000),row('history',60000)]);
      return {...a,...h};
    }
    if(url.pathname==='/api/refresh'){
      cache={};return {message:'Consultando la última copia sincronizada. El NAS actualiza automáticamente.'};
    }
    const c=await row('catalog',30000);
    if(!c)throw Error('Esperando la primera sincronización del catálogo');
    if(url.pathname==='/api/dashboard')return c.stats;
    if(url.pathname==='/api/movies')return filtered(c.movies||[],url.searchParams);
    if(url.pathname.startsWith('/api/movie/')){
      const m=(c.movies||[]).find(m=>String(m.id)===decodeURIComponent(url.pathname.split('/').pop()));
      if(!m)throw Error('Película no encontrada');
      return m;
    }
    throw Error('Función local no disponible externamente');
  }
  document.body.classList.add('remote-mode');
  $('remote-form').addEventListener('submit',async ev=>{
    ev.preventDefault();if(!supa)return;
    $('remote-submit').disabled=true;
    try{
      const {error}=await supa.auth.signInWithPassword({email:$('remote-email').value.trim(),password:$('remote-password').value});
      if(error)throw error;
      $('remote-password').value='';location.reload();
    }catch{fail('No se pudo iniciar sesión. Usa la misma cuenta de IP Monitor.');}
    finally{$('remote-submit').disabled=false;}
  });
  $('remote-signout').addEventListener('click',async()=>{if(supa)await supa.auth.signOut();locked();});
  authReady=init();
  window.PLEX_ANALYTICS_REMOTE={getJSON};
})();
