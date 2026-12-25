/* Background music lives in the parent tour, never in the changing 3D iframe.
   Original synthesized pieces only; no legacy MP3 catalog tracks are used here. */
(function(g){'use strict';
const tracks=[
 {title:'海岸微風',subtitle:'暖厚低音・柔和吉他',file:'shared/music/original/warm/coastal-breeze.mp3'},
 {title:'海邊咖啡館',subtitle:'暖厚低音・柔和鋼琴',file:'shared/music/original/warm/cafe-by-the-sea.mp3'},
 {title:'夕陽露臺',subtitle:'暖厚低音・低音長笛',file:'shared/music/original/warm/sunset-terrace.mp3'},
 {title:'棕櫚樹影',subtitle:'暖厚低音・巴薩諾瓦',file:'shared/music/original/warm/palm-shadows.mp3'},
 {title:'月光散步',subtitle:'暖厚低音・爵士鋼琴',file:'shared/music/original/warm/moonlit-promenade.mp3'}
];
function storage(k,v){try{if(v!==undefined)localStorage.setItem(k,v);else return localStorage.getItem(k)}catch{}}
class TourSoundtrack{
 constructor(root,ui,options={}){
  this.root=root;this.ui=ui;this.audio=options.audio||new Audio();this.hidden=options.hidden||(()=>document.hidden);this.index=-1;this.galleryStarted=false;this.generation=0;this.want=storage('vg-tour-music-enabled')!=='off';
  const raw=storage('vg-tour-music-volume');const saved=raw===null||raw===undefined?NaN:Number(raw);
  this.volume=Number.isFinite(saved)?Math.min(1,Math.max(0,saved)):.35;
  this.audio.loop=true;this.audio.preload='none';this.audio.volume=this.volume;
  this.suspended=false;this.ended=false;
  ui.button.onclick=()=>this.toggle();
  ui.volume.value=String(Math.round(this.volume*100));ui.volume.oninput=()=>{this.volume=Math.max(0,Math.min(1,Number(ui.volume.value)/100));this.audio.volume=this.volume;storage('vg-tour-music-volume',String(this.volume))};
  for(const event of ['play','playing','pause','error','waiting'])this.audio.addEventListener(event,()=>this.render());
  this.render();
 }
 render(){const t=tracks[this.index<0?0:this.index];const playing=this.want&&!this.audio.paused&&!this.suspended;
  this.ui.button.textContent=playing?'♫ '+t.title:'♫ '+(this.want?'開啟音樂':'音樂已關閉');
  this.ui.button.setAttribute('aria-pressed',playing?'true':'false');this.ui.button.title=playing?'按下關閉巡展音樂':'開啟原創巡展音樂';
  this.ui.label.textContent=(playing?'播放中：':this.want?'待開啟：':'已關閉：')+t.title+' · '+t.subtitle+'；每次換廳交替。';
 }
 select(index){if(index===this.index&&this.audio.src)return;this.generation++;this.audio.pause();this.index=index;this.audio.src=new URL(tracks[index].file,this.root).href;this.audio.load();this.render()}
 play(){if(this.ended||!this.want||this.hidden()||this.suspended)return Promise.resolve(false);
  if(this.index<0)this.select(0);const gen=this.generation;let p;try{p=this.audio.play()}catch(e){this.render();return Promise.resolve(false)}
  return Promise.resolve(p).then(()=>{if(gen===this.generation)this.render();return true},()=>{if(gen===this.generation)this.render();return false});
 }
 started(){if(this.ended)return;this.suspended=false;const next=this.galleryStarted?(this.index+1)%tracks.length:0;this.galleryStarted=true;this.select(next);if(this.want)this.play();else this.render();}
 toggle(){if(this.ended)return;if(this.want&&!this.audio.paused){this.want=false;storage('vg-tour-music-enabled','off');this.audio.pause();this.render();return;}
  this.want=true;storage('vg-tour-music-enabled','on');this.suspended=false;this.play();this.render();}
 visibility(){if(this.hidden()){this.suspended=true;this.audio.pause();this.render();}else{this.suspended=false;if(this.galleryStarted&&this.want)this.play();}}
 stop(){this.suspended=true;this.generation++;this.audio.pause();this.render();}
 dispose(){this.ended=true;this.stop();this.audio.removeAttribute('src');this.audio.load();}
}
g.GalleryTourSoundtrack={TourSoundtrack,tracks};
})(typeof window!=='undefined'?window:globalThis);
