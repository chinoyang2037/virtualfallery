(async function(){'use strict';
const $=id=>document.getElementById(id);let renderer,scene,camera,tour,items=[],last=0,entered=false,displayMode='transparent',captionKey='',animationClock=0,manual=false,navigation,dragPointer=null;const navKeys={};
function fatal(error){$('intro').hidden=true;$('experience').hidden=true;$('error').hidden=false;$('error-text').textContent=error.message||String(error);}
try{
 if(!window.THREE||!window.HexElectronicAnimation||!window.LuminousFlight)throw Error('展覽程式尚未完整載入，請重新整理頁面。');
 const T=THREE,A=HexElectronicAnimation,F=LuminousFlight;const viewFov=()=>2*Math.atan(Math.tan(55*Math.PI/360)/Math.min(1,innerWidth/innerHeight/.95))*180/Math.PI;
 const response=await fetch('pool/electronic/hexwall-60/catalog.json');if(!response.ok)throw Error('作品清單讀取失敗，請重新整理。');const catalog=await response.json(),works=window.LUMINOUS_RANDOM_WORKS||catalog.artworks.slice(0,60);if(!Array.isArray(works)||works.length!==60)throw Error('展覽的 60 件作品清單不完整。');
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=T.SRGBColorSpace;$('stage').append(renderer.domElement);renderer.domElement.setAttribute('aria-label','光之星群：星空中的 60 件旋轉光學藝術');
 scene=new T.Scene();scene.background=new T.Color(0x070d1c);camera=new T.PerspectiveCamera(viewFov(),innerWidth/innerHeight,.05,500);tour=new F.Tour(60);navigation=new F.Navigation();camera.position.fromArray(tour.pose.position);camera.lookAt(...tour.pose.look);

/* Lightweight 3D weather: particles obey a per-flake lower altitude. */
function winterPoints(T,scene,options={}){
 const count=options.count||1200,span=options.span||100,top=options.top??85,bottom=options.bottom??0,minY=options.minY||(()=>bottom);
 const points=[],floors=[],seeds=[];let seed=options.seed||197;
 const r=()=>((seed=seed*16807%2147483647)-1)/2147483646;
 for(let i=0;i<count;i++){const x=(r()-.5)*span,z=(r()-.5)*span,low=minY(x,z);points.push(x,low+r()*(top-low),z);floors.push(low);seeds.push(r());}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setAttribute('snowFloor',new T.Float32BufferAttribute(floors,1));geo.setAttribute('snowSeed',new T.Float32BufferAttribute(seeds,1));
 const mat=new T.ShaderMaterial({uniforms:{time:{value:0},top:{value:top},size:{value:options.size||95},opacity:{value:options.opacity||.78}},transparent:true,depthWrite:false,
 vertexShader:'attribute float snowFloor,snowSeed;uniform float time,top,size;varying float a;void main(){vec3 p=position;float span=max(.1,top-snowFloor);p.y=snowFloor+mod(position.y-snowFloor-time*(1.4+snowSeed*1.4),span);p.x+=sin(time*.55+snowSeed*50.)*.6;p.z+=cos(time*.42+snowSeed*60.)*.5;vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(size*(.65+snowSeed*.55)/max(.1,-mv.z),1.,8.);a=.5+snowSeed*.5;}',
 fragmentShader:'uniform float opacity;varying float a;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(.87,.93,1.,opacity*a*(1.-smoothstep(.18,.5,d)));}'});
 const snow=new T.Points(geo,mat);snow.frustumCulled=false;snow.name='Heavy snow・outside protected spaces';scene.add(snow);
 return {snow,mat,tick(dt){mat.uniforms.time.value+=Math.max(0,Math.min(.1,dt))},set active(v){snow.visible=!!v},dispose(){scene.remove(snow);geo.dispose();mat.dispose()}};
}

 const heavySnow=winterPoints(T,scene,{count:matchMedia('(pointer:coarse)').matches?900:1600,span:92,bottom:-40,top:40,size:100});
 const loader=new T.TextureLoader();let panoramaReady=false;loader.load('360view/pano-a9eb7526ce85.webp',texture=>{texture.colorSpace=T.SRGBColorSpace;const sky=new T.Mesh(new T.SphereGeometry(200,64,32),new T.MeshBasicMaterial({map:texture,side:T.BackSide,depthWrite:false,depthTest:false,toneMapped:false}));sky.renderOrder=-10;sky.name='Lofoten starry panorama';scene.add(sky);panoramaReady=true;},undefined,()=>{$('load-status').textContent='山景暫時無法載入；仍可進入星空展覽。';});
 const stars=new T.BufferGeometry(),xyz=[];let seed=127;const random=()=>((seed=seed*16807%2147483647)-1)/2147483646;for(let i=0;i<900;i++){const a=random()*Math.PI*2,y=random()*2-1,r=Math.sqrt(1-y*y);xyz.push(Math.sin(a)*r*170,y*170,Math.cos(a)*r*170);}stars.setAttribute('position',new T.Float32BufferAttribute(xyz,3));const points=new T.Points(stars,new T.PointsMaterial({color:0xe7efff,size:.15,depthWrite:false}));points.renderOrder=-9;scene.add(points);
 const glowCanvas=document.createElement('canvas');glowCanvas.width=glowCanvas.height=128;const gc=glowCanvas.getContext('2d'),gradient=gc.createRadialGradient(64,64,0,64,64,64);gradient.addColorStop(0,'rgba(112,190,255,.55)');gradient.addColorStop(.45,'rgba(85,161,255,.20)');gradient.addColorStop(1,'rgba(80,150,255,0)');gc.fillStyle=gradient;gc.fillRect(0,0,128,128);const haloTexture=new T.CanvasTexture(glowCanvas);
 for(let i=0;i<works.length;i++){
  const work=works[i],p=F.placement(i),root=new T.Group(),pivot=new T.Group();root.position.fromArray(p.position);root.lookAt(0,0,0);root.add(pivot);scene.add(root);
  const canvas=document.createElement('canvas');canvas.width=work.width;canvas.height=work.height;const ctx=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.minFilter=T.LinearFilter;texture.generateMipmaps=false;
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,opacity:.7,alphaTest:.012,depthWrite:false,side:T.DoubleSide,toneMapped:false});const art=new T.Mesh(new T.PlaneGeometry(F.ART_WIDTH,F.ART_WIDTH/work.aspect),material);pivot.add(art);
  const halo=new T.Mesh(new T.PlaneGeometry(6.2,6.2),new T.MeshBasicMaterial({map:haloTexture,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false}));halo.position.z=-.025;root.add(halo);
  items.push({work,root,pivot,canvas,ctx,texture,player:null,lastSeen:0,cover:null,failed:false,index:i});
 }
 function paint(item,image){A.paint(item.ctx,image,displayMode,{outline:true});if(displayMode==='framed'){const c=item.ctx;c.strokeStyle='#ff9d33';c.lineWidth=3;c.strokeRect(1.5,1.5,item.canvas.width-3,item.canvas.height-3);}item.texture.needsUpdate=true;}
 let loaded=0,failed=0,cursor=0;async function loadPoster(item){await new Promise(resolve=>{const image=new Image();image.decoding='async';image.onload=()=>{item.cover=image;paint(item,image);loaded++;resolve();};image.onerror=()=>{failed++;resolve();};image.src='pool/electronic/hexwall-60/'+item.work.cover;});$('load-status').textContent=`作品已載入 ${loaded} / 60${failed?'；'+failed+' 件封面暫時無法載入':''}`;}
 for(let g=0;g<12;g++){const w=works[g*5],o=document.createElement('option');o.value=g;o.textContent=String(g+1).padStart(2,'0')+' · '+w.title.split(' · ')[0];$('group-select').append(o);}
 function sync(){if(manual){$('pause').textContent='恢復導覽';$('free-roam').textContent='恢復導覽';$('phase-label').textContent='自由遊走 · 拖曳轉向 · 滾輪前後移動';$('group-label').textContent='SPHERICAL GALLERY';$('work-number').textContent='60 WORKS · FREE EXPLORATION';$('work-title').textContent='Wander among the constellations.';$('work-description').textContent='滑鼠拖曳轉向，滾輪前後遊走；WASD 移動，R／F 升降。';captionKey='manual';return}$('free-roam').textContent='自由遊走';const over=tour.phase==='overview'||tour.phase==='return',key=over?'overview':String(tour.index);$('pause').textContent=tour.paused?'繼續':'暫停';$('phase-label').textContent=tour.paused?'導覽已暫停':tour.phase==='view'?'蜂鳥懸停 · 每件欣賞 12 秒':over?'星群全景':'蜂鳥飛行中';if(key===captionKey)return;captionKey=key;const w=works[tour.index];$('group-label').textContent=over?'LUMINOUS CONSTELLATIONS':`CONSTELLATION ${String(Math.floor(tour.index/5)+1).padStart(2,'0')} / 12`;$('work-number').textContent=over?'12 CONSTELLATIONS · 60 WORKS':`OPTICAL ART · ${String(tour.index+1).padStart(2,'0')} / 60`;$('work-title').textContent=over?'A sky written in light.':w.title;$('work-description').textContent=over?'讓光與幾何，在星空中緩緩呼吸。':w.description||w.desc;$('group-select').value=Math.floor(tour.index/5);$('progress-fill').style.width=over?'0%':((tour.index+1)/60*100)+'%';}
 function jump(i){if(manual)tour.pose=navigation.pose();manual=false;tour.go(i);tour.paused=false;sync();}
 function startRandomTour(){if(entered)return;tour.setOrder('random');entered=true;$('intro').hidden=true;$('experience').hidden=false;document.body.classList.add('entered');tour.start();sync();}
 $('enter').onclick=startRandomTour;
 $('pause').onclick=()=>{if(manual){resumeTour();return}tour.paused=!tour.paused;sync();};$('free-roam').onclick=()=>{if(manual)resumeTour();else enterManual();};$('next').onclick=()=>jump(tour.index+1);$('previous').onclick=()=>jump(tour.index-1);$('overview').onclick=()=>{if(manual)tour.pose=navigation.pose();manual=false;tour.overview();tour.paused=false;sync();};$('group-select').onchange=e=>jump(Number(e.target.value)*5);
 $('expand').onclick=()=>{const open=$('extra-controls').hidden;$('extra-controls').hidden=!open;$('expand').setAttribute('aria-expanded',String(open));$('expand').textContent=open?'−':'＋';};
 $('display-mode').onchange=e=>{displayMode=e.target.value;for(const item of items){if(item.player)item.player.invalidate();else if(item.cover)paint(item,item.cover);}};
 $('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else $('fullscreen').textContent='此裝置不支援全螢幕';}catch{$('fullscreen').textContent='無法開啟全螢幕';}};
 function enterManual(){if(!entered)return;if(!manual){navigation.adopt({position:camera.position.toArray(),look:camera.getWorldDirection(new T.Vector3()).multiplyScalar(5).add(camera.position).toArray()});manual=true;tour.paused=true;sync();}}
 function resumeTour(){if(!manual)return;tour.pose=navigation.pose();manual=false;tour.go(tour.index);tour.paused=false;for(const key of Object.keys(navKeys))delete navKeys[key];sync();}
 const surface=renderer.domElement;surface.style.touchAction='none';
 surface.addEventListener('pointerdown',e=>{if(!entered||e.button!==0)return;enterManual();dragPointer={id:e.pointerId,x:e.clientX,y:e.clientY};surface.setPointerCapture(e.pointerId);});
 surface.addEventListener('pointermove',e=>{if(!dragPointer||e.pointerId!==dragPointer.id)return;navigation.drag(e.clientX-dragPointer.x,e.clientY-dragPointer.y);dragPointer.x=e.clientX;dragPointer.y=e.clientY;});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,e=>{if(dragPointer?.id===e.pointerId)dragPointer=null;});
 surface.addEventListener('wheel',e=>{if(!entered)return;e.preventDefault();enterManual();const unit=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;navigation.wheel(-e.deltaY*unit*.035);},{passive:false});
 document.addEventListener('keydown',e=>{if(!entered||/SELECT|INPUT|BUTTON|TEXTAREA/.test(e.target.tagName))return;if(['KeyW','KeyA','KeyS','KeyD','KeyR','KeyF'].includes(e.code)){e.preventDefault();enterManual();navKeys[e.code]=true;}});
 document.addEventListener('keyup',e=>{delete navKeys[e.code];});
 addEventListener('blur',()=>{for(const key of Object.keys(navKeys))delete navKeys[key];dragPointer=null;if(navigation)navigation.velocity=0;});
 document.addEventListener('keydown',e=>{if(!entered||/SELECT|INPUT|BUTTON/.test(e.target.tagName))return;if(e.code==='Space'){e.preventDefault();$('pause').click();}else if(e.key==='ArrowRight')jump(tour.index+1);else if(e.key==='ArrowLeft')jump(tour.index-1);else if(e.key==='Escape'){$('extra-controls').hidden=true;$('expand').setAttribute('aria-expanded','false');$('expand').textContent='＋';}});
 addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.fov=viewFov();camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();fatal(Error('三維顯示暫時中斷，請重新整理頁面後再進入。'));});
 const direction=new T.Vector3(),delta=new T.Vector3();
 function frame(now){requestAnimationFrame(frame);const dt=last?Math.min(.1,(now-last)/1000):0;last=now;if(document.hidden)return;if(entered&&(manual||!tour.paused))animationClock+=dt*1000;const pose=manual?navigation.tick(dt,navKeys):tour.tick(dt);camera.position.fromArray(pose.position);camera.lookAt(...pose.look);camera.getWorldDirection(direction);points.visible=!panoramaReady;
  const close=entered?items.map(item=>({item,d:camera.position.distanceTo(item.root.position),front:delta.copy(item.root.position).sub(camera.position).normalize().dot(direction)})).filter(x=>x.d<12&&x.front>.1).sort((a,b)=>(a.item.index===tour.index?-1:b.item.index===tour.index?1:a.d-b.d)).slice(0,3):[];const active=new Set(close.map(x=>x.item));
  for(const item of items){if(active.has(item)){item.lastSeen=now;if(!item.player&&!item.failed){item.player=new A.Player('pool/electronic/hexwall-60/'+item.work.animation,image=>paint(item,image),()=>{item.failed=true;item.player?.destroy();item.player=null;if(item.cover)paint(item,item.cover);$('phase-label').textContent='部分動畫暫時無法載入，顯示作品封面';});item.player.ready.then(()=>{if(item.player)item.player.epoch=animationClock;});}if((manual||!tour.paused)&&item.player){item.player.tick(animationClock);item.pivot.rotation.z=A.angleAtFrame(item.work,Math.max(0,item.player.last));}}
   else if(item.player&&now-item.lastSeen>1500){item.player.destroy();item.player=null;item.pivot.rotation.z=0;if(item.cover)paint(item,item.cover);}}
  if(entered){sync();heavySnow.tick(dt)}renderer.render(scene,camera);
 }
 requestAnimationFrame(frame);
 // Four concurrent poster requests; animations stream only near the camera.
 const fastTour=new URLSearchParams(location.search).get('autofly')==='1';
 if(fastTour){const first=items.slice().sort((a,b)=>a.root.position.distanceToSquared(camera.position)-b.root.position.distanceToSquared(camera.position)).slice(0,6),pending=items.filter(x=>!first.includes(x));let stop=false;addEventListener('pagehide',()=>{stop=true},{once:true});await Promise.all(first.map(loadPoster));setTimeout(()=>{const worker=async()=>{while(pending.length&&!stop){pending.sort((a,b)=>Number(b.index===tour.index)-Number(a.index===tour.index)||a.root.position.distanceToSquared(camera.position)-b.root.position.distanceToSquared(camera.position));await loadPoster(pending.shift());}};for(let i=0;i<3;i++)worker().catch(console.warn);},150);}
 else{await Promise.all(Array.from({length:4},async()=>{while(cursor<items.length){const item=items[cursor++];await loadPoster(item);}}));}
 if(!loaded)throw Error('作品影像讀取失敗，請重新整理頁面後重試。');$('enter').disabled=false;$('enter').textContent='開始蜂鳥之旅 →';$('load-status').textContent=failed?`${loaded} 件已就緒，${failed} 件封面暫時無法載入。`:'60 件作品已就緒 · 約 15 分鐘完整導覽';
 addEventListener('pagehide',()=>{for(const item of items)item.player?.destroy();});
 window.LuminousExhibition={startRandomTour,get tour(){return tour},get items(){return items},get renderer(){return renderer},get navigation(){return navigation},get manual(){return manual}};
}catch(error){fatal(error);}
})();
