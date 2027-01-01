// Geometry is the network. Reach IDs identify records, not connections.
// Never insert a connector or move source coordinates. A tiny tolerance handles
// numeric endpoint precision, not a license to bridge disconnected waterways.
import {observedPosition} from './gauges.mjs';
import {color,COLORS} from './scale.mjs';
const fc=features=>({type:'FeatureCollection',features});
const xy=p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite);
const lines=f=>f.geometry?.type==='LineString'?[f.geometry.coordinates]:f.geometry?.type==='MultiLineString'?f.geometry.coordinates:[];
const idOf=f=>String(f.properties.feature_id);
const nameOf=f=>{const n=String(f.properties.name||'').trim().toLowerCase();return /^(unnamed|unknown|stream$)/.test(n)?'':n;};
const deg=111195;
function distance(a,b){return Math.hypot((a[0]-b[0])*Math.cos((a[1]+b[1])*Math.PI/360)*deg,(a[1]-b[1])*deg);}
function pathLength(path){let sum=0;for(let i=1;i<path.length;i++)sum+=distance(path[i-1],path[i]);return sum;}
function nearPath(point,path){
  let best=Infinity,along=0,at=0;
  const xscale=Math.cos(point[1]*Math.PI/180)*deg;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],ax=(a[0]-point[0])*xscale,ay=(a[1]-point[1])*deg,bx=(b[0]-point[0])*xscale,by=(b[1]-point[1])*deg;
    const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy),t=len?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(len*len))):0;
    const d=Math.hypot(ax+t*dx,ay+t*dy);if(d<best){best=d;at=along+t*len;}along+=len;
  }
  return {distance:best,along:at};
}
const bounds=path=>path.reduce((b,p)=>[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])],[Infinity,Infinity,-Infinity,-Infinity]);

export function mergeActualGeometry(data,geometry){
  const result=new Map((geometry?.features||[]).map(f=>[idOf(f),{...f,properties:{...f.properties,scale_position:null,color:COLORS.unavailable,color_source:'Modeled NWM'}}]));
  for(const f of data.features||[])result.set(idOf(f),f);
  return {...data,features:[...result.values()]};
}
export function combineGeometry(...datasets){
  const result=new Map();
  // Later sources win for route analysis only; never mutate original snapshots.
  for(const data of datasets)for(const f of data?.features||[])if(f.geometry&&f.properties?.feature_id!=null)result.set(idOf(f),f);
  return fc([...result.values()]);
}
export function buildGeometryGraph(data,tolerance=8){
  const nodes=[],edges=[],byReach=new Map(),points=new Map(),bins=new Map(),longEdges=[],parts=[];
  const cell=.0001,searchCell=.025,key=(x,y)=>x+','+y,endpointBins=new Map();
  function nodeAt(p,create=false){
    const ix=Math.floor(p[0]/cell),iy=Math.floor(p[1]/cell);
    const radius=Math.max(1,Math.ceil(tolerance/(deg*cell*Math.max(.2,Math.cos(p[1]*Math.PI/180)))));
    let best=null,d=tolerance+.00001;
    for(let x=ix-radius;x<=ix+radius;x++)for(let y=iy-1;y<=iy+1;y++)for(const n of points.get(key(x,y))||[]){
      const dist=distance(p,n.point);if(dist<d){d=dist;best=n;}
    }
    if(best||!create)return best;
    const n={id:nodes.length,point:p,edges:[]};nodes.push(n);
    const k=key(ix,iy);if(!points.has(k))points.set(k,[]);points.get(k).push(n);const coarse=key(Math.floor(p[0]/searchCell),Math.floor(p[1]/searchCell));if(!endpointBins.has(coarse))endpointBins.set(coarse,[]);endpointBins.get(coarse).push(n);return n;
  }
  for(const f of data.features||[])for(const path of lines(f)){
    if(path.length<2||!path.every(xy))continue;
    const a=nodeAt(path[0],true),b=nodeAt(path.at(-1),true);
    parts.push({f,path,a,b});
  }
  function addEdge(f,path,a,b){
    const length=pathLength(path);if(!(length>0))return;
    const id=idOf(f),e={id:edges.length,reach:id,name:nameOf(f),order:Number(f.properties.order)||0,a:a.id,b:b.id,path,length,bounds:bounds(path)};
    edges.push(e);a.edges.push(e.id);if(a!==b)b.edges.push(e.id);
    if(!byReach.has(id))byReach.set(id,[]);byReach.get(id).push(e.id);
    const [w,s,east,n]=e.bounds.map(v=>Math.floor(v/searchCell));
    if((east-w+1)*(n-s+1)>100){longEdges.push(e.id);return;}
    for(let x=w;x<=east;x++)for(let y=s;y<=n;y++){const k=key(x,y);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(e.id);}
  }
  // An endpoint can touch an interior vertex OR the interior of a segment
  // without the main stem storing that exact vertex. Split only the routing
  // representation at the projection; the displayed source line is unchanged.
  function intermediate(a,b,exclude){
    const xscale=Math.cos((a[1]+b[1])*Math.PI/360)*deg,dx=(b[0]-a[0])*xscale,dy=(b[1]-a[1])*deg,len=dx*dx+dy*dy;
    if(len<4*tolerance*tolerance)return [];
    const pad=tolerance/(deg*Math.max(.2,Math.cos((a[1]+b[1])*Math.PI/360))),west=Math.min(a[0],b[0])-pad,east=Math.max(a[0],b[0])+pad,south=Math.min(a[1],b[1])-pad,north=Math.max(a[1],b[1])+pad;
    const result=[];
    for(let x=Math.floor(west/searchCell);x<=Math.floor(east/searchCell);x++)for(let y=Math.floor(south/searchCell);y<=Math.floor(north/searchCell);y++)for(const n of endpointBins.get(key(x,y))||[]){
      if(exclude.has(n.id)||n.point[0]<west||n.point[0]>east||n.point[1]<south||n.point[1]>north)continue;
      const px=(n.point[0]-a[0])*xscale,py=(n.point[1]-a[1])*deg,t=(px*dx+py*dy)/len;
      if(t<=0||t>=1||Math.min(t,1-t)*Math.sqrt(len)<=tolerance||Math.hypot(px-t*dx,py-t*dy)>tolerance)continue;
      result.push({n,t,point:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]});
    }
    return result.sort((a,b)=>a.t-b.t);
  }
  for(const {f,path,a,b} of parts){
    let previous=a,segment=[path[0]];const excluded=new Set([a.id,b.id]);
    for(let i=1;i<path.length;i++){
      const end=i===path.length-1?b:nodeAt(path[i]);
      if(end)excluded.add(end.id);
      for(const hit of intermediate(path[i-1],path[i],excluded)){
        segment.push(hit.point);addEdge(f,segment,previous,hit.n);previous=hit.n;segment=[hit.point];excluded.add(hit.n.id);
      }
      segment.push(path[i]);
      if(end&&end!==previous&&(end!==b||i===path.length-1)){
        addEdge(f,segment,previous,end);previous=end;segment=[path[i]];
      }
    }
    if(segment.length>1)addEdge(f,segment,previous,b);
  }
  const nearby=p=>{
    const ix=Math.floor(p[0]/searchCell),iy=Math.floor(p[1]/searchCell),ids=new Set(longEdges);
    for(let x=ix-1;x<=ix+1;x++)for(let y=iy-1;y<=iy+1;y++)for(const id of bins.get(key(x,y))||[])ids.add(id);
    return [...ids];
  };
  return {nodes,edges,byReach,nearby,tolerance};
}
// All edges physically meet, even across different IDs. At a fork we follow
// the unique same-named or same-order continuation; unresolved forks stay
// modeled/neutral rather than projecting one tributary's stage onto another.
function continuation(graph,node,edge){
  const choices=graph.nodes[node].edges.map(id=>graph.edges[id]).filter(e=>e.id!==edge.id);
  if(choices.length<=1)return choices[0];
  const sameReach=choices.filter(e=>e.reach===edge.reach);if(sameReach.length===1)return sameReach[0];
  const sameName=edge.name?choices.filter(e=>e.name===edge.name):[];
  if(sameName.length===1)return sameName[0];
  const pool=sameName.length?sameName:choices,sameOrder=pool.filter(e=>e.order===edge.order);
  return sameOrder.length===1?sameOrder[0]:undefined;
}
const other=(edge,node)=>edge.a===node?edge.b:edge.a;
function locate(graph,observation,maxDistance){
  const p=observation.coordinates;if(!xy(p))return null;
  const hint=String(observation.reach_id??''),ids=new Set([...graph.nearby(p),...(graph.byReach.get(hint)||[])]);
  let best=null;
  for(const id of ids){
    const edge=graph.edges[id],b=edge.bounds,pad=.004;if(p[0]<b[0]-pad||p[0]>b[2]+pad||p[1]<b[1]-pad||p[1]>b[3]+pad)continue;
    const hit=nearPath(p,edge.path);if(hit.distance>maxDistance)continue;
    if(!best||hit.distance<best.distance-2||(Math.abs(hit.distance-best.distance)<=2&&edge.reach===hint&&best.edge.reach!==hint))best={...hit,edge};
  }
  return best;
}
export function analyzeGaugePaths(graph,observations,now=Date.now(),maxAge=36,options={}){
  const maxSnap=options.maxSnap??180,maxDistance=options.maxDistance??500000,maxEdges=options.maxEdges??1500;
  const anchors=new Map(),onEdge=new Map(),paths=new Map();
  for(const [id,o] of Object.entries(observations||{})){
    const position=observedPosition(o,now,maxAge);if(position===null)continue;
    const hit=locate(graph,o,maxSnap);if(!hit)continue;
    const a={...hit,id,position,observation:o};anchors.set(id,a);
    if(!onEdge.has(hit.edge.id))onEdge.set(hit.edge.id,[]);onEdge.get(hit.edge.id).push(a);
  }
  for(const a of anchors.values()){
    for(const start of [a.edge.a,a.edge.b]){
      let edge=a.edge,node=start,length=a.edge.length,path=[],seen=new Set([edge.id]);
      // A gauge on this same mapped edge can bracket only this edge; no
      // whole-reach condition is inferred from two points on a partial edge.
      while(path.length<maxEdges&&length<=maxDistance){
        const next=continuation(graph,node,edge);if(!next||seen.has(next.id))break;
        seen.add(next.id);const candidates=(onEdge.get(next.id)||[]).filter(b=>b.id!==a.id);
        if(candidates.length){
          const b=candidates.sort((u,v)=>node===next.a?u.along-v.along:v.along-u.along)[0];
          // Route must be reproducible from both ends (do not reverse across an
          // unresolved fork). The second observation records the reverse walk.
          const key=[a.id,b.id].sort().join('|'),sequence=[a.edge.id,...path.map(e=>e.id),b.edge.id],canonical=a.id<b.id?sequence:[...sequence].reverse();
          const old=paths.get(key);
          if(old&&old.canonical.join(',')===canonical.join(','))old.confirmed=true;
          else if(!old)paths.set(key,{a,b,path:[...path],canonical,confirmed:false,firstDistance:start===a.edge.a?a.along:a.edge.length-a.along,lastDistance:node===next.a?b.along:b.edge.length-b.along});
          else old.conflict=true;
          break;
        }
        path.push(next);length+=next.length;node=other(next,node);edge=next;
      }
    }
  }
  // Existing NOAA gauge pairs may help choose a fork, but the entire hinted
  // path must be confirmed by actual touching line segments. IDs alone confer
  // no continuity and cannot create geometry.
  for(const hint of options.hints?.sections||[]){
    if(hint.confidence!=='confirmed'||!Array.isArray(hint.reach_ids))continue;
    const a=anchors.get(hint.upstream),b=anchors.get(hint.downstream);
    if(!a||!b||a.edge.reach!==String(hint.upstream_reach)||b.edge.reach!==String(hint.downstream_reach))continue;
    const key=[a.id,b.id].sort().join('|');if(paths.get(key)?.confirmed)continue;
    const ids=[...hint.reach_ids.map(String),b.edge.reach].filter((id,i,arr)=>id!==a.edge.reach&&(i===0||id!==arr[i-1]));
    for(const start of [a.edge.a,a.edge.b]){
      let node=start,edge=a.edge,path=[],length=a.edge.length,ok=true,lastDistance=0;
      for(const id of ids){
        const choices=graph.nodes[node].edges.map(i=>graph.edges[i]).filter(e=>e.id!==edge.id&&e.reach===id);
        if(choices.length!==1){ok=false;break;}
        const next=choices[0];if(graph.byReach.get(id)?.length!==1){ok=false;break;}
        if(next.id!==b.edge.id)path.push(next);else lastDistance=node===next.a?b.along:b.edge.length-b.along;
        length+=next.length;node=other(next,node);edge=next;
      }
      if(ok&&edge.id===b.edge.id&&path.length<=maxEdges&&length<=maxDistance){
        paths.set(key,{a,b,path,confirmed:true,hint:true,firstDistance:start===a.edge.a?a.along:a.edge.length-a.along,lastDistance});break;
      }
    }
  }
  const claims=new Map(),connected=new Map(),interiorPaths=[];
  const claim=(edge,position,route)=>{if(!claims.has(edge.reach))claims.set(edge.reach,[]);claims.get(edge.reach).push({edge:edge.id,position,route});};
  for(const route of paths.values()){
    if(!route.confirmed||route.conflict)continue;
    const {a,b,path}=route;
    const ids=[a.edge.reach,...path.map(e=>e.reach),b.edge.reach];
    const provenance={method:route.hint?'Touching NOAA linework; metadata resolves a physical fork':'Touching NOAA linework, unique continuation in both directions',gauge_a:a.observation,gauge_b:b.observation,
      position_a:a.position,position_b:b.position,reach_ids:[...new Set(ids)],snap_m:[Math.round(a.distance),Math.round(b.distance)]};
    const distanceTotal=path.reduce((sum,e)=>sum+e.length,0)+(route.firstDistance||0)+(route.lastDistance||0);
    let travelled=route.firstDistance||0;
    for(const e of path){const t=distanceTotal?(travelled+e.length/2)/distanceTotal:.5;claim(e,a.position+(b.position-a.position)*t,provenance);travelled+=e.length;}
    for(const g of [a,b]){
      const existing=connected.get(g.id)||{...g,links:new Set()};existing.links.add(g===a?b.id:a.id);connected.set(g.id,existing);
    }
    interiorPaths.push(provenance);
  }
  const estimates=new Map();
  for(const [reach,list] of claims){
    const routeKeys=new Set(list.map(x=>[x.route.gauge_a.id,x.route.gauge_b.id].sort().join('|')));
    // Multi-part features must all be on the same bracket, otherwise their
    // whole-feature color would imply a connection not present in geometry.
    if(routeKeys.size!==1||new Set(list.map(x=>x.edge)).size!==graph.byReach.get(reach)?.length)continue;
    estimates.set(reach,{position:list.reduce((s,v)=>s+v.position,0)/list.length,provenance:list[0].route});
  }
  const gauges=fc([...connected.values()].map(a=>({type:'Feature',geometry:{type:'Point',coordinates:[...a.observation.coordinates]},properties:{
    ...a.observation,id:a.id,position:a.position,color:color(a.position),connection_order:a.edge.order,
    sections:[...a.links],matched_reach:a.edge.reach,snap_m:Math.round(a.distance)
  }})));
  return {estimates,gauges,paths:interiorPaths,matched:anchors.size,maxAge};
}
export function applyGeometryFlow(data,analysis,enabled=true){
  return {...data,features:data.features.map(f=>{
    const base={...f,properties:{...f.properties,color_source:'Modeled NWM'}};
    const e=enabled&&analysis?.estimates.get(idOf(f));if(!e||observedPosition(e.provenance.gauge_a,Date.now(),analysis.maxAge??36)===null||observedPosition(e.provenance.gauge_b,Date.now(),analysis.maxAge??36)===null)return base;
    return {...base,properties:{...base.properties,color:color(e.position),color_source:'Gauge-bracketed geometric estimate',
      geometry_position:e.position,geometry_provenance:JSON.stringify(e.provenance)}};
  })};
}
// Color short unmeasured chains bounded by two modeled positions using the
// same physical graph. A missing record can never remove linework.
export function fillGeometryGaps(data,graph,maxGap=50){
  if(!graph)return data;
  const features=new Map(data.features.map(f=>[idOf(f),f])),claims=new Map(),conflicts=new Set();
  const value=id=>{
    const p=features.get(id)?.properties;
    return p?.color_source==='Modeled NWM'&&typeof p.scale_position==='number'&&Number.isFinite(p.scale_position)?p.scale_position:null;
  };
  for(const [reach,f] of features){
    const a=value(reach);if(a===null)continue;
    const edges=graph.byReach.get(reach);if(edges?.length!==1)continue;
    const first=graph.edges[edges[0]];
    for(const start of [first.a,first.b]){
      let edge=first,node=start;const gap=[],seen=new Set([reach]);
      while(gap.length<=maxGap){
        const next=continuation(graph,node,edge);if(!next||seen.has(next.reach)||!features.has(next.reach)||graph.byReach.get(next.reach)?.length!==1)break;
        seen.add(next.reach);const b=value(next.reach);
        if(b!==null){
          let length=gap.reduce((s,e)=>s+e.length,0),at=0;
          for(const e of gap){const p=a+(b-a)*(length?(at+e.length/2)/length:.5),old=claims.get(e.reach);
            const bracket=[reach,next.reach].sort().join('|');
            if(old&&old.bracket!==bracket)conflicts.add(e.reach);
            else claims.set(e.reach,{p,bracket,first:reach,last:next.reach});at+=e.length;}
          break;
        }
        const props=features.get(next.reach).properties;
        if(props.color_source!=='Modeled NWM'||gap.length===maxGap)break;
        gap.push(next);node=other(next,node);edge=next;
      }
    }
  }
  return {...data,features:data.features.map(f=>{
    const id=idOf(f),v=claims.get(id);if(!v||conflicts.has(id))return f;
    return {...f,properties:{...f.properties,color:color(v.p),color_source:'Inferred between touching reaches',inferred_position:v.p,gap_upstream:v.first,gap_downstream:v.last}};
  })};
}

// A short, physically connected dip in stream-order metadata must not punch a
// hole in a visible main channel. This changes presentation only: the original
// order, geometry, flow and identities remain intact.
export function geometricDisplayOrders(graph,maxEdges=12,maxDistance=30000){
  const byReach=new Map();
  for(const first of graph.edges){
    if(first.order<1||first.order>=10)continue;
    function higher(start){
      let node=start,edge=first,length=first.length;const seen=new Set([first.id]);
      for(let i=0;i<maxEdges&&length<=maxDistance;i++){
        const next=continuation(graph,node,edge);
        if(!next||seen.has(next.id)||first.name&&next.name&&first.name!==next.name)return first.order;
        if(next.order>first.order)return next.order;
        seen.add(next.id);length+=next.length;node=other(next,node);edge=next;
      }
      return first.order;
    }
    const display=Math.min(higher(first.a),higher(first.b));
    if(!byReach.has(first.reach))byReach.set(first.reach,[]);
    byReach.get(first.reach).push(display);
  }
  const result=new Map();
  for(const [id,values] of byReach){
    const edges=graph.byReach.get(id),order=graph.edges[edges[0]].order;
    if(values.length===edges.length&&Math.min(...values)>order)result.set(id,Math.min(...values));
  }
  return result;
}
