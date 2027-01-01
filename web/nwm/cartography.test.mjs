import test from 'node:test';
import assert from 'node:assert/strict';
import {quietBasemap,PAPER,WATER,NEUTRAL_RGBA} from './cartography.mjs';
import {addNationalGeometry,DOMAINS} from './national.mjs';
test('watershed context is quiet, keeps water polygons and local access roads, removes duplicate rivers',()=>{
 const l=(id,type,source)=>({id,type,'source-layer':source,paint:{}});
 const style={version:8,sources:{},layers:[l('paper','background'),l('river','line','waterway'),l('river-names','symbol','waterway'),l('lake','fill','water'),l('roads','line','transportation'),l('poi','symbol','poi'),l('city','symbol','place')]};
 const result=quietBasemap(style);
 assert.equal(result.layers[0].paint['background-color'],PAPER);
 assert.equal(result.layers.find(l=>l.id==='lake').paint['fill-color'],WATER);
 assert.ok(!result.layers.some(l=>['river','poi'].includes(l.id)));
 assert.equal(result.layers.find(l=>l.id==='river-names').minzoom,10);
 assert.equal(result.layers.find(l=>l.id==='roads').minzoom,10);
 assert.equal(result.layers.find(l=>l.id==='city').minzoom,8);
 assert.equal(style.layers.length,7);
});
test('major geometry never disappears at zoom boundaries, and detail never doubles major geometry',()=>{
 const sources=new Map(),layers=[];
 const map={addSource:(id,value)=>sources.set(id,value),addLayer:l=>layers.push(l)};
 addNationalGeometry(map);
 for(const domain of DOMAINS)for(const zoom of [3,5,6.99,7,9,11,13,17]){
   const visible=layers.filter(l=>l.id.startsWith('national-'+domain.id+'-')&&l.minzoom<=zoom&&zoom<l.maxzoom);
   assert.ok(visible.some(l=>l.id==='national-'+domain.id+'-6'));
   assert.ok(visible.length<=2);
   for(const l of visible){
     const [spec]=JSON.parse(new URL(sources.get(l.id).tiles[0]).searchParams.get('dynamicLayers'));
     assert.deepEqual(spec.drawingInfo.renderer.symbol.color,NEUTRAL_RGBA);
     if(!l.id.endsWith('-6'))assert.ok(spec.definitionExpression.endsWith('AND strm_order < 6'));
   }
 }
});
