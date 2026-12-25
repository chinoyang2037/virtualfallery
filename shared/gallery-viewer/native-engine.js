/* Independent full-frame WebP playback for the HexWall pool; no video chroma key. */
(function(g){'use strict';if(g.HexElectronicAnimation)return;
const code=(u,o)=>String.fromCharCode(...u.subarray(o,o+4)),u24=(u,o)=>u[o]+u[o+1]*256+u[o+2]*65536;
function parse(buffer){
 const u=new Uint8Array(buffer),v=new DataView(u.buffer,u.byteOffset,u.byteLength);if(u.length<30||code(u,0)!=='RIFF'||code(u,8)!=='WEBP')throw Error('不是有效 WebP 動畫');
 const end=v.getUint32(4,true)+8;if(end>u.length)throw Error('動畫資料不完整');let width=0,height=0,total=0;const frames=[];
 for(let o=12;o+8<=end;){const size=v.getUint32(o+4,true),at=o+8,next=at+size+(size&1);if(next>end)throw Error('動畫區塊不完整');const tag=code(u,o);
  if(tag==='VP8X'){if(size<10)throw Error('缺少動畫尺寸');width=u24(u,at+4)+1;height=u24(u,at+7)+1;}
  if(tag==='ANMF'){
   if(size<24)throw Error('動畫影格不完整');const x=u24(u,at)*2,y=u24(u,at+3)*2,w=u24(u,at+6)+1,h=u24(u,at+9)+1,ms=Math.max(1,u24(u,at+12));
   if(x||y||w!==width||h!==height||!(u[at+15]&2))throw Error('此動畫需使用完整獨立影格');
   const payload=u.subarray(at+16,at+size);let alpha=false,bitstream=false;for(let z=0;z+8<=payload.length;){const n=new DataView(payload.buffer,payload.byteOffset+z+4,4).getUint32(0,true);if(z+8+n+(n&1)>payload.length)throw Error('影格資料不完整');const t=code(payload,z);alpha=alpha||t==='ALPH';bitstream=bitstream||t==='VP8 '||t==='VP8L';z+=8+n+(n&1);}if(!bitstream)throw Error('缺少影格影像');
   frames.push({payload,alpha,start:total,duration:ms});total+=ms;
  }o=next;
 }
 if(!frames.length||!width||!height)throw Error('缺少動畫影格');return {width,height,frames,duration:total};
}
function still(anim,index){const f=anim.frames[index],extra=f.alpha?18:0,u=new Uint8Array(12+extra+f.payload.length),v=new DataView(u.buffer);const put=(o,s)=>{for(let i=0;i<s.length;i++)u[o+i]=s.charCodeAt(i)};put(0,'RIFF');v.setUint32(4,u.length-8,true);put(8,'WEBP');if(extra){put(12,'VP8X');v.setUint32(16,10,true);u[20]=16;for(let i=0;i<3;i++){u[24+i]=((anim.width-1)>>(8*i))&255;u[27+i]=((anim.height-1)>>(8*i))&255;}}u.set(f.payload,12+extra);return new Blob([u],{type:'image/webp'});}
function frameAt(anim,time){const t=((time%anim.duration)+anim.duration)%anim.duration;let lo=0,hi=anim.frames.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(anim.frames[m].start<=t)lo=m;else hi=m-1;}return lo;}
function angleAtFrame(work,index){if((work.electronicRotation??'center')!=='center')return 0;const turns=Math.max(0,Math.min(6,Number(work.electronicTurns??3))),count=Math.max(1,work.frameCount||240);return -Math.PI*2*turns*(Math.max(0,index)%count)/count;}
const outlineCanvases=new WeakMap();
function outlinedImage(ctx,image,x,y,w,h,enabled){if(enabled){let c=outlineCanvases.get(ctx);if(!c){c=document.createElement('canvas');outlineCanvases.set(ctx,c);}const iw=image.width||320,ih=image.height||283;if(c.width!==iw)c.width=iw;if(c.height!==ih)c.height=ih;const g=c.getContext('2d');g.clearRect(0,0,iw,ih);g.globalCompositeOperation='source-over';g.drawImage(image,0,0,iw,ih);g.globalCompositeOperation='source-in';g.fillStyle='#ff9d33';g.fillRect(0,0,iw,ih);g.globalCompositeOperation='source-over';for(const [dx,dy]of [[-1.4,0],[1.4,0],[0,-1.4],[0,1.4],[-1,-1],[-1,1],[1,-1],[1,1]])ctx.drawImage(c,x+dx,y+dy,w,h);}ctx.drawImage(image,x,y,w,h);}
function paint(ctx,image,mode,options={}){const w=ctx.canvas.width,h=ctx.canvas.height;ctx.clearRect(0,0,w,h);ctx.save();if(mode==='round'){const r=Math.min(w,h)/2-1;ctx.beginPath();ctx.arc(w/2,h/2,r,0,Math.PI*2);ctx.fillStyle='#000';ctx.fill();if(options.outline){ctx.strokeStyle='#ff9d33';ctx.lineWidth=1.5;ctx.stroke();}ctx.clip();const s=(2*r-4)/Math.hypot(w,h),dw=w*s,dh=h*s;outlinedImage(ctx,image,(w-dw)/2,(h-dh)/2,dw,dh,options.outline);}else{if(mode==='framed'){ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);}outlinedImage(ctx,image,0,0,w,h,options.outline);}ctx.restore();}
async function bitmap(blob){if(g.createImageBitmap)try{return await g.createImageBitmap(blob)}catch{}return new Promise((ok,no)=>{const img=new Image(),url=URL.createObjectURL(blob);img.onload=()=>{URL.revokeObjectURL(url);ok(img)};img.onerror=()=>{URL.revokeObjectURL(url);no(Error('動畫影格無法解碼'))};img.src=url;});}
class Player{
 constructor(url,onFrame,onError){this.onFrame=onFrame;this.onError=onError;this.cache=new Map();this.pending=new Map();this.controller=new AbortController();this.dead=false;this.last=-1;this.wanted=0;this.ready=this.load(url);}
 async load(url){try{const r=await fetch(url,{signal:this.controller.signal});if(!r.ok)throw Error('動畫讀取失敗 '+r.status);const data=await r.arrayBuffer();if(this.dead)return;this.anim=parse(data);this.epoch=performance.now();await this.decode(0);if(!this.dead){this.prefetch(0);this.tick(this.epoch);}}catch(e){if(!this.dead){this.failed=true;this.onError?.(e);}}}
 decode(i){if(this.dead)return Promise.resolve(null);if(this.cache.has(i))return Promise.resolve(this.cache.get(i));if(this.pending.has(i))return this.pending.get(i);const p=bitmap(still(this.anim,i)).then(img=>{if(this.dead){img.close?.();return null;}this.cache.set(i,img);return img;}).catch(e=>{if(!this.dead){this.failed=true;this.onError?.(e);}return null;}).finally(()=>this.pending.delete(i));this.pending.set(i,p);return p;}
 prefetch(i){if(!this.anim||this.dead||this.failed)return;const keep=new Set();for(let k=0;k<6;k++)keep.add((i+k)%this.anim.frames.length);for(const [key,img]of this.cache)if(!keep.has(key)){img.close?.();this.cache.delete(key);}for(const k of keep)if(this.pending.size<4)this.decode(k);}
 tick(now){if(!this.anim||this.dead||this.failed)return;const i=frameAt(this.anim,now-this.epoch);this.wanted=i;const image=this.cache.get(i);if(image&&this.last!==i){this.onFrame(image);this.last=i;}this.prefetch(i);}
 invalidate(){this.last=-1;}
 destroy(){this.dead=true;this.controller.abort();for(const img of this.cache.values())img.close?.();this.cache.clear();this.anim=null;this.onFrame=null;}
}
g.HexElectronicAnimation={parse,still,frameAt,paint,angleAtFrame,Player};
})(typeof window==='undefined'?globalThis:window);

/* Source segments: "cio" "hn"; build 20261010-v1 */
/* =====================================================================
   十字形工業展廳引擎（cross-v1）
   - 依 STL_PLAN 十字輪廓建牆、30 個掛畫位置（與 geometry-cross.js 同步）
   - 天窗／佈展物件／畫作與環境投射燈／導覽／蜂鳥飛行／小狗模式／分享匯出
   - v1.1：移除舊圓頂展廳（La Rotonde）遺留死碼並修正細節，行為不變
   ===================================================================== */
(function () {
  "use strict";
  function clearInitialFurniture(project){
    if(!project||project.furnitureRevision==='no-tables-20261014')return false;
    project.layout.objects=project.layout.objects.filter(o=>!['table','bench','chair'].includes(o.type));project.furnitureRevision='no-tables-20261014';return true;
  }
  if(clearInitialFurniture(window.GENERATOR_PROJECT)&&window.GALLERY_LAYOUT?.objects)window.GALLERY_LAYOUT.objects=window.GALLERY_LAYOUT.objects.filter(o=>!['table','bench','chair'].includes(o.type));
  const CFG=window.VGTemplate.config, TEMPLATE=window.VGTemplate;
  const $ = (id) => document.getElementById(id);
  const V3 = THREE.Vector3;
  const TAU = Math.PI * 2;
  const TOUCH = navigator.maxTouchPoints > 0 || matchMedia("(any-pointer: coarse)").matches;

  /* ---------------- 尺寸 ---------------- */
  const R_WALL = 14;          // 牆內緣（30 邊形內切圓半徑）
  const F2 = 5.0;             // 二樓地板
  const EYE = 1.64, SPEED = 4.2, RUN = 7.2;
  const PUP_EYE = 0.42;         // 小狗視高
  let eyeH = EYE;
  const HANG = 2.15;          // 畫作中心離地

  /* ---------------- 作品資料 ---------------- */
  const EMBED = window.GALLERY_EMBED || {};
  const SHARE = window.GALLERY_SHARE || null;            /* 分享檔：唯讀，不讀寫本機記憶（localStorage／IndexedDB） */
  const SHARE_META = window.GALLERY_META || null;
  const coverSnapshot=window.GALLERY_COVER;
  if(typeof coverSnapshot==='string'&&/^(?:data:image\/(?:jpeg|png|webp);base64,|https?:)/.test(coverSnapshot)){
    $('cover').classList.add('has-snapshot');$('cover').style.backgroundImage=`linear-gradient(rgba(6,9,12,.16),rgba(6,9,12,.5)),url("${coverSnapshot}")`;
  }
  if (SHARE) {
    document.body.classList.add("share");
    document.querySelectorAll('input[type="file"]').forEach(input => { input.disabled = true; });
    ["v-title", "v-artist", "v-year", "v-desc"].forEach((k) => { $(k).readOnly = true; });
    const h2 = document.querySelector(".card h2"); if (h2) h2.textContent += SHARE.mode === "fly" ? "・蜂鳥飛行" : "・欣賞版";
  }
  const META_KEY = "stl-gallery-meta-v1";
  const WORKS = [];
  for (let i = 1; i <= TEMPLATE.artworks.length; i++) {
    const id = TEMPLATE.artworks[i-1].id || String(i).padStart(2, "0");
    WORKS.push({...TEMPLATE.artworks[i-1],id});
  }
  function lsGet(k) { return TEMPLATE.store.get(k); }
  function lsSet(k,v) { if(!SHARE) TEMPLATE.store.set(k,v); }
  (function loadMeta() {
    try {
      const m = SHARE ? (SHARE_META || {}) : Object.assign({}, window.GALLERY_META || {}, JSON.parse(lsGet(META_KEY) || "{}"));
      WORKS.forEach((w) => { if (m[w.id]) Object.assign(w, m[w.id]); });
    } catch (e) {}
  })();
  function saveMeta() {
    if (SHARE) return;
    const m = {};
    WORKS.forEach((w) => { m[w.id] = { title: w.title, artist: w.artist, year: w.year, desc: w.desc, frame: w.frame, fileName: w.fileName || "" }; });
    lsSet(META_KEY, JSON.stringify(m));
  }

  /* ---------------- IndexedDB：自訂圖片 ---------------- */
  let dbp = null;
  function db() {
    if(SHARE)return Promise.resolve(null);
    if (dbp) return dbp;
    dbp = new Promise((res) => {
      try {
        const r = indexedDB.open(TEMPLATE.store.databaseName, 1);
        r.onupgradeneeded = () => r.result.createObjectStore("img");
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  async function idb(mode, fn) {
    const d = await db(); if (!d) return null;
    return new Promise((res) => {
      try {
        const tx = d.transaction("img", mode), st = tx.objectStore("img"), rq = fn(st);
        rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  const idbGet = (k) => idb("readonly", (s) => s.get(k));
  const idbPut = (k, v) => idb("readwrite", (s) => s.put(v, k));
  const idbDel = (k) => idb("readwrite", (s) => s.delete(k));

  // Large galleries keep decoded images and GPU allocations bounded on touch devices.
  const MOBILE_GALLERY=TOUCH&&WORKS.length>100;
  const MOBILE_IMAGES={"c3b39214456525bbe5bdebf0efd8bb7b2ec3c083ae2afabd7169e4bf3a98073e.webp":"4c086b73716efa5093c4487b1d172efb5954a20f6891580f44923002341127a4.webp","368174f4e288a286d1f386478e3b258ae9e68a147dc1e090a4a5e16a5bfa025c.webp":"b74ccd1846d4f648ff64626f127e903a0e49a16a51290f0791f963e2417e43b9.webp","c02080683ebf0f598164f46866c6c7770926f7b6fa5687dce3b4625b9628e02c.webp":"effe45a1d6c2ae043541df773444dcd08c2c136c1499fc6bda02dc8ab8aa0739.webp","b3c48239fe1dd95c1926aa34eaa7b4c5eaf5d296ab3202809f357c784738014c.webp":"59a16096832dcda177b26588649c4e751b1c356bb1e36b531f2d43ceba832925.webp","acfc34e3aead185ada849f0c599ac385ce94a822080dbe6c5bb6b1d87d13e99c.webp":"2c63a5d82049e8814c0fc9dfd4abb4fb971bca3d5f560366770396549acf7efe.webp","885b660c83cee6ad6496d641af036503f61621ee986de591831dc4a10371ff3c.webp":"15b129cf469d037c98a8e3a29e6f8dc4df7987f46c2f2389af284e88d13dfe0c.webp","227362c8e244f1c43de742af047a41f83d5f3e1ade340a9584e09bb6db31edfa.webp":"d0c9a2305982a7890883e9ed89fe41227bc73f6e6384e08715244cab2709ad77.webp","4156c0eaf86a6171fa8d7188d6304fa2972862a284e0691c8a96910eb970074d.webp":"7918c55c644e387a8fe009c2a62f6ffb74f0ccfa2eca1dd8309e3a49bac8d21c.webp","a58be1d37ca9e6106c3abce3f65069e793d6c9b15724ef16fa394b8273404c94.webp":"8cca8b95cbaed67204a65d405da37beb1ad616a7f36fec398068fe4118838b8c.webp","31be46ebc7089c110e09e0e0fabc6ac1bbe2f47876b1ced97313e04f567e14df.webp":"29f83c7b172e61ab7e95c2d8f263fb74fafc3a7c00df1cc922e58399bbea9029.webp","c31ec797ff83c1c0c62b5bd1282440914ab3af48928730c3432cdcaa4eb5bdb7.webp":"cb7fee0955f5dbbc0b2de082281f2d1b94ae50cb9bd5019f776b7ad4ba84428f.webp","62caf04454b63fd4eb2d6b0fdfe658e1d4088ac9b503756caf0f2f4fdb25b0d2.webp":"c8daef406706b43da512ca2ed4ab11a2a0947ac32f5b58806aa9805610876787.webp","9733262cde9262a1e1bd2739444206dd80e6f29cfe4d095bc9bec103c4d54843.webp":"c7f159ede6ec187c490222d00ac5c54c6572e1f595597db20cb9db89b5b57bae.webp","5c6f8c0df86b261915da1e80c9d75a08be5fdb3771bd319cdec8badb4337e963.webp":"2c337ef737029cb9613599afc5cd4e48807b81620828c3f25dcbc893d25031a0.webp","45d8626a61ea5da94ad97786c935714c7e7d593942a75ab56f8d718b512190c4.webp":"22bf489cd68da7a5d2c39f6c3a200a814361fe42102078b07d38a705afd03611.webp","bc0a9cb0b02acc426fdfae9c9e7eac2072663e8692004e7f558173a57cb9bb66.webp":"cf98df0785bce153eb9a08e9055d05e476a99155db4310a960e24ade087196b9.webp","42791fbc68a1c5ea22842709a5a2a4e9ff0ce9e73a114581304f959553fd1e18.webp":"5ac6c4fe5cce35d54eae67ba6c86bd879e30a6deda29fc1aae2ce0704538a9d6.webp","d71ecf6f9844e5f7b896ce9fa7bb7474661471be5375582a7c8ae31890719f17.webp":"299827c80a1dcd7ffbb81130290bf9141b90d44f7a0dacb7831c074111fab376.webp","987eee0b17f3d24bc1c7796ac3ce35f0719864f994339342939731b684992042.webp":"b581f3ed74ab77bc1ec964024260c6383482990e623560cdd481871f81fdaf81.webp","dcdfd23f45152a7131fa03c3e8a9afae5fd15c1c07304250682fb0aeb2e2fc0b.webp":"a946191375a49f7f4d648c3c6d083eaab95576828fcc761c13cd43e9faf164ee.webp","a4843d43f0036b44304dd54c42a0d077c6c171493314ec34656611ba3dbbb913.webp":"e41b031d6b711ce56bbf98060157f3fbd1f325a6101bff1290f7504e83df7f54.webp","0444363d66d9f856a4b4bb2f8772103e0e93871075954ff0116dd88fc77039d7.webp":"1159dad21a06963a34cd0bf0b980d98f7d00f5aa4cb99da44bfaec98c083c0e3.webp","00e22884e804aa266078b081a175356c1760e55531e42578a0602762faa51930.webp":"04ff0bf75fa40d4f91931cfdc5dd67c0206d6eeaac47bc616e7b70275602822f.webp","4fb2b96f4be86319a9d0866d31a6f6b1565bc01e71e979b2e385ee6b27afb5ec.webp":"27a045f89837bcf811c19b9a4aa2b87c8085edb82c9670b0df996c2365f1ff05.webp","622846422224897a3b575fff3637118b64281bdb39bab9276e9aeec53c591a09.webp":"47d0bebaa06b1c47e8d9ae0a58321b357442761414afdd0270937f9bce9896ca.webp","e106c2b46d209998d8c8bfdf7d447fac31e389f3ed6d791217cccedaf01e87ef.webp":"510d363cd19f9c6b5682d2318f64977ec3f7dd7048677e78b4e8439ca6b68664.webp","8486f7e31d5de383808a2b104a6dda5f81d18cdc454b4cda779771fedc78c6fc.webp":"83fe4bfff23185f6440629e62c2e6107043e2542906e6ba51091393791aa3987.webp","8ff2b70fb154fcb7e7fd08fe57158f032ca4f99afa1e907663bfe087f688cfcf.webp":"cb42389b78cada87182c44046fa484812b5a330af7c0dbdedc173f2c07137211.webp","9ee7274e2505c22ff2245d47b9704eaf783b0411423d8d8c4de1da179a88f3e8.webp":"58fe3f04cdb2709b60af70aa5550737e7e5c2480636f86aad9f092ef83b59149.webp","wc20261019_001.webp":"44211fb76e0411485d2c9bf876c6dcee72f7c9a6b7b7c7df00a2531a3ad0531f.webp","wc20261019_002.webp":"b01834f53b75a8aa26574445b3fcb10faf8ee8278d9ec429c51b6cdf33db2b18.webp","wc20261019_003.webp":"d49320f5790615cab3258d285489b81b2c76a31c3cfc8556ed9f7c9a8fbeed71.webp","wc20261019_004.webp":"f84bcbc20df5c98fce72a8fb3b60c9aaf918e40e1e411bcd71edd0fd29d97fd5.webp","wc20261019_005.webp":"5cbd6d9a6f941eec8844c559f0ff6e405fa587e0437a0e6d75a9a6e3465acd39.webp","wc20261019_006.webp":"6e3084cf732b0f1a22b5500f4f212524bdacd023b4e5924494d9ea58c35e4559.webp","wc20261019_007.webp":"2768d33f2dba2e28f6b1eba0b3c02956b95b57f2c0a521d7c3651b2ccd56ecde.webp","wc20261019_008.webp":"d2a51ef931e146732bbc9d285b4d4fe217134a74eaf9b83b0cdd13782db8c29a.webp","wc20261019_009.webp":"5727b35c3d0d07efb54a4a160cc45ff1e809581d2764c2fa65e5ef2a12b9ee6f.webp","wc20261019_010.webp":"37d71a475e9f540c77235d07f225fa778a110dc4e4e0216bcd59435f259c3ae2.webp","wc20261019_011.webp":"1004823588a83f92de115fb0f62e19cf0d002b13279283b150429cffd18fc5c9.webp","wc20261019_012.webp":"24198073ea38bbfa720e514a0fedaa0982f55bc5dba33c0bd071992745c5f14d.webp","wc20261019_013.webp":"06a513d123812d9345d8d35b2850262a3aecc92c5033b63fac43009261cf7c91.webp","wc20261019_014.webp":"49d2ea4d89aa9ee759413aea57d6bf1d19e1ff46fe4d05714d74e4409a1a457f.webp","wc20261019_015.webp":"d3cbf97fba40f40f1897e2e94cafef2204b26e903e0f0913bd3fd214aa7506b2.webp","wc20261019_016.webp":"65716f775d987ffa6f679c08149bf50ac720c134f58d6eab056e52617d6ee816.webp","wc20261019_017.webp":"5cb4f60d7d81b4517552f0e54ed9e80c5423b1a188efd38f04e114ee201c66f7.webp","wc20261019_018.webp":"510102e22648f314c958fd24851764c5f3512739812b7795f2ef8fce18845903.webp","wc20261019_019.webp":"ebf166a3a381427cfc53bb40021418197f8e29d7bb34520e54b7dba72a61e95f.webp","wc20261019_020.webp":"10b12cad7a80d9f126bdb550a099fadea96ba2ce7bb0c8e1cf972d57dbe2bb3f.webp","wc20261019_021.webp":"e404d7361e2c7784e0bc32e6f8f7e6ed580073aa77a693e0ffc5054fdd2aecd2.webp","wc20261019_022.webp":"231975a6bbeb6e65849ffdcc3361bd21f78c6285c1618674e080d383c558d50c.webp","wc20261019_023.webp":"26dd384fcc131bdcea73553387ef5a6c2c3305f2a3632510b052c18d66d6de56.webp","wc20261019_024.webp":"8ff231719a24da05f132199b60f6b1d5b3742b615ac069dd8f16eba4ed1b0792.webp","wc20261019_025.webp":"95ee5de9d2b1f07afbcbac2e5caabc3ae96b5ee464c6e16b7e4432faad2faf80.webp","wc20261019_026.webp":"21a41f61e9e5eddc536bf310177ee1028e1c2e752aa2473f77ef75a58be0e651.webp","wc20261019_027.webp":"371189c6e453ffb70b0679a86be8a89d9e004a7049ca0ca3628db4a665f513a1.webp","wc20261019_028.webp":"dc943359b9d70dd0e02bed67f92412e5b67a554ee720c3cc2975c6194aacbd8a.webp","wc20261019_029.webp":"e14e9c88075b74ad944949516a301c0219675261aad9a614c9a071508333b160.webp","wc20261019_030.webp":"8a0862e4544d79b191481aea2ac777e81acae7b1c12bdd1644752241969e69e5.webp","wc20261019_031.webp":"b53103374dc625770c19b927b856fe89870ca6b3b68d9bdf7e0d370471bb43db.webp","wc20261019_032.webp":"2e6f3f253bb3353cbba1b3319e5b265257d7f646b413b2da723246ff141efd88.webp","wc20261019_033.webp":"538b992358af3d55b68ab26e3f409453f554fe784f535b50fcfcf048378399ff.webp","wc20261019_034.webp":"b32df86b2416854ce7e44d0cfaa5f2e557c91e26b68647b01d561e6203dbc93b.webp","wc20261019_035.webp":"416a9fe51de86ba8c557cdfa22dfbad8d6cb1cc799f43ad6d36e528377e2b17b.webp","wc20261019_036.webp":"d6d35b790c2b57030d2509fdc457cf0039fd2dd73f29021134d2587bf7a17701.webp","wc20261019_037.webp":"0b9f428f78397f23bb00efd4bba0aaecf88daf697fb5fd2c3e0538c0165f9326.webp","wc20261019_038.webp":"5228b25d4495ca72fb909531ce186767039c0d2b11b71e1a9cb9222c6cd400d0.webp","wc20261019_039.webp":"d0576486f3903fb82a7f422ab7bbb79821a3e177bd9183ee5cc14e8ff47b04d2.webp","wc20261019_040.webp":"6e919f66690c9418d3b8eb3c756e513bd9289a852152c7881d9cb86fc7692daa.webp","wc20261019_041.webp":"9bbb6412a31c790eae363a43a4b4af2faf0a40276cfa8e3137b364626ee0198c.webp","wc20261019_042.webp":"f3eedd26b379025d7d84725d50a70c7872bc499944f7fb73894f3fd37708feae.webp"};
  /* ---------------- three 基本 ---------------- */
  const renderer = new THREE.WebGLRenderer({ antialias: !MOBILE_GALLERY, powerPreference: "high-performance", preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE_GALLERY?1:CFG.quality.standardDpr));
  renderer.setSize(innerWidth, innerHeight);
  const vgQualitySelect=document.createElement('select');vgQualitySelect.id='vg-quality';vgQualitySelect.setAttribute('aria-label','渲染畫質');
  vgQualitySelect.innerHTML='<option value="standard">標準畫質（較順暢）</option><option value="high">高畫質</option>';
  vgQualitySelect.style.cssText='width:100%;padding:8px;margin:6px 0;background:#252525;color:white;border:1px solid #888;border-radius:4px;';
  vgQualitySelect.onchange=()=>{renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,MOBILE_GALLERY?1:(vgQualitySelect.value==='high'?(TOUCH?CFG.quality.touchHighDpr:CFG.quality.highDpr):CFG.quality.standardDpr)));renderer.setSize(innerWidth,innerHeight);};
  vgQualitySelect.addEventListener('keydown',e=>e.stopPropagation());document.getElementById('p-body').prepend(vgQualitySelect);

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !MOBILE_GALLERY;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 400);
  camera.rotation.order = "YXZ";
  const ANISO = Math.min(TOUCH ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

  /* ---------------- 程式貼圖 ---------------- */
  function cv(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  function texOf(c, rx, ry, srgb = true) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = ANISO;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function woodTex() {           // 淺橡木飾板：1 張 = 4 m × 4 m，飾板 1 m × 2 m
    const c = cv(1024, 1024), g = c.getContext("2d");
    g.fillStyle = "#c28a52"; g.fillRect(0, 0, 1024, 1024);
    for (let p = 0; p < 4; p++) for (let q = 0; q < 2; q++) {
      const tone = rnd() * 22 - 11;
      g.fillStyle = `rgb(${196 + tone},${142 + tone * 0.8},${86 + tone * 0.5})`;
      g.fillRect(p * 256, q * 512, 256, 512);
    }
    for (let i = 0; i < 520; i++) {
      const x = rnd() * 1024, a = 0.03 + rnd() * 0.09, w = 0.5 + rnd() * 2.2, ph = rnd() * 9;
      g.strokeStyle = rnd() < 0.5 ? `rgba(110,62,24,${a})` : `rgba(235,190,130,${a})`;
      g.lineWidth = w; g.beginPath();
      for (let y = 0; y <= 1024; y += 16) g.lineTo(x + Math.sin(y * 0.006 + ph) * 5 + Math.sin(y * 0.03 + ph) * 1.2, y);
      g.stroke();
    }
    g.fillStyle = "rgba(70,38,14,0.55)";
    for (let x = 0; x < 1024; x += 256) g.fillRect(x, 0, 3, 1024);
    for (let y = 0; y < 1024; y += 512) g.fillRect(0, y, 1024, 3);
    g.fillStyle = "rgba(255,225,180,0.18)";
    for (let x = 3; x < 1024; x += 256) g.fillRect(x, 0, 2, 1024);
    return texOf(c, 1 / 4, 1 / 4);
  }
  function cityTex() {           // 窗外：紅磚街屋、樹、天空；橫向可無縫循環
    const W = 4096, H = 1024, c = cv(W, H), g = c.getContext("2d");
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#8fbde6"); sky.addColorStop(0.55, "#cfe2ef"); sky.addColorStop(1, "#e8eef0");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const ground = H - 70;       // 1 px ≈ 3 cm
    const pal = ["#8e4a36", "#a4563e", "#7d3f2e", "#b87a5a", "#c9a27e", "#9b5b43", "#6f3b2b", "#d8c3a4"];
    let x = 0;
    while (x < W) {
      let bw = 150 + rnd() * 260; if (x + bw > W - 120) bw = W - x;
      const bh = 230 + rnd() * 300, top = ground - bh, col = pal[(rnd() * pal.length) | 0];
      g.fillStyle = col; g.fillRect(x, top, bw, bh);
      g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(x, top, 4, bh);
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x, top, bw, 10);
      g.fillStyle = "rgba(60,40,30,0.5)"; g.fillRect(x - 2, top - 8, bw + 4, 10);
      const cols = Math.max(2, Math.floor(bw / 46)), gap = bw / cols;
      for (let yy = top + 34; yy < ground - 60; yy += 58) for (let k = 0; k < cols; k++) {
        const wx = x + k * gap + gap * 0.28, ww = gap * 0.44;
        g.fillStyle = "#efe9df"; g.fillRect(wx - 3, yy - 3, ww + 6, 38);
        g.fillStyle = rnd() < 0.25 ? "#5d6f7c" : "#2f3b44"; g.fillRect(wx, yy, ww, 32);
        g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(wx, yy, ww, 3);
      }
      x += bw;
    }
    for (let i = 0; i < 70; i++) {  // 行道樹
      const tx = rnd() * W, ty = ground - 40 - rnd() * 60, r = 40 + rnd() * 50;
      g.fillStyle = `rgb(${50 + rnd() * 30},${90 + rnd() * 40},${45 + rnd() * 20})`;
      g.beginPath(); g.arc(tx, ty - r * 0.6, r, 0, TAU); g.fill();
      g.beginPath(); g.arc(tx + r * 0.6, ty - r * 0.2, r * 0.7, 0, TAU); g.fill();
    }
    g.fillStyle = "#6c6a66"; g.fillRect(0, ground, W, H - ground);
    return texOf(c, 2, 1);
  }

  /* ---------------- 材質 ---------------- */
  const M = {
    plaster: new THREE.MeshStandardMaterial({ color: 0xf2ede4, roughness: 0.88, emissive: 0xf2ede4, emissiveIntensity: 0.12 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff4dd }),
    street: new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1 }),
    plaque: null
  };
  M.plaster.shadowSide = THREE.DoubleSide;

  const OUT = {};
  /* ---------------- 靜態幾何合併 ---------------- */
  const BATCH = new Map();
  const occluders = [];
  function addStatic(geo, mat, matrix, opt = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.uv) {
      const p = g.attributes.position, uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 4; uv[i * 2 + 1] = p.getZ(i) / 4; }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }
    const cast = opt.cast !== false, recv = opt.recv !== false, occ = !!opt.occ;
    const key = mat.uuid + "|" + cast + recv + occ;
    let b = BATCH.get(key);
    if (!b) { b = { mat, cast, recv, occ, geos: [] }; BATCH.set(key, b); }
    b.geos.push(g);
    if (geo !== g && opt.dispose !== false) geo.dispose();
  }
  function flushStatic() {
    BATCH.forEach((b) => {
      let n = 0; b.geos.forEach((g) => { n += g.attributes.position.count; });
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
      let o = 0;
      b.geos.forEach((g) => {
        const c = g.attributes.position.count;
        P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2);
        o += c; g.dispose();
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, b.mat);
      m.castShadow = b.cast; m.receiveShadow = b.recv; m.matrixAutoUpdate = false;
      scene.add(m);
      if (b.occ) occluders.push(m);
    });
    BATCH.clear();
  }
  const mtx = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0) => {
    const m = new THREE.Matrix4();
    m.compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, "YXZ")), new V3(sx, sy, sz));
    return m;
  };

  /* ---------------- 掃掠：沿路徑拉出斷面（欄板、樓梯、沙發共用） ---------------- */
  const UP = new V3(0, 1, 0);
  /* ================= 建築 ================= */
  const colliders = [];      // { x, z, r, lv }  lv：0＝一樓、1＝二樓

  /* 工業風展廳：獨立的實體碰撞體。
     視覺 Mesh 與物理限制分開，避免「看得到牆／桌椅，但相機直接穿過去」。 */

  // wall.step: wall centerline dimensions, CAD XY mapped to gallery XZ at 0.1; industrial ceiling retained at 6 m.
  const STL_PLAN = TEMPLATE.plan;
  const STL_START = {x:0,z:-10.5450893};
  const ENTRANCE_EDGE=0, ENTRANCE_Z=-13.2450893;
  const WINDOW_EDGES=[2,3,4,6,8,9,10];
  const STL_ROOF = {cx:0,cz:0,half:3.2,zMin:-4,zMax:4,eave:6.18,ridge:7.02};
  const IND_ROOM = {minX:-17.8865754,maxX:17.8865754,minZ:-13.2450893,maxZ:13.2450893,minY:.28,maxY:5.72};
  const BALCONY={minX:-3.4,maxX:3.4,minZ:-17.4450893,maxZ:-13.2250893};
  function stlInside(x,z){
    let on=false;for(let i=0,j=STL_PLAN.length-1;i<STL_PLAN.length;j=i++){
      const a=STL_PLAN[i],b=STL_PLAN[j];
      if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])on=!on;
    }return on;
  }
  function industrialWithinFloor(x,z,r){
    const inside=(px,pz)=>stlInside(px,pz)||(px>=BALCONY.minX&&px<=BALCONY.maxX&&pz>=BALCONY.minZ&&pz<=BALCONY.maxZ);
    if(!inside(x,z))return false;
    for(let i=0;i<24;i++){const a=i*Math.PI/12;if(!inside(x+Math.cos(a)*r,z+Math.sin(a)*r))return false;}
    return true;
  }
  const IND_SOLIDS = [];
  function indSolid(name, x, y, z, w, h, d, opt = {}) {
    IND_SOLIDS.push({
      name,
      minX: x - w / 2, maxX: x + w / 2,
      minY: y - h / 2, maxY: y + h / 2,
      minZ: z - d / 2, maxZ: z + d / 2,
      walk: opt.walk !== false, fly: opt.fly !== false
    });
  }
  function layoutDistance(x,z,b){
    const dx=x-b.cx,dz=z-b.cz;if(b.layoutCircle)return Math.max(0,Math.hypot(dx,dz)-b.layoutCircle);
    const c=Math.cos(b.layoutAngle),s=Math.sin(b.layoutAngle),lx=dx*c+dz*s,lz=-dx*s+dz*c;
    return Math.hypot(lx-Math.max(-b.halfW,Math.min(lx,b.halfW)),lz-Math.max(-b.halfD,Math.min(lz,b.halfD)));
  }
  function circleHitsAABB(x, z, r, b) {
    if(b.layoutId)return layoutDistance(x,z,b)<r;
    const qx = Math.max(b.minX, Math.min(x, b.maxX));
    const qz = Math.max(b.minZ, Math.min(z, b.maxZ));
    const dx = x - qx, dz = z - qz;
    return dx * dx + dz * dz < r * r;
  }
  function sphereHitsAABB(x, y, z, r, b) {
    if(b.layoutId){const d=layoutDistance(x,z,b),dy=y-Math.max(b.minY,Math.min(y,b.maxY));return d*d+dy*dy<r*r;}
    const qx = Math.max(b.minX, Math.min(x, b.maxX));
    const qy = Math.max(b.minY, Math.min(y, b.maxY));
    const qz = Math.max(b.minZ, Math.min(z, b.maxZ));
    const dx = x - qx, dy = y - qy, dz = z - qz;
    return dx * dx + dy * dy + dz * dz < r * r;
  }
  function industrialWalkBlocked(x, z, r = 0.30) {
    if (!industrialWithinFloor(x,z,r)) return true;
    for (const b of IND_SOLIDS) {
      if (!b.walk || b.maxY < 0.05 || b.minY > 2.05) continue;
      if (circleHitsAABB(x, z, r, b)) return true;
    }
    return false;
  }
  function industrialFlyBlocked(x, y, z, r = 0.26) {
    if (!industrialWithinFloor(x,z,r) || y - r < IND_ROOM.minY || y + r > IND_ROOM.maxY) return true;
    for (const b of IND_SOLIDS) if (b.fly && y+r>=b.minY && y-r<=b.maxY && sphereHitsAABB(x, y, z, r, b)) return true;
    return false;
  }


  // Validated straight segments: no spline overshoot at obstacle corners.
  function indClear(a,b,walk=false) {
    const n=Math.max(1,Math.ceil(a.distanceTo(b)/.08));
    for(let i=0;i<=n;i++){const q=a.clone().lerp(b,i/n);if(walk?industrialWalkBlocked(q.x,q.z,.38):industrialFlyBlocked(q.x,q.y,q.z,Math.min(.38,Math.max(.08,Math.min(a.y,b.y)-.29))))return false;}
    return true;
  }
  function indPath(a,b,walk=false,budgetMs=Infinity) {
    const started=performance.now();
    if(indClear(a,b,walk))return [a.clone(),b.clone()];
    const y=walk?0:Math.min(a.y,b.y), step=.5, nodes=[], seen=new Map();
    const valid=q=>walk?!industrialWalkBlocked(q.x,q.z,.38):!industrialFlyBlocked(q.x,q.y,q.z,Math.min(.38,Math.max(.08,Math.min(a.y,b.y)-.29)));
    const ground=a.clone();ground.y=y;const end=b.clone();end.y=y;
    if(!valid(ground)||!valid(end)||!indClear(a,ground,walk)||!indClear(end,b,walk))throw Error('無法建立安全路線');
    nodes.push({q:ground,parent:-1});seen.set('start',0);let found=-1;
    for(let head=0;head<nodes.length&&head<12000;head++){
      if(head%8===0&&performance.now()-started>budgetMs)throw Error('導覽路徑搜尋逾時');
      const cur=nodes[head];if(indClear(cur.q,end,walk)){found=head;break;}
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const q=cur.q.clone();q.x+=dx*step;q.z+=dz*step;
        const key=Math.round((q.x-ground.x)/step)+','+Math.round((q.z-ground.z)/step);
        if(seen.has(key)||!valid(q)||!indClear(cur.q,q,walk))continue;
        seen.set(key,nodes.length);nodes.push({q,parent:head});
      }
    }
    if(found<0)throw Error('找不到安全路線');
    const raw=[end];for(let i=found;i>=0;i=nodes[i].parent)raw.unshift(nodes[i].q);
    const pts=[a.clone()];if(a.distanceTo(ground)>.001)pts.push(ground);
    for(let i=0;i<raw.length-1;){let j=raw.length-1;while(j>i+1&&!indClear(raw[i],raw[j],walk))j--;pts.push(raw[j]);i=j;}
    if(end.distanceTo(b)>.001)pts.push(b.clone());return pts;
  }
  function indCurve(pts){
    const lengths=[0];for(let i=1;i<pts.length;i++)lengths.push(lengths[i-1]+pts[i].distanceTo(pts[i-1]));
    const L=lengths[lengths.length-1];
    return {getLength:()=>L,getPointAt(t,out=new V3()){
      const d=Math.max(0,Math.min(1,t))*L;let i=1;while(i<pts.length-1&&lengths[i]<d)i++;
      return out.copy(pts[i-1]).lerp(pts[i],(d-lengths[i-1])/(lengths[i]-lengths[i-1]||1));
    },getTangentAt(t){const a=this.getPointAt(Math.max(0,t-.001)),b=this.getPointAt(Math.min(1,t+.001));return b.sub(a).normalize();}};
  }

  const artworks = [];

  /* ---------------- 畫作 ---------------- */
  const FRAMES = {
    black: { c: 0x151515, m: 0.2, r: 0.45, w: 0.05 },
    oak: { c: 0xa9773f, m: 0.0, r: 0.6, w: 0.06 },
    gold: { c: 0xc59a45, m: 0.8, r: 0.3, w: 0.08 },
    silver: { c: 0xb8bcc2, m: 0.85, r: 0.22, w: 0.07 },
    white: { c: 0xf2f0ea, m: 0.0, r: 0.6, w: 0.05 },
    none: null
  };
  const frameMats = {};
  function frameMat(id) { const f = FRAMES[id]; if (!f) return null; return frameMats[id] || (frameMats[id] = new THREE.MeshStandardMaterial({ color: f.c, metalness: f.m, roughness: f.r })); }

  const ARCH_KEY='cross-gallery-architecture-v1';
  const ARCH={...CFG.architecture};
  try{const saved=SHARE?.architecture||JSON.parse(lsGet(ARCH_KEY)||'null');if(saved)for(const k of ['ceiling','white','rig'])if(typeof saved[k]==='boolean')ARCH[k]=saved[k];}catch(e){}
  const WHITE_WALL=new THREE.MeshStandardMaterial({color:0xf7f7f3,roughness:.88});
  function originalApplyArchitecture(save=false){
    scene.traverse(o=>{if(o.userData.archRole)o.visible=o.userData.archRole==='ceiling'?ARCH.ceiling:ARCH.rig;
      if(o.userData.greyWall)o.material=ARCH.white?WHITE_WALL:o.userData.greyWall;});
    for(const b of IND_SOLIDS)if(['薄葉工業吊扇','黑色屋頂鋼梁'].includes(b.name))b.fly=ARCH.ceiling;
    for(const [id,key,label,on,off] of [['b-ceiling','ceiling','天花板','顯示','隱藏'],['b-wall-style','white','牆面','純白','工業灰'],['b-light-rig','rig','投射燈架','顯示','隱藏']]){
      setLbl(id,label+'：'+(ARCH[key]?on:off));$(id).setAttribute('aria-pressed',String(ARCH[key]));$(id).classList.toggle('on',ARCH[key]);}
    $('b-skylight').disabled=!ARCH.ceiling;$('b-skylight').title=ARCH.ceiling?'開啟／關閉天窗':'顯示天花板後可開啟天窗';
    markShadow();if(save&&!SHARE)lsSet(ARCH_KEY,JSON.stringify(ARCH));
  }
  for(const [id,key] of [['b-ceiling','ceiling'],['b-wall-style','white'],['b-light-rig','rig']])$(id).onclick=()=>{ARCH[key]=!ARCH[key];applyArchitecture(true);$(id).blur();};
  function applyArchitecture(...args){originalApplyArchitecture(...args);if(typeof GEN_PROJECT!=='undefined'&&GEN_FIXED_NODES.length)genModelVisibility();}
  const STL_ART_SLOTS=[];
  function slotOf(idx){return STL_ART_SLOTS[idx];}
  function layoutStlArt(){STL_ART_SLOTS.splice(0,STL_ART_SLOTS.length,...window.GeneratorCore.arrange(GEN_PROJECT).slots);}

  function plaqueTex(w) {
    const c = cv(MOBILE_GALLERY?256:512, MOBILE_GALLERY?128:256), g = c.getContext("2d");
    if(MOBILE_GALLERY)g.scale(.5,.5);
    g.fillStyle = "#f7f4ee"; g.fillRect(0, 0, 512, 256);
    g.fillStyle = "#1c1812"; g.font = "600 46px 'Cormorant Garamond','Microsoft JhengHei',serif";
    g.fillText(fit(g, w.title, 460), 28, 78);
    g.fillStyle = "#5a4f40"; g.font = "30px 'Microsoft JhengHei','PingFang TC',sans-serif";
    g.fillText(fit(g, w.artist, 460), 28, 140);
    g.fillStyle = "#8a7d68"; g.font = "26px 'Jost','Microsoft JhengHei',sans-serif";
    g.fillText(fit(g, w.year, 460), 28, 196);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    if(MOBILE_GALLERY){t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;}
    return t;
  }
  function fit(g, s, maxW) { s = String(s || ""); while (s.length > 1 && g.measureText(s).width > maxW) s = s.slice(0, -2) + "…"; return s; }
  function buildArt(a) {
    restoreElectronic(a.work);
    if(a.work.electronicId)electronicResize(a,a.work.electronicScale??1.5);
    if (a.group) { scene.remove(a.group); a.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); if (a.plaqueTex) a.plaqueTex.dispose(); if (a.plaqueMat) a.plaqueMat.dispose(); }
    const w = a.work, sl = a.slot;
    const asp = a.aspect || 0.8;
    let W = sl.imageW || sl.maxW || 1.55, H = sl.imageH || W / asp; if (!sl.imageH && H > 1.75) { H = 1.75; W = H * asp; }
    const g = new THREE.Group();
    const isElectronic=!!w.electronicId, displayMode=electronicMode(w), frameId=isElectronic?(displayMode==='framed'?'black':'none'):w.frame;
    const fr = FRAMES[frameId] ? FRAMES[frameId] : null, fw = fr ? fr.w : 0, fm = frameMat(frameId);
    const picture=isElectronic?new THREE.Group():g;if(isElectronic){g.add(picture);a.eRotator=picture;}
    if (fr) {
      const d = 0.055, add = (bw, bh, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, d), fm); m.position.set(x, y, d / 2); m.castShadow = true; picture.add(m); };
      add(W + fw * 2, fw, 0, H / 2 + fw / 2); add(W + fw * 2, fw, 0, -H / 2 - fw / 2);
      add(fw, H, -W / 2 - fw / 2, 0); add(fw, H, W / 2 + fw / 2, 0);
    }
    if(!isElectronic){const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.03), M.plaster); back.position.z = 0.015; g.add(back);}
    if (!a.mat) a.mat = isElectronic?new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.7,alphaTest:.015,alphaToCoverage:true,depthTest:true,depthWrite:true,side:THREE.DoubleSide,fog:false,toneMapped:false}):new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.62, emissive: 0x000000, emissiveIntensity: 0 });
    a.mat.map = a.tex || null; if(!isElectronic)a.mat.emissiveMap = a.tex || null; a.mat.needsUpdate = true;
    if(isElectronic){electronicPaint(a,a.tex.image);a.mat.color.setScalar(w.electronicGlow??1);a.mat.opacity=w.electronicOpacity??.7;}
    const cvm = new THREE.Mesh(new THREE.PlaneGeometry(W, H), a.mat); cvm.position.z = 0.032; cvm.userData.art = a; picture.add(cvm); a.canvas = cvm;
    a.plaqueTex = plaqueTex(w);
    a.plaqueMat = new THREE.MeshStandardMaterial({ map: a.plaqueTex, roughness: 0.7 });
    const pl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.012), [M.plaster, M.plaster, M.plaster, M.plaster, a.plaqueMat, M.plaster]);
    pl.position.set(0, -(isElectronic&&(w.electronicRotation??'center')==='center'?Math.hypot(W+2*fw,H+2*fw)/2:H/2+fw)-.15, 0.006); g.add(pl);
    g.position.set(sl.x, sl.hangY??HANG, sl.z); g.rotation.y = sl.ry;
    scene.add(g); a.group = g; a.W = W; a.H = H; a.center = new V3(g.position.x, g.position.y, g.position.z); markShadow();
  }
  function viewSpot(a){return genViewSpot(a);}

  const texLoader = (src) => new Promise((res) => {
    const img = new Image();let complete=false;
    const finish=value=>{if(complete)return;complete=true;clearTimeout(timer);img.onload=img.onerror=null;res(value);};
    const timer=setTimeout(()=>{finish(null);img.src='';},15000);
    if(MOBILE_GALLERY&&!new URLSearchParams(location.search).has("tourPreview"))try{const u=new URL(src,document.baseURI),name=MOBILE_IMAGES[u.pathname.split('/').pop()];if(name&&u.pathname.includes('/pool/')){u.pathname=u.pathname.replace(/\/pool\/.*$/,'/pool/mobile/'+name);u.search='';src=u.href;}}catch{}
    if(/pool\/electronic\/hexwall-60\//.test(src))img.crossOrigin='anonymous';
    img.decoding='async';img.onload = () => finish(img); img.onerror = () => finish(null);
    img.src = src;
  });
  function imgTex(img) {
    let src = img;
    const max = MOBILE_GALLERY ? 384 : TOUCH ? 1024 : 2048, s = Math.min(1, max / Math.max(img.width, img.height));
    if (s < 1) { const c = cv(Math.round(img.width * s), Math.round(img.height * s)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); src = c; }
    const t = new THREE.Texture(src); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    t.generateMipmaps = !MOBILE_GALLERY; t.minFilter = MOBILE_GALLERY?THREE.LinearFilter:THREE.LinearMipmapLinearFilter;
    return t;
  }
  function placeholder(w, i) {
    const c = cv(640, 800), g = c.getContext("2d");
    const hue = (i * 37) % 360, gr = g.createLinearGradient(0, 0, 640, 800);
    gr.addColorStop(0, `hsl(${hue},35%,62%)`); gr.addColorStop(1, `hsl(${(hue + 50) % 360},40%,30%)`);
    g.fillStyle = gr; g.fillRect(0, 0, 640, 800);
    g.fillStyle = "rgba(255,255,255,.85)"; g.font = "600 64px 'Cormorant Garamond',serif"; g.textAlign = "center"; g.fillText(w.title, 320, 420);
    return c;
  }
  async function setArtImage(a, src, blobUrl) {
    if(a.work.electronicId)src=electronicURL(src);
    const img = await texLoader(src);
    if (!img) return false;
    if (a.tex) a.tex.dispose();
    a.tex = imgTex(img); a.aspect = img.width / img.height; a.src = src;
    if (a.blobUrl && a.blobUrl !== blobUrl) URL.revokeObjectURL(a.blobUrl);
    a.placeholder = false; a.blob = null;
    a.blobUrl = blobUrl || null;
    if(a.progressivePending&&a.group){
      a.progressivePending=false;
      if(a.work.electronicId)electronicPaint(a,img);
      else {a.mat.map=a.tex;a.mat.emissiveMap=a.tex;a.mat.needsUpdate=true;}
    }else buildArt(a);
    return true;
  }
  async function loadArtworks(msg) {
    for (let i = 0; i < WORKS.length; i++) {
      const w = WORKS[i], a = {work:w,idx:i,slot:slotOf(i)};
      artworks.push(a);
    }
    let done=0, background=false, disposed=false;
    const loadOne=async (a,i)=>{
      try{
        let ok=false;
        if(EMBED[a.work.id])ok=await setArtImage(a,EMBED[a.work.id]);
        if(!ok){const c=placeholder(a.work,i);await setArtImage(a,c.toDataURL("image/jpeg",.85));a.placeholder=true;}
      }catch(error){console.warn('作品讀取失敗',a.work.id,error);if(!a.group)throw error;}
      finally{a.tourPending=false;a.progressivePending=false;done++;window.GalleryArtProgress={loaded:done,total:WORKS.length};if(!background)msg(`載入作品 ${done} / ${WORKS.length}`);}
    };
    const fastURL=new URLSearchParams(location.search).get('tourPreview');
    let fast=null;
    if(fastURL&&new URLSearchParams(location.search).get('autofly')==='1')try{const u=new URL(fastURL,location.href);if(u.origin===location.origin&&/\/shared\/hummingbird\/fast-previews\/[a-z0-9-]+\.json$/.test(u.pathname))fast=await (await import(new URL('../fast-art.js?v=5',u).href)).openFast();}catch(e){console.warn('快速預覽不可用',e);}
    if(fast){
      const blank=cv(8,8),g=blank.getContext('2d');g.fillStyle='#d8d5cc';g.fillRect(0,0,8,8);
      for(let i=0;i<artworks.length;i++){
        const a=artworks[i],meta=fast.get(EMBED[a.work.id]);a.aspect=Number(a.work.aspect)||meta?.[0]||.8;a.placeholder=true;a.tourPending=true;a.progressivePending=true;
        a.tex=new THREE.CanvasTexture(blank);a.tex.colorSpace=THREE.SRGBColorSpace;a.tex.generateMipmaps=false;a.tex.minFilter=THREE.LinearFilter;buildArt(a);
        if(i%24===23){msg('準備展牆 '+(i+1)+' / '+artworks.length);await new Promise(resolve=>setTimeout(resolve,0));}
      }
      const full=async a=>{const src=EMBED[a.work.id];if(!src)return false;a.progressivePending=true;try{return await setArtImage(a,src);}finally{a.progressivePending=false;}};
      await fast.stream({items:artworks,distance:a=>a.center.distanceToSquared(camera.position),
        preview:async a=>{const src=EMBED[a.work.id],meta=fast.get(src);if(meta){a.progressivePending=true;try{const ok=await setArtImage(a,meta[1]);if(ok){a.src=src;return true;}}finally{a.progressivePending=false;}}await full(a);return false;},
        upgrade:full,progress:(n,total)=>msg('快速預覽 '+n+' / '+total)});
      return;
    }
    if(MOBILE_GALLERY){
      // Fixed-size placeholders preserve the original wall layout while textures stream.
      const blank=cv(8,8),g=blank.getContext('2d');g.fillStyle='#d8d5cc';g.fillRect(0,0,8,8);
      for(let i=0;i<artworks.length;i++){
        const a=artworks[i];a.aspect=Number(a.work.aspect)||.8;a.placeholder=true;a.tourPending=true;a.progressivePending=true;
        a.tex=new THREE.CanvasTexture(blank);a.tex.colorSpace=THREE.SRGBColorSpace;a.tex.generateMipmaps=false;a.tex.minFilter=THREE.LinearFilter;
        buildArt(a);if(i%24===23){msg(`準備展牆 ${i+1} / ${artworks.length}`);await new Promise(resolve=>setTimeout(resolve,0));}
      }
      const distance=a=>a.center.distanceToSquared(camera.position);
      const pending=artworks.slice().sort((a,b)=>distance(a)-distance(b));
      const first=pending.splice(0,Math.min(12,pending.length));
      let cursor=0;
      const initial=async()=>{while(cursor<first.length){const a=first[cursor++];await loadOne(a,a.idx);}};
      await Promise.all(Array.from({length:Math.min(3,first.length)},initial));
      background=true;window.addEventListener('pagehide',()=>{disposed=true;},{once:true});
      const worker=async()=>{while(pending.length&&!disposed){pending.sort((a,b)=>distance(a)-distance(b));const a=pending.shift();await loadOne(a,a.idx);await new Promise(resolve=>setTimeout(resolve,35));}};
      setTimeout(()=>{for(let i=0;i<2;i++)worker().catch(error=>console.warn('背景畫作載入',error));},250);
      return;
    }
    let cursor=0;
    const worker=async()=>{while(cursor<artworks.length){const i=cursor++;await loadOne(artworks[i],i);}};
    await Promise.all(Array.from({length:Math.min(artworks.length,8)},worker));
  }

  /* ================= 燈光 ================= */
  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x6b5a48, 1.1); scene.add(hemi);
  const amb = new THREE.AmbientLight(0xffffff, 0.2); scene.add(amb);
  const sun = new THREE.DirectionalLight(0xfff1d6, 3); sun.castShadow = true;
  sun.shadow.mapSize.set(TOUCH ? 1024 : 2048, TOUCH ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 120 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target); sun.target.position.set(0, 3, 0);
  const lamps = [];
  const atrium = new THREE.PointLight(0xffe0b0, 0, 22, 1.4); atrium.position.set(0, 9, 0); scene.add(atrium);
  const MODES = [
    { name: "日照", hemi: [0xfff6e8, 0xc9b89a, 1.2], amb: 0.3, pe: 0.14, sun: [0xfff1d6, 3.4], dir: [0.62, 1.0, 0.38], sky: [0x78addf, 0xe2edf3], stars: 0, city: 0xffffff, dome: 0xe6f2ff, exp: 1.0, emis: 0.13, lamp: 0, lampM: 0xfff4dd },
    { name: "黃昏", hemi: [0xffc9a0, 0x6a4430, 0.75], amb: 0.14, pe: 0.07, sun: [0xff9048, 3.0], dir: [-0.95, 0.72, 0.42], sky: [0x3c4c86, 0xf29a5a], stars: 0.2, city: 0xe9a070, dome: 0xffc9a0, exp: 1.05, emis: 0.16, lamp: 6, lampM: 0xffe2b0 },
    { name: "夜訪", hemi: [0x55648f, 0x1a1a22, 0.3], amb: 0.05, pe: 0.02, sun: [0x8899cc, 0.35], dir: [0.3, 1.0, 0.2], sky: [0x030716, 0x121a33], stars: 1, city: 0x2c3658, dome: 0x9fb4e0, exp: 1.0, emis: 0.42, lamp: 16, lampM: 0xffe6b8 }
  ];
  let mode = 0;
  function markShadow() { renderer.shadowMap.needsUpdate = true; }
  function setMode(i) {
    mode = (i + MODES.length) % MODES.length;
    const m = MODES[mode];
    hemi.color.set(m.hemi[0]); hemi.groundColor.set(m.hemi[1]); hemi.intensity = m.hemi[2];
    amb.intensity = m.amb;
    M.plaster.emissiveIntensity = m.pe;
    sun.color.set(m.sun[0]); sun.intensity = m.sun[1] * (SNOW.level ? 0.55 : 1);   // 下雪：陰天
    if (SNOW.mat) SNOW.mat.uniforms.uColor.value.set(0xffffff).lerp(new THREE.Color(m.city), 0.35);
    const d = new V3(...m.dir).normalize();
    sun.position.copy(sun.target.position).addScaledVector(d, 60);
    M.sky.uniforms.top.value.set(m.sky[0]); M.sky.uniforms.bot.value.set(m.sky[1]); M.sky.uniforms.stars.value = m.stars;
    M.city.color.set(m.city);
    renderer.toneMappingExposure = m.exp;
    lamps.forEach((L) => { L.intensity = m.lamp; });
    // Artwork spotlights are controlled by visitor proximity in artLightTick.
    atrium.intensity = m.lamp * 1.6;
    M.lamp.color.set(m.lampM);
    artworks.forEach((a) => { if (a.mat) a.mat.emissiveIntensity = 0; });
    panoTint();
    setLbl("b-light", "燈光：" + m.name);
    if (!SHARE) lsSet("stl-gallery-light", String(mode));
    markShadow();
  }

  /* ================= 窗外環景（記憶組）=================
     1＝原本街景（預設）、2＝內建「冰湖暮色」，「+」可再加自己的風景圖（最多 10 組，存在這台瀏覽器）。
     2:1 環景使用完整球體，包含天頂與地面；3:1 長條環景繞一圈。▲▼ 調整高度。 */
  const PANO_KEY = "stl-gallery-pano-v1", PANO_MAX = 10, PANO_EYE = 3.5;
  const PANO_PRESET = [{ id: "city", name: "街景" }, {id:"library-pano-4d0062edca09",name:"巴黎大皇宮・完整天頂",hz:0.5,src:TEMPLATE.asset("360view/pano-4d0062edca09.webp")}].concat((window.ROTONDE_PANO || []).map((p) => ({ id: p.id, name: p.name, src: p.src, hz: p.hz })));
  let panoCur = "city", panoBusy = false;
  function panoIdx() {
    try { const o = JSON.parse(lsGet(PANO_KEY) || "{}"); return { list: Array.isArray(o.list) ? o.list.slice(0, PANO_MAX) : [], active: o.active || CFG.panorama, hz: o.hz || {} }; }
    catch (e) { return { list: [], active: CFG.panorama, hz: {} }; }
  }
  function panoSave(ix) { if (!SHARE) lsSet(PANO_KEY, JSON.stringify(ix)); }
  function panoList() {
    const L = PANO_PRESET.map((p) => ({ id: p.id, name: p.name, fixed: true }));
    if (SHARE) { if (SHARE.pano && SHARE.pano.src) L.push({ id: "share", name: SHARE.pano.name || "分享環景", fixed: true }); return L; }
    return L.concat(panoIdx().list.map((u) => ({ id: u.id, name: u.name })));
  }
  function panoHz(id) {
    if (SHARE && SHARE.pano && SHARE.pano.id === id && SHARE.pano.hz != null) return +SHARE.pano.hz;
    const v = SHARE ? null : panoIdx().hz[id];
    if (v != null) return +v;
    const pre = PANO_PRESET.find((p) => p.id === id);
    return pre && pre.hz != null ? pre.hz : 0.5;
  }
  function avgColor(img, y0, y1) {
    const c = cv(32, 32), g = c.getContext("2d"); g.drawImage(img, 0, 0, 32, 32);
    const a = Math.max(0, Math.min(31, y0 | 0)), b = Math.max(a + 1, Math.min(32, y1 | 0));
    const d = g.getImageData(0, a, 32, b - a).data; let r = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
    return new THREE.Color().setStyle(`rgb(${(r / n) | 0},${(gg / n) | 0},${(bb / n) | 0})`);
  }
  function panoTint() {
    const p = OUT.pano; if (!p || !M.sky) return;
    const tint = new THREE.Color(MODES[mode].city);
    M.sky.uniforms.top.value.copy(p.top).multiply(tint);
    M.sky.uniforms.bot.value.copy(p.hor).multiply(tint);
    OUT.cap.material.color.copy(p.ground).multiply(tint);
  }
  function placePano() {
    const p = OUT.pano; if (!p) return;
    const hz = panoHz(p.id);
    if (p.spherical) {
      OUT.sphere.position.set(0, PANO_EYE + (0.5-hz)*30, 0);
      p.hor = avgColor(p.img, 15, 17); panoTint(); return;
    }
    const bottom = Math.min(-0.3, PANO_EYE - hz * p.H);
    OUT.mesh.scale.y = p.H; OUT.mesh.position.y = bottom; OUT.cap.position.y = bottom + 0.02;
    p.hor = avgColor(p.img, 32 * (1 - hz) - 1, 32 * (1 - hz) + 1);
    panoTint();
  }
  function setCityOut() {
    if (OUT.pano && OUT.pano.tex) OUT.pano.tex.dispose();
    OUT.pano = null;
    if (OUT.sphere) OUT.sphere.visible = false;
    OUT.mesh.visible = true;
    M.city.map = OUT.cityTex; M.city.toneMapped = true; M.city.needsUpdate = true;
    OUT.mesh.scale.y = 30; OUT.mesh.position.y = -2; OUT.street.visible = true; OUT.cap.visible = false;
    setMode(mode);
  }
  function setPanoImg(id, img) {
    const max = Math.min(TOUCH ? 2048 : 4096, renderer.capabilities.maxTextureSize);
    let el = img;
    if (img.width > max) { const c = cv(max, Math.max(1, Math.round(img.height * max / img.width))); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); el = c; }
    const t = new THREE.Texture(el); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    const asp = img.width / img.height, circ = TAU * 40;
    const spherical = Math.abs(asp-2) < 0.04;
    let n;
    if (asp >= 2.7) { n = 1; t.wrapS = THREE.RepeatWrapping; }                                    // 360° 長條圖：繞一圈
    else { n = Math.max(2, 2 * Math.round(circ / (30 * asp) / 2)); t.wrapS = THREE.MirroredRepeatWrapping; }   // 一般橫幅：鏡像接成一圈
    if (spherical) { n=1; t.wrapS=THREE.RepeatWrapping; }
    t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(-n, 1);                                      // 負值＝從圓筒內看不左右顛倒
    if (OUT.pano && OUT.pano.tex) OUT.pano.tex.dispose();
    OUT.pano = { id, img, tex: t, spherical, H: Math.max(18, Math.min(90, circ / (n * asp))), top: avgColor(img, 0, 3), ground: avgColor(img, 29, 32) };
    M.city.map = t; M.city.toneMapped = false; M.city.needsUpdate = true;
    OUT.street.visible = false; OUT.cap.visible = !spherical;
    if (!OUT.sphere) {
      OUT.sphere = new THREE.Mesh(new THREE.SphereGeometry(80,128,64), M.city);OUT.sphere.renderOrder=-.5;
      OUT.sphere.name = 'Complete panorama including zenith and nadir';
      scene.add(OUT.sphere);
    }
    OUT.sphere.visible = spherical; OUT.mesh.visible = !spherical;
    placePano();
  }
  async function applyPano(id, opts = {}) {
    if(window.VG360 && window.VG360.isShared(id)) {
      if(panoBusy)return; panoBusy=true;
      try {
        const ok=await window.VG360.show(id);if(!ok)return;
        if(OUT.pano && OUT.pano.tex)OUT.pano.tex.dispose(); OUT.pano=null;
        [OUT.mesh,OUT.street,OUT.cap,OUT.sphere].filter(Boolean).forEach(o=>o.visible=false);
        panoCur=id;window.VG360.sync(id);
        if(!opts.noSave){const ix=panoIdx();ix.active=id;panoSave(ix);}
        if(opts.say)toast('窗外／門外：'+(panoList().find(p=>p.id===id)||{}).name);
      } catch(e){setProgress(e.message,true);throw e;}
      finally{panoBusy=false;renderPanos();}
      return;
    }
    if(panoBusy)return;
    if(window.VG360)window.VG360.hide();

    if (panoBusy) return;
    panoBusy = true;
    try {
      const ent = panoList().find((p) => p.id === id);
      if (!ent) id = "city";
      if (id === "city") setCityOut();
      else {
        let src = null, blobUrl = null;
        const pre = PANO_PRESET.find((p) => p.id === id);
        if (pre && pre.src) src = pre.src;
        else if (id === "share" && SHARE && SHARE.pano) src = SHARE.pano.src;
        else { const b = await idbGet("__pano" + id); if (b) src = blobUrl = URL.createObjectURL(b); }
        const img = src ? await texLoader(src) : null;
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        if (!img) { setProgress(`窗外環景「${ent.name}」讀不到（可能被瀏覽器清除），改回街景。`, true); id = "city"; setCityOut(); }
        else setPanoImg(id, img);
      }
      panoCur = id;
      if (!opts.noSave) { const ix = panoIdx(); ix.active = id; panoSave(ix); }
      if (opts.say) toast("窗外／門外：" + ((panoList().find((p) => p.id === id) || {}).name || "街景"));
    } finally { panoBusy = false; renderPanos(); if(window.VG360)window.VG360.sync(panoCur); }
  }
  function renderPanos() {
    const L = panoList(), cur = L.find((p) => p.id === panoCur) || L[0];
    setLbl("b-pano", "窗外／門外：" + cur.name);
    const row = $("pano-row"), add = $("pano-add"); if (!row || SHARE) return;
    row.querySelectorAll(".dir-slot").forEach((el) => el.remove());
    L.forEach((p, i) => {
      const el = document.createElement("div");
      el.className = "dir-slot" + (p.id === panoCur ? " on" : "");
      el.innerHTML = `<button class="dir-main" type="button"><i>${i + 1}</i><span></span></button>` + (p.fixed ? "" : `<button class="dir-x" type="button" aria-label="移除">×</button>`);
      el.querySelector("span").textContent = p.name;
      el.querySelector(".dir-main").title = `窗外換成「${p.name}」` + (p.fixed ? "（內建）" : "");
      el.querySelector(".dir-main").onclick = (e) => { e.currentTarget.blur(); applyPano(p.id); };
      if (!p.fixed) { const x = el.querySelector(".dir-x"); x.title = "移除這組環景"; x.onclick = (e) => { e.stopPropagation(); removePano(p.id); }; }
      row.insertBefore(el, add);
    });
    add.hidden = panoIdx().list.length >= PANO_MAX;
    $("pano-hz").hidden = panoCur === "city";
    $("b-hzup").disabled = $("b-hzdn").disabled = panoCur === "city";
  }
  function nextPano() { const L = panoList(), i = L.findIndex((p) => p.id === panoCur); applyPano(L[(i + 1) % L.length].id, { say: true }); }
  async function addPano(file) {
    const ix = panoIdx();
    if (ix.list.length >= PANO_MAX) { setProgress(`窗外環景最多自訂 ${PANO_MAX} 組。`, true); return; }
    const u = URL.createObjectURL(file), img = await texLoader(u); URL.revokeObjectURL(u);
    if (!img) { setProgress("讀不了這張圖，請選 JPG、PNG 或 WebP。", true); return; }
    let blob = file;
    const s = Math.min(1, 4096 / img.width);
    if (s < 1 || file.size > 6e6) {
      const c = cv(Math.round(img.width * s), Math.round(img.height * s)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    }
    const id = "u" + Date.now().toString(36);
    const ok = await idbPut("__pano" + id, blob);
    if (ok === null) { setProgress("存不進瀏覽器（空間不足或不允許存檔）。", true); return; }
    ix.list.push({ id, name: file.name.replace(/\.[^.]+$/, "").slice(0, 20) || "環景", at: Date.now() }); panoSave(ix);
    await applyPano(id);
    const r = img.width / img.height;
    setProgress(`已加入窗外環景「${ix.list[ix.list.length - 1].name}」（${img.width}×${img.height}）` + (r < 1.6 ? "；這張比較方，換寬一點的橫幅圖效果更好" : "") + "。地平線不對可按 ▲▼ 調整。", r < 1.6);
  }
  async function removePano(id) {
    const ix = panoIdx(), k = ix.list.findIndex((p) => p.id === id); if (k < 0) return;
    if (!confirm(`移除窗外環景「${ix.list[k].name}」？`)) return;
    await idbDel("__pano" + id);
    ix.list.splice(k, 1); delete ix.hz[id];
    if (ix.active === id) ix.active = "city";
    panoSave(ix);
    if (panoCur === id) await applyPano("city"); else renderPanos();
  }
  function nudgeHz(d) {
    if (!OUT.pano || SHARE) return;
    const ix = panoIdx(), id = OUT.pano.id;
    ix.hz[id] = Math.round(Math.max(0.1, Math.min(0.9, panoHz(id) + d)) * 100) / 100; panoSave(ix);
    placePano();
  }
  async function panoForShare() {
    if(window.VG360 && window.VG360.isShared(panoCur))return window.VG360.snapshot?.()||{id:panoCur,hz:0.5};
                     /* 分享檔帶走目前的窗外 */
    if (!OUT.pano) return { id: "city" };
    const id = OUT.pano.id, hz = panoHz(id), pre = PANO_PRESET.find((p) => p.id === id);
    if (pre && pre.src) return { id, hz, name:pre.name, src:pre.src };
    const im = OUT.pano.img, s = Math.min(1, 4096 / im.width), c = cv(Math.round(im.width * s), Math.round(im.height * s));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return { id: "share", hz, name: (panoList().find((p) => p.id === id) || {}).name || "環景", src: c.toDataURL("image/jpeg", 0.88) };
  }
  $("b-pano").addEventListener("click", nextPano);
  $("pano-add").addEventListener("click", (e) => { e.currentTarget.blur(); $("pano-file").click(); });
  $("pano-file").addEventListener("change", async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) await addPano(f); });
  $("hz-up").addEventListener("click", () => nudgeHz(-0.03));
  $("hz-dn").addEventListener("click", () => nudgeHz(0.03));

  /* ================= 背景音樂（記憶組）=================
     ① 鋼琴輕音樂：內建，用 Web Audio 即時作曲＋演奏（泛音合成鋼琴音色＋殘響；慢板和弦進行、分解和弦伴奏、隨機漫步旋律，
        每 16 小節換一組進行、偶爾轉調），不佔檔案大小、不會重複。
     「+」載入 MP3（可多首，最多 10 首，存在這台瀏覽器），點選即切換（淡出淡入），單曲循環。
     瀏覽器規定要先有一次點擊或按鍵才能出聲：第一次互動時自動開始播放（若上次是開著的）。 */
  const MUS_MAX = 10, MUS_KEY = SHARE ? "stl-gallery-music-share" : "stl-gallery-music-v1";
  const MUS = { ctx: null, master: null, piano: null, audio: null, media: null, url: null, cur: null, playing: false, unlocked: false, sw: 0 };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function musIdx() {
    try { const o = JSON.parse(lsGet(MUS_KEY) || "{}"); return { list: Array.isArray(o.list) ? o.list.slice(0, MUS_MAX) : [], active: o.active || (SHARE && SHARE.music ? SHARE.music.id : "piano"), on: o.on !== false, vol: o.vol != null ? +o.vol : 0.6 }; }
    catch (e) { return { list: [], active: "piano", on: true, vol: 0.6 }; }
  }
  function musSave(ix) { lsSet(MUS_KEY, JSON.stringify(SHARE ? { active: ix.active, on: ix.on, vol: ix.vol } : ix)); }
  function musList() {
    const L = [...(window.VG_SHARED_MUSIC_TRACKS||[]),{ id: "piano", name: "鋼琴輕音樂", fixed: true }];
    if (SHARE) { if (SHARE.music && SHARE.music.src) L.push({ id: "share", name: SHARE.music.name || "分享音樂", fixed: true }); return L; }
    return L.concat(musIdx().list.map((t) => ({ id: t.id, name: t.name })));
  }
  function ensureCtx() {
    if (!MUS.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      MUS.ctx = new AC(); MUS.master = MUS.ctx.createGain(); MUS.master.gain.value = 0; MUS.master.connect(MUS.ctx.destination);
    }
    if (MUS.ctx.state === "suspended") MUS.ctx.resume();
    return MUS.ctx;
  }
  /* ---- 鋼琴音色：6 個泛音（略帶非諧和）＋基音雙弦微失諧＋琴槌噪音；低音延音長、高音短 ---- */
  function pianoFx() {
    const ctx = MUS.ctx, bus = ctx.createGain(), lp = ctx.createBiquadFilter(), dry = ctx.createGain(), wet = ctx.createGain(), cv = ctx.createConvolver();
    lp.type = "lowpass"; lp.frequency.value = 6200; dry.gain.value = 0.78; wet.gain.value = 0.42;
    const n = Math.round(ctx.sampleRate * 3.2), ir = ctx.createBuffer(2, n, ctx.sampleRate);        // 殘響：指數衰減雜訊
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6) * (i < 400 ? i / 400 : 1); }
    cv.buffer = ir;
    bus.connect(lp); lp.connect(dry); lp.connect(cv); cv.connect(wet); dry.connect(MUS.master); wet.connect(MUS.master);
    if (!MUS.hammer) { const hb = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.06), ctx.sampleRate), d = hb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); MUS.hammer = hb; }
    return { bus, nodes: [bus, lp, dry, wet, cv] };
  }
  function pianoNote(t, midi, vel, dur) {
    const P = MUS.piano; if (!P) return;
    const ctx = MUS.ctx, f0 = 440 * Math.pow(2, (midi - 69) / 12), low = Math.max(0, Math.min(1, (88 - midi) / 52));
    const out = ctx.createGain(); out.gain.value = vel * 0.3; out.connect(P.fx.bus);
    const tau = 0.7 + low * 2.8, end = t + dur + 1.8;
    [[1, 1, 0], [1, 0.45, 1.3], [2, 0.42, 0], [3, 0.2, 0], [4, 0.11, 0], [5, 0.06, 0], [6, 0.03, 0]].forEach(([h, a, cents], i) => {
      const fr = f0 * h * (1 + 0.00035 * h * h) * Math.pow(2, cents / 1200);
      if (fr > 9000) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), amp = a * (h === 1 ? 1 : 0.55 + 0.45 * vel);
      o.frequency.value = fr;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.005);
      g.gain.setTargetAtTime(amp * 0.35, t + 0.006, 0.12 + low * 0.1);            // 擊弦後的快速衰減
      g.gain.setTargetAtTime(0, t + 0.2, tau / (1 + (h - 1) * 0.8));             // 長延音
      g.gain.setTargetAtTime(0, t + dur, 0.28);                                  // 放鍵
      o.connect(g); g.connect(out); o.start(t); o.stop(end);
      P.live.add(o); o.onended = () => { P.live.delete(o); try { g.disconnect(); } catch (e) {} if (i === 0) try { out.disconnect(); } catch (e) {} };
    });
    const hs = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), hg = ctx.createGain();   // 琴槌
    hs.buffer = MUS.hammer; bp.type = "bandpass"; bp.frequency.value = Math.min(3200, f0 * 3); bp.Q.value = 1.2;
    hg.gain.setValueAtTime(vel * 0.05, t); hg.gain.setTargetAtTime(0, t, 0.015);
    hs.connect(bp); bp.connect(hg); hg.connect(out); hs.start(t); P.live.add(hs); hs.onended = () => P.live.delete(hs);
  }
  /* ---- 作曲：60 BPM，每小節一個和弦；左手低音＋分解和弦，右手旋律在和弦音上漫步 ---- */
  const PROGS = [[[0, "maj7"], [9, "m7"], [5, "maj7"], [7, "sus"]], [[0, "add9"], [7, "maj"], [9, "m7"], [5, "maj7"]],
                 [[5, "maj7"], [4, "m7"], [2, "m7"], [7, "sus"]], [[9, "m7"], [5, "maj7"], [0, "add9"], [7, "maj"]], [[0, "maj7"], [5, "maj7"], [2, "m7"], [7, "sus"]]];
  const CHD = { maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], add9: [0, 4, 7, 14], maj: [0, 4, 7, 12], sus: [0, 5, 7, 14] };
  const SCL = [0, 2, 4, 5, 7, 9, 11], KEYS = [60, 65, 67, 62, 63, 58];
  const RHY = [[[0, 2], [2, 2]], [[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 3], [3, 1]], [[1, 1], [2, 2]], [[0, 1], [1, 1], [2, 1.5], [3.5, 0.5]], [[0, 4]], [[2, 2]], []];
  const pickR = (a) => a[(Math.random() * a.length) | 0];
  function startPiano() {
    const ctx = MUS.ctx; if (MUS.piano) return;
    const P = MUS.piano = { fx: pianoFx(), live: new Set(), timer: 0, next: ctx.currentTime + 0.2, bar: 0, prog: pickR(PROGS), key: 60, mel: 72, beat: 60 / 60 };
    P.timer = setInterval(pianoSched, 200); pianoSched();
  }
  function pianoSched() {
    const P = MUS.piano; if (!P) return;
    while (P.next < MUS.ctx.currentTime + 1.2) { pianoBar(P, P.next); P.next += 4 * P.beat; P.bar++; }
  }
  function pianoBar(P, t0) {
    if (P.bar > 0 && P.bar % 16 === 0) { P.prog = pickR(PROGS.filter((x) => x !== P.prog)); if (Math.random() < 0.35) P.key = pickR(KEYS.filter((k) => k !== P.key)); }
    const B = P.beat, [deg, q] = P.prog[P.bar % 4], ch = CHD[q], root = P.key + deg, hum = () => (Math.random() - 0.5) * 0.02;
    const last = P.bar % 16 === 15, bass = root - 24 + (root - 24 < 36 ? 12 : 0);
    pianoNote(t0 + hum(), bass, 0.5, 3.9 * B);                                                    // 低音
    if (Math.random() < 0.45 && !last) pianoNote(t0 + 2 * B + hum(), bass + 7, 0.3, 1.9 * B);
    const tones = ch.map((c) => root - 12 + c).map((m) => (m > 64 ? m - 12 : m));                   // 分解和弦（左手中音域）
    const pat = last ? [0, 1, 2, 3] : Math.random() < 0.7 ? [0, 1, 2, 3, 2, 1, 2, 3] : [0, 2, 1, 3, 0, 2, 1, 3];
    const step = last ? 1 : 0.5;
    pat.forEach((k, i) => pianoNote(t0 + i * step * B + hum(), tones[k] + 12 * (k === 3 && tones[3] < 55 ? 1 : 0), 0.24 + Math.random() * 0.08, (last ? 3.6 : 1.8) * B));
    const rhy = last ? [[0, 4]] : (P.bar % 4 === 3 && Math.random() < 0.4) ? pickR([[], [[0, 2]], [[2, 2]]]) : pickR(RHY);   // 右手旋律
    const chordPcs = ch.map((c) => (root + c) % 12);
    rhy.forEach(([b, len], i) => {
      const strong = b === 0 || b === 2, cand = [];
      for (let m = P.key + 7; m <= P.key + 26; m++) if (SCL.includes(((m - P.key) % 12 + 12) % 12)) cand.push(m);
      let pool = strong ? cand.filter((m) => chordPcs.includes(m % 12)) : cand;
      pool = pool.filter((m) => Math.abs(m - P.mel) <= (strong ? 5 : 3) && m !== P.mel) ;
      if (!pool.length) pool = cand.filter((m) => chordPcs.includes(m % 12));
      pool.sort((a, b2) => Math.abs(a - P.mel) - Math.abs(b2 - P.mel));
      P.mel = pool[Math.min(pool.length - 1, (Math.random() * Math.min(3, pool.length)) | 0)];
      if (P.mel > P.key + 24) P.mel -= 12; if (P.mel < P.key + 7) P.mel += 12;
      pianoNote(t0 + b * B + hum(), P.mel, (strong ? 0.5 : 0.4) + Math.random() * 0.1, len * B * 1.1);
    });
  }
  function stopSources() {
    const P = MUS.piano;
    if (P) { clearInterval(P.timer); P.live.forEach((n) => { try { n.stop(); } catch (e) {} }); P.fx.nodes.forEach((n) => { try { n.disconnect(); } catch (e) {} }); MUS.piano = null; }
    if (MUS.audio) MUS.audio.pause();
  }
  function fadeTo(v, sec) { const g = MUS.master.gain, t = MUS.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + sec); }
  async function musPlay(id) {
    if(new URLSearchParams(location.search).get("autofly")==="1")return; // Parent tour plays only original music.
    const token = ++MUS.sw, ctx = ensureCtx();
    if (!ctx) { toast("這個瀏覽器不支援音效"); return; }
    MUS.unlocked = true;
    if (!musList().find((t) => t.id === id)) id = "piano";
    if (MUS.playing) { fadeTo(0, 0.45); await sleep(480); if (token !== MUS.sw) return; }
    stopSources();
    const oldUrl = MUS.url; MUS.url = null;
    if (id !== "piano") {
      let src = null; const sharedTrack=(window.VG_SHARED_MUSIC_TRACKS||[]).find(t=>t.id===id);
      if(sharedTrack)src=sharedTrack.src; else if (id === "share") src = SHARE.music.src;
      else { const b = await idbGet("__mus" + id); if (b) src = MUS.url = URL.createObjectURL(b); }
      if (token !== MUS.sw) return;
      let ok = false;
      if (src) {
        if (!MUS.audio) { MUS.audio = new Audio(); MUS.audio.loop = true; MUS.media = ctx.createMediaElementSource(MUS.audio); MUS.media.connect(MUS.master); }
        MUS.audio.src = src;
        try { await MUS.audio.play(); ok = true; } catch (e) {}
      }
      if (!ok) { setProgress("這首音樂讀不到或格式不支援，改播鋼琴輕音樂。", true); id = "piano"; }
    }
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    if (token !== MUS.sw) return;
    if (id === "piano") startPiano();
    MUS.cur = id; MUS.playing = true;
    const ix = musIdx(); ix.active = id; ix.on = true; musSave(ix);
    fadeTo(ix.vol, 1.2);
    renderMusic();
  }
  async function musPause() {
    const token = ++MUS.sw;
    const ix = musIdx(); ix.on = false; musSave(ix);
    if (MUS.ctx && MUS.playing) { fadeTo(0, 0.5); await sleep(520); if (token !== MUS.sw) return; stopSources(); }
    MUS.playing = false; renderMusic();
  }
  function musToggle() { if (MUS.playing) musPause(); else musPlay(musIdx().active); }
  function musNext() {
    const L = musList(), ix = musIdx(), i = L.findIndex((t) => t.id === (MUS.cur || ix.active)), nx = L[(i + 1) % L.length];
    if (MUS.playing || !MUS.unlocked || ix.on) musPlay(nx.id); else { ix.active = nx.id; musSave(ix); renderMusic(); }
    toast("音樂：" + nx.name);
  }
  function musVol(d) {
    const ix = musIdx(); ix.vol = Math.round(Math.max(0, Math.min(1, ix.vol + d)) * 10) / 10; musSave(ix);
    if (MUS.ctx && MUS.playing) fadeTo(ix.vol, 0.25);
    toast(`音量 ${Math.round(ix.vol * 100)}%`); renderMusic();
  }
  async function addMusic(files) {
    const ix = musIdx(), okIds = [];
    for (const f of Array.from(files || [])) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|wav|ogg|oga|flac|opus)$/i.test(f.name)) continue;
      if (ix.list.length >= MUS_MAX) { setProgress(`音樂最多 ${MUS_MAX} 首。`, true); break; }
      const id = "m" + Date.now().toString(36) + okIds.length;
      if ((await idbPut("__mus" + id, f)) === null) { setProgress("存不進瀏覽器（空間不足或不允許存檔）。", true); break; }
      ix.list.push({ id, name: f.name.replace(/\.[^.]+$/, "").slice(0, 24) || "音樂", size: f.size }); okIds.push(id);
    }
    if (!okIds.length) { if (!ix.list.length || !files.length) setProgress("請選 MP3 等音訊檔。", true); return; }
    musSave(ix);
    setProgress(`已加入 ${okIds.length} 首音樂，開始播放「${ix.list.find((t) => t.id === okIds[0]).name}」。`);
    await musPlay(okIds[0]);
  }
  async function removeMusic(id) {
    const ix = musIdx(), k = ix.list.findIndex((t) => t.id === id); if (k < 0) return;
    if (!confirm(`移除音樂「${ix.list[k].name}」？`)) return;
    await idbDel("__mus" + id); ix.list.splice(k, 1);
    if (ix.active === id) ix.active = "piano";
    musSave(ix);
    if (MUS.cur === id && MUS.playing) await musPlay("piano"); else renderMusic();
  }
  window.VGSharedNativeMusic={play:musPlay,pause:musPause,setVolume(v){const ix=musIdx();ix.vol=Math.max(0,Math.min(1,+v));musSave(ix);if(MUS.master&&MUS.ctx)fadeTo(ix.vol,.15);renderMusic()},get active(){return MUS.cur||musIdx().active}};
  function renderMusic() {
    const L = musList(), ix = musIdx(), curId = MUS.cur || ix.active, cur = L.find((t) => t.id === curId) || L[0];
    setLbl("b-mus", "音樂：" + cur.name + (MUS.playing ? "　▶" : "（停）"));
    $("b-mus").classList.toggle("on", MUS.playing);
    $("b-mus").title = MUS.playing ? "暫停音樂" : "播放音樂";
    setLbl("b-voldn", `音量 −　${Math.round(ix.vol * 100)}%`);
    $("mus-play").textContent = MUS.playing ? "❚❚" : "▶";
    const row = $("mus-row"), add = $("mus-add"); if (SHARE) return;
    row.querySelectorAll(".dir-slot").forEach((el) => el.remove());
    L.forEach((t, i) => {
      const el = document.createElement("div");
      el.className = "dir-slot" + (t.id === curId ? " on" : "");
      el.innerHTML = `<button class="dir-main" type="button"><i>${i + 1}</i><span></span></button>` + (t.fixed ? "" : `<button class="dir-x" type="button" aria-label="移除">×</button>`);
      el.querySelector("span").textContent = t.name;
      el.querySelector(".dir-main").title = `播放「${t.name}」` + (t.fixed ? "（內建，即時作曲演奏）" : "");
      el.querySelector(".dir-main").onclick = (e) => { e.currentTarget.blur(); musPlay(t.id); };
      if (!t.fixed) { const x = el.querySelector(".dir-x"); x.title = "移除這首"; x.onclick = (e) => { e.stopPropagation(); removeMusic(t.id); }; }
      row.insertBefore(el, add);
    });
    add.hidden = ix.list.length >= MUS_MAX;
  }
  async function musicForShare() {                    /* 分享檔帶走目前的音樂（自訂 MP3 限 20 MB） */
    const ix = musIdx(), id = MUS.cur || ix.active;
    if (id === "piano") return { id: "piano" };
    const t = ix.list.find((x) => x.id === id), b = t ? await idbGet("__mus" + id) : null;
    if (!b) return { id: "piano" };
    if (b.size > 20e6) { toast(`「${t.name}」超過 20 MB，分享檔改用鋼琴輕音樂`); return { id: "piano" }; }
    return { id: "share", name: t.name, src: await blobToDataURL(b) };
  }
  /* 第一次點擊／按鍵：解鎖聲音，上次開著就接著播 */
  function musUnlock(e) {
    if (MUS.unlocked) return;
    const tg = e.target && e.target.closest ? e.target.closest("#b-mus, #mus-play, .dir-slot, #mus-add, #b-musadd") : null;
    if ((e.code === "KeyM") || tg) { MUS.unlocked = true; return; }             // 這次操作本身就是音樂按鍵：交給它處理
    MUS.unlocked = true;
    const ix = musIdx(); if (ix.on) musPlay(ix.active);
  }
  addEventListener("pointerdown", musUnlock, true);
  addEventListener("keydown", musUnlock, true);
  $("mus-add").addEventListener("click", (e) => { e.currentTarget.blur(); pickFile("mus-file"); });
  $("mus-play").addEventListener("click", (e) => { e.currentTarget.blur(); musToggle(); });
  $("mus-file").addEventListener("change", async (e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) await addMusic(fs); });
  renderMusic();

  /* ================= 窗外飄雪 =================
     GPU 粒子（位置在頂點著色器裡隨時間算，不佔 CPU）：
     外圈 r 14.9～38 m（靠近建築較密）＋屋頂／玻璃圓頂上方（雪片落到圓頂玻璃表面就消失，抬頭看得到）。室內沒有雪。
     Y：關 → 小雪 → 大雪；下雪時陽光減弱（陰天）、街道慢慢積雪變白。 */
  const SNOW = { level: 0, pts: null, mat: null, acc: 0, n: 0 };
  const SNOW_NAME = ["關", "小雪", "大雪"];
  const streetBase = new THREE.Color(), snowWhite = new THREE.Color(0xe8edf2);
  function buildSnow() {
    const N = TOUCH ? 7000 : 15000, TOP=26;
    // Match the enlarged rectangular building, including drift and billboard clearance.
    const halfX=20,halfZ=17,roof=8.1;
    const pos=new Float32Array(N*3),seed=new Float32Array(N*4);
    for(let i=0;i<N;i++){
      const top=i%5===0;let x,z,yMin;
      if(top){x=(Math.random()*2-1)*halfX;z=(Math.random()*2-1)*halfZ;yMin=roof+.15;}
      else{
        const side=i%4,depth=1+24*Math.pow(Math.random(),2.2);
        if(side<2){x=(side===0?-1:1)*(halfX+depth);z=(Math.random()*2-1)*(halfZ+24);}
        else{z=(side===2?-1:1)*(halfZ+depth);x=(Math.random()*2-1)*(halfX+24);}
        yMin=-.5;
      }
      const range=TOP-yMin;
      pos[i*3]=x;pos[i*3+1]=Math.random()*range;pos[i*3+2]=z;
      seed[i*4]=.55+Math.random()*.8;seed[i*4+1]=Math.random()*100;seed[i*4+2]=yMin;seed[i*4+3]=range;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    g.boundingSphere = new THREE.Sphere(new V3(0, 12, 0), 80);
    SNOW.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uPx: { value: 500 }, uSize: { value: 0.055 }, uOp: { value: 0.9 }, uColor: { value: new THREE.Color(0xffffff) }, uRoomHalf: {value:new THREE.Vector2(halfX,halfZ)}, uRoof:{value:roof} },
      vertexShader: "attribute vec4 seed; uniform float uT, uPx, uSize, uRoof; uniform vec2 uRoomHalf; varying float vA;" +
        "void main(){ vec3 p = position; float f = mod(p.y - uT * seed.x, seed.w); p.y = seed.z + f;" +
        " float s = uT * seed.x; p.x += sin(s * 0.9 + seed.y) * 0.5 + sin(s * 2.3 + seed.y * 1.7) * 0.12; p.z += cos(s * 0.7 + seed.y * 1.3) * 0.5;" +
        " vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;" +
        " gl_PointSize = clamp(uSize * uPx * (0.55 + 0.45 * fract(seed.y * 7.13)) / -mv.z, 1.5, 26.0);" +
        " vA = smoothstep(0.0, 0.6, f) * smoothstep(0.0, 2.5, seed.w - f); if(abs(p.x)<uRoomHalf.x && abs(p.z)<uRoomHalf.y && p.y<uRoof) vA=0.0; }",
      fragmentShader: "uniform float uOp; uniform vec3 uColor; varying float vA;" +
        "void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5 || vA<0.001) discard; gl_FragColor = vec4(uColor, (1.0 - smoothstep(0.15, 0.5, d)) * vA * uOp); }"
    });
    SNOW.pts = new THREE.Points(g, SNOW.mat); SNOW.pts.frustumCulled = false; SNOW.pts.renderOrder = 1; SNOW.n = N;
    scene.add(SNOW.pts);
    streetBase.copy(M.street.color);
  }
  function setSnow(lv, quiet) {
    SNOW.level = ((lv % 3) + 3) % 3;
    if (SNOW.level && !SNOW.pts) buildSnow();
    if (SNOW.pts) {
      SNOW.pts.visible = SNOW.level > 0;
      SNOW.pts.geometry.setDrawRange(0, SNOW.level === 1 ? Math.round(SNOW.n * 0.35) : SNOW.n);
      SNOW.mat.uniforms.uSize.value = SNOW.level === 2 ? 0.1 : 0.08;
    }
    if (!SHARE) lsSet("stl-gallery-snow", String(SNOW.level));
    setLbl("b-snow", "窗外飄雪：" + SNOW_NAME[SNOW.level]); $("b-snow").classList.toggle("on", SNOW.level > 0);
    setMode(mode);
    if (!quiet) toast("窗外飄雪：" + SNOW_NAME[SNOW.level]);
  }
  const INDOOR_SNOW={points:null,positions:null,alpha:null,flakes:[],budget:0};
  function buildIndoorSnow(){
    const n=900,positions=new Float32Array(n*3),alpha=new Float32Array(n);
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('snowAlpha',new THREE.BufferAttribute(alpha,1));
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,
      uniforms:{uPx:{value:500},uSize:{value:.055}},
      vertexShader:'attribute float snowAlpha; uniform float uPx,uSize; varying float vA; void main(){vA=snowAlpha;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(uSize*uPx/max(.1,-mv.z),1.5,20.0);}',
      fragmentShader:'varying float vA;void main(){float d=length(gl_PointCoord-.5);if(d>.5||vA<.001)discard;gl_FragColor=vec4(1.0,1.0,1.0,vA*(1.0-smoothstep(.1,.5,d)));}'});
    const points=new THREE.Points(geometry,material);points.frustumCulled=false;scene.add(points);
    Object.assign(INDOOR_SNOW,{points,positions,alpha,flakes:Array.from({length:n},()=>({alive:false}))});
  }
  function skylightSnowOpening(amount){
    const angle=amount*amount*(3-2*amount)*Math.PI/3;
    const outer=STL_ROOF.half-.13,inner=STL_ROOF.half*Math.cos(angle)+.84*Math.sin(angle)+.13;
    return {inner,outer,width:Math.max(0,outer-inner)};
  }
  function layoutSnowSources(){
    const b=skylightSnowOpening(SKYLIGHT.amount),sources=[{...b,cx:STL_ROOF.cx,cz:STL_ROOF.cz,depth:STL_ROOF.zMax-STL_ROOF.zMin,angle:0,y:6.18}];
    const a=SKYLIGHT.amount*SKYLIGHT.amount*(3-2*SKYLIGHT.amount)*Math.PI/2;
    for(const o of LAYOUT.objects.filter(o=>o.type==='skylight')){const outer=o.w/2-.13,inner=o.w/2*Math.cos(a)+o.h*Math.sin(a)+.13;sources.push({cx:o.x,cz:o.z,depth:o.d,angle:o.angle*Math.PI/180,y:6.14,inner,outer,width:Math.max(0,outer-inner)});}
    return sources.filter(s=>s.width>.1);
  }
  function indoorSnowTick(dt){
    dt=Math.min(.1,Math.max(0,dt));
    const sources=layoutSnowSources(),width=sources.reduce((n,s)=>n+s.width,0),emit=SNOW.level>0&&SKYLIGHT.open&&width>.1;
    if(!INDOOR_SNOW.points){if(!emit)return;buildIndoorSnow();}
    const state=INDOOR_SNOW;
    if(!emit&&!state.live)return;
    state.budget=emit?Math.min(20,state.budget+dt*(SNOW.level===2?65:25)*width/4.1):0;
    for(let i=0;i<state.flakes.length;i++){
      const f=state.flakes[i];
      if(!f.alive&&state.budget>=1){
        let t=Math.random()*width,source=sources[0];for(const q of sources){source=q;t-=q.width;if(t<=0)break;}
        const lx=(Math.random()<.5?-1:1)*(source.inner+Math.random()*source.width),lz=(Math.random()-.5)*Math.max(.1,source.depth-.4),c=Math.cos(source.angle),s=Math.sin(source.angle);
        const x=source.cx+lx*c-lz*s,z=source.cz+lx*s+lz*c;
        Object.assign(f,{alive:true,x,y:source.y,z,speed:.65+Math.random()*.55,drift:(Math.random()-.5)*.10,age:0});state.budget-=1;
      }
      if(f.alive){
        f.age+=dt;f.y-=f.speed*dt;f.x+=f.drift*dt;f.z+=Math.sin(f.age*1.3+i)*.07*dt;
        const hit=f.y<5.7&&IND_SOLIDS.some(b=>b.fly&&sphereHitsAABB(f.x,f.y,f.z,.015,b));
        if(f.y<.08||hit)f.alive=false;
      }
      state.positions[i*3]=f.x||0;state.positions[i*3+1]=f.y||0;state.positions[i*3+2]=f.z||0;
      state.alpha[i]=f.alive?Math.min(1,f.age/.35,Math.max(0,f.y/.3))*.85:0;
    }
    state.points.geometry.attributes.position.needsUpdate=true;state.points.geometry.attributes.snowAlpha.needsUpdate=true;
    state.points.material.uniforms.uPx.value=renderer.domElement.height/(2*Math.tan(camera.fov*Math.PI/360));
    state.points.visible=state.live=state.flakes.some(f=>f.alive);
  }
  function snowTick(dt) {
    indoorSnowTick(dt);
    if (SNOW.pts && SNOW.level) {
      const u = SNOW.mat.uniforms;
      u.uT.value += dt * (SNOW.level === 2 ? 1.25 : 1);
      u.uPx.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    }
    const target = SNOW.level ? (SNOW.level === 2 ? 1 : 0.6) : 0;                     // 街道積雪
    if (SNOW.pts && Math.abs(SNOW.acc - target) > 0.002) {
      SNOW.acc += (target - SNOW.acc) * Math.min(1, dt / (SNOW.level ? 40 : 15));
      M.street.color.copy(streetBase).lerp(snowWhite, SNOW.acc);
    }
  }

  /* ================= 行走 ================= */
  const P = {x:STL_START.x,y:0,z:STL_START.z};
  let yaw = Math.PI, pitch = 0.12, camY = EYE, wheelBoost = 0;
  const keys = {};
  const joy = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
  function blockedBy(x, z, lv) {
    for (const c of colliders) if (c.lv === lv && (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < (c.r + 0.3) * (c.r + 0.3)) return true;
    return false;
  }
  function floorsAt(x, z) {
    const out = [];
    if (!industrialWalkBlocked(x, z, 0.001) && !blockedBy(x, z, 0)) out.push(0);
    return out;
  }
  function pickH(list, y) {
    let best = null;
    for (const h of list) if (h <= y + 0.5 && h >= y - 0.5 && (best === null || h > best)) best = h;
    return best;
  }
  function canStand(x, z, y) {
    if (industrialWalkBlocked(x, z, 0.30) || blockedBy(x, z, 0)) return null;
    return 0;
  }
  function stepTo(x, z) {
    const h = canStand(x, z, P.y);
    if (h === null) return false;
    P.x = x; P.z = z; P.y = h; return true;
  }
  /* 撞牆時沿牆滑：依序試原方向、±25°、±50°、±75°（長度乘 cos），曲面牆（中柱、扶牆、欄板、外牆）也滑得動 */
  const SLIDE = [0, 0.44, -0.44, 0.87, -0.87, 1.31, -1.31];
  function slideStep(ax, az) {
    for (const a of SLIDE) {
      const c = Math.cos(a), s = Math.sin(a);
      if (stepTo(P.x + (ax * c - az * s) * c, P.z + (ax * s + az * c) * c)) return true;
    }
    return false;
  }
  let wheelTurn = 1;
  function wheelHeading(dt) {
    const sign = Math.sign(wheelBoost), base = yaw + (sign < 0 ? Math.PI : 0);
    const distance = Math.max(.65, Math.min(1.8, Math.abs(wheelBoost) * .16));
    const clear = angle => {
      for (let d = .06; d <= distance + .001; d += .06)
        if (canStand(P.x - Math.sin(angle) * d, P.z - Math.cos(angle) * d, P.y) === null) return false;
      return true;
    };
    if (clear(base)) return;
    let target = null;
    for (const degrees of [15,30,45,60,75,90,110,135,160,180]) {
      for (const side of [wheelTurn, -wheelTurn]) {
        const turn = side * degrees * Math.PI / 180;
        if (clear(base + turn)) { target = turn; wheelTurn = side; break; }
      }
      if (target !== null) break;
    }
    if (target !== null) yaw += Math.sign(target) * Math.min(Math.abs(target), dt * 3.8);
  }
  function movePlayer(dt) {
    let f = 0, s = 0, mx = 0, mz = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1;
    if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyA || keys.ArrowLeft) s -= 1;
    if (keys.KeyD || keys.ArrowRight) s += 1;
    if (joy.id !== null) { f += -joy.y; s += joy.x; }
    const L = Math.hypot(f, s);
    if (Math.abs(wheelBoost) > .04 && L <= .05) wheelHeading(dt);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    if (L > 0.05) {
      const sp = (keys.ShiftLeft || keys.ShiftRight || L > 0.95 && joy.id !== null ? RUN : SPEED) * Math.min(1, L) * dt;
      f /= L; s /= L;
      mx += (fx * f + rx * s) * sp; mz += (fz * f + rz * s) * sp;
    }
    if (Math.abs(wheelBoost) > 0.04) {                 /* 滾輪：往前／往後滑行（同 La-77） */
      mx += fx * wheelBoost * dt; mz += fz * wheelBoost * dt;
      wheelBoost *= Math.exp(-6 * dt);
    } else wheelBoost = 0;
    const x0 = P.x, z0 = P.z;
    RIDE.cool -= dt;
    const n = Math.ceil(Math.hypot(mx, mz) / 0.06);
    for (let i = 0; i < n; i++) {
      if (!slideStep(mx / n, mz / n)) { break; }
    }
    const moved = Math.hypot(P.x - x0, P.z - z0);
    camY += (P.y + eyeH - camY) * Math.min(1, dt * 12);
    let pupBob = 0;
    if (PUP.on) {                                                                       // 小狗小碎步
      PUP.walk += ((moved > 1e-4 ? 1 : 0) - PUP.walk) * Math.min(1, dt * 8);
      PUP.phase += moved / 0.17 * Math.PI; pupBob = Math.abs(Math.sin(PUP.phase)) * 0.022 * PUP.walk;
    }
    camera.position.set(P.x, camY + pupBob, P.z);
    camera.rotation.set(pitch, yaw, 0);
  }
  function floorLabel() {
    const el = $("floor");
    const t = FLY.on ? "蜂鳥飛行・工業風展廳" : (PUP.on ? "小狗・工業風展廳" : "工業風展廳");
    if (el.textContent !== t) el.textContent = t;
  }

  /* ---------------- 鏡頭移動（點畫、導覽共用） ---------------- */
  let mover = null;
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  const dTmp = new V3();
  function angOf(dir) { const L = dir.length() || 1; return { y: Math.atan2(-dir.x, -dir.z), p: Math.asin(Math.max(-1, Math.min(1, dir.y / L))) }; }
  function flyTo(pos, look, dur, done, arcUp) {
    const from = camera.position.clone();
    const route = indCurve(flyRoute(from, pos));
    camera.getWorldDirection(dTmp);
    const a0 = angOf(dTmp), a1 = angOf(dTmp.subVectors(look, pos));
    let dy = a1.y - a0.y; dy -= Math.round(dy / TAU) * TAU;
    mover = { route, from, to: pos.clone(), y0: a0.y, dy, p0: a0.p, p1: a1.p, t: 0, dur, done, look: look.clone() };
  }
  function moverTick(dt) {
    const m = mover; m.t = Math.min(1, m.t + dt / m.dur);
    const e = ease(m.t), u = 1 - e;
    camera.position.copy(m.route.getPointAt(e));
    const r = ease(Math.min(1, m.t * 1.1));
    camera.rotation.set(m.p0 + (m.p1 - m.p0) * r, m.y0 + m.dy * r, 0);
    if (m.t >= 1) { mover = null; if (m.done) m.done(m); }
  }
  function adoptCamera(look, fy) {
    const d = new V3().subVectors(look, camera.position);
    yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(Math.max(-1, Math.min(1, d.y / d.length())));
    P.x = camera.position.x; P.z = camera.position.z; P.y = fy; camY = camera.position.y;
    camera.rotation.set(pitch, yaw, 0);
  }

  /* ---------------- 看畫 ---------------- */
  let editing = null;
  function openArt(a) {
    stopTour(); stopFly(true); stopRide(true); putDown(true);
    const v = viewSpot(a);
    flyTo(v.pos, v.look, 1.3, () => { adoptCamera(v.look, v.fy); showViewer(a); });
  }
  function showViewer(a) {
    editing = a;
    window.ElectronicDisplay?.select(a);
    const w = a.work;
    $("v-img").src = a.src || "";
    $("v-where").textContent = "工業風展廳・第 " + (a.idx + 1) + " 幅";
    $("v-title").value = w.title; $("v-artist").value = w.artist; $("v-year").value = w.year; $("v-desc").value = w.desc;
    document.querySelectorAll("#v-frames button").forEach((b) => b.classList.toggle("on", b.dataset.f === w.frame));
    $("viewer").classList.add("open");
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function closeViewer() { $("viewer").classList.remove("open"); editing = null; }
  let metaTimer = 0;
  ["title", "artist", "year", "desc"].forEach((k) => {
    $("v-" + k).addEventListener("input", (e) => {
      if (!editing) return;
      editing.work[k] = e.target.value;
      clearTimeout(metaTimer);
      const a = editing;
      metaTimer = setTimeout(() => { saveMeta(); buildArt(a); }, 350);
    });
  });
  document.querySelectorAll("#v-frames button").forEach((b) => b.addEventListener("click", () => {
    if (!editing) return;
    editing.work.frame = b.dataset.f; saveMeta(); buildArt(editing);
    document.querySelectorAll("#v-frames button").forEach((x) => x.classList.toggle("on", x === b));
  }));
  $("v-close").addEventListener("click", closeViewer);
  $("v-replace").addEventListener("click", () => $("file-one").click());
  $("file-one").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (f && editing) { await replaceWith(editing, f); $("v-img").src = editing.src; $("v-title").value = editing.work.title; }
  });
  /* ---------------- 點選 ---------------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function artAt(cx, cy) {
    ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera); ray.far = 40;
    const hits = ray.intersectObjects([...artworks.map((a) => a.canvas).filter(Boolean), ...occluders], false);
    return hits.length && hits[0].object.userData.art ? hits[0].object.userData.art : null;
  }

  /* ---------------- 導覽 ---------------- */
  const TOUR = { on: false, list: [], i: 0, hold: 0 };
  function startTour() {
    stopFly(true); stopRide(true); putDown(true); closeViewer(); hideCover();
    TOUR.on = true; TOUR.i = -2; TOUR.hold = 0; TOUR.cur = null; wheelBoost = 0;
    $("b-tour").classList.add("on"); setLbl("b-tour", "停止導覽");
    const seq = [];
    seq.push({pos:new V3(0,2.2,-2),look:new V3(0,6.7,0),dur:3.2,hold:1.2,arc:false});
    artworks.forEach((a) => { const v = viewSpot(a); seq.push({ pos: v.pos, look: v.look, dur: 2.4, hold: 2.6, art: a, fy: v.fy }); });
    seq.push({pos:new V3(STL_START.x,EYE,STL_START.z),look:new V3(0,2,0),dur:3,hold:1.5,fy:0});
    TOUR.list = seq; TOUR.i = 0;
    nextStop();
  }
  function nextStop() {
    if (!TOUR.on) return;
    caption(null);
    // Bound work per frame; route failure never escapes the animation loop.
    for (let attempt = 0; attempt < 1; attempt++) {
      const s = TOUR.list[TOUR.i];
      if (!s) { stopTour(true); return; }
      try {
        flyTo(s.pos, s.look, s.dur, () => {
          if (!TOUR.on) return;
          if (s.art) caption(s.art);
          TOUR.hold = Math.max(.05, s.hold || 0); TOUR.cur = s;
        }, s.arc);
      } catch (error) {
        console.warn('Skipping unavailable tour stop', TOUR.i, error);
        TOUR.i++; TOUR.hold = 0;
      }
    }
  }
  function tourTick(dt) {
    if (mover) return;
    if (TOUR.hold > 0) { TOUR.hold -= dt; if (TOUR.hold <= 0) { TOUR.i++; nextStop(); } }
    else nextStop();
  }
  function stopTour(finished) {
    if (!TOUR.on) return;
    TOUR.on = false; mover = null; caption(null);
    $("b-tour").classList.remove("on"); setLbl("b-tour", "導覽");
    camera.getWorldDirection(dTmp);
    adoptCamera(camera.position.clone().add(dTmp), 0);
    TOUR.cur = null; TOUR.hold = 0;
    if (finished) toast("導覽結束");
  }
  function caption(a) {
    const el = $("caption");
    if (!a) { el.classList.remove("show"); return; }
    el.innerHTML = "";
    el.append(document.createTextNode(a.work.title));
    const sm = document.createElement("small"); sm.textContent = [a.work.artist, a.work.year].filter(Boolean).join("・"); el.append(sm);
    el.classList.add("show");
    $("hint").style.opacity = "0";
  }
  function goFloor(lv, instant) {
    const pos = new V3(STL_START.x,EYE,STL_START.z),look=new V3(0,2.2,0);
    const fin = () => adoptCamera(look, 0);
    if (instant) { camera.position.copy(pos); fin(); } else { stopTour(); stopFly(true); stopRide(true); flyTo(pos, look, 1.4, fin); }
  }

  /* ================= 搭樓梯（手扶梯式自動上下樓） =================
     觸發：走上樓梯（踏上第一階以上）、滑鼠點樓梯／入口金線、按 G 或控制台按鈕。
     1F → 自動沿外圈走到樓梯口 → 沿螺旋等速上升 → 平台 → 天橋 → 2F 迴廊；2F 反向。
     途中滑鼠自由轉頭（1.4 秒沒動滑鼠，視線自動轉回前進方向）；W／S 或滾輪換方向、按住同方向加速；A／D 跨出停下。 */
  const RIDE = { on: false, dir: 1, curve: null, L: 0, s: 0, v: 0, cool: 0 };
  let lookT = -1e9;
  function startRide() { /* 單層展廳沒有樓梯：保留介面相容的空操作 */ }
  function endRideUI() { RIDE.on = false; setLbl("b-ride", "搭樓梯 上／下樓"); $("b-ride").classList.remove("on"); }
  function stopRide(silent) {
    if (!RIDE.on) return;
    endRideUI(); RIDE.cool = 1.0;
    const list = floorsAt(P.x, P.z);
    let h = pickH(list, P.y);
    if (h === null && list.length) h = list.reduce((b, v) => (Math.abs(v - P.y) < Math.abs(b - P.y) ? v : b));
    if (h !== null) P.y = h;
    if (!silent) toast("已跨出樓梯");
  }
  /* ================= 小狗看畫模式 =================
     J 切換：視高 0.42 m、視野加寬、小碎步。走道上面向一幅畫（4 m 內）按 F 或點畫叫兩聲（1.6 秒內）→ 有人把你抱起來，
     舉到畫前約 1.5 m、畫中心略低的高度，隨呼吸輕輕晃；可用滑鼠轉頭看。按移動鍵、右鍵或 Esc＝放下來。 */
  const PUP = { on: false, barks: [], held: null, lifting: false, from: null, walk: 0, phase: 0, hintT: 0, hintArt: null, told: false };
  function woof() {
    const ctx = ensureCtx(); if (!ctx) return;
    const t = ctx.currentTime + 0.01, f0 = 560 + Math.random() * 90;
    const out = ctx.createGain(); out.gain.value = 0.55; out.connect(ctx.destination);
    const o = ctx.createOscillator(), g = ctx.createGain(), b1 = ctx.createBiquadFilter(), b2 = ctx.createBiquadFilter(), g2 = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f0 * 0.75, t); o.frequency.linearRampToValueAtTime(f0 * 1.2, t + 0.035); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.17);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.012); g.gain.exponentialRampToValueAtTime(0.3, t + 0.07); g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    b1.type = "bandpass"; b1.frequency.value = 1150; b1.Q.value = 1.6;                     // 口腔共鳴（兩個共振峰）
    b2.type = "bandpass"; b2.frequency.value = 2600; b2.Q.value = 3; g2.gain.value = 0.45;
    o.connect(g); g.connect(b1); b1.connect(out); g.connect(b2); b2.connect(g2); g2.connect(out);
    const nb = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.2), ctx.sampleRate), nd = nb.getChannelData(0);   // 氣音
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const ns = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    ns.buffer = nb; nf.type = "bandpass"; nf.frequency.value = 1600; nf.Q.value = 0.8;
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.35, t + 0.01); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    ns.connect(nf); nf.connect(ng); ng.connect(out);
    o.start(t); o.stop(t + 0.24); ns.start(t); ns.stop(t + 0.2);
    o.onended = () => { try { out.disconnect(); } catch (e) {} };
  }
  /* ---- 小狗自己逛：沿走道走約 3 幅畫的距離（2～4 幅，多半同方向），然後隨機做一件事：
          ① 看畫（80%，走到隔壁那幅就看；實測每分鐘約 2.8 次，為原本 2 倍）：抬頭 → 汪 → 汪汪 → 被抱起來（空白鍵放下）
          ② 看窗外（10%）：走到窗前，前腳搭上窗台站起來往外看（下雪時會興奮地叫）
          ③ 聞聞家具（10%）：走到長椅或仙人掌盆栽旁，低頭嗅嗅
          每層做 4～6 件事後自己搭樓梯換層。按 W A S D 可暫時自己走，放手 6 秒後繼續。 ---- */
  const AUTO = { pArt: 0.8, artK: [1, 1], on: false, phase: "plan", t: 0, curve: null, L: 0, s: 0, v: 0, art: null, stop: null, lv: -1, quota: 5, visits: 0, manual: 0, last: -1, lastF: null, dir: 1, b1: false, b2: false, rise: 0, lean: 0, furn: null };
  const PUP_V = 1.5;
  function turnTo(ty, tp, rate, dt) {
    let d = ty - yaw; d -= Math.round(d / TAU) * TAU;
    yaw += d * Math.min(1, dt * rate); pitch += (tp - pitch) * Math.min(1, dt * rate);
  }
  function autoPlan() {
    const candidates=artworks.filter(a=>a.idx!==AUTO.last);
    const a=candidates[(Math.random()*candidates.length)|0],v=viewSpot(a);
    try {AUTO.curve=indCurve(indPath(new V3(P.x,0,P.z),new V3(v.pos.x,0,v.pos.z),true));}
    catch(e){AUTO.phase="pause";AUTO.t=0;return;}
    AUTO.stop={kind:"art",art:a};AUTO.art=a;AUTO.last=a.idx;AUTO.L=AUTO.curve.getLength();
    AUTO.s=0;AUTO.v=0;AUTO.t=0;AUTO.b1=AUTO.b2=false;AUTO.phase="walk";
  }
  function autoCam(dt, bob) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    camY += (P.y + eyeH + AUTO.rise - camY) * Math.min(1, dt * 8);
    camera.position.set(P.x + fx * AUTO.lean, camY + bob, P.z + fz * AUTO.lean); camera.rotation.set(pitch, yaw, 0);
  }
  function autoTick(dt) {
    const mv = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].some((c) => keys[c]) || joy.id !== null || Math.abs(wheelBoost) > 0.04;
    if (mv) { if (AUTO.manual <= 0) tip("pupman", "自己走一下・放手 6 秒後小狗會繼續自己逛"); AUTO.manual = 6; AUTO.rise = AUTO.lean = 0; }
    if (AUTO.manual > 0) { AUTO.manual -= dt; movePlayer(dt); if (AUTO.manual <= 0) AUTO.phase = "plan"; return; }
    const mouse = performance.now() - lookT < 1400;
    if (AUTO.phase === "held") { AUTO.phase = "pause"; AUTO.t = 0; }
    if (AUTO.phase === "plan") { autoPlan(); if (RIDE.on) return; }
    if (AUTO.phase === "pause") { AUTO.t += dt; AUTO.rise += (0 - AUTO.rise) * Math.min(1, dt * 6); AUTO.lean *= 1 - Math.min(1, dt * 6); autoCam(dt, 0); if (AUTO.t > 1.2) AUTO.phase = "plan"; return; }
    if (AUTO.phase === "walk") {
      const vcap = Math.sqrt(2 * 1.2 * Math.max(0, AUTO.L - AUTO.s)) + 0.05;
      AUTO.v += (Math.min(PUP_V, vcap) - AUTO.v) * Math.min(1, dt * 3);
      AUTO.s = Math.min(AUTO.L, AUTO.s + AUTO.v * dt);
      const w = AUTO.s / AUTO.L, q = AUTO.curve.getPointAt(w), tg = AUTO.curve.getTangentAt(Math.min(0.999, w));
      const moved = Math.hypot(q.x - P.x, q.z - P.z);
      P.x = q.x; P.z = q.z; P.y = q.y;
      if (!mouse && Math.hypot(tg.x, tg.z) > 0.05) turnTo(Math.atan2(-tg.x, -tg.z), 0.1, 3, dt);
      PUP.walk += ((moved > 1e-4 ? 1 : 0) - PUP.walk) * Math.min(1, dt * 8);
      PUP.phase += moved / 0.17 * Math.PI;
      autoCam(dt, Math.abs(Math.sin(PUP.phase)) * 0.022 * PUP.walk);
      if (AUTO.s >= AUTO.L - 1e-3) { AUTO.phase = AUTO.stop.kind === "art" ? "look" : AUTO.stop.kind; AUTO.t = 0; }
      return;
    }
    const st = AUTO.stop; AUTO.t += dt; const t = AUTO.t;
    if (AUTO.phase === "look") {                                                               // ① 看畫
      const a = st.art, d = new V3().subVectors(a.center, camera.position);
      if (!mouse) turnTo(Math.atan2(-d.x, -d.z), Math.asin(Math.max(-1, Math.min(1, d.y / d.length()))), 2.5, dt);
      autoCam(dt, 0);
      if (t > 1.1 && !AUTO.b1) { AUTO.b1 = true; woof(); bubble("汪！"); }
      if (t > 1.7 && !AUTO.b2) { AUTO.b2 = true; woof(); setTimeout(woof, 170); bubble("汪汪！"); }
      if (t > 2.3) { AUTO.visits++; AUTO.phase = "held"; pickUp(a); }
      return;
    }
  }
  function bubble(txt) { const el = $("bark"); el.textContent = txt; el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }
  function pupTarget() {
    const lv = P.y > F2 - 0.3 ? 1 : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best = null, bd = 1e9;
    for (const a of artworks) {
      if (a.slot.lv !== lv || !a.center) continue;
      const dx = a.center.x - P.x, dz = a.center.z - P.z, d = Math.hypot(dx, dz);
      if (d > 4.2 || d < 0.3) continue;
      if ((dx * fx + dz * fz) / d < 0.5) continue;                                   // 大致面向那幅畫
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }
  function setPuppy(on) {
    PUP.on = on; eyeH = on ? PUP_EYE : EYE;
    if (!on && PUP.held) putDown(true);
    camera.fov = on ? 80 : 70; camera.updateProjectionMatrix();
    setLbl("b-pup", on ? "小狗模式：開（J 關）" : "小狗看畫模式"); $("b-pup").classList.toggle("on", on);
    $("b-woof").disabled = !on;
    if (on) { stopFly(); stopTour(); if (!exploring) hideCover(); }
    AUTO.on = on; AUTO.phase = "plan"; AUTO.lv = -1; AUTO.manual = 0; AUTO.last = -1;
    if (on) tip("pup", "小狗模式：小狗會自己逛，被抱起來時按 空白鍵 放下");
  }
  function bark() {
    if (!PUP.on) return;
    woof();
    if (PUP.lifting) return;
    if (PUP.held) { bubble("汪～"); return; }
    const now = performance.now();
    PUP.barks = PUP.barks.filter((t) => now - t < 1600); PUP.barks.push(now);
    const a = pupTarget();
    if (!a) { bubble("汪！"); tip("bark0", "走到走道上的畫前、面向畫再叫"); return; }
    if (PUP.barks.length >= 2) {
      PUP.barks = []; bubble("汪汪！");
      setTimeout(() => { setTimeout(woof, 0); pickUp(a); }, 260);
    } else { bubble("汪！"); tip("bark1", "再叫一聲，就會有人抱你起來看畫"); }
  }
  function pickUp(a) {
    if (mover || PUP.held || PUP.lifting) return;
    stopRide(true);
    const { phi, fy } = a.slot, d = Math.max(1.5, Math.max(a.W, a.H) * 1.0), r = R_WALL - d;
    const pos = viewSpot(a).pos; pos.y = HANG - 0.12; const look = a.center.clone().add(new V3(0, -0.08, 0));
    PUP.from = { x: P.x, z: P.z, fy }; PUP.lifting = true; $("pup-hint").classList.remove("show");
    const token = PUP.token = (PUP.token || 0) + 1;
    flyTo(pos, look, 1.9, () => {
      if (!PUP.lifting || token !== PUP.token) return;                              // 中途被取消
      PUP.lifting = false;
      const dd = new V3().subVectors(look, pos); yaw = Math.atan2(-dd.x, -dd.z); pitch = Math.asin(dd.y / dd.length());
      PUP.held = { art: a, base: pos.clone(), fy, t: 0 }; AUTO.phase = "held";
      caption(a);
      tip("held", "被抱起來看畫了・8 秒後自動跳下・空白鍵可提前放下");
    }, false);
  }
  function heldTick(dt) {
    const H = PUP.held; if (!H) return; H.t += dt;
    if (H.t >= 8) { putDown(); return; }
    const k = Math.min(1, H.t / 0.8), t = H.t;
    /* 看畫 8 秒後自動放下，仍可按空白鍵提前放下。 */
    camera.position.set(H.base.x + Math.sin(t * 0.7) * 0.012 * k, H.base.y + Math.sin(t * 1.35) * 0.018 * k, H.base.z + Math.cos(t * 0.55) * 0.01 * k);   // 抱著的人在呼吸
    camera.rotation.set(pitch + Math.sin(t * 0.9) * 0.004 * k, yaw + Math.sin(t * 0.5) * 0.006 * k, Math.sin(t * 0.6) * 0.012 * k);
  }
  function putDown(instant) {
    const H = PUP.held; if (!H && !PUP.lifting) return;
    const wasLifting = PUP.lifting;
    PUP.held = null; PUP.lifting = false; PUP.token = (PUP.token || 0) + 1; caption(null);
    if (instant) { if (wasLifting) mover = null; return; }
    if (!H) { mover = null; camY = camera.position.y; return; }                      // 抬到一半就放：直接回地面（camY 會緩降）
    const c = camera.position, back = 0.5, r = Math.hypot(c.x, c.z), k = (r - back) / r;
    let x = c.x * k, z = c.z * k;
    if (canStand(x, z, H.fy) === null) { x = PUP.from.x; z = PUP.from.z; }
    const look = H.art.center.clone();
    flyTo(new V3(x, H.fy + eyeH, z), look, 1.3, () => { adoptCamera(look, H.fy); }, false);
    bubble("汪♪");
  }
  function pupTick(dt) {                                                              // 畫前提示
    const el = $("pup-hint");
    if (!PUP.on || PUP.held || PUP.lifting || mover || !exploring || editing || TOUR.on || FLY.on || RIDE.on || (AUTO.on && AUTO.manual <= 0)) { el.classList.remove("show"); return; }
    PUP.hintT -= dt; if (PUP.hintT > 0) return; PUP.hintT = 0.2;
    const a = pupTarget();
    if (a !== PUP.hintArt) { PUP.hintArt = a; if (a) { PUP.hintN = (PUP.hintN || 0) + 1; el.textContent = `「${a.work.title}」太高了…按 F 叫兩聲，請人抱你起來看`; } }
    el.classList.toggle("show", !!a && PUP.hintN <= 2);
  }

  /* ================= 蜂鳥飛行 =================
     自動：隨機挑畫（洗牌，30 幅輪完才重洗，不連續重複），每一幅分三段：
           ① 衝刺：沿迴廊外圈弧線飛過去（換樓層走樓梯對面的中庭上空爬升／俯衝），邊飛邊看前方，快到時轉頭看畫
           ② 前進看：湊近到畫前約 1.3 m，懸停細看（顯示畫名）
           ③ 後退：面向畫往後退回迴廊中段，稍停，再衝向下一幅；偶爾先飛上玻璃圓頂下晃一下
     手動：W A S D／方向鍵／搖桿＝朝視線方向飛（含上下），Space／R 上升、C／F 下降、Shift 加速、滾輪衝刺；
           滑鼠或拖曳轉視角；放手 6 秒後自動續飛。H 或 Esc 結束並降落到腳下的樓層。 */
  const FLY = { on: false, order: lsGet("stl-gallery-flyorder") === "step" ? "step" : "random", seqIdx: -1, hist: [], domeDone: false, queue: [], seg: null, bag: [], last: -1, visits: 0, domeAgo: 0, hold: 0, held: 0, t: 0, manual: 0, told: false, base: new V3(), look: new V3(), vel: new V3() };
  const FLY_IDLE = 6;
  const FLY_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyR", "KeyC", "KeyF"];
  function pickArt(dir = 1) {
    const N = artworks.length;
    if (FLY.order === "step") { FLY.seqIdx = ((FLY.seqIdx + dir) % N + N) % N; return artworks[FLY.seqIdx]; }
    if (dir < 0 && FLY.hist.length >= 2) { FLY.hist.pop(); return artworks[FLY.hist[FLY.hist.length - 1]]; }
    if (!FLY.bag.length) {
      FLY.bag = artworks.filter(a=>!a.tourPending).map(a=>a.idx);
      if(!FLY.bag.length)FLY.bag=artworks.map(a=>a.idx);
      for (let i = FLY.bag.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [FLY.bag[i], FLY.bag[j]] = [FLY.bag[j], FLY.bag[i]]; }
      if (FLY.bag[FLY.bag.length - 1] === FLY.last && FLY.bag.length > 1) FLY.bag.unshift(FLY.bag.pop());
    }
    const i = FLY.bag.pop(); FLY.last = i;
    FLY.hist.push(i); if (FLY.hist.length > 60) FLY.hist.shift();
    return artworks[i];
  }
  function nearestArt() {
    const c = camera.position, lv = c.y > F2 - 0.3 ? 1 : 0;
    let best = 0, bd = Infinity;
    artworks.forEach((a) => { const d = c.distanceTo(viewSpot(a).pos); if (d < bd) { bd = d; best = a.idx; } });
    return best;
  }
  function setFlyOrder(o, say) {
    FLY.order = o; lsSet("stl-gallery-flyorder", o);
    setLbl("b-flyord", "蜂鳥順序：" + (o === "step" ? "逐步" : "隨機"));
    if (o === "step") { FLY.seqIdx = FLY.last >= 0 ? FLY.last : nearestArt() - 1; FLY.domeDone = false; }
    if (say) toast(o === "step" ? `蜂鳥順序：逐步（1 → ${artworks.length} 依序）` : "蜂鳥順序：隨機");
  }
  function flyJump(dir) {                               /* 上一幅／下一幅：立刻改飛過去 */
    if (!FLY.on) { startFly(); return; }
    FLY.manual = 0; FLY.seg = null; FLY.hold = 0; caption(null);
    if(queueFlyVisit(dir))flySeg(FLY.queue.shift());
  }
  function flySegmentBox(a,b,lo,hi,r){
    let enter=0,exit=1;
    for(let k=0;k<3;k++){const d=b[k]-a[k],min=lo[k]-r,max=hi[k]+r;
      if(Math.abs(d)<1e-10){if(a[k]<min||a[k]>max)return false;continue;}
      let t0=(min-a[k])/d,t1=(max-a[k])/d;if(t0>t1)[t0,t1]=[t1,t0];enter=Math.max(enter,t0);exit=Math.min(exit,t1);if(enter>exit)return false;
    }return true;
  }
  function flyClear(a,b){
    // The imported Hex footprint is convex and rectangular: exact swept-box tests
    // avoid thousands of per-centimetre collision samples on the rendering thread.
    if(!['custom','pdf-backdrop'].includes(GEN_PROJECT.modelMode))return indClear(a,b);
    const key=STL_PLAN.flat().join(',');let rect=flyClear.rectCache;
    if(!rect||rect.key!==key){const xs=STL_PLAN.map(p=>p[0]),zs=STL_PLAN.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);let area=0;STL_PLAN.forEach((p,i)=>{const q=STL_PLAN[(i+1)%STL_PLAN.length];area+=p[0]*q[1]-q[0]*p[1];});rect={key,x0,x1,z0,z1,valid:Math.abs(Math.abs(area)/2-(x1-x0)*(z1-z0))<.001&&STL_PLAN.every(([x,z])=>Math.abs(x-x0)<.001||Math.abs(x-x1)<.001||Math.abs(z-z0)<.001||Math.abs(z-z1)<.001)};flyClear.rectCache=rect;}
    if(!rect.valid)return indClear(a,b);
    const r=Math.min(.38,Math.max(.08,Math.min(a.y,b.y)-.29));
    for(const p of [a,b])if(p.x-r<rect.x0||p.x+r>rect.x1||p.z-r<rect.z0||p.z+r>rect.z1||p.y-r<IND_ROOM.minY||p.y+r>IND_ROOM.maxY)return false;
    for(const wall of IND_SOLIDS){if(!wall.fly||Math.min(a.y,b.y)-r>wall.maxY||Math.max(a.y,b.y)+r<wall.minY)continue;
      let start,end,lo,hi;
      if(wall.layoutCircle)return indClear(a,b);
      if(wall.layoutId){const c=Math.cos(wall.layoutAngle),s=Math.sin(wall.layoutAngle),local=p=>[(p.x-wall.cx)*c+(p.z-wall.cz)*s,p.y,-(p.x-wall.cx)*s+(p.z-wall.cz)*c];start=local(a);end=local(b);lo=[-wall.halfW,wall.minY,-wall.halfD];hi=[wall.halfW,wall.maxY,wall.halfD];}
      else{start=[a.x,a.y,a.z];end=[b.x,b.y,b.z];lo=[wall.minX,wall.minY,wall.minZ];hi=[wall.maxX,wall.maxY,wall.maxZ];}
      if(flySegmentBox(start,end,lo,hi,r))return false;
    }return true;
  }
  function flyOverWallHeight(){
    if(!['custom','pdf-backdrop'].includes(GEN_PROJECT.modelMode)||ARCH.ceiling)return null;
    const top=Math.max(0,...IND_SOLIDS.filter(b=>b.fly).map(b=>b.maxY));
    const y=Math.max(EYE+.5,top+.55);return y<=IND_ROOM.maxY-.42?y:null;
  }
  function flyRoute(from,to){
    if(flyClear(from,to))return [from.clone(),to.clone()];
    const y=flyOverWallHeight();
    if(y!==null){const up=from.clone(),across=to.clone();up.y=across.y=Math.max(y,from.y,to.y);
      const points=[from.clone(),up,across,to.clone()];
      if(points.slice(1).every((p,i)=>flyClear(points[i],p)))return points.filter((p,i)=>!i||p.distanceTo(points[i-1])>.001);
    }
    return indPath(from,to,false,40);
  }
  function planVisit(a) {
    const v=viewSpot(a),look=a.center.clone(),normal=new V3(Math.sin(a.slot.ry),0,Math.cos(a.slot.ry));
    if(industrialFlyBlocked(v.pos.x,v.pos.y,v.pos.z,.38))throw Error('作品觀看位置受阻');
    // A close-up stays on the same clear side of the wall; it must never force a detour.
    const distance=Math.hypot(v.pos.x-a.center.x,v.pos.z-a.center.z)*.9,near=a.center.clone().addScaledVector(normal,distance);near.y=v.pos.y;
    const close=flyClear(v.pos,near)?near:v.pos.clone(),back=v.pos.clone();
    if(!flyClear(close,back))back.copy(v.pos);
    return [{pts:flyRoute(camera.position,v.pos),follow:true,look:v.look,speed:3.1,hold:1,art:a,cap:true},
      {pts:[v.pos.clone(),close.clone()],look,dur:2.3,hold:3,art:a,keepCap:true,near:true},
      {pts:[close.clone(),back.clone()],look,dur:2.5,hold:.8}];
  }
  function planDome() {
    const y=flyOverWallHeight(),target=new V3(STL_ROOF.cx,y??4.4,STL_ROOF.cz);
    return [{pts:flyRoute(camera.position,target),follow:true,look:new V3(STL_ROOF.cx,(y??4.4)+1,STL_ROOF.cz),speed:2.5,hold:2.6}];
  }
  function flySeg(step) {
    const curve = indCurve(step.pts);
    const L = curve.getLength();
    camera.getWorldDirection(dTmp);
    FLY.seg = { curve, L, t: 0, dur: step.dur || Math.max(1.6, Math.min(14, 1.2 + L / step.speed)), step, look0: camera.position.clone().addScaledVector(dTmp, 3) };
    if (!step.keepCap) caption(null);
  }
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lookTmp = new V3(), aheadTmp = new V3();
  function segTick(dt) {
    const g = FLY.seg, st = g.step;
    g.t = Math.min(1, g.t + dt / g.dur);
    const u = 0.5 - Math.cos(Math.PI * g.t) / 2, p = g.curve.getPointAt(u), w = Math.sin(Math.PI * g.t) * (st.follow ? 1 : 0.4);   // 正弦緩入緩出，較優雅
    camera.position.set(p.x + Math.sin(FLY.t * 1.9) * 0.05 * w, p.y + Math.sin(FLY.t * 2.3) * 0.06 * w, p.z + Math.cos(FLY.t * 1.6) * 0.05 * w);
    if (st.follow) {                                                                    // 看前方 → 快到時轉頭看目標
      g.curve.getPointAt(Math.min(1, u + 0.12), aheadTmp);
      if (aheadTmp.distanceTo(p) < 0.4) aheadTmp.copy(st.look);
      lookTmp.copy(g.look0).lerp(aheadTmp, smooth(0, 0.3, g.t)).lerp(st.look, smooth(0.5, 1, g.t));
    } else lookTmp.copy(g.look0).lerp(st.look, smooth(0, 0.35, g.t));
    camera.lookAt(lookTmp);
    if (g.t >= 1) {
      FLY.seg = null;
      FLY.base.copy(g.curve.getPointAt(1)); FLY.look.copy(st.look); FLY.hold = st.hold; FLY.held = 0;
      if (st.cap && st.art) caption(st.art);
    }
  }
  function queueFlyVisit(dir=1){
    FLY.failedUntil=FLY.failedUntil||new Map();
    for(let attempt=0;attempt<Math.min(6,artworks.length);attempt++){
      const a=pickArt(dir);if(!a)break;
      if((FLY.failedUntil.get(a.idx)||0)>FLY.t)continue;
      try{const steps=planVisit(a);if(!steps.length)continue;FLY.queue=steps;FLY.last=a.idx;FLY.visits++;return true;}
      catch(error){FLY.failedUntil.set(a.idx,FLY.t+30);}
    }
    stopFly(true);toast('目前找不到可通行的導覽路線，已暫停蜂鳥；可換一個位置後再開啟。');return false;
  }
  function flyNextStep() {
    if (!FLY.queue.length) {
      FLY.domeAgo++;
      const dome=FLY.order==='step'?(FLY.seqIdx===artworks.length-1&&!FLY.domeDone):(FLY.visits>2&&FLY.domeAgo>4&&Math.random()<.18);
      if(dome){try{FLY.queue=planDome();FLY.domeDone=true;FLY.domeAgo=0;}catch(error){FLY.queue=[];}}
      if(!FLY.queue.length){FLY.domeDone=false;if(!queueFlyVisit())return;}
    }
    const step=FLY.queue.shift();if(step)flySeg(step);
  }
  function hover(dt) {
    FLY.held += dt;
    const t = FLY.t, k = Math.min(1, FLY.held / 0.5);
    camera.position.set(FLY.base.x + Math.sin(t * 1.1) * 0.04 * k, FLY.base.y + (Math.sin(t * 1.5) * 0.04 + Math.sin(t * 0.6) * 0.025) * k, FLY.base.z + Math.cos(t * 1.3) * 0.04 * k);
    camera.lookAt(FLY.look);
    camera.rotation.z = Math.sin(t * 0.8) * 0.01 * k;
  }
  function flyOK(x, y, z) {
    return !industrialFlyBlocked(x, y, z, 0.26);
  }

  function enterManual() {
    if (!FLY.on) return;
    if (FLY.manual <= 0) {
      mover = null; FLY.seg = null; FLY.queue = []; caption(null); FLY.hold = 0; FLY.vel.set(0, 0, 0);
      camera.getWorldDirection(dTmp); const a = angOf(dTmp);
      yaw = a.y; pitch = Math.max(-1.3, Math.min(1.35, a.p));
      camera.rotation.set(pitch, yaw, 0);
      tip("flyman", "手動飛行：W A S D 朝視線方向飛・Space／C 升降・放手 6 秒自動續飛");
    }
    FLY.manual = FLY_IDLE;
  }
  function manualFly(dt) {
    let f = 0, s = 0, u = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1;
    if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyA || keys.ArrowLeft) s -= 1;
    if (keys.KeyD || keys.ArrowRight) s += 1;
    if (keys.Space || keys.KeyR) u += 1;
    if (keys.KeyC || keys.KeyF) u -= 1;
    if (joy.id !== null) { f += -joy.y; s += joy.x; }
    const act = Math.hypot(f, s, u) > 0.05 || Math.abs(wheelBoost) > 0.04 || ptrs.size > 0;
    FLY.manual = act ? FLY_IDLE : FLY.manual - dt;
    const cp = Math.cos(pitch), fx = -Math.sin(yaw) * cp, fy = Math.sin(pitch), fz = -Math.cos(yaw) * cp, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let vx = fx * f + rx * s, vy = fy * f + u, vz = fz * f + rz * s;
    const L = Math.hypot(vx, vy, vz);
    if (L > 0.001) { const sp = (keys.ShiftLeft || keys.ShiftRight ? 6.8 : 3.6) * Math.min(1, Math.hypot(f, s, u)) / L; vx *= sp; vy *= sp; vz *= sp; }
    const k = 1 - Math.exp(-7 * dt), V = FLY.vel;
    V.x += (vx - V.x) * k; V.y += (vy - V.y) * k; V.z += (vz - V.z) * k;
    let dx = V.x * dt, dy = V.y * dt, dz = V.z * dt;
    if (Math.abs(wheelBoost) > 0.04) { dx += fx * wheelBoost * dt; dy += fy * wheelBoost * dt; dz += fz * wheelBoost * dt; wheelBoost *= Math.exp(-6 * dt); }
    else wheelBoost = 0;
    const c = camera.position, n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.08));
    for (let i = 0; i < n; i++) {
      const ax = dx / n, ay = dy / n, az = dz / n, free = !flyOK(c.x, c.y, c.z);   // 卡在不合法位置時放行，才不會被困住
      if (free || flyOK(c.x + ax, c.y + ay, c.z + az)) { c.x += ax; c.y += ay; c.z += az; }
      else if (flyOK(c.x + ax, c.y, c.z + az)) { c.x += ax; c.z += az; V.y *= 0.5; }
      else if (flyOK(c.x, c.y + ay, c.z)) { c.y += ay; V.x *= 0.5; V.z *= 0.5; }
      else { V.multiplyScalar(0.3); wheelBoost = 0; break; }
    }
    camera.rotation.set(pitch, yaw, 0);
    if (FLY.manual <= 0) resumeAuto();
  }
  function resumeAuto() {
    FLY.manual = 0; FLY.vel.set(0, 0, 0); FLY.queue = []; FLY.seg = null;
    if (FLY.order === "step") { FLY.seqIdx = nearestArt() - 1; FLY.domeDone = false; }   // 逐步：從最近的一幅接著看
    flyNextStep();
  }
  function flyTick(dt) {
    FLY.t += dt;
    if (FLY.manual > 0) { manualFly(dt); return; }
    const jm = joy.id !== null && Math.hypot(joy.x, joy.y) > 0.15;
    if (jm || FLY_KEYS.some((k) => keys[k]) || Math.abs(wheelBoost) > 0.04) { enterManual(); manualFly(dt); return; }
    if (FLY.seg) { segTick(dt); return; }
    hover(dt); FLY.hold -= dt;
    if (FLY.hold <= 0) flyNextStep();
  }
  function startFly() {
    if (!artworks.length || artworks.some((a) => !a.center)) return;
    closeViewer(); stopTour(); stopRide(true); putDown(true); hideCover();
    FLY.on = true; FLY.manual = 0; FLY.hold = 0; FLY.t = 0; FLY.queue = []; FLY.seg = null; FLY.visits = 0; FLY.domeAgo = 0;
    $("b-fly").classList.add("on"); setLbl("b-fly", "停止蜂鳥");
    FLY.hist = []; FLY.failedUntil=new Map();
    tip("fly", "蜂鳥飛行・O 隨機／逐步・, . 上／下一幅・H 或 Esc 結束");
    resumeAuto();
  }
  function landFromFly() {
    const c = camera.position, list = floorsAt(c.x, c.z).filter((h) => h <= c.y - 0.3);
    const h = list.length ? Math.max(...list) : null;
    if (h !== null && canStand(c.x, c.z, h) !== null) {
      P.x = c.x; P.z = c.z; P.y = h; camY = c.y;
      camera.getWorldDirection(dTmp); const a = angOf(dTmp);
      yaw = a.y; pitch = Math.max(-1.3, Math.min(1.35, a.p));
      camera.rotation.set(pitch, yaw, 0);
    } else goFloor(c.y > F2 - 0.3 ? 1 : 0, true);
  }
  function stopFly(noLand) {
    if (!FLY.on) return;
    FLY.on = false; FLY.manual = 0; FLY.hold = 0; FLY.seg = null; FLY.queue = []; mover = null; caption(null);
    $("b-fly").classList.remove("on"); setLbl("b-fly", "蜂鳥飛行");
    if (noLand) return;
    landFromFly();
  }

  /* ================= 介面 ================= */
  function toast(t) { const el = $("toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2200); }
  let exploring = false;
  const TIPS = new Set();                              // 提示字幕：每種只在第一次出現
  function tip(k, t) { if (TIPS.has(k)) return; TIPS.add(k); toast(t); }
  function setLbl(id, t) { const el = $(id); if (!el) return; const sp = el.querySelector(".lb"); if (sp) sp.textContent = t; else el.textContent = t; }
  function hideCover() { document.body.classList.remove("oncover"); $("cover").classList.add("hide"); exploring = true; lockMouse(); setTimeout(() => { $("hint").style.opacity = "0"; TIPS.add("hint"); }, 7000); }
  function showCover() { stopTour(); stopFly(true); stopRide(true); putDown(true); closeViewer(); if (document.pointerLockElement) document.exitPointerLock(); $("cover").classList.remove("hide"); document.body.classList.add("oncover"); exploring = false; if (!TIPS.has("hint")) $("hint").style.opacity = "1"; }
  $("enter").addEventListener("click", hideCover);
  $("tour-go").addEventListener("click", startTour);
  $("b-tour").addEventListener("click", () => TOUR.on ? stopTour() : startTour());
  $("b-light").addEventListener("click", () => setMode(mode + 1));
  $("b-1f").addEventListener("click", () => goFloor(0));
  $("b-2f").addEventListener("click", () => goFloor(1));
  $("b-home").addEventListener("click", showCover);
  $("fly-go").addEventListener("click", startFly);
  $("b-fly").addEventListener("click", () => FLY.on ? stopFly() : startFly());
  $("share-view").addEventListener("click", () => exportShare("view"));
  $("share-fly").addEventListener("click", () => exportShare("fly"));
  /* ================= 圖片匯入（檔名「01_名稱」對位，同 La-77） ================= */
  const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
  const SHEET_EXT = /\.(xlsx|csv|tsv)$/i;
  const DEFAULT_TITLE = /^作品[一二三四五六七八九十]+$/;
  let busy = false;
  function setProgress(t, warn) {
    const el = $("load-msg"); el.textContent = t || ""; el.classList.toggle("warn", !!warn);
    if (exploring && t) toast(t);
  }
  function setBusy(on) { busy = on; document.querySelectorAll(".busy").forEach((b) => b.classList.toggle("wait", on)); }
  async function normalizeUpload(file) {            /* 過大的圖先縮到 2048（iPad 不爆記憶體） */
    const u = URL.createObjectURL(file), img = await texLoader(u);
    if (!img) { URL.revokeObjectURL(u); throw new Error("IMG"); }
    const s = Math.min(1, 2048 / Math.max(img.width, img.height));
    if (s >= 1) return { blob: file, url: u };
    const c = cv(Math.round(img.width * s), Math.round(img.height * s));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return { blob, url: URL.createObjectURL(blob) };
  }
  async function hangBlob(a, blob) {
    const u = URL.createObjectURL(blob);
    const ok = await setArtImage(a, u, u);
    if (ok) a.blob = blob; else URL.revokeObjectURL(u);
    return ok;
  }
  /* title：字串＝改成這個標題；undefined＝只有預設標題（作品一…）才換成檔名 */
  async function replaceWith(a, file, title) {
    let up;
    try { up = await normalizeUpload(file); } catch (e) { return false; }
    URL.revokeObjectURL(up.url);
    const ok = await hangBlob(a, up.blob);
    if (!ok) return false;
    await idbPut(a.work.id, up.blob);
    a.work.fileName = file.name;
    if (typeof title === "string" && title) a.work.title = title.slice(0, 40);
    else if (title === undefined && DEFAULT_TITLE.test(a.work.title)) a.work.title = file.name.replace(/\.[^.]+$/, "").slice(0, 40);
    saveMeta(); buildArt(a);
    return true;
  }
  function planImport(files, startIdx = 0) {
    const imgs = files.filter((f) => /^image\//.test(f.type) || IMG_EXT.test(f.name));
    imgs.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant", { numeric: true }));
    const used = new Set(), plan = [], rest = [];
    for (const f of imgs) {
      const base = f.name.replace(/\.[^.]+$/, "").trim();
      const m = base.match(/^(\d{1,2})[\s._\-]+(.+)$/);
      const i = m ? +m[1] - 1 : -1;
      if (m && i >= 0 && i < artworks.length && !used.has(i)) { used.add(i); plan.push({ art: artworks[i], file: f, title: m[2].trim() }); }
      else rest.push({ file: f, title: base });
    }
    const order = artworks.slice(startIdx).concat(artworks.slice(0, startIdx)).filter((a) => !used.has(a.idx));
    rest.forEach((r, i) => { if (i < order.length) plan.push({ art: order[i], file: r.file, title: r.title }); });
    plan.sort((a, b) => a.art.idx - b.art.idx);
    return { plan, extra: imgs.length - plan.length, notImg: files.length - imgs.length };
  }
  async function importBatch(fileList, opts = {}) {
    if (SHARE) return false;
    if (busy && !opts.inJob) return 0;
    const { plan, extra, notImg } = planImport(Array.from(fileList || []), opts.start || 0);
    if (!plan.length) { setProgress("沒有可匯入的圖片，請選 JPG、PNG 或 WebP。", true); return 0; }
    if (!opts.quiet && !confirm(`將替換 ${plan.length} 幅畫的圖片與標題（作者、年代、說明保留）。確定匯入？`)) return 0;
    if (!opts.inJob) setBusy(true);
    let ok = 0, fail = 0;
    for (let i = 0; i < plan.length; i++) {
      setProgress(`匯入中… ${i + 1} / ${plan.length}`);
      if (await replaceWith(plan[i].art, plan[i].file, plan[i].title)) ok++; else fail++;
    }
    if (!opts.inJob) setBusy(false);
    const notes = [];
    if (fail) notes.push(`${fail} 張無法讀取`);
    if (extra) notes.push(`多出 ${extra} 張未使用（目前 ${artworks.length} 幅）`);
    if (notImg) notes.push(`${notImg} 個非圖片檔略過`);
    setProgress(`已匯入 ${ok} 幅` + (notes.length ? "（" + notes.join("、") + "）" : ""), notes.length > 0);
    return ok;
  }

  /* ================= Excel 標籤匯入／匯出（.xlsx 用瀏覽器內建解壓，不必外掛程式庫） ================= */
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  async function inflateRaw(data) {
    if (typeof DecompressionStream !== "function") throw new Error("NO_INFLATE");
    const ds = new DecompressionStream("deflate-raw");
    return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer());
  }
  async function unzip(buf) {
    const b = new Uint8Array(buf);
    let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("NOT_ZIP");
    const n = u16(b, e + 10);
    let p = u32(b, e + 16);
    const files = {}, dec = new TextDecoder();
    for (let k = 0; k < n && u32(b, p) === 0x02014b50; k++) {
      const method = u16(b, p + 10), csize = u32(b, p + 20), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      const start = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28);
      files[name] = { method, data: b.subarray(start, start + csize) };
      p += 46 + nl + xl + cl;
    }
    return { text: async (name) => { const f = files[name]; if (!f) return null; return dec.decode(f.method === 8 ? await inflateRaw(f.data) : f.data); } };
  }
  const xmlDoc = (t) => new DOMParser().parseFromString(t, "application/xml");
  const byTag = (el, tag) => Array.from(el.getElementsByTagNameNS("*", tag));
  function colIndex(ref) { let n = 0; for (const ch of ref.replace(/[^A-Z]/gi, "").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
  const textOf = (el) => byTag(el, "t").filter((t) => !t.parentNode || t.parentNode.localName !== "rPh").map((t) => t.textContent).join("");
  function decodeText(buf) {                      /* CSV：BOM→UTF-8；否則先試 UTF-8，失敗改 Big5 */
    const b = new Uint8Array(buf);
    if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder().decode(b.subarray(3));
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); }
    catch (e) { try { return new TextDecoder("big5").decode(b); } catch (e2) { return new TextDecoder().decode(b); } }
  }
  function parseCSV(text) {
    const line0 = text.split("\n")[0];
    const sep = (line0.match(/\t/g) || []).length > (line0.match(/,/g) || []).length ? "\t" : ",";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  const HEAD = {
    no: /^(編號|序號|位置編號|no\.?|#|id)$/i,
    file: /^(檔名|檔案|檔案名稱|文件名|圖檔|標題|名稱|作品|作品名稱|file|filename|name|title)$/i,
    artist: /^(作者|畫家|作者姓名|artist|author)$/i,
    year: /^(年代|年份|年|year)$/i,
    desc: /^(說明|描述|介紹|備註|內容|description|desc|note)$/i,
    frame: /^(畫框|畫框顏色|框色|frame|frame ?color)$/i
  };
  const FRAME_LABEL = { black: "黑", oak: "原木", gold: "金", silver: "銀", white: "白", none: "無" };
  function parseFrame(v) {
    const t = String(v == null ? "" : v).normalize("NFKC").trim().toLowerCase();
    if (!t) return "";
    const table = { black: /^(黑|黑色|black)$/, oak: /^(原木|木|木色|橡木|oak|wood)$/, gold: /^(金|金色|gold)$/, silver: /^(銀|銀色|silver)$/, white: /^(白|白色|white)$/, none: /^(無|沒有|不要|無框|none|no)$/ };
    return Object.keys(table).find((k) => table[k].test(t)) || null;
  }
  function mapColumns(rows) {                      /* 前 5 列內找標題列；找不到就當 A＝檔名、B＝作者、C＝說明 */
    for (let r = 0; r < Math.min(rows.length, 5); r++) {
      const m = {};
      rows[r].forEach((h, i) => { const k = Object.keys(HEAD).find((key) => HEAD[key].test(String(h).trim())); if (k && m[k] == null) m[k] = i; });
      if ((m.file != null || m.no != null) && (m.artist != null || m.desc != null || m.year != null || m.frame != null)) return { map: m, start: r + 1 };
    }
    return { map: { file: 0, artist: 1, desc: 2 }, start: 0 };
  }
  const stripName = (s) => String(s == null ? "" : s).normalize("NFKC").trim().replace(IMG_EXT, "").trim();
  const keyOf = (s) => stripName(s).toLowerCase().replace(/\s+/g, " ");
  const keyNoPrefix = (s) => keyOf(s).replace(/^\d{1,2}[\s._\-]+/, "");
  function planLabels(rows) {
    const { map, start } = mapColumns(rows);
    const idx = new Map(), add = (k, a) => { if (k && !idx.has(k)) idx.set(k, a); };
    artworks.forEach((a) => { add(keyOf(a.work.title), a); if (a.work.fileName) { add(keyOf(a.work.fileName), a); add(keyNoPrefix(a.work.fileName), a); } });
    const plan = [], miss = [], seen = new Set();
    for (let r = start; r < rows.length; r++) {
      const row = rows[r];
      const cell = (k) => (map[k] != null ? String(row[map[k]] == null ? "" : row[map[k]]).trim() : "");
      const file = cell("file"), no = cell("no");
      if (!file && !no && !cell("artist") && !cell("desc") && !cell("frame")) continue;
      let art = null;
      const n = parseInt(no, 10);
      if (map.no != null && n >= 1 && n <= artworks.length) art = artworks[n - 1];
      if (!art && file) art = idx.get(keyOf(file)) || idx.get(keyNoPrefix(file));
      if (!art || seen.has(art.idx)) { if (file || no) miss.push(file || no); continue; }
      seen.add(art.idx);
      plan.push({ art, title: file ? stripName(file).replace(/^\d{1,2}[\s._\-]+(?=\S)/, "") : "", artist: cell("artist"), year: cell("year"), desc: cell("desc"), frame: parseFrame(cell("frame")), frameRaw: cell("frame") });
    }
    return { plan, miss };
  }
  async function readXlsxBook(buf) {
    const z = await unzip(buf);
    const ssText = await z.text("xl/sharedStrings.xml");
    const ss = ssText ? byTag(xmlDoc(ssText), "si").map(textOf) : [];
    const list = [];
    const wb = await z.text("xl/workbook.xml"), rels = await z.text("xl/_rels/workbook.xml.rels");
    if (wb && rels) {
      const relList = byTag(xmlDoc(rels), "Relationship");
      for (const sh of byTag(xmlDoc(wb), "sheet")) {
        const rid = sh.getAttribute("r:id") || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
        const rel = relList.find((r) => r.getAttribute("Id") === rid);
        if (!rel) continue;
        const t = rel.getAttribute("Target");
        list.push({ name: sh.getAttribute("name") || "", path: t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, "") });
      }
    }
    if (!list.length) list.push({ name: "", path: "xl/worksheets/sheet1.xml" });
    const book = [];
    for (const s of list) {
      const xml = await z.text(s.path);
      if (!xml) continue;
      const rows = [];
      for (const r of byTag(xmlDoc(xml), "row")) {
        const row = [];
        byTag(r, "c").forEach((c, i) => {
          const ref = c.getAttribute("r"), t = c.getAttribute("t"), v = byTag(c, "v")[0];
          let val = "";
          if (t === "s") val = v ? ss[+v.textContent] || "" : "";
          else if (t === "inlineStr") { const is = byTag(c, "is")[0]; val = is ? textOf(is) : ""; }
          else val = v ? v.textContent : "";
          row[ref ? colIndex(ref) : i] = val;
        });
        rows.push(Array.from(row, (x) => (x == null ? "" : String(x))));
      }
      book.push({ name: s.name, rows });
    }
    if (!book.length) throw new Error("NO_SHEET");
    return book;
  }
  async function importLabels(file, opts = {}) {
    if (SHARE) return false;
    if (busy && !opts.inJob) return false;
    let book;
    try {
      const buf = await file.arrayBuffer();
      book = /\.(csv|tsv|txt)$/i.test(file.name) ? [{ name: "", rows: parseCSV(decodeText(buf)) }] : await readXlsxBook(buf);
    } catch (e) {
      const m = e && e.message;
      setProgress(m === "NO_INFLATE" ? "這台裝置的瀏覽器太舊，讀不了 .xlsx。請在 Excel「另存新檔」選 CSV 再匯入。"
        : m === "NOT_ZIP" ? "讀不了這個檔案。請選 .xlsx 或 .csv；舊版 .xls 請先另存為 .xlsx。"
        : "讀取 Excel 失敗：" + (m || e), true);
      return false;
    }
    const sheet = book[0];
    const { plan, miss } = planLabels(sheet.rows);
    if (!plan.length) {
      setProgress(`Excel 裡沒有對得上的畫${miss.length ? "（例如「" + miss[0] + "」）" : ""}。請確認有「編號」或「檔名」欄，或加上「檔名、作者、說明」標題列。`, true);
      return false;
    }
    if (!opts.quiet && !confirm(`Excel 對到 ${plan.length} 幅畫${miss.length ? `（另有 ${miss.length} 列找不到對應）` : ""}，空白欄位保留原內容。\n確定套用？`)) return false;
    const bad = [];
    for (const p of plan) {
      const w = p.art.work;
      if (p.title) w.title = p.title;
      if (p.artist) w.artist = p.artist;
      if (p.year) w.year = p.year;
      if (p.desc) w.desc = p.desc;
      if (p.frame === null) bad.push(`${w.id}「${p.frameRaw}」`); else if (p.frame) w.frame = p.frame;
      buildArt(p.art);
      await new Promise((r) => setTimeout(r, 0));
    }
    saveMeta();
    const msg = [`已從 Excel 更新 ${plan.length} 幅`];
    if (miss.length) msg.push(`${miss.length} 列沒對到：${miss.slice(0, 3).join("、")}${miss.length > 3 ? "…" : ""}`);
    if (bad.length) msg.push(`畫框看不懂、未更改：${bad.slice(0, 3).join("、")}`);
    setProgress(msg.join("；"), miss.length > 0 || bad.length > 0);
    return true;
  }
  /* 範本：真正的 .xlsx（zip 不壓縮＋CRC32），預填目前 30 幅 */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zipStore(entries) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    for (const e of entries) {
      const name = enc.encode(e.name), data = enc.encode(e.text), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    }
    const csize = central.reduce((s, x) => s + x.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  const xesc = (s) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function mmdd() { const d = new Date(); return String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
  function downloadLabelTemplate() {
    const rows = [["編號", "檔名", "作品名稱", "作者", "年代", "畫框", "說明"]].concat(artworks.map((a) => {
      const w = a.work;
      return [w.id, w.fileName || GEN_PROJECT.resources[w.image?.slice(6)]?.path || w.title, w.title, w.artist, w.year, FRAME_LABEL[w.frame] || "黑", w.desc];
    }));
    const L = String.fromCharCode;
    const sheetRows = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => `<c r="${L(65 + ci)}${ri + 1}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`).join("") + "</row>").join("");
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const RNS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const blob = zipStore([
      { name: "[Content_Types].xml", text: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
      { name: "_rels/.rels", text: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: "xl/workbook.xml", text: X + `<workbook ${NS} ${RNS}><sheets><sheet name="展廳標籤" sheetId="1" r:id="rId1"/></sheets></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", text: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
      { name: "xl/worksheets/sheet1.xml", text: X + `<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="7" customWidth="1"/><col min="2" max="2" width="8" customWidth="1"/><col min="3" max="3" width="40" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/><col min="5" max="5" width="8" customWidth="1"/><col min="6" max="6" width="8" customWidth="1"/><col min="7" max="7" width="60" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData><dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="畫框" error="請從清單選：黑、原木、金、銀、白、無" sqref="F2:F${rows.length}"><formula1>"黑,原木,金,銀,白,無"</formula1></dataValidation></dataValidations></worksheet>` }
    ]);
    const name = `${CFG.id}-作品資料-${mmdd()}.xlsx`;
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setProgress(`已匯出「${name}」：在 Excel 修改後存檔，再按「Excel 匯入」選這個檔即可套用。`);
  }

  /* ================= 分享檔（欣賞版／直接飛行） =================
     以開頁時的原始 HTML 為底，把圖片區塊換成「目前 30 幅圖＋標籤＋模式」；
     分享檔內不讀寫本機記憶、隱藏所有匯入／編輯／記憶組／Excel／拖放。 */
  const jsonSafe = (o) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/[\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16));
  function blobToDataURL(b) { return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(b); }); }
  async function shareImg(a) {
    if (a.placeholder || !a.src) return null;
    const img = await texLoader(a.src); if (!img) return null;
    const s = Math.min(1, 2048 / Math.max(img.width, img.height));
    if (s >= 1) {
      if (/^data:image\/(jpeg|png|webp)/.test(a.src)) return a.src;
      if (a.blob && /^image\/(jpeg|png|webp)$/.test(a.blob.type) && a.blob.size < 1.5e6) { const d = await blobToDataURL(a.blob); if (d) return d; }
    }
    const c = cv(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s))), g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.88);
  }
  let shareDownloadURLs=[];
  function downloadShareBlob(blob,name){const url=URL.createObjectURL(blob);shareDownloadURLs.push(url);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();return url;}
  function captureShareCover(currentOnly=false){
    if(renderer.getContext().isContextLost())throw new Error('3D 畫面暫時中斷，請重新載入後再匯出');
    const shotCamera=camera.clone(),canvas=renderer.domElement;
    const isEntrance=!currentOnly&&document.body.classList.contains('oncover');let fill=null;
    if(isEntrance){shotCamera.position.set(STL_ROOF.cx,2.35,STL_ROOF.cz-.9);shotCamera.lookAt(0,2.15,8);fill=new THREE.AmbientLight(0xffffff,.7);scene.add(fill);}
    shotCamera.aspect=canvas.width/canvas.height;shotCamera.updateProjectionMatrix();
    try{
      // Capture immediately after drawing; no preserved WebGL buffer is required.
      renderer.render(scene,shotCamera);
      const out=cv(1600,900),g=out.getContext('2d');if(!g)throw new Error('瀏覽器無法建立封面圖片');
      const aspect=16/9,sw=Math.min(canvas.width,canvas.height*aspect),sh=sw/aspect;
      g.drawImage(canvas,(canvas.width-sw)/2,(canvas.height-sh)/2,sw,sh,0,0,out.width,out.height);
      const data=out.toDataURL('image/jpeg',.9);
      if(!data.startsWith('data:image/jpeg;base64,'))throw new Error('無法擷取封面');
      return {data,blob:new Blob([Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/jpeg'})};
    }finally{if(fill)fill.removeFromParent();renderer.render(scene,camera);}
  }
  const PHOTO_KEY='__cross_scene_photos_v1';
  const SCENE_PHOTOS={items:[],selected:null,taking:false,persist:Promise.resolve(),ready:null};
  function scenePhotoBlob(data){return new Blob([Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/jpeg'});}
  function scenePhotoStatus(text){$('scene-photo-status').textContent=text;}
  function scenePhotoRender(){
    const list=$('scene-photo-list');list.replaceChildren();
    SCENE_PHOTOS.items.forEach((photo,i)=>{const button=document.createElement('button');button.type='button';button.className=photo.id===SCENE_PHOTOS.selected?'selected':'';button.setAttribute('aria-pressed',String(photo.id===SCENE_PHOTOS.selected));button.setAttribute('aria-label','照片 '+(i+1)+(photo.id===SCENE_PHOTOS.selected?'，已選為封面':''));
      const img=document.createElement('img');img.src=photo.data;img.alt='場景照片 '+(i+1);button.appendChild(img);const label=document.createElement('span');label.textContent=photo.id===SCENE_PHOTOS.selected?'✓ 分享封面':'照片 '+(i+1);button.appendChild(label);
      button.onclick=()=>{if(SHARE||busy)return;SCENE_PHOTOS.selected=photo.id;scenePhotoRender();scenePhotoSave();scenePhotoStatus('已選定照片 '+(i+1)+'，分享 HTML 與 JPG 將使用這張。');};list.appendChild(button);
    });
    for(let i=SCENE_PHOTOS.items.length;i<3;i++){const empty=document.createElement('div');empty.className='photo-empty';empty.textContent='空 '+(i+1);list.appendChild(empty);}
    const selected=SCENE_PHOTOS.items.some(p=>p.id===SCENE_PHOTOS.selected);
    $('scene-photo-download').disabled=!selected||!!SHARE;$('scene-photo-export').disabled=!selected||!!SHARE;$('scene-photo-auto').disabled=!selected||!!SHARE;
    $('b-scene-photo').disabled=SCENE_PHOTOS.taking||!!SHARE;
  }
  function scenePhotoSave(){
    if(SHARE)return Promise.resolve();const snapshot={items:SCENE_PHOTOS.items.map(p=>({...p})),selected:SCENE_PHOTOS.selected};
    SCENE_PHOTOS.persist=SCENE_PHOTOS.persist.then(()=>idbPut(PHOTO_KEY,snapshot)).then(result=>{if(result===null)scenePhotoStatus('照片目前保留於本頁；瀏覽器未允許永久保存，請先下載 JPG。');}).catch(()=>scenePhotoStatus('無法保存照片，請先下載 JPG。'));
    return SCENE_PHOTOS.persist;
  }
  async function scenePhotoLoad(){
    if(SHARE){scenePhotoRender();return;}
    const raw=await idbGet(PHOTO_KEY);if(raw&&Array.isArray(raw.items)){
      SCENE_PHOTOS.items=raw.items.filter(p=>p&&typeof p.id==='string'&&typeof p.data==='string'&&p.data.length<4000000&&/^data:image\/jpeg;base64,/.test(p.data)).slice(0,3);
      SCENE_PHOTOS.selected=SCENE_PHOTOS.items.some(p=>p.id===raw.selected)?raw.selected:null;
    }scenePhotoRender();if(SCENE_PHOTOS.selected)scenePhotoStatus('已恢復最近照片與選定封面；點選其他縮圖可更換。');
  }
  async function scenePhotoTake(){
    if(SHARE||busy||SCENE_PHOTOS.taking)return;
    SCENE_PHOTOS.taking=true;scenePhotoRender();
    try{await SCENE_PHOTOS.ready;if(!artworks.length)throw new Error('畫作載入中，請稍候');
      const shot=captureShareCover(true),photo={id:'photo-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),at:Date.now(),data:shot.data};
      SCENE_PHOTOS.items.unshift(photo);SCENE_PHOTOS.items=SCENE_PHOTOS.items.slice(0,3);
      if(!SCENE_PHOTOS.items.some(p=>p.id===SCENE_PHOTOS.selected))SCENE_PHOTOS.selected=photo.id;
      scenePhotoRender();scenePhotoStatus('已拍照，保留最近 '+SCENE_PHOTOS.items.length+' 張；點選縮圖可指定封面。');toast('場景照片已保存（最近 3 張）');await scenePhotoSave();
    }catch(e){scenePhotoStatus('拍照失敗：'+(e.message||e));toast('拍照失敗，請查看照片面板');}
    finally{SCENE_PHOTOS.taking=false;scenePhotoRender();}
  }
  $('b-scene-photo').onclick=()=>scenePhotoTake();
  $('scene-photo-auto').onclick=()=>{if(SHARE||busy)return;SCENE_PHOTOS.selected=null;scenePhotoRender();scenePhotoSave();scenePhotoStatus('分享時將自動擷取封面；最近照片仍保留。');};
  $('scene-photo-download').onclick=()=>{const photo=SCENE_PHOTOS.items.find(p=>p.id===SCENE_PHOTOS.selected);if(!photo||SHARE)return;const url=URL.createObjectURL(scenePhotoBlob(photo.data)),a=document.createElement('a');a.href=url;a.download=CFG.id+'.jpg';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};
  $('scene-photo-export').onclick=()=>exportShare('view');
  addEventListener('keydown',e=>{if(e.code!=='KeyS'||e.ctrlKey||e.metaKey||e.altKey||SHARE||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable||PLAN.dialog.open)return;
    e.preventDefault();e.stopImmediatePropagation();delete keys.KeyS;if(!e.repeat)scenePhotoTake();
  },true);
  SCENE_PHOTOS.ready=scenePhotoLoad();
  if(!SHARE)for(const el of document.querySelectorAll('kbd'))if(el.textContent.trim()==='W A S D')el.textContent='W A D / ↓';
  async function exportShare(kind){if(window.VGShare)return window.VGShare.export(kind);if(window.GeneratorUI)return window.GeneratorUI.exportHTML('share',kind);setProgress('分享程式尚未載入，請重新整理展廳。',true);}

  /* ================= 作品目錄與記憶組（同 La-77：1～3 固定，「+」最多 12 組） ================= */
  const SLOT_N = 3, SLOT_MAX = 12, SLOT_KEY = "stl-gallery-slots-v1";
  const slotDbKey = (n) => "__slot" + n;
  let pendingSlot = 0, justAdded = 0;
  function slotIdx() {
    try {
      const o = JSON.parse(lsGet(SLOT_KEY) || "{}");
      const list = Array.isArray(o.list) ? o.list.slice(0, SLOT_MAX) : [];
      while (list.length < SLOT_N) list.push(null);
      return { list, active: +o.active || 0 };
    } catch (e) { return { list: Array(SLOT_N).fill(null), active: 0 }; }
  }
  function slotSaveIdx(ix) { lsSet(SLOT_KEY, JSON.stringify(ix)); }
  function slotDate(t) { const d = new Date(t || Date.now()); return `${d.getMonth() + 1}/${d.getDate()}`; }
  function renderSlots() {
    const ix = slotIdx(), row = $("dir-row"), add = $("dir-add");
    const pm = $("p-mem"); pm.innerHTML = "";
    ix.list.forEach((sl, i) => {
      const n = i + 1, b = document.createElement("button"); b.type = "button";
      b.className = (sl ? "" : "empty") + (sl && ix.active === n ? " on" : ""); b.textContent = n;
      b.title = sl ? `記憶 ${n}「${sl.name}」（${sl.count} 幅）・Shift+${n <= 9 ? n : "點"}：切換` : `記憶 ${n}：空的，點一下選資料夾匯入`;
      b.onclick = (e) => { e.currentTarget.blur(); memSlot(n); };
      pm.append(b);
    });
    row.querySelectorAll(".dir-slot").forEach((el) => el.remove());
    ix.list.forEach((s, i) => {
      const n = i + 1, el = document.createElement("div");
      el.className = "dir-slot" + (s ? "" : " empty") + (n > SLOT_N ? " extra" : "") + (s && ix.active === n ? " on" : "");
      el.innerHTML = `<button class="dir-main" type="button"><i>${n}</i><span></span></button><button class="dir-x" type="button" aria-label="清除">×</button>`;
      el.querySelector("span").textContent = s ? s.name : "空";
      el.querySelector(".dir-main").title = s
        ? `切換到「${s.name}」（${s.count} 幅，${slotDate(s.at)} 存）\nShift＋點：把目前展廳存進這一組`
        : `空的：點一下選資料夾，匯入後存進記憶 ${n}\nShift＋點：把目前展廳存進這一組`;
      el.querySelector(".dir-x").title = n > SLOT_N ? "移除這一組記憶" : "清除這一組記憶";
      el.querySelector(".dir-main").onclick = (e) => {
        e.currentTarget.blur();
        if (e.shiftKey) { saveCurrentToSlot(n); return; }
        if (slotIdx().list[n - 1]) { restoreSlot(n); return; }
        pendingSlot = n; $("dir-files").click();
      };
      el.querySelector(".dir-x").onclick = (e) => { e.stopPropagation(); clearSlot(n); };
      row.insertBefore(el, add);
    });
    add.hidden = ix.list.length >= SLOT_MAX;
    add.title = `新增記憶 ${ix.list.length + 1}：選資料夾匯入後存進新的一組\nShift＋點：把目前展廳存進新的一組`;
  }
  function memSlot(n) {
    if (busy) return;
    const ix = slotIdx(); if (n > ix.list.length) return;
    if (ix.list[n - 1]) restoreSlot(n); else { pendingSlot = n; pickFile("dir-files"); }
  }
  function pickFile(id) { if (SHARE) return; if (document.pointerLockElement) document.exitPointerLock(); $(id).click(); }
  async function artBlob(a) {
    if (a.blob) return a.blob;
    if (a.src && !a.placeholder) { try { const r = await fetch(a.src); if (r.ok) return await r.blob(); } catch (e) {} }
    return null;
  }
  async function snapshotSlot(n, name) {
    const items = {};
    let count = 0;
    for (const a of artworks) {
      const blob = await artBlob(a);
      if (blob) count++;
      const w = a.work;
      items[w.id] = { blob, meta: { title: w.title, artist: w.artist, year: w.year, desc: w.desc, frame: w.frame, fileName: w.fileName } };
    }
    const at = Date.now();
    await idbPut(slotDbKey(n), { name, at, items });
    const ix = slotIdx();
    ix.list[n - 1] = { name, at, count }; ix.active = n;
    slotSaveIdx(ix); renderSlots();
    return count;
  }
  async function restoreSlot(n) {
    if (busy) return;
    const ix = slotIdx(), info = ix.list[n - 1], snap = await idbGet(slotDbKey(n));
    if (!snap || !snap.items) {
      ix.list[n - 1] = null; if (ix.active === n) ix.active = 0; slotSaveIdx(ix); renderSlots();
      setProgress(`記憶 ${n} 的資料已不在這台裝置的瀏覽器裡（可能被清除），請重新匯入作品目錄。`, true);
      return;
    }
    setBusy(true);
    let ok = 0, fail = 0;
    for (let i = 0; i < artworks.length; i++) {
      const a = artworks[i], it = snap.items[a.work.id];
      if (!it) continue;
      setProgress(`切換到「${snap.name}」… ${i + 1} / ${artworks.length}`);
      Object.assign(a.work, it.meta || {});
      try {
        if (it.blob) { if (await hangBlob(a, it.blob)) { await idbPut(a.work.id, it.blob); ok++; } else fail++; }
        else { buildArt(a); ok++; }
      } catch (e) { fail++; }
    }
    saveMeta();
    ix.active = n; slotSaveIdx(ix);
    setBusy(false); renderSlots();
    setProgress(`已切換到記憶 ${n}「${(info && info.name) || snap.name}」，${ok} 幅` + (fail ? `（${fail} 幅讀不到）` : "，可以進入展廳了"), fail > 0);
  }
  async function clearSlot(n) {
    if (busy) return;
    const ix = slotIdx(), s = ix.list[n - 1];
    if (!s && n <= SLOT_N) return;
    if (s && !confirm(`${n > SLOT_N ? "移除" : "清除"}記憶 ${n}「${s.name}」？\n展廳裡目前掛的畫不會改變。`)) return;
    await idbDel(slotDbKey(n));
    if (n <= SLOT_N) { ix.list[n - 1] = null; if (ix.active === n) ix.active = 0; slotSaveIdx(ix); renderSlots(); setProgress(`已清除記憶 ${n}。`); return; }
    for (let k = n + 1; k <= ix.list.length; k++) {         /* 4 以後：整組移除，後面的往前遞補 */
      const snap = ix.list[k - 1] ? await idbGet(slotDbKey(k)) : null;
      if (snap) await idbPut(slotDbKey(k - 1), snap); else await idbDel(slotDbKey(k - 1));
      await idbDel(slotDbKey(k));
    }
    ix.list.splice(n - 1, 1);
    if (ix.active === n) ix.active = 0; else if (ix.active > n) ix.active--;
    slotSaveIdx(ix); renderSlots();
    setProgress(`已移除記憶 ${n}。`);
  }
  function addSlot(e) {
    if (busy) return;
    const ix = slotIdx();
    if (ix.list.length >= SLOT_MAX) { setProgress(`記憶組最多 ${SLOT_MAX} 組。`, true); return; }
    ix.list.push(null); slotSaveIdx(ix); renderSlots();
    const n = ix.list.length;
    justAdded = n;
    if (e && e.shiftKey) { saveCurrentToSlot(n).finally(dropJustAdded); return; }
    pendingSlot = n; $("dir-files").click();
  }
  function dropJustAdded() {
    const n = justAdded; justAdded = 0;
    const ix = slotIdx();
    if (n > SLOT_N && n === ix.list.length && !ix.list[n - 1]) { ix.list.pop(); slotSaveIdx(ix); renderSlots(); }
  }
  async function saveCurrentToSlot(n) {
    if (busy) return;
    const ix = slotIdx(), old = ix.list[n - 1];
    const name = prompt(`把目前展廳存進記憶 ${n}${old ? `（會覆蓋「${old.name}」）` : ""}。名稱：`, old ? old.name : `La Rotonde ${slotDate()}`);
    if (name === null) return;
    setBusy(true); setProgress(`存進記憶 ${n}…`);
    try { const c = await snapshotSlot(n, (name.trim() || `目錄 ${n}`).slice(0, 40)); setProgress(`已把目前展廳存進記憶 ${n}（${c} 幅）。`); }
    catch (err) { setProgress("存不進記憶組：瀏覽器空間不足或不允許存檔。", true); }
    finally { setBusy(false); }
  }
  function pickSheet(files) {
    const sheets = files.filter((f) => SHEET_EXT.test(f.name) && !/^~\$/.test(f.name));
    return sheets.find((f) => /\.xlsx$/i.test(f.name)) || sheets[0] || null;
  }
  /* 匯入作品目錄（資料夾：圖片＋Excel）→ 存進記憶組 */
  async function importFolder(files, name, target) {
    if (busy) return;
    files = Array.from(files || []).filter((f) => !/^\./.test(f.name));
    const imgs = files.filter((f) => /^image\//.test(f.type) || IMG_EXT.test(f.name)), sheet = pickSheet(files);
    if (!imgs.length && !sheet) { setProgress("這個資料夾裡沒有圖片或 Excel，請確認選對了資料夾。", true); return; }
    const ix = slotIdx(), empty = ix.list.findIndex((x) => !x) + 1;
    const n = target || pendingSlot || empty || ix.active || 1;
    pendingSlot = 0;
    const old = ix.list[n - 1];
    name = (name || `目錄 ${n}`).slice(0, 40);
    const lines = [
      `匯入作品目錄「${name}」`,
      `・圖片 ${imgs.length} 張${imgs.length > artworks.length ? "（使用目前展廳畫數）" : ""}`,
      sheet ? `・Excel「${sheet.name}」：套用標題、作者、年代、說明、畫框` : "・沒有 Excel：標題取自檔名",
      `・完成後存進記憶 ${n}${old ? `（覆蓋「${old.name}」）` : ""}`,
      "", "會替換展廳目前的圖片與標籤，確定匯入？"
    ];
    if (!confirm(lines.join("\n"))) return;
    setBusy(true);
    try {
      let ok = 0;
      if (imgs.length) ok = await importBatch(imgs, { quiet: true, inJob: true });
      if (imgs.length && !ok) return;
      const imgMsg = imgs.length ? $("load-msg").textContent : "";
      let lab = true;
      if (sheet) lab = await importLabels(sheet, { quiet: true, inJob: true });
      const labMsg = sheet ? $("load-msg").textContent : "";
      setProgress(`存進記憶 ${n}…`);
      try {
        await snapshotSlot(n, name);
        setProgress(`已匯入作品目錄「${name}」並存進記憶 ${n}。` + [imgMsg, labMsg].filter(Boolean).join("；"), sheet && lab !== true);
      } catch (e) { setProgress(`已匯入「${name}」，但存不進記憶組（瀏覽器空間不足或不允許存檔）。`, true); }
    } finally { setBusy(false); }
  }
  /* 拖放資料夾：webkitGetAsEntry 逐層讀出檔案 */
  function readDirAll(dirEntry) {
    return new Promise((resolve) => {
      const reader = dirEntry.createReader(), acc = [];
      const step = () => reader.readEntries((batch) => { if (!batch.length) resolve(acc); else { acc.push(...batch); step(); } }, () => resolve(acc));
      step();
    });
  }
  async function walkEntry(entry, out, depth) {
    if (entry.isFile) { const f = await new Promise((r) => entry.file(r, () => r(null))); if (f) out.push(f); }
    else if (entry.isDirectory && depth < 3) for (const child of await readDirAll(entry)) await walkEntry(child, out, depth + 1);
  }

  /* ---------------- 首頁按鈕 ---------------- */
  $("file-multi").addEventListener("change", async (e) => { const fs = Array.from(e.target.files || []); e.target.value = ""; if (fs.length) await importBatch(fs); });
  $("excel-file").addEventListener("change", async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) await importLabels(f); });
  $("excel-tpl").addEventListener("click", downloadLabelTemplate);
  $("dir-btn").addEventListener("click", (e) => { if (e.isTrusted) pendingSlot = 0; });
  $("dir-files").addEventListener("cancel", () => { pendingSlot = 0; dropJustAdded(); });
  $("dir-files").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []); e.target.value = "";
    if (!files.length) { pendingSlot = 0; dropJustAdded(); return; }
    const rel = files[0].webkitRelativePath || "";
    await importFolder(files, rel.includes("/") ? rel.split("/")[0] : "");
    dropJustAdded();
  });
  $("dir-add").addEventListener("click", (e) => { e.currentTarget.blur(); addSlot(e); });
  $("reset-btn").addEventListener("click", async () => {
    if (!confirm(`清除自訂的圖片與文字，回到本檔預設 ${TEMPLATE.artworks.length} 幅？（記憶組保留）`)) return;
    for (const a of artworks) await idbDel(a.work.id);
    lsSet(META_KEY, "{}"); location.reload();
  });
  if (!SHARE) renderSlots();
  /* ================= 控制台 ================= */
  function setPanel(show) { $("panel").classList.toggle("hid", !show); lsSet("stl-gallery-panel", show ? "1" : "0"); }
  function togglePanel() { setPanel($("panel").classList.contains("hid")); }
  setPanel(lsGet("stl-gallery-panel") ? lsGet("stl-gallery-panel") === "1" : innerWidth > 760);
  setLbl("b-flyord", "蜂鳥順序：" + (FLY.order === "step" ? "逐步" : "隨機"));
  $("b-woof").disabled = true;
  const PB = {
    "p-toggle": togglePanel,
    "b-snow": () => setSnow(SNOW.level + 1),
    "b-pup": () => setPuppy(!PUP.on), "b-woof": bark,
    "b-mus": musToggle, "b-musnext": musNext, "b-voldn": () => musVol(-0.1), "b-volup": () => musVol(0.1),
    "b-musadd": () => pickFile("mus-file"),
    "b-flyord": () => setFlyOrder(FLY.order === "step" ? "random" : "step", true),
    "b-prev": () => flyJump(-1), "b-next": () => flyJump(1),
    "b-hzup": () => nudgeHz(-0.03), "b-hzdn": () => nudgeHz(0.03),
    "b-panoadd": () => pickFile("pano-file"),
    "b-dir": () => { if (!busy) { pendingSlot = 0; pickFile("dir-files"); } },
    "b-imp30": () => { if (!busy) pickFile("file-multi"); },
    "b-xout": downloadLabelTemplate, "b-xin": () => { if (!busy) pickFile("excel-file"); },
    "b-reset": () => { if (document.pointerLockElement) document.exitPointerLock(); $("reset-btn").click(); },
    "b-sv": () => exportShare("view"), "b-sf": () => exportShare("fly")
  };
  Object.keys(PB).forEach((id) => $(id).addEventListener("click", (e) => { e.currentTarget.blur(); PB[id](); }));
  ["b-tour", "b-fly", "b-light", "b-pano", "b-1f", "b-2f", "b-home"].forEach((id) => $(id).addEventListener("click", (e) => e.currentTarget.blur()));
  addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") { if (e.code === "Escape") closeViewer(); return; }
    if(e.code==='KeyQ'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();if(!e.repeat)toggleSkylight();return;
    }
    keys[e.code] = true;
    if (e.code === "Tab") { e.preventDefault(); togglePanel(); return; }
    let wasTour = false;
    if (TOUR.on && !["KeyL", "KeyP", "KeyY", "BracketLeft", "BracketRight", "KeyO", "KeyM", "KeyN", "Minus", "Equal", "NumpadSubtract", "NumpadAdd"].includes(e.code)) {       // 導覽中：其他鍵先停導覽，指令鍵接著執行
      stopTour(); wasTour = true;
      if (!/^(Key[BHKUIXVZGJ]|Comma|Period|Digit[1-9])$/.test(e.code)) return;
    }
    if (FLY.on) {
      if (e.code === "KeyH" || e.code === "Escape") { stopFly(); return; }
      if (FLY_KEYS.includes(e.code)) { if (e.code === "Space") e.preventDefault(); enterManual(); return; }
    } else if (e.code === "KeyH" && !editing) { startFly(); return; }
    if (e.code === "Space" && (PUP.held || PUP.lifting)) { e.preventDefault(); putDown(); return; }      // 抱著時：空白鍵放下
    if (PUP.on && !FLY.on && (e.code === "KeyF" || (e.code === "KeyE" && (aimArt || pupTarget())))) { e.preventDefault(); bark(); return; }
    if (e.code === "KeyJ") { setPuppy(!PUP.on); return; }
    if (e.code === "KeyY") { setSnow(SNOW.level + 1); return; }
    if (e.code === "Escape") {
      if ($("viewer").classList.contains("open")) closeViewer();
      else if (exploring && !locked && performance.now() - unlockAt > 400) showCover();
    }
    if ((e.code === "KeyE" || e.code === "Enter" || e.code === "Space") && aimArt && !mover) { e.preventDefault(); openArt(aimArt); }
    const sh = e.shiftKey, c = e.code;
    if (c === "Enter" && !exploring) { hideCover(); return; }
    if (c === "KeyM") { if (sh) { if (!SHARE) pickFile("mus-file"); } else musToggle(); }
    if (c === "KeyN") musNext();
    if (c === "Minus" || c === "NumpadSubtract") musVol(-0.1);
    if (c === "Equal" || c === "NumpadAdd") musVol(0.1);
    if (c === "KeyL") setMode(mode + 1);
    if (c === "KeyP") { if (sh) { if (!SHARE) pickFile("pano-file"); } else nextPano(); }
    if (c === "KeyT" && !wasTour) startTour();
    if (c === "KeyO") setFlyOrder(FLY.order === "step" ? "random" : "step", true);
    if (c === "Comma" || c === "Period") flyJump(c === "Period" ? 1 : -1);
    if (c === "KeyB" && exploring) showCover();
    if (c === "BracketLeft") nudgeHz(-0.03);
    if (c === "BracketRight") nudgeHz(0.03);
    if (/^Digit[1-9]$/.test(c)) {
      const n = +c.slice(5);
      if (sh) { if (!SHARE) memSlot(n); }
      else if (n <= 2 && exploring) goFloor(n - 1);
    }
    if (!SHARE && !busy) {
      if (c === "KeyK") { pendingSlot = 0; pickFile("dir-files"); }
      if (c === "KeyU") pickFile("file-multi");
      if (c === "KeyI") pickFile("excel-file");
      if (c === "KeyX") downloadLabelTemplate();
      if (c === "KeyV") exportShare(sh ? "fly" : "view");
      if (c === "KeyZ" && sh) PB["b-reset"]();
    }
  });
  addEventListener("keyup", (e) => { keys[e.code] = false; });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

  /* ================= 滑鼠操控（同 La-77）=================
     - 點畫面空白處：鎖定游標，移動滑鼠即轉視角（Esc 釋放）；鎖定時點一下＝打開準星對到的畫
     - 未鎖定：按住拖曳轉視角、點畫觀賞
     - 滾輪：往前／往後滑行；右鍵：關閉看畫面板並回到展廳
     觸控：左下搖桿走、其他地方拖曳轉視角、點畫觀賞 */
  const cvEl = renderer.domElement, ptrs = new Map();
  const canLock = !TOUCH && typeof cvEl.requestPointerLock === "function";
  let AIMN = 0;
  let locked = false, unlockAt = 0, aimArt = null, aimT = 0, hoverT = 0;
  function lockMouse() {
    if(window.__galleryAutoStarting)return;
    if (!canLock || !exploring || editing || locked) return;
    try { const p = cvEl.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }
  document.addEventListener("pointerlockchange", () => {
    const was = locked;
    locked = document.pointerLockElement === cvEl;
    if (was && !locked) unlockAt = performance.now();
    if (!locked) setAim(null);
  });
  function setAim(a) {
    aimArt = a;
    $("cross").classList.toggle("hot", !!a);
    const el = $("aim");
    if (a) { AIMN = (AIMN || 0) + 1; el.textContent = a.work.title + (AIMN <= 3 ? (PUP.on ? "・F 叫" : "・點一下觀賞") : ""); el.classList.add("show"); } else el.classList.remove("show");
  }
  function aimTick(dt) {                          /* 鎖定時：準星對到哪幅畫 */
    if (!locked || mover || editing || TOUR.on || PUP.held || (PUP.on && AUTO.on && AUTO.manual <= 0) || (FLY.on && FLY.manual <= 0)) { if (aimArt) setAim(null); return; }
    aimT -= dt; if (aimT > 0) return; aimT = 0.1;
    const a = artAt(innerWidth / 2, innerHeight / 2);
    if (a !== aimArt) setAim(a);
  }
  function uiTick() {
    const touchActive = TOUCH && exploring && !editing && !$("viewer").classList.contains("open");
    stick.style.display = touchActive ? "block" : "none";
    if (!touchActive && joy.id !== null) resetStick();
    const noX = TOUR.on || (FLY.on && FLY.manual <= 0) || !!mover || !!PUP.held || PUP.lifting || (PUP.on && AUTO.on && AUTO.manual <= 0 && !RIDE.on);
    $("cross").classList.toggle("off", noX); $("aim").classList.toggle("off", noX);
    if (locked) TIPS.add("resume");
    $("resume").classList.toggle("show", !TIPS.has("resume") && canLock && exploring && !locked && !editing && !TOUR.on && !FLY.on && !mover && !(PUP.on && AUTO.on));
  }
  cvEl.addEventListener("contextmenu", (e) => e.preventDefault());
  cvEl.addEventListener("pointerdown", (e) => {
    if (!exploring) return;
    if (TOUR.on) { stopTour(); return; }
    if (e.pointerType === "mouse") {
      if (e.button !== 0) return;
      if (locked) { if (PUP.on && (aimArt || PUP.held) && !mover) bark(); else if (aimArt && !mover) openArt(aimArt); return; }
    }
    cvEl.setPointerCapture(e.pointerId);
    const isJoy = false;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0, joy: isJoy });
  });
  cvEl.addEventListener("pointermove", (e) => {
    if (locked && e.pointerType === "mouse") {
      if (FLY.on && !editing && (e.movementX || e.movementY)) enterManual();
      if (mover || editing) return;
      const mx = Math.max(-120, Math.min(120, e.movementX || 0)), my = Math.max(-120, Math.min(120, e.movementY || 0));
      lookT = performance.now();
      yaw -= mx * 0.0022; pitch = Math.max(-1.3, Math.min(1.35, pitch - my * 0.0022));
      return;
    }
    const p = ptrs.get(e.pointerId);
    if (!p) {                                        /* 未按下：游標移到畫上變手指 */
      if (e.pointerType === "mouse" && exploring) {
        const now = performance.now();
        if (now - hoverT > 90) { hoverT = now; cvEl.style.cursor = !mover && artAt(e.clientX, e.clientY) ? "pointer" : "grab"; }
      }
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(e.clientX - p.sx, e.clientY - p.sy));
    if (p.joy) {
      let jx = (e.clientX - joy.x0) / 50, jy = (e.clientY - joy.y0) / 50; const L = Math.hypot(jx, jy); if (L > 1) { jx /= L; jy /= L; }
      joy.x = jx; joy.y = jy; $("joy").firstChild.style.transform = `translate(${jx * 38}px,${jy * 38}px)`;
      return;
    }
    if (FLY.on && p.moved > 6) enterManual();
    if (mover) return;
    const k = e.pointerType === "mouse" ? 0.0032 : 0.0048;
    lookT = performance.now();
    yaw -= dx * k; pitch = Math.max(-1.3, Math.min(1.35, pitch - dy * k));
  });
  const endPtr = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId);
    if (p.joy) { joy.id = null; joy.x = joy.y = 0; $("joy").style.display = "none"; return; }
    if (e.type === "pointerup" && p.moved < 7 && !mover) {
      const a = artAt(e.clientX, e.clientY);
      if (a && PUP.on) bark(); else if (a) openArt(a); else if (e.pointerType === "mouse") lockMouse();
    }
  };
  // Fixed touch joystick: independent pointer capture permits walking and looking together.
  const stick = $("joy");
  stick.classList.add("mobile-stick");
  function resetStick() {
    joy.id = null; joy.x = joy.y = 0;
    stick.firstElementChild.style.transform = "";
  }
  function updateStick(e) {
    const r = stick.getBoundingClientRect(), radius = r.width * 0.32;
    let x = (e.clientX - (r.left + r.width / 2)) / radius;
    let y = (e.clientY - (r.top + r.height / 2)) / radius;
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    joy.x = x; joy.y = y;
    stick.firstElementChild.style.transform = `translate(${x * radius}px,${y * radius}px)`;
  }
  stick.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    if (!exploring || editing || joy.id !== null) return;
    if (TOUR.on) stopTour();
    if (FLY.on) enterManual();
    joy.id = e.pointerId;
    stick.setPointerCapture(e.pointerId); updateStick(e);
  });
  stick.addEventListener("pointermove", e => {
    if (e.pointerId !== joy.id) return;
    e.preventDefault(); updateStick(e);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    stick.addEventListener(type, e => { if (e.pointerId === joy.id) resetStick(); });
  function resetTouchControls() { resetStick(); ptrs.clear(); }
  addEventListener("blur", resetTouchControls);
  addEventListener("resize", resetTouchControls);
  document.addEventListener("visibilitychange", () => { if (document.hidden) resetTouchControls(); });
  cvEl.addEventListener("lostpointercapture", e => { ptrs.delete(e.pointerId); });
  cvEl.addEventListener("pointerup", endPtr);
  cvEl.addEventListener("pointercancel", endPtr);
  addEventListener("wheel", (e) => {
    // Let the control panel scroll natively; never route its wheel to walking/flying.
    if ($("panel").contains(e.target)) { wheelBoost = 0; return; }
    if (!exploring || editing || $("cover").contains(e.target)) return;
    e.preventDefault();
    if (TOUR.on) stopTour();
    if (FLY.on) enterManual();
    if (mover) return;
    if (RIDE.on) { const w = e.deltaY < 0 ? 1 : -1; if (w !== RIDE.dir) startRide(w); else RIDE.v = Math.min(RIDE.v + 0.5, 3.4); return; }
    let dy = e.deltaY; if (e.deltaMode === 1) dy *= 16;
    wheelBoost = Math.max(-16, Math.min(16, wheelBoost - dy * 0.045));
  }, { passive: false });
  /* 看畫面板：右鍵關閉（輸入框內保留原生選單）、點背景關閉 */
  $("viewer").addEventListener("contextmenu", (e) => {
    if (e.target.closest("input, textarea")) return;
    e.preventDefault(); closeViewer(); lockMouse();
  });
  $("viewer").addEventListener("click", (e) => { if (e.target.classList.contains("v-img")) closeViewer(); });

  /* ================= 拖放 =================
     資料夾＝作品目錄（存進記憶組）；Excel／CSV＝套用標籤；
     單張圖拖到畫上＝只換那幅；多張圖＝檔名「01_」對位，其餘從放下的那幅（或第 1 幅）依序換 */
  let dragDepth = 0;
  addEventListener("dragenter", (e) => { e.preventDefault(); if (SHARE) return; dragDepth++; $("drop").style.display = "flex"; });
  addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("drop").style.display = "none"; } });
  addEventListener("dragover", (e) => e.preventDefault());
  addEventListener("drop", async (e) => {
    e.preventDefault(); dragDepth = 0; $("drop").style.display = "none";
    if (busy || SHARE) return;
    const dt = e.dataTransfer; if (!dt) return;
    const entries = [];
    for (const it of Array.from(dt.items || [])) {
      if (it.kind !== "file" || typeof it.webkitGetAsEntry !== "function") continue;
      const en = it.webkitGetAsEntry(); if (en) entries.push(en);
    }
    const dir = entries.find((en) => en.isDirectory);
    if (dir) {
      const files = []; for (const en of entries) await walkEntry(en, files, 0);
      await importFolder(files, dir.name);
      return;
    }
    const fs = Array.from(dt.files || []); if (!fs.length) return;
    const sheet = fs.find((f) => SHEET_EXT.test(f.name));
    if (sheet) { await importLabels(sheet); return; }
    const a = exploring ? artAt(e.clientX, e.clientY) : null;
    const imgs = fs.filter((f) => /^image\//.test(f.type) || IMG_EXT.test(f.name));
    if (a && imgs.length === 1) { if (await replaceWith(a, imgs[0])) toast(`已更換「${a.work.title}」`); }
    else await importBatch(fs, { start: a ? a.idx : 0, quiet: exploring });
    if (editing) { $("v-img").src = editing.src; $("v-title").value = editing.work.title; }
  });

  addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  const CEILING_FANS=[];
  const TRACK_LIGHTS=[];
  const ART_LIGHTS=[];
  const SKYLIGHT_LIGHTS=[];
  const ENV_LIGHTS=[];
  const ENV_LIGHT_SETTINGS={brightness:.7,color:"yellow"};
  const ART_LIGHT_SETTINGS={all:false,persistent:false,brightness:0,color:'blue',projection:'circle-center',moveStarted:false,moveTime:0,lastX:0,lastZ:0,blackout:0};
  const ART_LIGHT_COLORS={white:0xfff8ef,yellow:0xffd27a,blue:0x8bcaff,red:0xff8d87};
  // Optical projection is independent of the permanent conventional-picture lighting.
  function opticalLightWork(work){return !!(work?.optoArt||work?.opticalId||work?.electronicId||work?.category==='optical-art'||/^optical-/.test(work?.id||''));}
  function artworkLighting(work){const optical=opticalLightWork(work);return {optical,circle:optical&&ART_LIGHT_SETTINGS.projection==='circle-center',power:optical?(work?.lightBrightness??ART_LIGHT_SETTINGS.brightness):(work?.regularLightBrightness??CFG.artLight?.regularBrightness??.7),color:optical?ART_LIGHT_COLORS[ART_LIGHT_SETTINGS.color]:ART_LIGHT_COLORS.yellow,persistent:!optical&&(CFG.artLight?.regularPersistent??true)};}
  function optoLightDefaults(config,works){if(config.artLightRevision==='opto-20261020-v9')return;config.artLight={...config.artLight,brightness:0};config.artLightRevision='opto-20261020-v9';for(const w of [...(works||[]),...(window.GENERATOR_PROJECT?.artworks||[]),...(window.GENERATOR_PROJECT?.pool||[])])if(opticalLightWork(w))delete w.lightBrightness;}
  function setArtLight(brightness,color){
    ART_LIGHT_SETTINGS.brightness=Math.max(0,Math.min(2,Number.isFinite(Number(brightness))?Number(brightness):1));
    ART_LIGHT_SETTINGS.color=Object.hasOwn(ART_LIGHT_COLORS,color)?color:'yellow';
    const tint=ART_LIGHT_COLORS[ART_LIGHT_SETTINGS.color];
    for(const light of TRACK_LIGHTS)light.color.setHex(tint);
    for(const a of ART_LIGHTS){a.lens.material.color.setHex(tint);a.halo.material.color.setHex(tint);}
    $('art-light-brightness').value=Math.round(ART_LIGHT_SETTINGS.brightness*100);
    $('art-light-value').textContent=Math.round(ART_LIGHT_SETTINGS.brightness*100)+'%';
    for(const key of Object.keys(ART_LIGHT_COLORS)){
      const button=$('art-light-'+key),on=key===ART_LIGHT_SETTINGS.color;
      button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));
    }
    lsSet('stl-gallery-art-light-brightness',String(ART_LIGHT_SETTINGS.brightness));
    lsSet('stl-gallery-art-light-color',ART_LIGHT_SETTINGS.color);
  }
  $('art-light-brightness').addEventListener('input',e=>setArtLight(Number(e.target.value)/100,ART_LIGHT_SETTINGS.color));
  for(const key of Object.keys(ART_LIGHT_COLORS))$('art-light-'+key).addEventListener('click',()=>setArtLight(ART_LIGHT_SETTINGS.brightness,key));

  function setupArtProjection(){optoLightDefaults(CFG,WORKS);if($('art-light-projection'))return;const label=document.createElement('label');label.style.cssText='display:grid;gap:6px;font-size:12px;padding:8px 0';label.append(document.createTextNode('光電藝術投射光形狀'));const select=document.createElement('select');select.id='art-light-projection';select.style.cssText='width:100%;min-height:36px;background:#17140f;color:var(--paper);border:1px solid var(--gold);font:inherit';for(const [value,text]of [['circle-center','圓形置中'],['ceiling','上方投射']]){const o=document.createElement('option');o.value=value;o.textContent=text;select.append(o);}select.value=CFG.artLight?.projection||'circle-center';ART_LIGHT_SETTINGS.projection=select.value;label.append(select);$('b-art-light-all').before(label);const note=document.createElement('p');note.id='regular-art-light-note';note.style.cssText='font-size:12px;line-height:1.6;color:var(--paper)';note.textContent='一般圖畫：原上方投射燈・70%・持續亮（暖黃光）';label.after(note);for(const t of ['keydown','keyup','pointerdown','pointerup'])select.addEventListener(t,e=>e.stopPropagation());select.onchange=()=>{ART_LIGHT_SETTINGS.projection=select.value;CFG.artLight.projection=select.value;genLampUpdate();markShadow();};}

  function setEnvLight(brightness,color){
    ENV_LIGHT_SETTINGS.brightness=Math.max(0,Math.min(2,Number.isFinite(Number(brightness))?Number(brightness):1));
    ENV_LIGHT_SETTINGS.color=Object.hasOwn(ART_LIGHT_COLORS,color)?color:'yellow';
    const tint=color==='yellow'?0xffe4c0:ART_LIGHT_COLORS[ENV_LIGHT_SETTINGS.color];
    for(const entry of ENV_LIGHTS){entry.light.intensity=entry.base*ENV_LIGHT_SETTINGS.brightness;entry.light.color.setHex(tint);entry.lens.material.color.setHex(tint);entry.lens.visible=ENV_LIGHT_SETTINGS.brightness>0;}
    $('env-light-brightness').value=Math.round(ENV_LIGHT_SETTINGS.brightness*100);
    $('env-light-value').textContent=Math.round(ENV_LIGHT_SETTINGS.brightness*100)+'%';
    for(const key of Object.keys(ART_LIGHT_COLORS)){const button=$('env-light-'+key),on=key===ENV_LIGHT_SETTINGS.color;button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));}
    lsSet('stl-gallery-env-light-brightness',String(ENV_LIGHT_SETTINGS.brightness));lsSet('stl-gallery-env-light-color',ENV_LIGHT_SETTINGS.color);
  }
  $('env-light-brightness').addEventListener('input',e=>setEnvLight(Number(e.target.value)/100,ENV_LIGHT_SETTINGS.color));
  for(const key of Object.keys(ART_LIGHT_COLORS))$('env-light-'+key).addEventListener('click',()=>setEnvLight(ENV_LIGHT_SETTINGS.brightness,key));
  function toggleAllArtLights(){
    ART_LIGHT_SETTINGS.all=!ART_LIGHT_SETTINGS.all;
    if(!ART_LIGHT_SETTINGS.all)ART_LIGHT_SETTINGS.persistent=false;
    syncPersistentLightButton();
    ART_LIGHT_SETTINGS.moveStarted=false;ART_LIGHT_SETTINGS.moveTime=0;
    ART_LIGHT_SETTINGS.lastX=camera.position.x;ART_LIGHT_SETTINGS.lastZ=camera.position.z;
    if(ART_LIGHT_SETTINGS.all){
      const first=TRACK_LIGHTS[0],parent=first.parent;
      while(TRACK_LIGHTS.length<Math.min(3,ART_LIGHTS.length)){
        const light=new THREE.SpotLight(ART_LIGHT_COLORS[ART_LIGHT_SETTINGS.color],0,14,Math.PI/9,.7,1);
        light.name='全亮畫作投射燈';light.userData.artIndex=-1;parent.add(light);parent.add(light.target);TRACK_LIGHTS.push(light);
      }
    }else{
      while(TRACK_LIGHTS.length>3){const light=TRACK_LIGHTS.pop();light.removeFromParent();light.target.removeFromParent();light.dispose();}
    }
    for(const light of TRACK_LIGHTS){light.intensity=0;light.userData.artIndex=-1;}
    const button=$('b-art-light-all');button.classList.toggle('on',ART_LIGHT_SETTINGS.all);button.setAttribute('aria-pressed',String(ART_LIGHT_SETTINGS.all));
    setLbl('b-art-light-all',ART_LIGHT_SETTINGS.persistent?'開場全亮：關（持續全亮中）':ART_LIGHT_SETTINGS.all?'開場全亮：開（移動後 2 秒熄燈）':'開場全亮：關（靠近感應）');button.blur();
  }
  function syncPersistentLightButton(){
    const button=$('b-art-light-persistent');
    button.classList.toggle('on',ART_LIGHT_SETTINGS.persistent);
    button.setAttribute('aria-pressed',String(ART_LIGHT_SETTINGS.persistent));
    setLbl('b-art-light-persistent',ART_LIGHT_SETTINGS.persistent?'持續全亮：開':'持續全亮：關');
  }
  function togglePersistentArtLights(){
    ART_LIGHT_SETTINGS.persistent=!ART_LIGHT_SETTINGS.persistent;
    ART_LIGHT_SETTINGS.moveStarted=false;ART_LIGHT_SETTINGS.moveTime=0;ART_LIGHT_SETTINGS.blackout=0;
    // Reuse the all-light pool; disabling immediately restores proximity sensing.
    if(ART_LIGHT_SETTINGS.all!==ART_LIGHT_SETTINGS.persistent)toggleAllArtLights();
    else{
      syncPersistentLightButton();
      setLbl('b-art-light-all',ART_LIGHT_SETTINGS.persistent?'開場全亮：關（持續全亮中）':'開場全亮：關（靠近感應）');
    }
    $('b-art-light-persistent').blur();
  }
  $('b-art-light-persistent').addEventListener('click',togglePersistentArtLights);
  $('b-art-light-all').addEventListener('click',toggleAllArtLights);
  const stlLightRay=new THREE.Raycaster();
  function stlArtVisible(a){const target=new V3(a.x,a.ty??HANG,a.z),direction=target.clone().sub(camera.position),distance=direction.length();stlLightRay.set(camera.position,direction.normalize());stlLightRay.far=Math.max(0,distance-.05);return !stlLightRay.intersectObjects(occluders,false).length;}
  function artLightTick(dt){
    if(ART_LIGHT_SETTINGS.all&&!ART_LIGHT_SETTINGS.persistent&&exploring&&!editing){
      const moved=Math.hypot(camera.position.x-ART_LIGHT_SETTINGS.lastX,camera.position.z-ART_LIGHT_SETTINGS.lastZ)>.002;
      if(moved)ART_LIGHT_SETTINGS.moveStarted=true;
      if(ART_LIGHT_SETTINGS.moveStarted)ART_LIGHT_SETTINGS.moveTime+=dt;
      if(ART_LIGHT_SETTINGS.moveTime>=2){
        toggleAllArtLights();ART_LIGHT_SETTINGS.blackout=.6;
        for(const a of ART_LIGHTS)a.amount=0;
      }
    }
    ART_LIGHT_SETTINGS.lastX=camera.position.x;ART_LIGHT_SETTINGS.lastZ=camera.position.z;
    ART_LIGHT_SETTINGS.blackout=Math.max(0,ART_LIGHT_SETTINGS.blackout-dt);
    const near=ART_LIGHTS.map(a=>({a,d:Math.hypot(camera.position.x-a.x,camera.position.z-a.z)}))
      .filter(v=>(artworkLighting(artworks[v.a.idx]?.work).persistent||ART_LIGHT_SETTINGS.blackout<=0)&&v.d<5.5&&(camera.position.x-v.a.x)*v.a.nx+(camera.position.z-v.a.z)*v.a.nz>0&&stlArtVisible(v.a))
      .sort((a,b)=>a.d-b.d).slice(0,MOBILE_GALLERY?1:3);
    const selected=new Map(near.map(v=>[v.a.idx,Math.min(1,(5.5-v.d)/2)]));
    const fade=1-Math.exp(-dt*4);
    for(const a of ART_LIGHTS){
      const lighting=artworkLighting(artworks[a.idx]?.work),target=lighting.persistent||ART_LIGHT_SETTINGS.all?1:(selected.get(a.idx)||0);a.amount+=(target-a.amount)*fade;
      const power=lighting.power;a.lens.material.color.setHex(lighting.color);a.halo.material.color.setHex(lighting.color);a.lens.material.opacity=a.amount*Math.min(1,power);a.halo.material.opacity=a.amount*.16*power;
      a.halo.visible=a.amount>.001;
      const art=artworks[a.idx];
      if(art?.mat&&!art.work.electronicId){
        art.mat.emissive.setHex(lighting.persistent?0xffffff:0x000000);art.mat.emissiveIntensity=lighting.persistent?power*.35:0;
        const brightness=.12+.88*a.amount*Math.min(1,power);
        art.mat.color.setRGB(brightness,brightness,brightness);
      }
    }
    for(const light of TRACK_LIGHTS){
      if(!selected.has(light.userData.artIndex)){
        light.intensity+=(0-light.intensity)*fade;
        if(light.intensity<.1){light.intensity=0;light.userData.artIndex=-1;}
      }
    }
    for(const v of near){
      let light=TRACK_LIGHTS.find(l=>l.userData.artIndex===v.a.idx);
      if(!light){light=TRACK_LIGHTS.find(l=>l.userData.artIndex===-1);if(!light)continue;light.userData.artIndex=v.a.idx;}
      const lighting=artworkLighting(artworks[v.a.idx]?.work),circle=lighting.circle,radius=Math.hypot(artworks[v.a.idx]?.W||1,artworks[v.a.idx]?.H||1)*.58;light.color.setHex(lighting.color);light.position.set(circle?v.a.x+v.a.nx*1.8:v.a.lx,circle?(v.a.ty??HANG):(v.a.ly??5.52),circle?v.a.z+v.a.nz*1.8:v.a.lz);light.target.position.set(v.a.tx,v.a.ty??HANG,v.a.tz);
      light.angle=circle?Math.atan2(radius,1.8):(v.a.beamAngle||Math.PI/9);light.penumbra=circle?.55:1;light.distance=circle?1.8+radius*1.5:(v.a.beamDistance||12);light.intensity+=(v.a.amount*37.5*lighting.power-light.intensity)*fade;
    }
  }
  function fanTick(dt){for(const fan of CEILING_FANS)fan.rotation.y+=dt*.9;}
  const SKYLIGHT={open:false,amount:0,panels:[]};
  function toggleSkylight(){
    SKYLIGHT.open=!SKYLIGHT.open;
    const button=$('b-skylight');button.classList.toggle('on',SKYLIGHT.open);
    button.setAttribute('aria-pressed',String(SKYLIGHT.open));
    setLbl('b-skylight',SKYLIGHT.open?'天窗：關閉':'天窗：開啟');button.blur();
  }
  function skylightTick(dt){
    const target=SKYLIGHT.open?1:0,delta=Math.max(0,dt)/1.8;
    SKYLIGHT.amount+=Math.max(-delta,Math.min(delta,target-SKYLIGHT.amount));
    const t=SKYLIGHT.amount,smooth=t*t*(3-2*t);
    for(const panel of SKYLIGHT.panels)panel.pivot.rotation.z=panel.sign*smooth*(panel.layout?Math.PI/2:Math.PI/3);
  }
  $('b-skylight').addEventListener('click',toggleSkylight);

  /* ================= 工業風展廳（依參考圖） ================= */
  function industrialSurfaceTex(kind){
    const n=1024,c=cv(n,n),g=c.getContext('2d');let seed=kind==='floor'?712:317;
    const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    g.fillStyle=kind==='floor'?'#838781':'#aaa9a3';g.fillRect(0,0,n,n);
    // Broad tonal variation avoids a uniformly flat gray surface.
    for(let i=0;i<85;i++){
      const x=rand()*n,y=rand()*n,r=30+rand()*140,gr=g.createRadialGradient(x,y,0,x,y,r);
      gr.addColorStop(0,rand()<.5?'rgba(58,60,57,.07)':'rgba(226,223,213,.09)');gr.addColorStop(1,'rgba(128,128,128,0)');
      g.fillStyle=gr;g.fillRect(x-r,y-r,2*r,2*r);
    }
    if(kind==='floor'){
      const palette=['#d4d0c3','#bbb8ae','#555b58','#69756f','#938c79','#454c49','#e0d9c7'];
      for(let i=0;i<12500;i++){
        const x=rand()*n,y=rand()*n,r=.6+Math.pow(rand(),3)*7,vertices=4+Math.floor(rand()*4);
        g.fillStyle=palette[Math.floor(rand()*palette.length)];g.beginPath();
        for(let k=0;k<vertices;k++){const a=k/vertices*Math.PI*2,rr=r*(.65+rand()*.5);const px=x+Math.cos(a)*rr,py=y+Math.sin(a)*rr;k?g.lineTo(px,py):g.moveTo(px,py);}g.closePath();g.fill();
      }
    }else{
      for(let i=0;i<9000;i++){
        const x=rand()*n,y=rand()*n,r=.25+Math.pow(rand(),4)*2.2;
        g.fillStyle=`rgba(58,60,56,${.07+rand()*.23})`;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
      }
      // Cast formwork panel joints and fine horizontal board grain.
      for(let y=0;y<n;y+=128){g.fillStyle='rgba(68,69,64,.16)';g.fillRect(0,y,n,2);g.fillStyle='rgba(229,225,215,.2)';g.fillRect(0,y+2,n,1);}
      for(let i=0;i<650;i++){g.strokeStyle=`rgba(68,67,60,${.015+rand()*.04})`;g.lineWidth=.4;g.beginPath();const x=rand()*n,y=rand()*n;g.moveTo(x,y);g.lineTo(x+20+rand()*120,y+(rand()-.5)*2);g.stroke();}
    }
    const pixels=g.getImageData(0,0,n,n);for(let i=0;i<pixels.data.length;i+=4){const v=(rand()-.5)*(kind==='floor'?8:15);for(let k=0;k<3;k++)pixels.data[i+k]+=v;}g.putImageData(pixels,0,0);
    const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=ANISO;t.colorSpace=THREE.SRGBColorSpace;
    const bump=t.clone();bump.colorSpace=THREE.NoColorSpace;bump.needsUpdate=true;t.userData.bump=bump;
    return t;
  }
  function industrialFloorTex(){const t=industrialSurfaceTex('floor');t.repeat.set(8,28/3);t.userData.bump.repeat.copy(t.repeat);return t;}
  function buildIndustrialGallery() {
    IND_SOLIDS.length=0;layoutStlArt();
    const ct=industrialSurfaceTex('concrete');
    const concrete=new THREE.MeshStandardMaterial({map:ct,bumpMap:ct.userData.bump,bumpScale:.025,color:0xd2d3ce,roughness:.93});
    const dark=new THREE.MeshStandardMaterial({color:0x181d20,roughness:.65,metalness:.55});
    const ft=industrialFloorTex();ft.repeat.set(1,1);ft.userData.bump.repeat.set(1,1);
    const floorMat=new THREE.MeshStandardMaterial({map:ft,bumpMap:ft.userData.bump,bumpScale:.007,roughness:.58});
    const ceiling=new THREE.MeshStandardMaterial({color:0x171b1e,roughness:.95,side:THREE.DoubleSide});
    const glass=new THREE.MeshStandardMaterial({color:0xc5dce3,transparent:true,opacity:.17,roughness:.2,side:THREE.DoubleSide,depthWrite:false});
    let archRole=null;
    const box=(w,h,d,x,y,z,mat=dark,solid=false)=>{
      const geo=new THREE.BoxGeometry(w,h,d);
      if(mat===concrete){const p=geo.attributes.position,n=geo.attributes.normal,u=geo.attributes.uv;
        for(let i=0;i<p.count;i++)u.setXY(i,(Math.abs(n.getX(i))>.5?p.getZ(i)+z:p.getX(i)+x)/2,(p.getY(i)+y)/2);}
      const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);
      if(archRole)m.userData.archRole=archRole;if(mat===concrete)m.userData.greyWall=concrete;
      if(solid){indSolid('實體牆／柱',x,y,z,w,h,d);occluders.push(m);}return m;
    };
    function slab(y,mat,hole){
      const shape=new THREE.Shape();STL_PLAN.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
      if(hole){const r=STL_ROOF,h=new THREE.Path();h.moveTo(r.cx-r.half,-r.zMin);h.lineTo(r.cx-r.half,-r.zMax);h.lineTo(r.cx+r.half,-r.zMax);h.lineTo(r.cx+r.half,-r.zMin);h.closePath();shape.holes.push(h);}
      if(hole)for(const o of LAYOUT.objects.filter(o=>o.type==='skylight')){const b=layoutBounds(o),h=new THREE.Path();h.moveTo(b.minX,-b.minZ);h.lineTo(b.minX,-b.maxZ);h.lineTo(b.maxX,-b.maxZ);h.lineTo(b.maxX,-b.minZ);h.closePath();shape.holes.push(h);}
      const g=new THREE.ShapeGeometry(shape);g.rotateX(-Math.PI/2);
      if(y===0){const p=g.attributes.position,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/4,p.getZ(i)/4);}
      const m=new THREE.Mesh(g,mat);m.position.y=y;m.receiveShadow=true;m.castShadow=y>0;scene.add(m);if(y>0)occluders.push(m);if(y)m.userData.archRole='ceiling';m.name=y?'依輪廓建立的黑色屋頂':'依 STL 輪廓建立的磨石地板';return m;
    }
    slab(0,floorMat,false);let roofMesh=slab(6,ceiling,true);
    let wallNodes=[],wallSolids=[];
    function rebuildLayoutWalls(){
      layoutRemoveNodes(wallNodes,wallSolids);const beforeNodes=new Set(scene.children),beforeS=IND_SOLIDS.length;
    // Every exterior segment is built around actual window / entrance holes.
    for(let i=0;i<STL_PLAN.length;i++){
      const a=STL_PLAN[i],b=STL_PLAN[(i+1)%STL_PLAN.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),horizontal=Math.abs(dz)<.001;
      const lo=horizontal?Math.min(a[0],b[0]):Math.min(a[1],b[1]),hi=lo+len,fixed=horizontal?a[1]:a[0];
      const holes=[];
      if(i===ENTRANCE_EDGE)holes.push({a:STL_START.x-1.5,b:STL_START.x+1.5,bottom:0,top:3.3,door:true});
      else if(WINDOW_EDGES.includes(i)&&len>5.5){const c=(lo+hi)/2,w=Math.min(5.4,len-2.4);holes.push({a:c-w/2,b:c+w/2,bottom:4.05,top:5.15});}
      holes.push(...LAYOUT.objects.filter(o=>o.type==='window'&&o.edge===i).map(o=>({a:o.u-o.w/2,b:o.u+o.w/2,bottom:o.sill,top:o.sill+o.h})));
      const us=[...new Set([lo,hi,...holes.flatMap(h=>[h.a,h.b])])].sort((a,b)=>a-b);
      const ys=[...new Set([0,6,...holes.flatMap(h=>[h.bottom,h.top])])].sort((a,b)=>a-b);
      const part=(w,h,u,y,d=.28,mat=concrete,solid=true)=>horizontal?box(w,h,d,u,y,fixed,mat,solid):box(d,h,w,fixed,y,u,mat,solid);
      for(let j=1;j<us.length;j++)for(let k=1;k<ys.length;k++){
        const u=(us[j]+us[j-1])/2,y=(ys[k]+ys[k-1])/2;
        if(holes.some(h=>u>h.a&&u<h.b&&y>h.bottom&&y<h.top))continue;
        part(us[j]-us[j-1],ys[k]-ys[k-1],u,y);
      }
      for(const h of holes){
        const c=(h.a+h.b)/2,w=h.b-h.a,height=h.top-h.bottom,y=(h.top+h.bottom)/2;
        part(.065,height,h.a,y,.18,dark,false);part(.065,height,h.b,y,.18,dark,false);part(w+.1,.065,c,h.top,.18,dark,false);
        if(!h.door){
          part(w+.1,.065,c,h.bottom,.18,dark,false);
          for(let u=h.a+1.35;u<h.b-.4;u+=1.35)part(.055,height,u,y,.12,dark,false);
          const m=new THREE.Mesh(new THREE.PlaneGeometry(w,height),glass);
          if(horizontal)m.position.set(c,y,fixed);else{m.position.set(fixed,y,c);m.rotation.y=Math.PI/2;}
          scene.add(m);if(horizontal)indSolid('封閉玻璃窗',c,y,fixed,w,height,.12);else indSolid('封閉玻璃窗',fixed,y,c,.12,height,w);
        }
      }
      // Continuous dark track and lower skirting follow the same perimeter.
      const nx=-dz/len,nz=dx/len;
      archRole=null;
      if(i!==ENTRANCE_EDGE){if(horizontal)box(len,.055,.06,(a[0]+b[0])/2+nx*.17,.08,fixed+nz*.17);else box(.06,.055,len,fixed+nx*.17,.08,(a[1]+b[1])/2+nz*.17);}
      archRole='rig';
      if(horizontal)box(len,.07,.075,(a[0]+b[0])/2+nx*.95,5.78,fixed+nz*.95);
      else box(.075,.07,len,fixed+nx*.95,5.78,(a[1]+b[1])/2+nz*.95);
    }
      archRole=null;wallNodes=scene.children.filter(m=>!beforeNodes.has(m));wallSolids=IND_SOLIDS.slice(beforeS);
    }
    rebuildLayoutWalls();
    LAYOUT.rebuildArchitecture=()=>{rebuildLayoutWalls();layoutRemoveNodes([roofMesh],[]);roofMesh=slab(6,ceiling,true);applyArchitecture();};
    for(const [x,z] of [[-17.1,-3.7],[-17.1,3.7],[17.1,-3.7],[17.1,3.7],[-3.1,12.4],[3.1,12.4],[-3.1,-12.4],[3.1,-12.4]]){
      if(STL_ART_SLOTS.some(a=>Math.hypot(a.x-x,a.z-z)<1.2))continue;
      box(.38,6,.38,x,3,z,concrete,true);box(.46,.12,.46,x,.06,z,concrete);
    }
    archRole='ceiling';const roofBefore=new Set(scene.children);
    // Exposed steel beams divide the solid roof areas; none block the neck.
    for(const [x,z,w,d] of [[0,-8,7.3,.13],[0,8,7.3,.13],[-11,0,.13,8.3],[11,0,.13,8.3]]){
      box(w,.27,d,x,5.83,z);indSolid('黑色屋頂鋼梁',x,5.83,z,w,.27,d,{walk:false});
    }
    const r=STL_ROOF,xL=r.cx-r.half,xR=r.cx+r.half;
    function beam(a,b,w=.08){const m=new THREE.Mesh(new THREE.BoxGeometry(w,a.distanceTo(b),w),dark);m.position.copy(a).lerp(b,.5);m.quaternion.setFromUnitVectors(new V3(0,1,0),b.clone().sub(a).normalize());m.castShadow=true;scene.add(m);}
    SKYLIGHT.panels.length=0;
    for(const sign of [-1,1]){
      const x=sign<0?xL:xR,pivot=new THREE.Group();pivot.position.set(r.cx,r.ridge,0);
      const points=[new V3(x-r.cx,r.eave-r.ridge,r.zMin),new V3(0,0,r.zMin),new V3(0,0,r.zMax),new V3(x-r.cx,r.eave-r.ridge,r.zMax)];
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(p=>p.toArray()),3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();pivot.add(new THREE.Mesh(g,glass));
      for(let j=0;j<4;j++){const a=points[j],b=points[(j+1)%4],m=new THREE.Mesh(new THREE.BoxGeometry(.07,a.distanceTo(b),.07),dark);m.position.copy(a).lerp(b,.5);m.quaternion.setFromUnitVectors(new V3(0,1,0),b.clone().sub(a).normalize());pivot.add(m);}
      scene.add(pivot);SKYLIGHT.panels.push({pivot,sign});
    }
    for(const z of [r.zMin,r.zMax]){
      const pts=[xL,r.eave,z,r.cx,r.ridge,z,xR,r.eave,z];const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.computeVertexNormals();scene.add(new THREE.Mesh(g,glass));
      for(const [xa,xb,ya,yb] of [[xL,r.cx,r.eave,r.ridge],[r.cx,xR,r.ridge,r.eave]])beam(new V3(xa,ya,z),new V3(xb,yb,z),.12);
      box(6.65,.2,.18,r.cx,6.08,z);
    }
    for(const x of [xL,xR])box(.18,.3,r.zMax-r.zMin+.2,x,6.04,r.cz);
    for(let j=0;j<4;j++){
      const z=r.zMin+j*(r.zMax-r.zMin)/3;
      beam(new V3(xL,r.eave,z),new V3(r.cx,r.ridge,z),.10);beam(new V3(r.cx,r.ridge,z),new V3(xR,r.eave,z),.10);
      beam(new V3(xL,5.78,z),new V3(xR,5.78,z),.10);
      for(let k=0;k<6;k++){const xa=xL+k*6.4/6,xb=xa+6.4/6,top=x=>r.eave+(r.ridge-r.eave)*(1-Math.abs(x-r.cx)/r.half);beam(new V3(xa,k%2?top(xa):5.78,z),new V3(xb,k%2?5.78:top(xb),z),.045);}
    }
    for(const m of scene.children)if(!roofBefore.has(m))m.userData.archRole='ceiling';archRole='rig';
    const c=cv(128,128),gc=c.getContext('2d'),grad=gc.createRadialGradient(64,64,3,64,64,64);grad.addColorStop(0,'rgba(255,255,255,.7)');grad.addColorStop(.4,'rgba(255,255,255,.25)');grad.addColorStop(1,'rgba(255,255,255,0)');gc.fillStyle=grad;gc.fillRect(0,0,128,128);
    const glow=new THREE.CanvasTexture(c);TRACK_LIGHTS.length=0;ART_LIGHTS.length=0;ENV_LIGHTS.length=0;SKYLIGHT_LIGHTS.length=0;
    for(const lamp of lamps)scene.remove(lamp);lamps.length=0;
    STL_ART_SLOTS.forEach((s,i)=>{
      const nx=Math.sin(s.ry),nz=Math.cos(s.ry),lx=s.x+nx*.95,lz=s.z+nz*.95;
      const head=new THREE.Group();head.position.set(lx,5.55,lz);head.quaternion.setFromUnitVectors(new V3(0,-1,0),new V3(s.x-lx,HANG-5.55,s.z-lz).normalize());
      head.add(new THREE.Mesh(new THREE.CylinderGeometry(.11,.12,.28,12),dark));
      const lens=new THREE.Mesh(new THREE.CircleGeometry(.09,12),new THREE.MeshBasicMaterial({color:0xffd783,toneMapped:false,transparent:true,opacity:0}));lens.rotation.x=Math.PI/2;lens.position.y=-.15;head.add(lens);head.userData.archRole='rig';scene.add(head);
      const halo=new THREE.Mesh(new THREE.PlaneGeometry(3.15,3.1),new THREE.MeshBasicMaterial({map:glow,color:0xffd58a,transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending}));halo.position.set(s.x+nx*.01,HANG,s.z+nz*.01);halo.rotation.y=s.ry;scene.add(halo);
      ART_LIGHTS.push({head,idx:i,x:s.x,z:s.z,nx,nz,lx,lz,tx:s.x,tz:s.z,lens,halo,amount:0});
    });
    for(let i=0;i<3;i++){const l=new THREE.SpotLight(0xffd27a,0,12,Math.PI/9,.9,1);l.userData.artIndex=-1;scene.add(l);scene.add(l.target);TRACK_LIGHTS.push(l);}
    for(const [x,z,tx,tz,base] of [[xL-.3,r.zMin-.3,r.cx,r.zMin-1,32],[xR+.3,r.zMax+.3,r.cx,r.zMax+1,32],[-16.4,0,-17.6,0,10],[16.4,0,17.6,0,10],[0,-11.6,0,-12.7,10],[0,11.6,0,12.7,10]]){
      const origin=new V3(x,4.9,z),target=new V3(tx,5.98,tz),head=new THREE.Group();head.position.copy(origin);head.quaternion.setFromUnitVectors(new V3(0,-1,0),target.clone().sub(origin).normalize());head.add(new THREE.Mesh(new THREE.CylinderGeometry(.09,.11,.2,12),dark));
      const lens=new THREE.Mesh(new THREE.CircleGeometry(.08,12),new THREE.MeshBasicMaterial({color:0xffe4b8,toneMapped:false}));lens.rotation.x=Math.PI/2;lens.position.y=-.11;head.add(lens);head.userData.archRole='rig';scene.add(head);
      const light=new THREE.SpotLight(0xffe4c0,base,10,Math.PI/3,1,1);light.position.copy(origin);light.target.position.copy(target);scene.add(light);scene.add(light.target);ENV_LIGHTS.push({light,lens,base});SKYLIGHT_LIGHTS.push(light);
    }
    archRole='ceiling';CEILING_FANS.length=0;
    for(const [x,z] of [[0,-8],[0,8],[-11,0],[11,0]]){
      box(.06,.55,.06,x,5.5,z);const rotor=new THREE.Group();rotor.position.set(x,5.13,z);rotor.userData.archRole='ceiling';scene.add(rotor);rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(.19,.16,.22,16),dark));
      for(let j=0;j<3;j++){const a=j*TAU/3,m=new THREE.Mesh(new THREE.BoxGeometry(1.35,.018,.2),dark);m.position.set(Math.cos(a)*.77,-.1,Math.sin(a)*.77);m.rotation.y=-a;rotor.add(m);}CEILING_FANS.push(rotor);indSolid('薄葉工業吊扇',x,5.15,z,3.2,.45,3.2,{walk:false});
    }
    archRole=null;
    // Flush timber landing at the entrance, with three guarded exterior edges.
    const wood=new THREE.MeshStandardMaterial({color:0x896747,roughness:.85,map:woodTex()});
    const balconyW=BALCONY.maxX-BALCONY.minX,balconyD=ENTRANCE_Z-BALCONY.minZ,balconyZ=(ENTRANCE_Z+BALCONY.minZ)/2;
    for(let i=0;i<27;i++)box(balconyW/27-.007,.1,balconyD,BALCONY.minX+(i+.5)*balconyW/27,-.05,balconyZ,wood);
    for(const [x,z,w,d] of [[0,BALCONY.minZ+.05,balconyW,.06],[BALCONY.minX+.05,balconyZ,.06,balconyD],[BALCONY.maxX-.05,balconyZ,.06,balconyD]]){
      for(const y of [.2,.65,1.1])box(w,.045,d,x,y,z);indSolid('陽台護欄',x,.6,z,w,1.2,d);
      const len=Math.max(w,d),n=Math.ceil(len/1.2);for(let k=0;k<=n;k++)box(.05,1.1,.05,w>d?x-w/2+w*k/n:x,.55,w>d?z:z-d/2+d*k/n);
    }
    // Lightweight silver exhibition trusses: separate from ceiling and lamps' actual light.
    const silver=new THREE.MeshStandardMaterial({color:0xc6cbce,metalness:.7,roughness:.4});
    const trussMatrices=[];
    function trussMember(a,b,r=.025){const m=new THREE.Object3D();m.position.copy(a).lerp(b,.5);m.quaternion.setFromUnitVectors(UP,b.clone().sub(a).normalize());m.scale.set(r,a.distanceTo(b),r);m.updateMatrix();trussMatrices.push(m.matrix.clone());}
    function truss(x1,z1,x2,z2){const length=Math.hypot(x2-x1,z2-z1),n=Math.ceil(length/1.15),point=(t,y)=>new V3(x1+(x2-x1)*t,y,z1+(z2-z1)*t);
      trussMember(point(0,5.96),point(1,5.96),.035);trussMember(point(0,6.32),point(1,6.32),.035);
      for(let i=0;i<n;i++){trussMember(point(i/n,i%2?6.32:5.96),point((i+1)/n,i%2?5.96:6.32));trussMember(point(i/n,5.96),point(i/n,6.32));}}
    for(const z of [-3.55,3.55])truss(-17.1,z,17.1,z);
    for(const x of [-3.05,3.05])truss(x,-12.4,x,12.4);
    for(const z of [-11,-7,7,11])truss(-3.05,z,3.05,z);
    for(const x of [-14,-9,9,14])truss(x,-3.55,x,3.55);
    const trussMesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,6),silver,trussMatrices.length);trussMatrices.forEach((matrix,i)=>trussMesh.setMatrixAt(i,matrix));trussMesh.userData.archRole='rig';trussMesh.castShadow=true;trussMesh.receiveShadow=true;scene.add(trussMesh);
    // Panorama stays outside the new footprint and is compatible with imported panoramas.
    const st=new THREE.PlaneGeometry(100,100);st.rotateX(-Math.PI/2);OUT.street=new THREE.Mesh(st,M.street);OUT.street.position.y=-.09;scene.add(OUT.street);
    OUT.cityTex=cityTex();M.city=new THREE.MeshBasicMaterial({map:OUT.cityTex,side:THREE.BackSide,fog:false,depthWrite:false});const cg=new THREE.CylinderGeometry(40,40,1,96,1,true);cg.translate(0,.5,0);OUT.mesh=new THREE.Mesh(cg,M.city);OUT.mesh.scale.y=30;OUT.mesh.position.y=-2;OUT.mesh.renderOrder=-.5;scene.add(OUT.mesh);
    const cap=new THREE.CircleGeometry(40.5,64);cap.rotateX(-Math.PI/2);OUT.cap=new THREE.Mesh(cap,new THREE.MeshBasicMaterial({color:0x777777,fog:false,toneMapped:false}));OUT.cap.position.y=-.1;OUT.cap.visible=false;scene.add(OUT.cap);
    M.sky=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{top:{value:new THREE.Color(0x78addf)},bot:{value:new THREE.Color(0xe2edf3)},stars:{value:0}},vertexShader:'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'uniform vec3 top;uniform vec3 bot;varying vec3 vD;void main(){float h=clamp(normalize(vD).y,0.0,1.0);gl_FragColor=vec4(mix(bot,top,pow(h,.6)),1.0);}'});const industrialSky=new THREE.Mesh(new THREE.SphereGeometry(95,24,12),M.sky);industrialSky.name='Industrial procedural sky';industrialSky.renderOrder=-1;scene.add(industrialSky);
    atrium.position.set(STL_ROOF.cx,5.3,STL_ROOF.cz);sun.target.position.set(-4,2,1);Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28});sun.shadow.camera.updateProjectionMatrix();
  }


  /* Interactive floor plan: shared by the entrance and the control panel. */
  const PLAN={selected:0,dialog:$('gallery-plan')};
  function planSvg(tag,attrs,parent,text){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs||{}))e.setAttribute(k,v);if(text!=null)e.textContent=text;(parent||$('plan-svg')).appendChild(e);return e;}
  function selectPlanArt(idx){
    PLAN.selected=idx;const a=artworks[idx];if(!a)return;
    $('plan-art-select').value=String(idx);$('plan-preview').src=a.src||'';
    $('plan-work-title').textContent=String(idx+1).padStart(2,'0')+' · '+a.work.title;
    $('plan-work-meta').textContent=[a.work.artist,a.work.year].filter(Boolean).join(' · ');
    for(const e of $('plan-svg').querySelectorAll('.plan-art'))e.classList.toggle('selected',Number(e.dataset.idx)===idx);
  }
  function showGalleryPlan(){
    if(!artworks.length){toast('畫作載入中，請稍候');return;}
    if(document.pointerLockElement)document.exitPointerLock();for(const k of Object.keys(keys))delete keys[k];wheelBoost=0;
    stopTour();stopFly(true);stopRide(true);putDown(true);mover=null;
    const svg=$('plan-svg');svg.replaceChildren();
    const defs=planSvg('defs',{},svg),grid=planSvg('pattern',{id:'plan-grid',width:.25,height:.25,patternUnits:'userSpaceOnUse'},defs);planSvg('path',{d:'M .25 0 L 0 0 0 .25',fill:'none',stroke:'#263039','stroke-width':.012},grid);
    planSvg('rect',{x:-21,y:-19,width:42,height:35,fill:'url(#plan-grid)'});
    planSvg('rect',{x:BALCONY.minX,y:BALCONY.minZ,width:BALCONY.maxX-BALCONY.minX,height:BALCONY.maxZ-BALCONY.minZ,fill:'#5b4533',stroke:'#947557','stroke-width':.12});
    planSvg('polygon',{points:STL_PLAN.map(p=>p.join(',')).join(' '),fill:'#2a343c',stroke:'#c8cdd0','stroke-width':.16});
    GEN_PROJECT.walls.filter(w=>!w.outer).forEach(w=>planSvg('line',{x1:w.x1,y1:w.z1,x2:w.x2,y2:w.z2,stroke:'#f5f1e8','stroke-width':w.t}));
    planSvg('line',{x1:STL_START.x-1.5,y1:ENTRANCE_Z,x2:STL_START.x+1.5,y2:ENTRANCE_Z,stroke:'#66c9aa','stroke-width':.25});
    const r=STL_ROOF;planSvg('rect',{x:r.cx-r.half,y:r.zMin,width:r.half*2,height:r.zMax-r.zMin,fill:'#51869a','fill-opacity':.25,stroke:'#6294a6','stroke-dasharray':'.2 .15','stroke-width':.07});
    for(const [x,z,label] of [[0,-8,'入口展區'],[0,0,'中央／天窗'],[0,8,'北側展區'],[-11,0,'西側展區'],[11,0,'東側展區'],[0,(BALCONY.minZ+ENTRANCE_Z)/2,'入口陽台']])planSvg('text',{x,y:z,fill:'#a8b6bf','font-size':.62,'text-anchor':'middle'},svg,label);
    const select=$('plan-art-select');select.replaceChildren();
    artworks.forEach((a,i)=>{
      const nx=Math.sin(a.slot.ry),nz=Math.cos(a.slot.ry),x=a.slot.x+nx*.6,z=a.slot.z+nz*.6;
      const g=planSvg('g',{class:'plan-art'+(opticalLightWork(a.work)?' plan-opto':''),tabindex:0,role:'button','aria-label':String(i+1).padStart(2,'0')+' '+a.work.title,'data-idx':i},svg);
      planSvg('title',{},g,a.work.title);planSvg('circle',{cx:x,cy:z,r:.70},g);planSvg('text',{x,y:z},g,String(i+1).padStart(2,'0'));
      g.onclick=()=>selectPlanArt(i);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectPlanArt(i);}};
      const option=document.createElement('option');option.value=i;option.textContent=String(i+1).padStart(2,'0')+' · '+a.work.title;select.appendChild(option);
    });
    const player=planSvg('g',{transform:`translate(${camera.position.x} ${camera.position.z}) rotate(${-camera.rotation.y*180/Math.PI})`});
    planSvg('circle',{cx:0,cy:0,r:.33,fill:'#79d8ff',stroke:'#0a2433','stroke-width':.08},player);
    planSvg('path',{d:'M 0 -.95 L -.26 -.43 L .26 -.43 Z',fill:'#79d8ff',stroke:'#0a2433','stroke-width':.04},player);
    selectPlanArt(Math.min(PLAN.selected,artworks.length-1));layoutRender();layoutControls();if(!PLAN.dialog.open)PLAN.dialog.showModal();$('plan-close').focus();
  }
  function closeGalleryPlan(){PLAN.dialog.close();for(const k of Object.keys(keys))delete keys[k];wheelBoost=0;}
  $('b-plan').addEventListener('click',showGalleryPlan);$('cover-plan').addEventListener('click',showGalleryPlan);$('plan-close').addEventListener('click',closeGalleryPlan);
  $('plan-art-select').addEventListener('change',e=>selectPlanArt(Number(e.target.value)));
  $('plan-go').addEventListener('click',()=>{const a=artworks[PLAN.selected];closeGalleryPlan();stopTour();stopFly(true);stopRide(true);putDown(true);closeViewer();hideCover();const v=viewSpot(a);try{flyTo(v.pos,v.look,Math.max(1.5,camera.position.distanceTo(v.pos)/3),()=>adoptCamera(v.look,0),false);}catch(e){toast('目前位置無法前往，請回到入口再試');}});
  $('plan-view').addEventListener('click',()=>{const a=artworks[PLAN.selected];closeGalleryPlan();stopTour();stopFly(true);stopRide(true);putDown(true);showViewer(a);});
  addEventListener('keydown',e=>{
    if(PLAN.dialog.open){if(e.code==='Escape'){e.preventDefault();closeGalleryPlan();e.stopImmediatePropagation();}return;}
    if(e.code==='KeyM'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){e.preventDefault();e.stopImmediatePropagation();showGalleryPlan();}
  },true);
  PLAN.dialog.addEventListener('keydown',e=>e.stopPropagation());
  addEventListener('keyup',e=>{if(PLAN.dialog.open)e.stopImmediatePropagation();},true);
  addEventListener('wheel',e=>{if(PLAN.dialog.open)e.stopImmediatePropagation();},{capture:true});

  const LAYOUT_KEY='cross-step-layout-v1';
  const FURNITURE_TYPES=['spool','crate','table','bench','chair'];
  const LAYOUT_TYPES={table:{name:'木桌',w:1.25,d:2.6,h:.76},bench:{name:'長椅',w:.5,d:2.6,h:.45},chair:{name:'單椅',w:.55,d:.55,h:.9},spool:{name:'木製電纜桌',w:1.5,d:1.5,h:.85},crate:{name:'木箱',w:1.1,d:.9,h:.8},window:{name:'窗戶',w:1.2,d:.28,h:1.6,sill:3.5},skylight:{name:'天窗',w:2.2,d:2.8,h:.7}};
  const LAYOUT={objects:[],selected:null,tool:null,drag:null,undo:[],redo:[],group:null,solids:[],meshes:[],skyPanels:[],rebuildArchitecture:null};
  let hasSavedLayout=false;
  try{const raw=(window.GALLERY_LAYOUT?.footprint==='wall-step-cross-v1'?window.GALLERY_LAYOUT:null)||(!SHARE&&JSON.parse(lsGet(LAYOUT_KEY)||'null'));if(raw&&Array.isArray(raw.objects)){hasSavedLayout=true;LAYOUT.objects=raw.objects.slice(0,60).filter(o=>LAYOUT_TYPES[o.type]&&[o.x,o.z,o.w,o.d,o.h,o.angle||0].every(Number.isFinite)&&o.w>=.4&&o.w<=5&&o.d>=(o.type==='window'?.1:.4)&&o.d<=5&&o.h>=.25&&o.h<=4).map((o,i)=>({...o,id:String(o.id||'saved-'+i)}));}}catch(e){}
  function defaultFurniture(){return JSON.parse(JSON.stringify(TEMPLATE.layout.objects));}
  if(!hasSavedLayout)LAYOUT.objects=defaultFurniture();
  $('b-furniture').onclick=()=>{if(SHARE)return;const keep=layoutCopy(),defaults=defaultFurniture();LAYOUT.objects=keep.filter(o=>!['table','bench','chair'].includes(o.type)).concat(defaults);const error=defaults.map(layoutValid).find(Boolean);if(error){LAYOUT.objects=keep;toast('無法恢復桌椅：'+error);return;}LAYOUT.undo.push(keep);LAYOUT.redo=[];LAYOUT.selected=null;layoutApply();toast('已恢復中央木桌與兩張長椅');};
  const layoutCopy=()=>JSON.parse(JSON.stringify(LAYOUT.objects));
  function layoutPersist(){if(!SHARE)lsSet(LAYOUT_KEY,JSON.stringify({version:1,objects:LAYOUT.objects}));}
  function layoutWall(edge){const a=STL_PLAN[edge],b=STL_PLAN[(edge+1)%STL_PLAN.length];if(!a||!b)return null;const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);return {a,b,dx,dz,len,nx:-dz/len,nz:dx/len,horizontal:Math.abs(dz)<.001};}
  function layoutSnap(o,x,z,free=false){
    const snap=!free&&$('layout-snap').checked,step=snap?.25:.01;
    const q={...o,x:Math.round(x/step)*step,z:Math.round(z/step)*step};
    if(snap&&o.type!=='window'){
      for(const key of ['x','z']){const v=key==='x'?x:z;let closest=.18;
        for(const other of LAYOUT.objects){if(other.id===o.id||((other.type==='skylight')!==(o.type==='skylight'))||other.type==='window')continue;
          const dist=Math.abs(other[key]-v);if(dist<closest){closest=dist;q[key]=other[key];q[key==='x'?'guideX':'guideZ']=other[key];}}
      }
    }
    if(q.type==='window'){
      let best=null;for(let i=0;i<STL_PLAN.length;i++){const e=layoutWall(i),t=Math.max(0,Math.min(1,((x-e.a[0])*e.dx+(z-e.a[1])*e.dz)/(e.len*e.len))),px=e.a[0]+e.dx*t,pz=e.a[1]+e.dz*t,dist=Math.hypot(x-px,z-pz);if(!best||dist<best.dist)best={edge:i,x:px,z:pz,dist,e};}
      if(best){q.edge=best.edge;q.x=best.x;q.z=best.z;q.u=best.e.horizontal?q.x:q.z;
        if(snap){q.u=Math.round(q.u/.25)*.25;const center=(best.e.horizontal?(best.e.a[0]+best.e.b[0]):(best.e.a[1]+best.e.b[1]))/2;if(Math.abs(q.u-center)<.18)q.u=center;for(const other of LAYOUT.objects)if(other.type==='window'&&other.edge===q.edge&&other.id!==q.id&&Math.abs(other.u-q.u)<.18)q.u=other.u;if(best.e.horizontal)q.x=q.u;else q.z=q.u;}
        q.angle=best.e.horizontal?0:90;q.snapDistance=best.dist;}
    }return q;
  }
  function layoutBounds(o,margin=0){const a=(o.angle||0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));return {minX:o.x-(o.w*c+o.d*s)/2-margin,maxX:o.x+(o.w*c+o.d*s)/2+margin,minZ:o.z-(o.w*s+o.d*c)/2-margin,maxZ:o.z+(o.w*s+o.d*c)/2+margin};}
  function layoutSolid(o){const b=layoutBounds(o);return {...b,name:LAYOUT_TYPES[o.type].name,minY:0,maxY:o.h,walk:true,fly:true,layoutId:o.id,layoutAngle:(o.angle||0)*Math.PI/180,cx:o.x,cz:o.z,halfW:o.w/2,halfD:o.d/2,layoutCircle:o.type==='spool'?Math.max(o.w,o.d)/2:0};}
  function layoutOverlaps(a,b,pad=0){const A=layoutBounds(a,pad),B=layoutBounds(b);return A.minX<B.maxX&&A.maxX>B.minX&&A.minZ<B.maxZ&&A.maxZ>B.minZ;}
  function layoutBaseHoles(edge){const e=layoutWall(edge),lo=e.horizontal?Math.min(e.a[0],e.b[0]):Math.min(e.a[1],e.b[1]),hi=lo+e.len;if(edge===ENTRANCE_EDGE)return [{a:STL_START.x-1.5,b:STL_START.x+1.5,bottom:0,top:3.3}];if(WINDOW_EDGES.includes(edge)&&e.len>5.5){const c=(lo+hi)/2,w=Math.min(5.4,e.len-2.4);return [{a:c-w/2,b:c+w/2,bottom:4.05,top:5.15}];}return [];}
  function layoutValid(o){
    if(!LAYOUT_TYPES[o.type]||![o.x,o.z,o.w,o.d,o.h,o.angle||0].every(Number.isFinite))return '物件資料不正確';
    if(o.w<.4||o.w>5||o.d<(o.type==='window'?.1:.4)||o.d>5||o.h<.25||o.h>4)return '尺寸超出可設定範圍';
    const others=LAYOUT.objects.filter(p=>p.id!==o.id);
    if(o.type==='window'){
      const e=layoutWall(o.edge);if(!e||o.snapDistance>1.2)return '請靠近牆面放置窗戶';
      const lo=e.horizontal?Math.min(e.a[0],e.b[0]):Math.min(e.a[1],e.b[1]);
      if(o.u-o.w/2<lo+.3||o.u+o.w/2>lo+e.len-.3)return '窗戶需與牆角保持距離';
      if(!Number.isFinite(o.sill)||o.sill<.35||o.sill+o.h>5.6)return '窗台需高於 0.35 公尺，窗頂需低於 5.6 公尺';
      const holes=layoutBaseHoles(o.edge).concat(others.filter(p=>p.type==='window'&&p.edge===o.edge).map(p=>({a:p.u-p.w/2,b:p.u+p.w/2,bottom:p.sill,top:p.sill+p.h})));
      if(holes.some(h=>o.u-o.w/2<h.b+.12&&o.u+o.w/2>h.a-.12&&o.sill<h.top+.12&&o.sill+o.h>h.bottom-.12))return '此處已有門或窗戶';
      if(STL_ART_SLOTS.some(a=>a.edge===o.edge&&Math.abs((e.horizontal?a.x:a.z)-o.u)<o.w/2+.85&&o.sill<3.25&&o.sill+o.h>1.05))return '窗戶會與畫作重疊，請移位或提高窗台';
      const b=layoutBounds({...o,d:.6});if(IND_SOLIDS.some(s=>!s.layoutId&&s.name==='實體牆／柱'&&s.maxX-s.minX<.6&&s.maxZ-s.minZ<.6&&b.minX<s.maxX&&b.maxX>s.minX&&b.minZ<s.maxZ&&b.maxZ>s.minZ))return '窗戶會切到水泥柱';
      return '';
    }
    const b=layoutBounds(o,.14);
    for(let x=b.minX;x<=b.maxX+.001;x+=Math.min(.2,(b.maxX-b.minX)/4))for(let z=b.minZ;z<=b.maxZ+.001;z+=Math.min(.2,(b.maxZ-b.minZ)/4))if(!stlInside(x,z))return '物件需完整放在展廳內';
    if(o.type==='skylight'){
      if(o.h>1.4||o.h>o.w/2-.3)return '天窗高度需低於半寬減 0.3 公尺（最高 1.4 公尺），才能充分開啟';
      if(Math.abs((o.angle||0)%90)>.01)return '天窗僅支援 0、90、180 或 270 度';
      const base={type:'skylight',x:STL_ROOF.cx,z:STL_ROOF.cz,w:STL_ROOF.half*2,d:STL_ROOF.zMax-STL_ROOF.zMin,angle:0};
      if(layoutOverlaps(o,base,.35)||others.some(p=>p.type==='skylight'&&layoutOverlaps(o,p,.35)))return '天窗不可與其他天窗重疊';
      if(IND_SOLIDS.some(s=>(s.name==='黑色屋頂鋼梁'||s.name==='薄葉工業吊扇'||s.name==='實體牆／柱')&&s.maxY>4.8&&b.minX<s.maxX+.25&&b.maxX>s.minX-.25&&b.minZ<s.maxZ+.25&&b.maxZ>s.minZ-.25))return '請避開鋼梁、吊扇與水泥柱';
      return '';
    }
    if(b.minX<STL_START.x+1.8&&b.maxX>STL_START.x-1.8&&b.minZ<STL_START.z+1.4)return '請保持入口通道暢通';
    if(others.some(p=>FURNITURE_TYPES.includes(p.type)&&layoutOverlaps(o,p,.12)))return '物件不可重疊';
    if(IND_SOLIDS.some(s=>!s.layoutId&&s.walk&&s.minY<o.h&&s.maxY>.05&&b.minX<s.maxX&&b.maxX>s.minX&&b.minZ<s.maxZ&&b.maxZ>s.minZ))return '物件會碰到牆面或柱子';
    const solid=layoutSolid(o);if(circleHitsAABB(camera.position.x,camera.position.z,.55,solid))return '目前站立位置需要保持空間';
    if((artworks.length?artworks.map(a=>viewSpot(a).pos):STL_ART_SLOTS.map(a=>new V3(a.x+Math.sin(a.ry)*2.5,EYE,a.z+Math.cos(a.ry)*2.5))).some(v=>circleHitsAABB(v.x,v.z,.7,solid)))return '請保留畫作前方的觀看位置';
    return '';
  }
  function layoutConnected(o){
    if(!FURNITURE_TYPES.includes(o.type))return true;
    const keep=IND_SOLIDS.slice();IND_SOLIDS.splice(0,IND_SOLIDS.length,...keep.filter(s=>s.layoutId!==o.id),layoutSolid(o));
    try{
      const step=.5,x0=IND_ROOM.minX+.25,z0=BALCONY.minZ+.25,W=Math.ceil((IND_ROOM.maxX-x0)/step),H=Math.ceil((IND_ROOM.maxZ-z0)/step),ok=new Uint8Array(W*H),seen=new Uint8Array(W*H),queue=[];
      for(let j=0;j<H;j++)for(let i=0;i<W;i++)ok[j*W+i]=!industrialWalkBlocked(x0+i*step,z0+j*step,.38);
      const startI=Math.round((STL_START.x-x0)/step),startJ=Math.round((STL_START.z-z0)/step),start=startJ*W+startI;if(!ok[start])return false;queue.push(start);seen[start]=1;
      for(let h=0;h<queue.length;h++){const n=queue[h],i=n%W,j=Math.floor(n/W);for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const ni=i+di,nj=j+dj,t=nj*W+ni;if(ni<0||ni>=W||nj<0||nj>=H||!ok[t]||seen[t])continue;seen[t]=1;queue.push(t);}}
      return (artworks.length?artworks.map(a=>viewSpot(a).pos):STL_ART_SLOTS.map(a=>new V3(a.x+Math.sin(a.ry)*2.5,EYE,a.z+Math.cos(a.ry)*2.5))).every(v=>{const ci=Math.round((v.x-x0)/step),cj=Math.round((v.z-z0)/step);for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){const i=ci+di,j=cj+dj;if(i>=0&&i<W&&j>=0&&j<H&&seen[j*W+i]&&indClear(v,new V3(x0+i*step,EYE,z0+j*step),true))return true;}return false;});
    }finally{IND_SOLIDS.splice(0,IND_SOLIDS.length,...keep);}
  }
  function layoutStatus(t){$('layout-status').textContent=t;}
  function layoutCommit(o){
    if(SHARE)return false;const error=layoutValid(o);if(error){layoutStatus(error);return false;}if(!layoutConnected(o)){layoutStatus('此位置會堵住展區動線，請移到旁邊');return false;}
    LAYOUT.undo.push(layoutCopy());if(LAYOUT.undo.length>30)LAYOUT.undo.shift();LAYOUT.redo=[];
    const i=LAYOUT.objects.findIndex(p=>p.id===o.id);if(i<0){if(LAYOUT.objects.length>=60){layoutStatus('最多可擺放 60 個物件');return false;}LAYOUT.objects.push({...o});}else LAYOUT.objects[i]={...o};delete LAYOUT.objects[i<0?LAYOUT.objects.length-1:i].guideX;delete LAYOUT.objects[i<0?LAYOUT.objects.length-1:i].guideZ;
    LAYOUT.selected=o.id;LAYOUT.tool=null;layoutApply();layoutStatus('已擺放 '+LAYOUT_TYPES[o.type].name+'，3D 展廳已更新');return true;
  }
  function layoutApply(){
    if(LAYOUT.rebuildArchitecture)LAYOUT.rebuildArchitecture();layoutBuildObjects();layoutPersist();layoutRender();layoutControls();markShadow();
  }
  function layoutRemoveNodes(nodes,solids){const set=new Set(nodes);for(const m of nodes){m.removeFromParent();m.traverse(o=>{if(o.geometry)o.geometry.dispose();});}for(let i=occluders.length-1;i>=0;i--)if(set.has(occluders[i]))occluders.splice(i,1);const ss=new Set(solids);for(let i=IND_SOLIDS.length-1;i>=0;i--)if(ss.has(IND_SOLIDS[i]))IND_SOLIDS.splice(i,1);}
  function layoutGreyWoodTex(){
    const c=cv(512,512),g=c.getContext('2d');let seed=9317;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let plank=0;plank<8;plank++){const v=57+rand()*28;g.fillStyle=`rgb(${v},${v+2},${v+3})`;g.fillRect(plank*64,0,64,512);}
    for(let i=0;i<950;i++){const x=rand()*512,phase=rand()*12;g.lineWidth=.3+rand()*1.2;g.strokeStyle=rand()<.5?'rgba(8,10,12,.21)':'rgba(176,183,188,.13)';g.beginPath();for(let y=0;y<=512;y+=8)g.lineTo(x+Math.sin(y*.018+phase)*2+Math.sin(y*.052+phase)*.7,y);g.stroke();}
    for(let x=0;x<512;x+=64){g.fillStyle='rgba(6,8,10,.65)';g.fillRect(x,0,2,512);g.fillStyle='rgba(170,177,181,.22)';g.fillRect(x+2,0,1,512);}
    for(let k=0;k<12;k++){const x=rand()*512,y=rand()*512;for(let ring=1;ring<=5;ring++){g.strokeStyle='rgba(12,15,18,.24)';g.lineWidth=.7;g.beginPath();g.ellipse(x,y,ring*1.7,ring*7,0,0,TAU);g.stroke();}}
    for(let i=0;i<6500;i++){const x=rand()*512,y=rand()*512;g.fillStyle=rand()<.5?'rgba(0,0,0,.12)':'rgba(209,217,222,.11)';g.fillRect(x,y,.7+rand()*1.2,.7+rand()*2);}
    return texOf(c,1,1);
  }
  function layoutBuildObjects(){
    layoutRemoveNodes(LAYOUT.meshes,LAYOUT.solids);LAYOUT.meshes=[];LAYOUT.solids=[];
    SKYLIGHT.panels.splice(0,SKYLIGHT.panels.length,...SKYLIGHT.panels.filter(p=>!p.layout));
    if(LAYOUT.group){LAYOUT.group.traverse(o=>{if(o.geometry)o.geometry.dispose();});LAYOUT.group.removeFromParent();}
    const group=LAYOUT.group=new THREE.Group();group.name='可拖放佈展物件';scene.add(group);
    if(!LAYOUT.wood){const tex=layoutGreyWoodTex();LAYOUT.wood=new THREE.MeshStandardMaterial({map:tex,bumpMap:tex,bumpScale:.035,color:0xffffff,roughness:.94,metalness:0});}
    if(!LAYOUT.brown)LAYOUT.brown=new THREE.MeshStandardMaterial({map:woodTex(),color:0x9a6339,roughness:.8});
    if(!LAYOUT.steel)LAYOUT.steel=new THREE.MeshStandardMaterial({color:0x2a3034,metalness:.6,roughness:.55});
    if(!LAYOUT.glass)LAYOUT.glass=new THREE.MeshStandardMaterial({color:0xbedee8,transparent:true,opacity:.19,side:THREE.DoubleSide,roughness:.15,depthWrite:false});
    const mesh=(geo,mat,parent,x=0,y=0,z=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
    for(const o of LAYOUT.objects){
      if(o.type==='window')continue;const g=new THREE.Group();g.position.set(o.x,0,o.z);g.rotation.y=-(o.angle||0)*Math.PI/180;g.name=LAYOUT_TYPES[o.type].name;g.userData.layoutId=o.id;group.add(g);
      if(o.type==='spool'){
        const radius=Math.max(o.w,o.d)/2,t=Math.min(.1,o.h*.13);mesh(new THREE.CylinderGeometry(radius,radius,t,40),LAYOUT.wood,g,0,o.h-t/2);mesh(new THREE.CylinderGeometry(radius,radius,t,40),LAYOUT.wood,g,0,t/2);mesh(new THREE.CylinderGeometry(radius*.42,radius*.42,o.h-2*t,32),LAYOUT.wood,g,0,o.h/2);
        mesh(new THREE.CylinderGeometry(radius*.1,radius*.1,.004,20),LAYOUT.steel,g,0,o.h+.003);
        for(let k=0;k<8;k++){const a=k*TAU/8;mesh(new THREE.CylinderGeometry(.018,.018,.007,6),LAYOUT.steel,g,Math.cos(a)*radius*.75,o.h+.004,Math.sin(a)*radius*.75);}
      }else if(o.type==='crate'){
        mesh(new THREE.BoxGeometry(o.w,o.h,o.d),LAYOUT.wood,g,0,o.h/2);
        const t=.045;for(const x of [-o.w/2+.06,o.w/2-.06])for(const z of [-o.d/2-.014,o.d/2+.014])mesh(new THREE.BoxGeometry(.11,o.h+.02,t),LAYOUT.wood,g,x,o.h/2,z);
        for(const y of [.08,o.h-.08])for(const z of [-o.d/2-.016,o.d/2+.016])mesh(new THREE.BoxGeometry(o.w,.12,t),LAYOUT.wood,g,0,y,z);
        for(let y=.24;y<o.h-.12;y+=.22)for(const z of [-o.d/2-.004,o.d/2+.004])mesh(new THREE.BoxGeometry(o.w,.008,.004),LAYOUT.steel,g,0,y,z);
      }else if(['table','bench','chair'].includes(o.type)){
        const seat=o.type==='chair'?Math.min(.46,o.h*.53):o.h,t=o.type==='table'?.09:.065;
        mesh(new THREE.BoxGeometry(o.w,t,o.d),LAYOUT.brown,g,0,seat-t/2);
        for(const x of [-o.w/2+.075,o.w/2-.075])for(const z of [-o.d/2+.075,o.d/2-.075])mesh(new THREE.BoxGeometry(.085,seat-t,.085),LAYOUT.brown,g,x,(seat-t)/2,z);
        if(o.type==='chair'){mesh(new THREE.BoxGeometry(o.w,o.h-seat,.065),LAYOUT.brown,g,0,seat+(o.h-seat)/2,o.d/2-.04);}
        else mesh(new THREE.BoxGeometry(.07,.09,o.d-.16),LAYOUT.brown,g,0,seat*.4);
      }else if(o.type==='skylight'){
        g.userData.archRole='ceiling';
        const half=o.w/2,base=6.14,ridge=base+o.h;
        for(const x of [-half,half])mesh(new THREE.BoxGeometry(.16,.24,o.d+.15),LAYOUT.steel,g,x,6.05);
        for(const z of [-o.d/2,o.d/2])mesh(new THREE.BoxGeometry(o.w+.15,.24,.16),LAYOUT.steel,g,0,6.05,z);
        for(const sign of [-1,1]){
          const pivot=new THREE.Group();pivot.position.set(0,ridge,0);g.add(pivot);const pts=[new V3(sign*half,base-ridge,-o.d/2),new V3(0,0,-o.d/2),new V3(0,0,o.d/2),new V3(sign*half,base-ridge,o.d/2)];
          const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts.flatMap(p=>p.toArray()),3));geo.setIndex([0,1,2,0,2,3]);geo.computeVertexNormals();mesh(geo,LAYOUT.glass,pivot);
          for(let j=0;j<4;j++){const a=pts[j],b=pts[(j+1)%4],m=mesh(new THREE.BoxGeometry(.055,a.distanceTo(b),.055),LAYOUT.steel,pivot);m.position.copy(a).lerp(b,.5);m.quaternion.setFromUnitVectors(new V3(0,1,0),b.clone().sub(a).normalize());}
          SKYLIGHT.panels.push({pivot,sign,layout:true});
        }
        for(const z of [-o.d/2,o.d/2]){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([-half,base,z,0,ridge,z,half,base,z],3));geo.computeVertexNormals();mesh(geo,LAYOUT.glass,g);}
      }
      if(FURNITURE_TYPES.includes(o.type)){const solid=layoutSolid(o);IND_SOLIDS.push(solid);LAYOUT.solids.push(solid);g.updateMatrixWorld(true);g.traverse(m=>{if(m.isMesh){occluders.push(m);LAYOUT.meshes.push(m);}});}
    }
    skylightTick(0);applyArchitecture();
  }
  function layoutControls(){
    const o=LAYOUT.objects.find(p=>p.id===LAYOUT.selected),edit=!SHARE;
    $('layout-object-name').textContent=o?LAYOUT_TYPES[o.type].name:'點選物件可移動、調整尺寸';$('layout-properties').hidden=!o;
    if(o){for(const key of ['x','z','w','d','h','angle','sill'])$('layout-'+key).value=String(o[key]??(key==='sill'?3.5:0));$('layout-depth-row').hidden=o.type==='window'||o.type==='spool';$('layout-sill-row').hidden=o.type!=='window';$('layout-angle-row').hidden=o.type==='window';$('layout-angle').step=o.type==='skylight'?90:15;}
    $('layout-delete').disabled=!o||!edit;$('layout-undo').disabled=!LAYOUT.undo.length||!edit;$('layout-redo').disabled=!LAYOUT.redo.length||!edit;
    for(const b of document.querySelectorAll('[data-layout-tool]'))b.classList.toggle('on',b.dataset.layoutTool===LAYOUT.tool);
    $('layout-cancel').hidden=!LAYOUT.tool;
    $('layout-export').disabled=!edit;
  }
  function layoutChoose(type){if(SHARE)return;LAYOUT.tool=type;LAYOUT.selected=null;layoutControls();layoutRender();layoutStatus('將'+LAYOUT_TYPES[type].name+'拖入平面圖，或點選放置位置');}
  function layoutRender(){
    const svg=$('plan-svg');if(!svg.firstChild)return;svg.querySelector('#layout-marks')?.remove();svg.querySelector('#layout-ghost')?.remove();const layer=planSvg('g',{id:'layout-marks'});
    for(const o of LAYOUT.objects){
      const g=planSvg('g',{'data-layout-id':o.id,class:'layout-mark',tabindex:SHARE?-1:0,role:'button','aria-label':LAYOUT_TYPES[o.type].name,transform:`translate(${o.x} ${o.z}) rotate(${o.angle||0})`},layer);const selected=o.id===LAYOUT.selected,color=selected?'#ffde8e':o.type==='window'?'#86dcf2':o.type==='skylight'?'#79b9d3':'#a2a8ae';
      if(o.type==='spool'){planSvg('circle',{r:o.w/2,fill:'#42474c',stroke:color,'stroke-width':selected?.16:.09},g);planSvg('circle',{r:o.w*.16,fill:'none',stroke:color,'stroke-width':.04},g);}
      else{planSvg('rect',{x:-o.w/2,y:-o.d/2,width:o.w,height:o.d,fill:o.type==='window'?'#86dcf2':o.type==='skylight'?'#447187':'#42474c','fill-opacity':.7,stroke:color,'stroke-width':selected?.16:.09},g);if(o.type==='crate')planSvg('path',{d:`M ${-o.w/2} ${-o.d/2} L ${o.w/2} ${o.d/2} M ${o.w/2} ${-o.d/2} L ${-o.w/2} ${o.d/2}`,stroke:color,'stroke-width':.055},g);}
      planSvg('title',{},g,LAYOUT_TYPES[o.type].name);g.onclick=e=>{e.stopPropagation();if(SHARE)return;LAYOUT.selected=o.id;LAYOUT.tool=null;layoutRender();layoutControls();};
      g.onkeydown=e=>{const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(steps[e.key]&&!SHARE){e.preventDefault();e.stopPropagation();LAYOUT.selected=o.id;layoutNudge(...steps[e.key],e.shiftKey?.05:.25);return;}if(e.key==='Enter'||e.key===' '){e.preventDefault();g.onclick(e);}};
      g.onpointerdown=e=>{if(SHARE||LAYOUT.tool)return;e.preventDefault();e.stopPropagation();LAYOUT.selected=o.id;layoutControls();layoutDragStart(e,{...o},false);};
    }
  }
  function layoutPoint(e){const svg=$('plan-svg'),r=svg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());return {x:p.x,z:p.y};}
  function layoutGhost(o,error){$('plan-svg').querySelector('#layout-ghost')?.remove();const g=planSvg('g',{id:'layout-ghost',transform:`translate(${o.x} ${o.z}) rotate(${o.angle||0})`,opacity:.65,'pointer-events':'none'});const guides=planSvg('g',{transform:`rotate(${-(o.angle||0)}) translate(${-o.x} ${-o.z})`},g);for(const [key,attrs] of [['guideX',{x1:o.guideX,y1:-18,x2:o.guideX,y2:15}],['guideZ',{x1:-21,y1:o.guideZ,x2:21,y2:o.guideZ}]])if(Number.isFinite(o[key]))planSvg('line',{...attrs,stroke:'#a8e7de','stroke-width':.045,'stroke-dasharray':'.15 .1'},guides);planSvg(o.type==='spool'?'circle':'rect',o.type==='spool'?{r:o.w/2,fill:error?'#ee685e':'#66ddb0'}:{x:-o.w/2,y:-o.d/2,width:o.w,height:o.d,fill:error?'#ee685e':'#66ddb0'},g);}
  function layoutDragStart(e,o,fresh){const p=layoutPoint(e);LAYOUT.drag={offsetX:!fresh&&p?p.x-o.x:0,offsetZ:!fresh&&p?p.z-o.z:0,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,original:o,fresh,moved:false,candidate:null};e.currentTarget.setPointerCapture?.(e.pointerId);}
  document.addEventListener('pointermove',e=>{const drag=LAYOUT.drag;if(!drag||drag.pointer!==e.pointerId)return;if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>4)drag.moved=true;if(!drag.moved)return;e.preventDefault();const p=layoutPoint(e);if(!p){drag.candidate=null;$('plan-svg').querySelector('#layout-ghost')?.remove();layoutStatus('拖到展廳平面圖上放置');return;}const o=layoutSnap(drag.original,p.x-drag.offsetX,p.z-drag.offsetZ),error=layoutValid(o);drag.candidate=o;layoutGhost(o,error);layoutStatus(error||'可以放置，放開後即時更新展廳');},{passive:false});
  document.addEventListener('pointerup',e=>{const drag=LAYOUT.drag;if(!drag||drag.pointer!==e.pointerId)return;LAYOUT.drag=null;$('plan-svg').querySelector('#layout-ghost')?.remove();if((drag.moved||drag.tapPlace)&&drag.candidate)layoutCommit(drag.candidate);else if(!drag.fresh){LAYOUT.selected=drag.original.id;layoutRender();layoutControls();}});
  document.addEventListener('pointercancel',()=>{LAYOUT.drag=null;$('plan-svg').querySelector('#layout-ghost')?.remove();});
  for(const b of document.querySelectorAll('[data-layout-tool]'))b.addEventListener('pointerdown',e=>{if(SHARE)return;e.preventDefault();layoutChoose(b.dataset.layoutTool);const d=LAYOUT_TYPES[b.dataset.layoutTool];layoutDragStart(e,{...d,id:'item-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),type:b.dataset.layoutTool,x:0,z:0,angle:0},true);});
  for(const b of document.querySelectorAll('[data-layout-tool]'))b.addEventListener('click',e=>{if(e.detail===0)layoutChoose(b.dataset.layoutTool);});
  $('plan-svg').addEventListener('pointerdown',e=>{if(!LAYOUT.tool||SHARE)return;const p=layoutPoint(e);if(!p)return;e.preventDefault();e.stopImmediatePropagation();const type=LAYOUT.tool,o=layoutSnap({...LAYOUT_TYPES[type],id:'item-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),type,angle:0},p.x,p.z);layoutDragStart(e,o,false);LAYOUT.drag.tapPlace=true;LAYOUT.drag.candidate=o;layoutGhost(o,layoutValid(o));},true);
  $('plan-svg').addEventListener('click',e=>{if(!LAYOUT.tool||SHARE)return;e.preventDefault();e.stopImmediatePropagation();const p=layoutPoint(e);if(p){const type=LAYOUT.tool;layoutCommit(layoutSnap({...LAYOUT_TYPES[type],id:'item-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),type,angle:0},p.x,p.z));}},true);
  $('layout-cancel').onclick=()=>{LAYOUT.tool=null;LAYOUT.drag=null;layoutRender();layoutControls();layoutStatus('已取消放置');};
  $('layout-delete').onclick=()=>{if(SHARE||!LAYOUT.selected)return;LAYOUT.undo.push(layoutCopy());LAYOUT.redo=[];LAYOUT.objects=LAYOUT.objects.filter(o=>o.id!==LAYOUT.selected);LAYOUT.selected=null;layoutApply();layoutStatus('已刪除物件');};
  function layoutHistory(from,to){if(SHARE||!from.length)return;to.push(layoutCopy());LAYOUT.objects=from.pop();LAYOUT.selected=null;LAYOUT.tool=null;layoutApply();layoutStatus('配置已復原');}
  $('layout-undo').onclick=()=>layoutHistory(LAYOUT.undo,LAYOUT.redo);$('layout-redo').onclick=()=>layoutHistory(LAYOUT.redo,LAYOUT.undo);
  for(const key of ['x','z','w','d','h','angle','sill'])$('layout-'+key).addEventListener('change',()=>{const old=LAYOUT.objects.find(o=>o.id===LAYOUT.selected);if(!old||SHARE)return;let o={...old};for(const k of ['x','z','w','d','h','angle','sill'])o[k]=Number($('layout-'+k).value);if(o.type==='spool')o.d=o.w;if(o.type==='window')o=layoutSnap(o,o.x,o.z,true);if(!layoutCommit(o))layoutControls();});
  function layoutNudge(dx,dz,step=.25){
    const old=LAYOUT.objects.find(o=>o.id===LAYOUT.selected);if(!old||SHARE)return;
    if(old.type==='window'){const wall=layoutWall(old.edge);if(wall.horizontal)dz=0;else dx=0;}
    const o=layoutSnap(old,old.x+dx*step,old.z+dz*step,true);if(layoutCommit(o))$('plan-svg').querySelector(`[data-layout-id="${CSS.escape(o.id)}"]`)?.focus({preventScroll:true});
  }
  for(const b of document.querySelectorAll('[data-nudge]'))b.onclick=()=>layoutNudge(...b.dataset.nudge.split(',').map(Number));
  $('layout-export').onclick=()=>exportShare('view');

  let GEN_PROJECT=window.GENERATOR_PROJECT;
  for(const w of GEN_PROJECT.artworks){if(!w.electronicId)continue;for(const k of ['animation','video'])if(w[k])w[k]=electronicURL(w[k]);const r=GEN_PROJECT.resources[w.image?.slice(6)];if(r?.url)r.url=electronicURL(r.url);}
  let GEN_NODES=[],GEN_SOLIDS=[],GEN_FIXED_NODES=[],GEN_FIXED_SOLIDS=[];
  function genWallBuild(){
    layoutRemoveNodes(GEN_NODES,GEN_SOLIDS);GEN_NODES=[];GEN_SOLIDS=[];
    const mat=new THREE.MeshStandardMaterial({color:0xf5f3ee,roughness:.9});
    GEN_PROJECT.walls.filter(w=>!w.outer||['custom','pdf-backdrop'].includes(GEN_PROJECT.modelMode)).forEach(w=>{const dx=w.x2-w.x1,dz=w.z2-w.z1,L=Math.hypot(dx,dz),cx=(w.x1+w.x2)/2,cz=(w.z1+w.z2)/2,angle=Math.atan2(dz,dx);let m=new THREE.Mesh(new THREE.BoxGeometry(L,w.h,w.t),mat);m.position.set(cx,w.h/2,cz);m.rotation.y=-angle;m.castShadow=true;m.receiveShadow=true;m.name=w.id;m.userData.gallerySurface='wall';scene.add(m);occluders.push(m);GEN_NODES.push(m);let b={layoutId:w.id,layoutAngle:angle,cx,cz,halfW:L/2,halfD:w.t/2,minX:cx-Math.abs(dx)/2-w.t/2,maxX:cx+Math.abs(dx)/2+w.t/2,minZ:cz-Math.abs(dz)/2-w.t/2,maxZ:cz+Math.abs(dz)/2+w.t/2,minY:0,maxY:w.h,walk:true,fly:true,name:w.id};IND_SOLIDS.push(b);GEN_SOLIDS.push(b);});
  }
  function genLampUpdate(){
    for(let i=0;i<ART_LIGHTS.length;i++){
      const a=ART_LIGHTS[i],s=STL_ART_SLOTS[i];if(!s){a.halo.visible=false;a.head.visible=false;a.bracket?.removeFromParent();continue}
      const w=GEN_PROJECT.walls.find(w=>w.id===s.wallId),nx=Math.sin(s.ry),nz=Math.cos(s.ry),top=w?.h||6,ly=top-.25,lx=s.x+nx*.65,lz=s.z+nz*.65;
      Object.assign(a,{x:s.x,z:s.z,nx,nz,lx,lz,ly,ty:s.hangY,tx:s.x,tz:s.z});
      a.head.position.set(lx,ly,lz);a.head.quaternion.setFromUnitVectors(new V3(0,-1,0),new V3(s.x-lx,s.hangY-ly,s.z-lz).normalize());
      if(!a.bracket){a.bracket=new THREE.Group();a.bracket.name='Artwork wall bracket';a.bracket.userData.archRole='rig';const mat=new THREE.MeshStandardMaterial({color:0x24282c,roughness:.6,metalness:.5});a.mount=new THREE.Mesh(new THREE.BoxGeometry(.14,.18,.06),mat);a.arm=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,1,8),mat);a.bracket.add(a.mount,a.arm);scene.add(a.bracket)}
      a.mount.position.set(s.x,top-.12,s.z);a.mount.rotation.y=s.ry;const base=new V3(s.x,top-.12,s.z),tip=new V3(lx,ly,lz),delta=tip.clone().sub(base);a.arm.position.copy(base.clone().add(tip).multiplyScalar(.5));a.arm.scale.y=delta.length();a.arm.quaternion.setFromUnitVectors(new V3(0,1,0),delta.normalize());
      const fw=window.GeneratorCore.frameWidths[GEN_PROJECT.artworks[i]?.frame]||0,outerH=s.imageH+fw*2;
      a.halo.position.set(s.x+nx*.01,s.hangY,s.z+nz*.01);a.halo.rotation.y=s.ry;const circle=artworkLighting(GEN_PROJECT.artworks[i]).circle,diameter=Math.hypot(s.outerW,outerH)*1.15;a.halo.scale.set((circle?diameter:s.outerW*1.2)/3.15,(circle?diameter:outerH*1.2)/3.1,1);
      const distance=Math.hypot(.65,ly-s.hangY);a.beamAngle=Math.max(.04,Math.min(.6,Math.atan2(s.outerW*.7,distance)));a.beamDistance=distance+Math.max(.5,outerH*.6);
    }
  }
  async function genApply(project){
    if(busy)throw Error('展廳正在處理其他工作，請稍後再套用');
    const next=window.GeneratorCore.clone(project);clearInitialFurniture(next);const fit=window.GeneratorCore.arrange(next);
    // Image loading is checked before removing existing walls or artwork.
    const sources=next.artworks.map(a=>window.GeneratorAssets.source(next,a));
    const imgs=await Promise.all(sources.map(src=>texLoader(src)));let missing=imgs.findIndex(x=>!x);if(missing>=0)throw Error('圖片載入失敗：'+next.artworks[missing].title);
    stopTour();stopFly();closeViewer();mover=null;
    const oldArts=artworks.slice();for(let a of oldArts){electronicDispose(a);if(a.group){scene.remove(a.group);a.group.traverse(o=>o.geometry?.dispose());}a.tex?.dispose();a.plaqueTex?.dispose();a.plaqueMat?.dispose();a.mat?.dispose();if(a.blobUrl)URL.revokeObjectURL(a.blobUrl);}
    for(let a of ART_LIGHTS){if(a.bracket){a.bracket.removeFromParent();a.bracket.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})}a.head.removeFromParent();a.halo.removeFromParent();a.head.traverse(o=>{o.geometry?.dispose();if(o.material&&o!==a.lens)o.material.dispose?.()});a.lens.material.dispose();a.halo.geometry.dispose();a.halo.material.dispose()};ART_LIGHTS.length=0;
    GEN_PROJECT=next;window.GENERATOR_PROJECT=next;for(const w of next.artworks){if(!w.electronicId)continue;const r=next.resources[w.image?.slice(6)];if(r?.url)r.url=electronicURL(r.url);}WORKS.splice(0,WORKS.length,...next.artworks.map(w=>({...w})));STL_ART_SLOTS.splice(0,STL_ART_SLOTS.length,...fit.slots);for(const old of artworks){old.eVideo?.pause();if(old.eVideo){old.eVideo.removeAttribute('src');old.eVideo.load();}old.eVideoTex?.dispose();}artworks.length=0;
    genWallBuild();
    for(let i=0;i<WORKS.length;i++){let a={work:WORKS[i],idx:i,slot:STL_ART_SLOTS[i],aspect:imgs[i].width/imgs[i].height,src:sources[i],placeholder:false};a.tex=imgTex(imgs[i]);artworks.push(a);buildArt(a);
      const s=a.slot,nx=Math.sin(s.ry),nz=Math.cos(s.ry),head=new THREE.Group(),dark=new THREE.MeshStandardMaterial({color:0x181d20,roughness:.65,metalness:.55});head.add(new THREE.Mesh(new THREE.CylinderGeometry(.11,.12,.28,12),dark));const lens=new THREE.Mesh(new THREE.CircleGeometry(.09,12),new THREE.MeshBasicMaterial({color:0xffd783,toneMapped:false,transparent:true,opacity:0}));lens.rotation.x=Math.PI/2;lens.position.y=-.15;head.add(lens);head.userData.archRole='rig';scene.add(head);
      const cv0=cv(128,128),gc=cv0.getContext('2d'),gr=gc.createRadialGradient(64,64,3,64,64,64);gr.addColorStop(0,'rgba(255,255,255,.7)');gr.addColorStop(.4,'rgba(255,255,255,.25)');gr.addColorStop(1,'rgba(255,255,255,0)');gc.fillStyle=gr;gc.fillRect(0,0,128,128);const halo=new THREE.Mesh(new THREE.PlaneGeometry(3.15,3.1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv0),color:0xffd58a,transparent:true,opacity:0,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending}));scene.add(halo);ART_LIGHTS.push({idx:i,x:s.x,z:s.z,nx,nz,lx:s.x+nx*.7,lz:s.z+nz*.7,tx:s.x,tz:s.z,lens,halo,head,amount:0});
    }
    Object.assign(CFG,next.config);optoLightDefaults(CFG,WORKS);LAYOUT.objects=window.GeneratorCore.clone(next.layout.objects);layoutBuildObjects();TEMPLATE.layout.objects=layoutCopy();TEMPLATE.artworks=WORKS;saveMeta();genLampUpdate();setArtLight(CFG.artLight?.brightness??0,CFG.artLight?.color||'blue');ART_LIGHT_SETTINGS.projection=next.config.artLight?.projection||'circle-center';if($('art-light-projection'))$('art-light-projection').value=ART_LIGHT_SETTINGS.projection;genLampUpdate();genModelApply();markShadow();
    document.querySelector('.card h1').textContent=next.config.title;document.querySelector('.brand strong').textContent=next.config.title;document.title=next.config.title+'｜展廳生成工具 V1.5';
    if(PLAN.dialog.open)showGalleryPlan();
    if(industrialWalkBlocked(P.x,P.z,.3)){P.x=STL_START.x;P.z=STL_START.z;P.y=0;camera.position.set(P.x,EYE,P.z)}
    const blocked=artworks.filter(a=>canStand(viewSpot(a).pos.x,viewSpot(a).pos.z,0)===null);if(blocked.length)fit.warnings.push(blocked.length+' 幅的預設觀看點受阻，請調整隔牆或作品位置；自動導覽仍受碰撞限制');
    window.ElectronicDisplay?.refresh();
    return fit;
  }
  function genViewSpot(a){
    const sl=a.slot,nx=Math.sin(sl.ry),nz=Math.cos(sl.ry);
    const fov=(camera.getEffectiveFOV?camera.getEffectiveFOV():camera.fov||60)*Math.PI/180;
    const aspect=Math.max(.2,camera.aspect||1),fit=Math.max(a.H,a.W/aspect)/(2*Math.tan(fov/2)*.72);
    const desired=Math.max(.85,fit+.18),height=Math.max(IND_ROOM.minY+.42,Math.min(IND_ROOM.maxY-.42,a.center.y));
    for(let d=desired;d>=.75;d-=.12){
      const x=sl.x+nx*d,z=sl.z+nz*d;
      if(canStand(x,z,0)===null||industrialFlyBlocked(x,height,z,.38))continue;
      let blocked=false;
      for(let t=.03;t<d;t+=.05)if(industrialFlyBlocked(sl.x+nx*t,a.center.y,sl.z+nz*t,.01)){blocked=true;break}
      if(!blocked)return {pos:new V3(x,height,z),look:a.center.clone(),fy:0};
    }
    return {pos:new V3(sl.x+nx*desired,height,sl.z+nz*desired),look:a.center.clone(),fy:0};
  }

  function genModelVisibility(){const custom=GEN_PROJECT.modelMode==='custom'||GEN_PROJECT.modelMode==='pdf-backdrop';for(let m of GEN_FIXED_NODES){const floor=m.name?.includes('磨石地板'),lamp=ART_LIGHTS.some(a=>a.head===m||a.halo===m||a.bracket===m);const exterior=[OUT.mesh,OUT.sphere,OUT.street,OUT.cap].includes(m)||m.name==='Industrial procedural sky'||m.name==='Shared 360 panorama';if(custom&&!floor&&!m.isLight&&!lamp&&!exterior)m.visible=false;}for(const m of GEN_NODES){if(m.userData.gallerySurface==='wall'){m.visible=true;m.material.transparent=false;m.material.opacity=1;m.material.depthTest=true;m.material.depthWrite=true;}}}
  function genModelApply(){
    const custom=GEN_PROJECT.modelMode==='custom'||GEN_PROJECT.modelMode==='pdf-backdrop',set=new Set(GEN_FIXED_SOLIDS);
    if(custom){for(let i=IND_SOLIDS.length-1;i>=0;i--)if(set.has(IND_SOLIDS[i]))IND_SOLIDS.splice(i,1);}else for(let b of GEN_FIXED_SOLIDS)if(!IND_SOLIDS.includes(b))IND_SOLIDS.push(b);
    STL_PLAN.splice(0,STL_PLAN.length,...window.GeneratorCore.clone(GEN_PROJECT.plan));
    const floor=GEN_FIXED_NODES.find(m=>m.name?.includes('磨石地板'));if(floor){const shape=new THREE.Shape();STL_PLAN.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();const geo=new THREE.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);const pos=geo.attributes.position,uv=geo.attributes.uv;for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)/4,pos.getZ(i)/4);floor.geometry.dispose();floor.geometry=geo;floor.material.side=THREE.DoubleSide;floor.visible=true;}
    const exteriorRadius=Math.max(95,...STL_PLAN.map(([x,z])=>Math.hypot(x,z)+20));if(OUT.mesh){OUT.mesh.scale.x=OUT.mesh.scale.z=custom?exteriorRadius/40:1;}if(OUT.sphere)OUT.sphere.scale.setScalar(custom?exteriorRadius/80:1);let sky=GEN_FIXED_NODES.find(m=>m.name==='Industrial procedural sky');if(sky){sky.visible=true;sky.scale.setScalar(custom?exteriorRadius/95:1);}
    for(let m of GEN_FIXED_NODES)if(!custom)m.visible=true;applyArchitecture();genModelVisibility();
    if(canStand(P.x,P.z,0)===null){const xs=STL_PLAN.map(p=>p[0]),zs=STL_PLAN.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);let found=false;for(let z=z0+1;z<z1&&!found;z+=Math.max(1,(z1-z0)/30))for(let x=x0+1;x<x1;x+=Math.max(1,(x1-x0)/30))if(canStand(x,z,0)!==null){P.x=x;P.z=z;P.y=0;camera.position.set(x,EYE,z);found=true;break;}}
  }

  async function genSnapshot(){
    const p=window.GeneratorCore.clone(GEN_PROJECT);p.config={...p.config,...CFG,architecture:{...ARCH},light:mode,snow:SNOW.level,artLight:{brightness:ART_LIGHT_SETTINGS.brightness,color:ART_LIGHT_SETTINGS.color,projection:ART_LIGHT_SETTINGS.projection,regularBrightness:CFG.artLight?.regularBrightness??.7,regularPersistent:CFG.artLight?.regularPersistent??true},envLight:{brightness:ENV_LIGHT_SETTINGS.brightness,color:ENV_LIGHT_SETTINGS.color}};p.layout.objects=layoutCopy();const musicId=MUS.cur||musIdx().active,track=(window.VG_SHARED_MUSIC_TRACKS||[]).find(t=>t.id===musicId);p.runtime={pano:await panoForShare(),music:track?{id:track.id,name:track.name,src:track.src}:await musicForShare()};
    for(let i=0;i<artworks.length;i++){let a=artworks[i],w=p.artworks[i];Object.assign(w,{title:a.work.title,artist:a.work.artist,year:a.work.year,desc:a.work.desc,frame:a.work.frame,aspect:a.aspect});if(a.work.electronicId)Object.assign(w,electronicProperties(a.work));if(a.src!==window.GeneratorAssets.source(p,w)){let src=await shareImg(a);if(!src)throw Error('無法保存改過的作品：'+a.work.title);let key='edited-'+w.id;p.resources[key]={data:src,path:'edited-'+w.id+'.jpg',kind:'local'};w.image='asset:'+key;}}
    return p;
  }
  function genReady(){genLampUpdate();genModelApply();window.GeneratorRuntime={apply:genApply,snapshot:genSnapshot,get project(){return GEN_PROJECT},get camera(){return camera},capture:()=>captureShareCover(true),get materials(){return ARCH}};window.dispatchEvent(new Event('generator-ready'));}

  /* ================= 啟動 ================= */
  function build() {
    const fixedBefore=new Set(scene.children);buildIndustrialGallery();GEN_FIXED_SOLIDS=IND_SOLIDS.slice();genWallBuild();layoutBuildObjects();
    setupArtProjection();setArtLight(CFG.artLight.brightness??0,CFG.artLight.color||'blue');
    setEnvLight(lsGet('stl-gallery-env-light-brightness')??CFG.envLight.brightness,lsGet('stl-gallery-env-light-color')||CFG.envLight.color);
    if(!ART_LIGHT_SETTINGS.all)toggleAllArtLights();
    flushStatic();GEN_FIXED_NODES=scene.children.filter(m=>!fixedBefore.has(m)&&!GEN_NODES.includes(m));applyArchitecture();genModelApply();
    // single-level industrial space: hide obsolete 2F / stair controls
    ["b-2f","b-ride"].forEach(id=>{ const el=$(id); if(el) el.style.display="none"; });
  }



  // Resolve pool media against the actual viewing origin, including Site/workbench frames.
  function electronicURL(src){try{const u=new URL(src,document.baseURI),match=u.pathname.match(/\/pool\/electronic\/hexwall-60\/[^/]+$/);if(match){const origin=new URL(location.href).origin;if(/^https?:/.test(origin))return new URL(match[0],origin).href;}}catch{}return src;}

  const ELECTRONIC_MODES=['transparent','round','framed'];
  const electronicStorageKey='hex-electronic-display-v1-'+CFG.id;
  let electronicSaved={};try{electronicSaved=JSON.parse(localStorage.getItem(electronicStorageKey)||'{}')}catch{}
  function electronicMode(w){return ELECTRONIC_MODES.includes(w.electronicMode)?w.electronicMode:'transparent';}
  const electronicRestored=new WeakSet();
  function electronicProperties(w){return {electronicMode:electronicMode(w),electronicGlow:w.electronicGlow??1,electronicRotation:w.electronicRotation??'center',electronicTurns:w.electronicTurns??3,electronicOpacity:w.electronicOpacity??.7,electronicOutline:w.electronicOutline??true,electronicScale:w.electronicScale??1.5,electronicBaseWidth:w.electronicBaseWidth,frame:w.frame};}
  function restoreElectronic(w){if(!w.electronicId||electronicRestored.has(w))return;electronicRestored.add(w);const s=electronicSaved[w.id];if(s&&ELECTRONIC_MODES.includes(s.mode)){w.electronicMode=s.mode;w.electronicGlow=Math.max(0,Math.min(2,Number(s.glow)||0));if(Number.isFinite(s.scale))w.electronicScale=s.scale;for(const key of ['electronicRotation','electronicTurns','electronicOpacity','electronicOutline'])if(s[key]!==undefined)w[key]=s[key];}}
  function electronicPaint(a,image){
    if(!a.eSurface){a.eSurface=cv(320,283);a.eTexture=new THREE.CanvasTexture(a.eSurface);a.eTexture.colorSpace=THREE.SRGBColorSpace;a.eTexture.minFilter=THREE.LinearFilter;a.eTexture.magFilter=THREE.LinearFilter;a.eTexture.generateMipmaps=false;}
    HexElectronicAnimation.paint(a.eSurface.getContext('2d'),image,electronicMode(a.work),{outline:a.work.electronicOutline??true});a.eTexture.needsUpdate=true;
    if(a.mat&&a.mat.map!==a.eTexture){a.mat.map=a.eTexture;a.mat.needsUpdate=true;}
  }
  function electronicDispose(a){a.ePlayer?.destroy();a.ePlayer=null;a.eTexture?.dispose();a.eTexture=null;a.eSurface=null;}

  function electronicResize(a,scale){
    const w=a.work,sl=a.slot,wall=GEN_PROJECT.walls?.find(wall=>wall.id===sl.wallId);if(!wall)return;
    const base=w.electronicBaseWidth??sl.imageW/(w.electronicScale||1),requested=Math.max(.5,Math.min(2,Number(scale)||1.5)),fw=electronicMode(w)==='framed'?.05:0,L=Math.hypot(wall.x2-wall.x1,wall.z2-wall.z1),aspect=w.aspect||a.aspect||320/283;
    let maxW=Math.min(2*Math.min(sl.u,1-sl.u)*L-2*fw-.02,2*(Math.min(sl.hangY-.28,wall.h-.1-sl.hangY)-fw)*aspect);
    if((w.electronicRotation??'center')==='center'){const factor=Math.hypot(1,1/aspect),span=2*Math.min(sl.u,1-sl.u)*L;maxW=Math.min(maxW,(span-.02-2*fw*Math.SQRT2)/factor,(2*(Math.min(sl.hangY-.28-.3,wall.h-.1-sl.hangY))-2*fw*Math.SQRT2)/factor);}
    for(const other of artworks){if(other===a||other.slot.wallId!==sl.wallId||other.slot.side!==sl.side)continue;const os=other.slot,gap=wall.gapRatio||0,ow=os.outerW||os.imageW;maxW=Math.min(maxW,2*Math.abs(sl.u-os.u)*L/(1+gap)-ow-2*fw);}
    const width=Math.max(.1,Math.min(base*requested,maxW)),actual=width/base;Object.assign(w,{electronicBaseWidth:base,electronicScale:actual});Object.assign(sl,{imageW:width,imageH:width/aspect,maxW:width,maxH:width/aspect,outerW:width+2*fw});
    for(const p of [GEN_PROJECT,window.GeneratorUI?.draft]){const item=p?.artworks?.find(x=>x.id===w.id);if(item)Object.assign(item,{electronicBaseWidth:base,electronicScale:actual});const ass=p?.assignments?.find(x=>x.artId===w.id);if(ass)ass.manualWidth=width;const slot=p?.slots?.find(x=>x.artId===w.id);if(slot)Object.assign(slot,sl);}
  }
  function electronicPanel(){let box=$('electronic-controls');if(!box){box=document.createElement('section');box.id='electronic-controls';const title=document.createElement('div');title.className='p-sec';title.textContent='電子藝術';box.append(title);$('p-body').prepend(box);}return box;}

  function electronicWrite(a,mode,glow,scale=a.work.electronicScale??1.5,extra={}){
    Object.assign(a.work,extra,{electronicMode:mode,electronicGlow:glow,frame:mode==='framed'?'black':'none'});electronicResize(a,scale);
    for(const p of [GEN_PROJECT,window.GeneratorUI?.draft])for(const name of ['artworks','pool'])for(const w of p?.[name]||[])if(w.id===a.work.id||w.electronicId===a.work.electronicId)Object.assign(w,electronicProperties(a.work));
    electronicSaved[a.work.id]={mode,glow,scale:a.work.electronicScale,...electronicProperties(a.work)};buildArt(a);a.ePlayer?.invalidate();
  }

  function setupElectronicDisplay(){
    if($('electronic-display'))return;const list=()=>artworks.filter(a=>a.work.electronicId&&a.work.animation);if(!list().length)return;
    const details=document.createElement('details');details.id='electronic-display';details.style.cssText='position:static;width:100%;box-sizing:border-box;padding:8px 0;border:0;color:var(--paper);font:inherit';
    details.innerHTML='<summary style="cursor:pointer;min-height:30px">顯示、旋轉與透明度</summary><div style="display:grid;gap:10px;padding-top:12px"><label>作品<select id="electronic-work"></select></label><label>套用範圍<select id="electronic-scope"><option value="one">目前作品</option><option value="all">全部電子藝術</option></select></label><label>顯示模式<select id="electronic-mode"><option value="transparent">透明無框（預設）</option><option value="round">圓形黑底</option><option value="framed">方框黑底</option></select></label><label>畫面大小 <output id="electronic-scale-value"></output><input id="electronic-scale" type="range" min="50" max="200" step="5" style="width:100%"></label><label>發光強度 <output id="electronic-glow-value"></output><input id="electronic-glow" type="range" min="0" max="200" step="5" style="width:100%"></label><label>旋轉模式<select id="electronic-rotation"><option value="center">中心旋轉</option><option value="none">不旋轉</option></select></label><label>每 240 格旋轉 <output id="electronic-turns-value"></output><input id="electronic-turns" type="range" min="1" max="6" step="1" style="width:100%"></label><label>不透明度 <output id="electronic-opacity-value"></output><input id="electronic-opacity" type="range" min="0" max="100" step="5" style="width:100%"></label><label><input id="electronic-outline" type="checkbox"> 橙色輪廓</label><p id="electronic-display-status" role="status" style="margin:0;font-size:12px">設定會自動記住；工作台可保存預設值後輸出。</p></div>';
    for(const t of ['keydown','keyup','pointerdown','pointerup','pointermove','wheel','click'])details.addEventListener(t,e=>e.stopPropagation());electronicPanel().append(details);for(const el of details.querySelectorAll('select'))el.style.cssText='width:100%;min-height:38px;max-width:100%;background:#17140f;color:var(--paper);border:1px solid var(--gold);font:inherit';
    const select=$('electronic-work');function options(){select.replaceChildren();for(const a of list()){const o=document.createElement('option');o.value=a.work.id;o.textContent=a.work.title;select.append(o);}}
    function selected(){return list().find(a=>a.work.id===select.value)||list()[0];}
    function labels(){for(const id of ['scale','glow','opacity'])$('electronic-'+id+'-value').textContent=$('electronic-'+id).value+'%';$('electronic-turns-value').textContent=$('electronic-turns').value+' 圈';$('electronic-turns').disabled=$('electronic-rotation').value==='none';}
    function sync(){const a=selected();if(!a)return;const w=a.work;$('electronic-mode').value=electronicMode(w);$('electronic-glow').value=Math.round((w.electronicGlow??1)*100);$('electronic-scale').value=Math.round((w.electronicScale??1.5)*100);$('electronic-rotation').value=w.electronicRotation??'center';$('electronic-turns').value=w.electronicTurns??3;$('electronic-opacity').value=Math.round((w.electronicOpacity??.7)*100);$('electronic-outline').checked=w.electronicOutline??true;labels();}
    function apply(){const targets=$('electronic-scope').value==='all'?list():[selected()],mode=$('electronic-mode').value,glow=Number($('electronic-glow').value)/100,scale=Number($('electronic-scale').value)/100,extra={electronicRotation:$('electronic-rotation').value,electronicTurns:Number($('electronic-turns').value),electronicOpacity:Number($('electronic-opacity').value)/100,electronicOutline:$('electronic-outline').checked};
      for(const a of targets)if(a)electronicWrite(a,mode,glow,scale,extra);genLampUpdate();try{localStorage.setItem(electronicStorageKey,JSON.stringify(electronicSaved));$('electronic-display-status').textContent='已套用 '+targets.length+' 件；工作台保存預設值後，輸出也會保留設定。';}catch{$('electronic-display-status').textContent='已套用；請在工作台保存預設值。';}sync();
    }
    select.onchange=sync;for(const id of ['scale','glow','opacity','turns']){$('electronic-'+id).oninput=labels;$('electronic-'+id).onchange=apply;}for(const id of ['mode','rotation','outline'])$('electronic-'+id).onchange=apply;
    window.ElectronicDisplay={select:a=>{if(a?.work.electronicId){select.value=a.work.id;sync();}},refresh:()=>{options();sync();}};options();sync();
  }

  let electronicActive=new Set(),electronicSelectAt=0;
  function updateElectronicVideos(){
    const now=performance.now();if(now-electronicSelectAt>200){electronicSelectAt=now;const forward=new V3();camera.getWorldDirection(forward);
      const candidates=artworks.filter(a=>a.work.electronicId&&a.work.animation&&a.center&&a.mat&&!a.tourPending).map(a=>{const dir=a.center.clone().sub(camera.position),d=dir.length();return {a,d,visible:d<12&&dir.normalize().dot(forward)>.55};}).filter(x=>x.visible).sort((a,b)=>a.d-b.d).slice(0,MOBILE_GALLERY?1:3);
      electronicActive=new Set(document.hidden||!exploring?[]:candidates.map(x=>x.a));
      for(const a of artworks){if(!a.work.electronicId)continue;if(electronicActive.has(a)){a.eInactiveAt=0;if(!a.ePlayer&&!a.eAnimationFailed){a.ePlayer=new HexElectronicAnimation.Player(electronicURL(a.work.animation),img=>electronicPaint(a,img),e=>{a.eAnimationFailed=true;console.warn('電子藝術動畫播放失敗',a.work.id,e);const s=$('electronic-display-status');if(s)s.textContent='動畫讀取失敗，暫時顯示透明封面；重新整理可重試。';});}}else if(a.ePlayer){a.eInactiveAt=a.eInactiveAt||now;if(now-a.eInactiveAt>1500){a.ePlayer.destroy();a.ePlayer=null;}}}
    }
    if(!document.hidden&&exploring)for(const a of electronicActive){a.ePlayer?.tick(now);if(a.eRotator)a.eRotator.rotation.z=HexElectronicAnimation.angleAtFrame(a.work,Math.max(0,a.ePlayer?.last??0));}
    updateLegacyVideos();
  }

  let electronicTickAt=0;
  function updateLegacyVideos(){
    if(performance.now()-electronicTickAt<200)return;electronicTickAt=performance.now();
    const candidates=artworks.filter(a=>a.work?.video&&!a.work.electronicId&&a.group&&a.mat).map(a=>{
      const target=a.center.clone(),dir=target.clone().sub(camera.position),distance=dir.length();
      const forward=new THREE.Vector3();camera.getWorldDirection(forward);
      return {a,distance,visible:distance<12&&dir.normalize().dot(forward)>.55};
    }).filter(x=>x.visible).sort((a,b)=>a.distance-b.distance).slice(0,MOBILE_GALLERY?1:3);
    const active=new Set(candidates.map(x=>x.a));
    for(const a of artworks){if(!a.work?.video||a.work.electronicId)continue;
      if(document.hidden||!exploring||!active.has(a)){a.eVideo?.pause();continue;}
      if(!a.eVideo){
        const v=document.createElement('video');v.muted=true;v.defaultMuted=true;v.loop=true;v.playsInline=true;v.preload='none';v.crossOrigin='anonymous';v.setAttribute('playsinline','');v.src=a.work.video;a.eVideo=v;
        v.addEventListener('loadeddata',()=>{if(!a.mat)return;const t=new THREE.VideoTexture(v);t.colorSpace=THREE.SRGBColorSpace;t.minFilter=THREE.LinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;a.eVideoTex=t;a.mat.map=t;a.mat.emissiveMap=t;a.mat.color.setHex(0xffffff);a.mat.needsUpdate=true;});
        v.addEventListener('error',()=>{a.eVideoFailed=true;if(a.tex&&a.mat){a.mat.map=a.tex;a.mat.emissiveMap=a.tex;a.mat.needsUpdate=true;}});
      }
      if(a.eVideo.paused&&!a.eVideoFailed)a.eVideo.play().catch(()=>{});
    }
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const a of artworks)a.eVideo?.pause();});

  const clock = new THREE.Clock();
  let mobileLightElapsed=0;
  function loop() {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta());
    skylightTick(dt);
    fanTick(dt);
    if (PLAN.dialog.open || window.GeneratorUI?.dialog?.open) { /* Pause navigation while arranging from the plan. */ }
    else if (mover) moverTick(dt);
    else if (TOUR.on) tourTick(dt);
    else if (FLY.on) flyTick(dt);
    else if (PUP.held && exploring && !editing) heldTick(dt);
    else if (PUP.on && AUTO.on && exploring && !editing) autoTick(dt);
    else if (exploring && !editing) movePlayer(dt);
    else if (!exploring) { yaw += dt * 0.05; camera.position.set(STL_START.x,1.9,STL_START.z); camera.rotation.set(0.32, yaw, 0); }
    aimTick(dt); uiTick(); pupTick(dt); snowTick(dt);
    if(MOBILE_GALLERY){mobileLightElapsed+=dt;if(mobileLightElapsed>=.1){artLightTick(mobileLightElapsed);mobileLightElapsed=0;}}else artLightTick(dt);
    floorLabel();
    updateElectronicVideos();
    renderer.render(scene, camera);
  }


  function setupElectronicNavigation(){
    if($('electronic-next'))return;const list=()=>artworks.filter(a=>a.work.electronicId&&a.center).sort((a,b)=>Math.hypot(a.center.x-STL_START.x,a.center.z-STL_START.z)-Math.hypot(b.center.x-STL_START.x,b.center.z-STL_START.z));
    if(!list().length)return;let index=0;
    const button=document.createElement('button');button.id='electronic-next';button.type='button';button.textContent='前往電子藝術 · '+list().length+' 件';button.style.cssText='position:static;min-height:40px;font:inherit';
    function visit(){const works=list();if(!works.length)return;const a=works[index++%works.length];stopTour();stopFly(true);stopRide(true);putDown(true);closeViewer();hideCover();const v=viewSpot(a);camera.position.copy(v.pos);adoptCamera(v.look,v.fy??0);caption(a);window.ElectronicDisplay?.select(a);button.textContent='下一件電子藝術 · '+((index-1)%works.length+1)+' / '+works.length;}
    button.addEventListener('click',visit);electronicPanel().append(button);
    if(new URLSearchParams(location.search).has('electronic'))$('enter').addEventListener('click',()=>{if(!index)visit()},{once:true});
  }

  (async function start() {


    const msg = (t) => { $("load-msg").textContent = t; };
    build();
    setMode(SHARE && SHARE.light != null ? +SHARE.light || 0 : parseInt(lsGet("stl-gallery-light") ?? String(CFG.light), 10) || 0);
    camera.position.set(STL_START.x,1.9,STL_START.z); camera.rotation.set(0.12,Math.PI,0);

    const snow0 = SHARE ? +(SHARE.snow || 0) : parseInt(lsGet("stl-gallery-snow") ?? String(CFG.snow), 10) || 0;
    if (snow0) setSnow(snow0, true);
    loop();
    await loadArtworks(msg);
    setupElectronicNavigation();
    setupElectronicDisplay();
    if(window.VG360) await window.VG360.install({THREE,scene,renderer,panel:document.getElementById('p-body'),entries:PANO_PRESET,activate: id=>applyPano(id||'city',{say:true})});
    try{await applyPano(SHARE ? ((SHARE.pano && SHARE.pano.id) || CFG.panorama) : panoIdx().active, { noSave: true });}catch(e){console.warn('環景不可用，使用街景',e);await applyPano('city',{noSave:true})}
    setMode(mode);
    msg("");
    camera.position.set(P.x, EYE, P.z);
    genReady();
    if (SHARE && SHARE.mode === "fly") { msg("蜂鳥起飛…"); /* Shared six-second cover controller starts flight. */ }
    window.__ROT = {SCENE_PHOTOS,scenePhotoTake,scenePhotoRender,scenePhotoSave,captureShareCover,ARCH,applyArchitecture,defaultFurniture,LAYOUT,LAYOUT_TYPES,layoutCommit,layoutChoose,layoutValid,layoutSnap,layoutApply,layoutConnected,layoutSnowSources,PLAN,showGalleryPlan,closeGalleryPlan,selectPlanArt,STL_PLAN,STL_ART_SLOTS,STL_ROOF,stlInside, togglePersistentArtLights, toggleAllArtLights, ENV_LIGHTS, ENV_LIGHT_SETTINGS, setEnvLight, ART_LIGHT_SETTINGS, setArtLight, BALCONY, industrialWithinFloor, SKYLIGHT_LIGHTS, ART_LIGHTS, artLightTick, CEILING_FANS, TRACK_LIGHTS, fanTick, INDOOR_SNOW, indoorSnowTick, skylightSnowOpening, SKYLIGHT, toggleSkylight, skylightTick, indPath, indCurve, viewSpot, planDome, moverTick, flyTick, camera, P, stepTo, canStand, showViewer, caption, AUTO, autoTick, autoPlan, SNOW, setSnow, PUP, setPuppy, bark, pupTarget, pickUp, putDown, movePlayer, MUS, musPlay, musPause, musToggle, musNext, musVol, addMusic, startRide, stopRide, RIDE, planVisit, planDome, flyOK, industrialWalkBlocked, industrialFlyBlocked, IND_ROOM, IND_SOLIDS, applyPano, addPano, OUT, get panoCur() { return panoCur; }, startFly, stopFly, exportShare, FLY, importLabels, downloadLabelTemplate, importBatch, snapshotSlot, restoreSlot, setMode, goFloor, startTour, openArt, artworks, floorsAt, renderer, scene, flyTo, adoptCamera, hideCover, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, set pitch(v) { pitch = v; }, keys };
  })().catch(e=>{console.error(e);$("load-msg").textContent="展廳啟動失敗："+e.message;});
})();
