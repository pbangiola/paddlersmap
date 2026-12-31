import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {loadStudyData,PRESETS} from './snapshot.mjs';
import {THEMES,lineStyle,project,projectedBounds,fitFrame,segmentDistance,intersects} from './styles.mjs';
import {COLORS} from '../nwm/scale.mjs';

test('all styles preserve available production condition hue and distinguish unavailable',()=>{
  for(const theme of THEMES)for(const [key,c] of Object.entries(COLORS)){
    assert.equal(lineStyle(theme,5,'regional','flow',c,3).color,key==='unavailable'?theme.missing:c);
    assert.ok(lineStyle(theme,6,'regional','geometry',c,3).width>lineStyle(theme,3,'regional','geometry',c,3).width);
  }
});
test('same projection, extent and screen coordinate at equal panel dimensions',()=>{
  const point=project([-87.9,42]),b=projectedBounds(PRESETS[2].bounds);
  const f=fitFrame(b,440,310),g=fitFrame(b,440,310);
  assert.deepEqual(f.screen(point),g.screen(point));
  const back=f.world(f.screen(point));assert.ok(Math.hypot(back[0]-point[0],back[1]-point[1])<1e-8);
  assert.ok(f.screen(point).every(Number.isFinite));
  assert.ok(intersects(b,[...point,...point]));
  assert.equal(segmentDistance(3,4,0,0,6,0),4);
});
test('real repository snapshots preserve every reach and every path without inferred geometry',async()=>{
  const root=new URL('../../',import.meta.url);
  const read=async p=>JSON.parse(await fs.readFile(new URL(p,root),'utf8'));
  const data=await loadStudyData(read);
  for(const [dataset,folder] of [['national','overview'],['regional','data']]){
    const manifest=await read('web/nwm/'+folder+'/manifest.json');
    const original=await read('web/nwm/'+folder+'/'+manifest.geometry);
    const result=data[dataset];
    assert.equal(result.rivers.length,original.features.length);
    assert.equal(result.rivers[0].id,String(original.features[0].properties.feature_id));
    for(let i=0;i<result.rivers.length;i++){
      const f=original.features[i],r=result.rivers[i];
      assert.equal(r.id,String(f.properties.feature_id));
      assert.equal(r.order,f.properties.order);
      assert.deepEqual(r.paths,f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.coordinates);
      assert.ok(/^#[0-9a-f]{6}$/i.test(r.color));
    }
  }
  const launch=await read('web/nwm/launches/canonical.geojson');
  assert.equal(data.launches.length,launch.features.length);
  assert.deepEqual(data.launches[0].coords,launch.features[0].geometry.coordinates);
  assert.ok(data.national.rivers.length>10000);
  assert.ok(data.regional.rivers.length>1000);
});
