// The tour uses a small, per-gallery preview pack; ordinary/editor URLs are unchanged.
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function openFast(){
  const q=new URLSearchParams(location.search); if(q.get('autofly')!=='1')return null;
  const raw=q.get('tourPreview');if(!raw)return null;
  let url;try{url=new URL(raw,location.href);if(url.origin!==location.origin||!/\/shared\/hummingbird\/fast-previews\/[a-z0-9-]+\.json$/.test(url.pathname))return null;}catch{return null;}
  try{const r=await fetch(url,{cache:'force-cache'});if(!r.ok)return null;const data=await r.json();if(data.version!==1||!data.items)return null;
    const get=src=>{try{return data.items[decodeURIComponent(new URL(src,location.href).pathname.split('/').pop())]||null}catch{return null}};
    return {get,stream,upgradeOnly};
  }catch(error){console.warn('Preview pack unavailable; using original loader',error);return null;}
}
function lifetime(){let stopped=false;addEventListener('pagehide',()=>{stopped=true},{once:true});return ()=>stopped;}
async function runWorkers(count,fn){await Promise.all(Array.from({length:count},fn));}
// Preview the nearest six; stream the remaining previews separately from high-resolution work.
export async function stream({items,distance,preview,upgrade,progress=()=>{}}){
  const stopped=lifetime(), pending=items.slice(), completed=[], initial=new Set();
  let prepared=0,full=0;
  const report=()=>{window.GalleryArtProgress={loaded:prepared,total:items.length,full};progress(prepared,items.length,full);};
  const closest=arr=>arr.sort((a,b)=>distance(a)-distance(b)).shift();
  async function one(a){
    if(!a||stopped())return;
    try{const needsFull=await preview(a);a.tourPending=false;prepared++;if(needsFull)completed.push(a);else full++;}
    catch(error){console.warn('Preview failure',error);a.tourPending=false;prepared++;}
    report();
  }
  for(let i=0;i<Math.min(6,items.length);i++){const a=closest(pending);initial.add(a);}
  const first=[...initial];await runWorkers(3,async()=>{while(first.length&&!stopped())await one(first.shift())});
  setTimeout(()=>{
    const previews=async()=>{while(pending.length&&!stopped()){await one(closest(pending));await sleep(10);}};
    runWorkers(2,previews).catch(console.warn);
    const originals=async()=>{while(!stopped()){
      const candidates=completed.filter(a=>initial.has(a)||distance(a)<144);
      if(!candidates.length){if(!pending.length&&prepared===items.length&&!completed.length)return;await sleep(250);continue;}
      const a=closest(candidates);completed.splice(completed.indexOf(a),1);
      try{if(await upgrade(a)!==false)full++;report();}catch(error){console.warn('Full image unavailable; retaining preview',error);}
      await sleep(50);
    }};
    runWorkers(2,originals).catch(console.warn);
  },150);
}
export function upgradeOnly(items,distance,upgrade){
  const stopped=lifetime(),pending=items.slice(),first=new Set(pending.slice().sort((a,b)=>distance(a)-distance(b)).slice(0,6));
  const worker=async()=>{while(pending.length&&!stopped()){
    const a=pending.filter(x=>first.has(x)||distance(x)<144).sort((a,b)=>distance(a)-distance(b))[0];
    if(!a){await sleep(250);continue;}pending.splice(pending.indexOf(a),1);
    try{await upgrade(a)}catch(error){console.warn('Full image unavailable; retaining preview',error)}
    await sleep(50);
  }};
  setTimeout(()=>runWorkers(2,worker).catch(console.warn),150);
}
