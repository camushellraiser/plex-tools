/* Check for new deployments on launch and iOS foreground resume. No service worker
   or offline cache is needed; existing home-screen installations keep their URL. */
(() => {
  'use strict';
  const current=document.querySelector('meta[name="plex-analytics-version"]')?.content;
  const script=document.currentScript;
  if(!current||!script)return;
  const manifestURL=new URL('version.json',script.src);
  const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
  const newer=(a,b)=>{
    if(!valid(a)||!valid(b))return false;
    const aa=a.split('.').map(Number),bb=b.split('.').map(Number);
    for(let i=0;i<3;i++)if(aa[i]!==bb[i])return aa[i]>bb[i];
    return false;
  };
  let inFlight=false,last=0;
  async function check(){
    if(inFlight||document.hidden||Date.now()-last<2000)return;
    inFlight=true;last=Date.now();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
    try{
      const url=new URL(manifestURL);url.searchParams.set('_',Date.now());
      const r=await fetch(url,{cache:'no-store',credentials:'same-origin',signal:controller.signal});
      if(!r.ok)return;
      const {version}=await r.json();
      if(!newer(version,current))return;
      // A CDN may serve the marker before the matching HTML. Avoid reload loops.
      const key='plex.analytics.version.retry.'+version;
      const target=new URL(location.href),now=Date.now();
      let lastAttempt=Number(target.searchParams.get('_update')||0);
      try{lastAttempt=Math.max(lastAttempt,Number(sessionStorage.getItem(key)||0));}catch{}
      if(now-lastAttempt<120000)return;
      try{sessionStorage.setItem(key,String(now));}catch{}
      target.searchParams.set('v',version);
      target.searchParams.set('_update',String(now));
      location.replace(target.href);
    }catch{}finally{clearTimeout(timer);inFlight=false;}
  }
  document.addEventListener('visibilitychange',check);
  window.addEventListener('pageshow',check);
  window.addEventListener('focus',check);
  window.addEventListener('online',check);
  setInterval(check,180000);
  check();
})();
