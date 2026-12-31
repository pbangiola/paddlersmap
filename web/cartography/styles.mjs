export const THEMES=[
  {id:'atlas',name:'Naturalist’s atlas',description:'Ink on warm paper. Quiet tributaries, confident main channels.',paper:'#f5f1e6',ink:'#263f50',muted:'#61757b',minor:'#8da7b2',major:'#285b7d',missing:'#a49d90',label:'#304f60',gauge:'#314a59',launch:'#365a4c',lineAlpha:.78},
  {id:'watershed',name:'Living watershed',description:'Cool paper. Teal tributaries and deep green main stems.',paper:'#f3f6f0',ink:'#203c35',muted:'#5f786e',minor:'#91bbb1',major:'#236250',missing:'#979e97',label:'#315e51',gauge:'#315c60',launch:'#35594a',lineAlpha:.82},
  {id:'instrument',name:'Modern instrument',description:'Midnight field. Fine cyan traces and luminous main stems.',paper:'#13232d',ink:'#e0e7e5',muted:'#9bb7bd',minor:'#3e6c81',major:'#a1dce3',missing:'#687781',label:'#b5d4d7',gauge:'#aadfe0',launch:'#d4e6c6',lineAlpha:.88}
];
export const FLOW_LEGEND=[['#85512c','Low'],['#0867d9','Average'],['#f0cf31','Elevated'],['#cf2929','High']];
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function blend(a,b,t){return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')}
export function lineStyle(theme,order,view,mode,color,minimum){
  const national=view==='national',local=view==='local';
  // Within each frame, stream order governs thickness; palette does not change data.
  const t=clamp((order-minimum)/Math.max(1,(national?10:6)-minimum),0,1);
  const width=(national?.28:local?.60:.46)+t*(national?1.10:local?2.10:1.72)+(mode==='flow'?.22:0);
  return {width, color:mode==='flow'?(color==='#88929b'?theme.missing:color):blend(theme.minor,theme.major,Math.pow(t,.68)),
    alpha:mode==='flow'?(color==='#88929b'?.55:.95):theme.lineAlpha};
}
// Spherical Albers equal-area, standard US parallels. Distances in approximate km.
const rad=Math.PI/180,phi1=29.5*rad,phi2=45.5*rad,phi0=37.5*rad,lon0=-96*rad,R=6371.0088;
const n=(Math.sin(phi1)+Math.sin(phi2))/2,C=Math.cos(phi1)**2+2*n*Math.sin(phi1);
const rho=p=>R*Math.sqrt(C-2*n*Math.sin(p))/n,rho0=rho(phi0);
export function project([lon,lat]){
  const r=rho(lat*rad),theta=n*(lon*rad-lon0);
  return [r*Math.sin(theta),r*Math.cos(theta)-rho0];
}
export function projectedBounds([w,s,e,n]){
  const points=[];
  for(let i=0;i<=32;i++){const t=i/32,x=w+(e-w)*t,y=s+(n-s)*t; points.push(project([x,s]),project([x,n]),project([w,y]),project([e,y]));}
  return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}
export function fitFrame(bounds,width,height,zoom=1,center=null){
  const [l,t,r,b]=bounds, pad=Math.min(width,height)*.055;
  const scale=Math.min((width-pad*2)/(r-l),(height-pad*2)/(b-t))*zoom;
  const [cx,cy]=center||[(l+r)/2,(t+b)/2];
  return {scale,cx,cy,width,height,screen:([x,y])=>[(x-cx)*scale+width/2,(y-cy)*scale+height/2],
    world:([x,y])=>[(x-width/2)/scale+cx,(y-height/2)/scale+cy]};
}
export function pathBounds(paths){
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  for(const line of paths) for(const [x,y] of line){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}
  return [l,t,r,b];
}
export function intersects(a,b){return a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];}
export function segmentDistance(px,py,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy,t=len?clamp(((px-ax)*dx+(py-ay)*dy)/len,0,1):0;
  return Math.hypot(px-ax-t*dx,py-ay-t*dy);
}
