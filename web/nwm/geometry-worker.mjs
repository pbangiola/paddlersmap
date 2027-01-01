import {buildGeometryGraph,combineGeometry,analyzeGaugePaths,fillGeometryGaps,geometricDisplayOrders} from './geometry-flow.mjs';
import {COLORS} from './scale.mjs';
let graph=null,geometry=null,overview=null,live=null,displayOrders=new Map();
self.onmessage=({data:message})=>{
  const {sequence,observations,maxAge,hints}=message;
  try{
    if(message.geometry!==undefined)geometry=message.geometry;
    if(message.live!==undefined)live=message.live;
    if(message.overview!==undefined)overview=new Map(message.overview);
    if(message.geometry!==undefined||message.live!==undefined||!graph){graph=buildGeometryGraph(combineGeometry(geometry,live));displayOrders=geometricDisplayOrders(graph);}
    const analysis=analyzeGaugePaths(graph,observations,Date.now(),maxAge,{hints});
    const actual=combineGeometry(geometry,live);
    const modeled={...actual,features:actual.features.map(f=>{
      const p=f.properties,ref=overview?.get(String(p.feature_id));const model=typeof p.scale_position==='number'?p:ref||p;
      return {...f,properties:{...p,scale_position:model.scale_position??null,color:model.color||COLORS.unavailable,color_source:'Modeled NWM'}};
    })};
    const gaps=new Map(fillGeometryGaps(modeled,graph).features.filter(f=>f.properties.inferred_position!==undefined).map(f=>[String(f.properties.feature_id),{
      color:f.properties.color,color_source:f.properties.color_source,inferred_position:f.properties.inferred_position,gap_upstream:f.properties.gap_upstream,gap_downstream:f.properties.gap_downstream
    }]));
    self.postMessage({sequence,analysis,gaps,displayOrders});
  }catch(error){self.postMessage({sequence,error:error.message});}
};
