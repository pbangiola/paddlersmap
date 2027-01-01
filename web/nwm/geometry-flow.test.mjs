import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGeometryGraph,analyzeGaugePaths,applyGeometryFlow,mergeActualGeometry,fillGeometryGaps,geometricDisplayOrders} from './geometry-flow.mjs';
import {COLORS,color} from './scale.mjs';
const f=(id,coords,order=5,name='River',position=null)=>({type:'Feature',geometry:{type:'LineString',coordinates:coords},properties:{feature_id:id,name,order,color:color(position),scale_position:position,color_source:'Modeled NWM'}});
const collection=(...features)=>({type:'FeatureCollection',features});
const now=Date.now(),g=(id,reach,coords,stage)=>({id,name:id,reach_id:reach,coordinates:coords,stage,low:0,flood:10,units:'ft',reference_source:'NOAA',timestamp:new Date(now-1000).toISOString()});
test('touching real lines establish a route even when reach IDs and gauge associations disagree',()=>{
  const a=f('x',[[0,0],[.01,0]]),b=f('middle',[[.01,0],[.02,0]]),c=f('y',[[.02,0],[.03,0]]);
  const data=collection(a,b,c),graph=buildGeometryGraph(data);
  const obs={A:g('A','wrong-id',[.005,0],2),B:g('B','another-wrong-id',[.025,0],8)};
  const analysis=analyzeGaugePaths(graph,obs,now);
  assert.equal(analysis.paths.length,1);assert.equal(analysis.gauges.features.length,2);
  assert.ok(Math.abs(analysis.estimates.get('middle').position-.5)<1e-7);
  const result=applyGeometryFlow(data,analysis,true);
  assert.equal(result.features[1].properties.color,color(.5));
  assert.equal(result.features[1].properties.color_source,'Gauge-bracketed geometric estimate');
  assert.equal(result.features[0].properties.color,COLORS.unavailable);
  assert.deepEqual(result.features.map(x=>x.geometry),data.features.map(x=>x.geometry));
});
test('metadata cannot connect separated real geometry; neutral lines remain intact',()=>{
  const data=collection(f('one',[[0,0],[.01,0]]),f('two',[[.015,0],[.02,0]]),f('three',[[.02,0],[.03,0]]));
  const gph=buildGeometryGraph(data),obs={A:g('A','one',[.005,0],2),B:g('B','three',[.025,0],8)};
  const hints={sections:[{confidence:'confirmed',upstream:'A',downstream:'B',upstream_reach:'one',downstream_reach:'three',reach_ids:['two']}]};
  const result=analyzeGaugePaths(gph,obs,now,36,{hints});
  assert.equal(result.estimates.size,0);
  assert.deepEqual(applyGeometryFlow(data,result).features.map(x=>x.geometry),data.features.map(x=>x.geometry));
  assert.equal(mergeActualGeometry(collection(),data).features.length,3);
});
test('ambiguous equal-order fork does not invent a path or erase a branch',()=>{
  const data=collection(f('a',[[0,0],[.01,0]],5,''),f('b',[[.01,0],[.02,0]],5,''),f('c',[[.01,0],[.01,.01]],5,''),f('d',[[.02,0],[.03,0]],5,''));
  const graph=buildGeometryGraph(data);
  const obs={A:g('A','a',[.005,0],2),B:g('B','d',[.025,0],8)};
  assert.equal(analyzeGaugePaths(graph,obs,now).paths.length,0);
  assert.equal(mergeActualGeometry(collection(),data).features.length,4);
});
test('geometry gap interpolation requires physical brackets and preserves original numeric fields',()=>{
  const data=collection(f('a',[[0,0],[.01,0]],5,'River',0),f('b',[[.01,0],[.02,0]]),f('c',[[.02,0],[.03,0]],5,'River',1));
  const result=fillGeometryGaps(data,buildGeometryGraph(data));
  assert.equal(result.features[1].properties.inferred_position,.5);
  assert.equal(result.features[1].properties.scale_position,null);
  assert.equal(result.features[1].properties.discharge,undefined);
  const separate=collection(data.features[0],f('b',[[.015,0],[.02,0]]),data.features[2]);
  assert.equal(fillGeometryGaps(separate,buildGeometryGraph(separate)).features[1].properties.inferred_position,undefined);
});
test('stale observations do not produce a bracket',()=>{
  const graph=buildGeometryGraph(collection(f('a',[[0,0],[.01,0]]),f('b',[[.01,0],[.02,0]]),f('c',[[.02,0],[.03,0]])));
  const obs={A:g('A','a',[.005,0],2),B:{...g('B','c',[.025,0],8),timestamp:new Date(now-48*3600000).toISOString()}};
  assert.equal(analyzeGaugePaths(graph,obs,now).paths.length,0);
});

test('an endpoint touching the interior of a straight source segment is connected without modifying coordinates',()=>{
 const main=f('main',[[0,0],[.02,0]],5,'River'),trib=f('tributary',[[.01,-.01],[.01,0]],3,'Brook');
 const data=collection(main,trib),original=JSON.stringify(data),graph=buildGeometryGraph(data);
 assert.ok(graph.nodes.some(n=>n.edges.length===3));
 assert.equal(graph.byReach.get('main').length,2);
 assert.equal(JSON.stringify(data),original);
});

test('a short physical bridge of lower stream order stays visible without changing original metadata',()=>{
 const a=f('a',[[0,0],[.01,0]],6),b=f('bridge',[[.01,0],[.02,0]],4),c=f('c',[[.02,0],[.03,0]],6);
 const data=collection(a,b,c),before=JSON.stringify(data);
 assert.equal(geometricDisplayOrders(buildGeometryGraph(data)).get('bridge'),6);
 assert.equal(JSON.stringify(data),before);
 const disconnected=collection(a,f('bridge',[[.012,0],[.02,0]],4),c);
 assert.equal(geometricDisplayOrders(buildGeometryGraph(disconnected)).get('bridge'),undefined);
});
