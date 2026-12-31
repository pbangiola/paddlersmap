import {THEMES,FLOW_LEGEND,clamp,lineStyle,project,projectedBounds,fitFrame,pathBounds,intersects,segmentDistance} from './styles.mjs';

const $=id=>document.getElementById(id);
const state={preset:'national',mode:'geometry',density:0,zoom:1,center:null,selected:null,focus:'all',points:false};
const cards=new Map();let study,presets,prepared={},drawPending=false;
const text=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value;if(cls)n.className=cls;return n;};
const setPressed=(container,key,value)=>container.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset[key]===value));
const getPreset=()=>presets.find(p=>p.id===state.preset);
const getData=()=>prepared[getPreset().dataset];
function prepare(data){
  const rivers=data.rivers.map(r=>{const paths=r.paths.map(line=>line.map(project));return {...r,paths,bbox:pathBounds(paths)};});
  return {...data,rivers:rivers.sort((a,b)=>a.order-b.order),gauges:data.gauges.map(g=>({...g,point:project(g.coords),kind:'gauge'}))};
}
function initCard(theme){
  const card=document.createElement('article');card.className='card';card.dataset.theme=theme.id;
  const head=document.createElement('header');head.className='card-header';head.append(text('h3',theme.name),text('p',theme.description));
  const frame=document.createElement('div');frame.className='map-frame';frame.style.setProperty('--map-paper',theme.paper);frame.style.setProperty('--map-text',theme.ink);
  const canvas=document.createElement('canvas');canvas.tabIndex=0;canvas.setAttribute('aria-label',theme.name+' map. Drag to pan, use arrow keys to pan and plus or minus to zoom. Select a river or marker with pointer.');frame.append(canvas);
  const foot=document.createElement('div');foot.className='map-caption';const count=text('span',''),projection=text('span','Albers equal-area');foot.append(count,projection);
  card.append(head,frame,foot);$('cards').append(card);
  const entry={card,canvas,count,theme,visible:[],markers:[],frame:null};cards.set(theme.id,entry);
  let down=null;
  canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;down={x:e.clientX,y:e.clientY,center:state.center?[...state.center]:[entry.frame.cx,entry.frame.cy],scale:entry.frame.scale,moved:false};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{
    if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;if(Math.hypot(dx,dy)>5)down.moved=true;
    if(down.moved&&state.zoom>1){state.center=[down.center[0]-dx/down.scale,down.center[1]-dy/down.scale];limitCenter();schedule();}
  });
  canvas.addEventListener('pointerup',e=>{if(down&&!down.moved){const r=canvas.getBoundingClientRect();inspectAt(entry,e.clientX-r.left,e.clientY-r.top);}down=null;});
  canvas.addEventListener('pointercancel',()=>{down=null;});
  canvas.addEventListener('keydown',e=>{
    if(['+','=','-'].includes(e.key)){e.preventDefault();zoomBy(e.key==='-'?1/1.35:1.35);}
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&state.zoom>1){e.preventDefault();const f=entry.frame;state.center=[f.cx+({'ArrowLeft':-1,'ArrowRight':1}[e.key]||0)*40/f.scale,f.cy+({'ArrowUp':-1,'ArrowDown':1}[e.key]||0)*40/f.scale];limitCenter();schedule();}
  });
  new ResizeObserver(schedule).observe(frame);
}
function limitCenter(){
  const bounds=getPreset().projected;
  if(state.zoom===1){state.center=null;return;}
  if(!state.center)return;
  // Restrict panning to the selected study extent; don't imply coverage outside it.
  state.center=[clamp(state.center[0],bounds[0],bounds[2]),clamp(state.center[1],bounds[1],bounds[3])];
}
function zoomBy(factor){state.zoom=clamp(state.zoom*factor,1,5);limitCenter();updateControls();schedule();}
function resetView(){state.zoom=1;state.center=null;state.selected=null;showInspection();updateControls();schedule();}
function selectPreset(id){state.preset=id;state.density=0;state.points=id==='local';$('points').checked=state.points;$('density').value='0';resetView();}
function updateControls(){
  const p=getPreset(),d=getData(),minimum=Math.min(p.order+state.density,p.id==='national'?10:6);
  setPressed($('scales'),'scale',p.id);setPressed($('modes'),'mode',state.mode);
  $('place').textContent=p.place;$('extent').textContent='Stream order '+minimum+'+ · '+(state.zoom===1?'Full study extent':state.zoom.toFixed(1)+'× zoom')+' · synchronized views';
  $('points').disabled=p.id==='national';$('minus').disabled=state.zoom<=1;$('plus').disabled=state.zoom>=5;
  $('cards').classList.toggle('focused',state.focus!=='all');
  for(const [id,c] of cards)c.card.hidden=state.focus!=='all'&&state.focus!==id;
  updateLegend();
  $('data-note').textContent='NOAA modeled flow snapshot: '+(d.flowDate||'date unavailable')+' · verified gauge observations as of '+new Date(study.observationDate).toISOString().replace('T',' ').slice(0,16)+' UTC · '+(study.launchCoverageComplete?'launch inventory reported complete':'launch inventory incomplete')+'. Geometry: NOAA NWM. Launch sources: curated records and OpenStreetMap contributors.';
}
function addLegend(label,kind,color){
  const item=text('span','', 'legend-item'),swatch=text('i','',kind==='line'?'swatch':'point-swatch '+kind);
  swatch.style.setProperty('--swatch',color||'#607e85');if(color&&kind!=='line')swatch.style.color=color;
  swatch.setAttribute('aria-hidden','true');item.append(swatch,document.createTextNode(label));$('legend').append(item);
}
function updateLegend(){
  $('legend').replaceChildren();
  if(state.mode==='flow'){
    for(const [color,label] of FLOW_LEGEND) addLegend(label,'line',color);
    addLegend('Unavailable','line','#88929b');
    $('legend-note').textContent='The existing continuous brown–blue–yellow–red scale is preserved; available verified gauge-to-gauge sections override modeled colors using their recorded observations. Gray means unavailable, not safe. These are historical snapshots.';
  }else {
    const theme=THEMES.find(t=>t.id===state.focus)||THEMES[0];
    addLegend('Smaller tributaries','line',theme.minor);addLegend('Higher stream order','line',theme.major);
    $('legend-note').textContent='Line width and ink strength represent stream order. Colors in this mode do not describe different drainage basins or water conditions.';
  }
  if(state.points&&state.preset!=='national'){addLegend('Connected gauge','gauge');if(state.preset==='local')addLegend('Launch','launch');}
}
function schedule(){if(drawPending)return;drawPending=true;requestAnimationFrame(()=>{drawPending=false;if(study)drawAll();});}
function drawAll(){
  const p=getPreset(),d=getData(),minimum=Math.min(p.order+state.density,p.id==='national'?10:6);
  // All panels share the same projected extent, zoom, order threshold and records.
  for(const c of cards.values())if(!c.card.hidden)draw(c,p,d,minimum);
}
function draw(entry,p,d,minimum){
  const {canvas,theme}=entry,r=canvas.getBoundingClientRect(),w=r.width,h=r.height;if(w<1||h<1)return;
  const ratio=Math.min(devicePixelRatio||1,2);const cw=Math.round(w*ratio),ch=Math.round(h*ratio);
  if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
  const ctx=canvas.getContext('2d');ctx.setTransform(cw/w,0,0,ch/h,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle=theme.paper;ctx.fillRect(0,0,w,h);
  const frame=fitFrame(p.projected,w,h,state.zoom,state.center);entry.frame=frame;
  const view=[...frame.world([0,0]),...frame.world([w,h])],visible=d.rivers.filter(f=>f.order>=minimum&&intersects(f.bbox,view));entry.visible=visible;
  ctx.lineCap='round';ctx.lineJoin='round';const groups=new Map();
  for(const f of visible){
    const s=lineStyle(theme,f.order,p.id,state.mode,f.color,minimum),key=[f.order,s.width,s.color,s.alpha].join(':');
    if(!groups.has(key))groups.set(key,{...s,path:new Path2D()});const path=groups.get(key).path;
    for(const line of f.paths){if(line.length<2)continue;const [x,y]=frame.screen(line[0]);path.moveTo(x,y);for(let i=1;i<line.length;i++){const [a,b]=frame.screen(line[i]);path.lineTo(a,b);}}
  }
  if(state.mode==='flow'&&theme.id==='instrument'){for(const {width,color,path} of groups.values()){if(color===theme.missing)continue;ctx.lineWidth=width+.7;ctx.strokeStyle='#b4cbd0';ctx.globalAlpha=.40;ctx.stroke(path);}}
  for(const {width,color,alpha,path} of groups.values()){ctx.lineWidth=width;ctx.strokeStyle=color;ctx.globalAlpha=alpha;ctx.stroke(path);}
  ctx.globalAlpha=1;
  const selected=state.selected?.kind==='river'&&visible.find(r=>r.id===state.selected.record.id);
  if(selected){ctx.strokeStyle=theme.paper;ctx.lineWidth=5;trace(ctx,selected.paths,frame);ctx.strokeStyle=theme.ink;ctx.lineWidth=2.6;trace(ctx,selected.paths,frame);}
  entry.markers=[];
  if(state.points&&p.id!=='national'){
    for(const g of d.gauges)if(g.order>=minimum)drawMarker(ctx,entry,g,frame,theme);
    if(p.id==='local')for(const l of study.launches)drawMarker(ctx,entry,l,frame,theme);
  }
  if(p.id!=='national') drawLabels(ctx,visible,frame,theme,p.id,entry.markers);
  // Small scale bar, deliberately separated from the map subject.
  const mi=niceMiles(w/(frame.scale*1.609344)*.22),bar=mi*1.609344*frame.scale,x=12,y=h-15;
  ctx.fillStyle=theme.paper;ctx.fillRect(7,y-16,bar+13,29);ctx.strokeStyle=theme.muted;ctx.fillStyle=theme.muted;ctx.lineWidth=.8;
  ctx.beginPath();ctx.moveTo(x,y-3);ctx.lineTo(x,y+2);ctx.moveTo(x,y);ctx.lineTo(x+bar,y);ctx.moveTo(x+bar,y-3);ctx.lineTo(x+bar,y+2);ctx.stroke();ctx.font='10px system-ui';ctx.textAlign='left';ctx.fillText(mi+' mi',x,y-5);
  entry.count.textContent=visible.length.toLocaleString()+' reaches in frame';
}
function niceMiles(max){const base=10**Math.floor(Math.log10(max));return ([1,2,5,10].filter(x=>x*base<=max).at(-1)||1)*base;}
function trace(ctx,paths,frame){ctx.beginPath();for(const line of paths){if(!line.length)continue;ctx.moveTo(...frame.screen(line[0]));for(const p of line.slice(1))ctx.lineTo(...frame.screen(p));}ctx.stroke();}
function drawLabels(ctx,rivers,frame,theme,view,markers){
  ctx.font='italic '+(view==='local'?11:10)+'px Georgia, serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const candidates=new Map(),w=frame.width,h=frame.height;
  for(const f of rivers){
    if(f.order<(view==='local'?3:4)||/unnamed|unknown/i.test(f.name))continue;
    for(const path of f.paths){let length=0,pts=path.map(frame.screen);for(let i=1;i<pts.length;i++)length+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);const mid=pts[Math.floor(pts.length/2)],name=f.name;
      if(mid[0]<60||mid[0]>w-60||mid[1]<18||mid[1]>h-30)continue;
      const old=candidates.get(name);if(!old||length>old.length)candidates.set(name,{name,mid,length,order:f.order});}
  }
  const boxes=markers.map(m=>[m.screen[0]-7,m.screen[1]-7,m.screen[0]+7,m.screen[1]+7]);let drawn=0;for(const c of [...candidates.values()].sort((a,b)=>b.order-a.order||b.length-a.length)){
    const [x,py]=c.mid,tw=ctx.measureText(c.name).width+12;let box,y,labelX;for(const [dx,dy] of [[0,0],[0,-12],[0,12],[0,-24],[0,24],[-18,0],[18,0],[-30,-12],[30,-12],[-30,12],[30,12],[-45,0],[45,0]]){const xx=x+dx,yy=py+dy,bb=[xx-tw/2,yy-7,xx+tw/2,yy+7];if(bb[0]>=4&&bb[2]<=w-4&&bb[1]>=3&&bb[3]<h-22&&!boxes.some(b=>intersects(b,bb))){box=bb;y=yy;labelX=xx;break;}}if(!box)continue;
    ctx.lineWidth=3;ctx.strokeStyle=theme.paper;ctx.strokeText(c.name,labelX,y);ctx.fillStyle=theme.label;ctx.fillText(c.name,labelX,y);boxes.push(box);if(++drawn>=7)break;
  }
  ctx.textBaseline='alphabetic';
}
function drawMarker(ctx,entry,m,frame,theme){
  const [x,y]=frame.screen(m.point);if(x<5||x>frame.width-5||y<5||y>frame.height-5)return;
  const chosen=state.selected?.kind===m.kind&&state.selected.record.id===m.id;
  ctx.lineWidth=chosen?2.4:1.25;ctx.strokeStyle=m.kind==='gauge'?theme.gauge:theme.launch;
  ctx.fillStyle=m.kind==='gauge'&&state.mode==='flow'?m.color:theme.paper;
  ctx.beginPath();
  if(m.kind==='gauge')ctx.arc(x,y,chosen?5:3.4,0,Math.PI*2);
  else {const a=chosen?6:4;ctx.moveTo(x,y-a);ctx.lineTo(x+a,y);ctx.lineTo(x,y+a);ctx.lineTo(x-a,y);ctx.closePath();if(m.verified)ctx.fillStyle=theme.launch;}
  ctx.fill();ctx.stroke();entry.markers.push({...m,screen:[x,y]});
}
function inspectAt(entry,x,y){
  let nearest=null,best=11;
  for(const m of entry.markers){const d=Math.hypot(x-m.screen[0],y-m.screen[1]);if(d<best){nearest={kind:m.kind,record:m};best=d;}}
  if(!nearest){best=8;const f=entry.frame,world=f.world([x,y]),radius=best/f.scale,region=[world[0]-radius,world[1]-radius,world[0]+radius,world[1]+radius];
    for(const r of entry.visible){if(!intersects(r.bbox,region))continue;for(const path of r.paths){for(let i=1;i<path.length;i++){const a=f.screen(path[i-1]),b=f.screen(path[i]),d=segmentDistance(x,y,...a,...b);if(d<best){best=d;nearest={kind:'river',record:r};}}}}
  }
  state.selected=nearest;showInspection();schedule();
}
function showInspection(){
  const box=$('inspection');box.replaceChildren(text('h3',state.selected?.record.name||'Inspect a waterway'));
  if(!state.selected){box.append(text('p','Select a visible river or marker on any map; all three views will highlight the same feature.'));return;}
  const {kind,record:r}=state.selected,dl=document.createElement('dl');
  const items=kind==='river'?[['NWM feature ID',r.id],['Stream order',r.order],['Recorded color source',r.position===null?'Unavailable':r.source],['Recorded modeled discharge',r.discharge==null?'Unavailable':Number(r.discharge).toLocaleString()+' ft³/s'],['Modeled update',r.updated||'Unavailable']]:kind==='gauge'?[['Gauge ID',r.id],['Recorded stage',r.stage+' ft'],['Observation',r.updated]]:[['Launch ID',r.id],['Waterway',r.waterway||'Unavailable'],['Access type',r.launchType||'Unavailable'],['Verification',r.verified?'Verified in registry':'Not verified in registry']];
  for(const [k,v] of items)dl.append(text('dt',k),text('dd',String(v)));box.append(dl);const clear=text('button','Clear selection');clear.addEventListener('click',()=>{state.selected=null;showInspection();schedule();});box.append(clear);
}
async function start(){
  try{
    if(globalThis.__LAB_PAYLOAD__){
      const bytes=Uint8Array.from(atob(globalThis.__LAB_PAYLOAD__),c=>c.charCodeAt(0));
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const bundle=await new Response(stream).json();study=bundle.study;presets=bundle.presets;
    }else{const mod=await import('./snapshot.mjs');[study,presets]=[await mod.loadStudyData(),mod.PRESETS];}
    presets=presets.map(p=>({...p,projected:projectedBounds(p.bounds)}));
    prepared={national:prepare(study.national),regional:prepare(study.regional)};
    // Fit the actual national network instead of empty corners of the bounding rectangle.
    const nr=prepared.national.rivers;presets[0].projected=nr.reduce((a,r)=>[Math.min(a[0],r.bbox[0]),Math.min(a[1],r.bbox[1]),Math.max(a[2],r.bbox[2]),Math.max(a[3],r.bbox[3])],[Infinity,Infinity,-Infinity,-Infinity]);
    study.launches=study.launches.map(l=>({...l,point:project(l.coords),kind:'launch'}));
    for(const p of presets){const b=text('button',p.label);b.dataset.scale=p.id;b.addEventListener('click',()=>selectPreset(p.id));$('scales').append(b);}
    for(const theme of THEMES)initCard(theme);
    $('modes').addEventListener('click',e=>{const b=e.target.closest('button[data-mode]');if(!b)return;state.mode=b.dataset.mode;updateControls();schedule();});
    $('density').addEventListener('change',e=>{state.density=Number(e.target.value);state.selected=null;showInspection();updateControls();schedule();});
    $('focus').addEventListener('change',e=>{state.focus=e.target.value;updateControls();schedule();});
    $('points').addEventListener('change',e=>{state.points=e.target.checked;if(state.selected?.kind!=='river'){state.selected=null;showInspection();}updateControls();schedule();});
    $('plus').addEventListener('click',()=>zoomBy(1.35));$('minus').addEventListener('click',()=>zoomBy(1/1.35));$('reset').addEventListener('click',resetView);
    $('loading').hidden=true;$('cards').setAttribute('aria-busy','false');updateControls();schedule();
  }catch(error){$('loading').classList.add('error');$('loading').textContent='Study data could not load: '+error.message+'. Run the local HTTP server from the repository root, or open the exported standalone study.';$('cards').setAttribute('aria-busy','false');console.error(error);}
}
start();
