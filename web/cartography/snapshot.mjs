// Read-only cartographic study: existing repository snapshots, not new data retrieval.
import {rivers} from '../nwm/scale.mjs';
import {applyObserved, connectedGauges, eligibleSections} from '../nwm/gauges.mjs';

export const PRESETS = [
  {id:'national',label:'National',place:'Contiguous United States',bounds:[-125,24,-66,50],dataset:'national',order:6},
  {id:'regional',label:'Regional',place:'Chicago region',bounds:[-88.5,41.2,-87,42.5],dataset:'regional',order:3},
  {id:'local',label:'Local',place:'Des Plaines River · northern suburbs',bounds:[-88.04,41.91,-87.72,42.20],dataset:'regional',order:1}
];
const root = new URL('../../',import.meta.url);
const defaultRead = async path => {
  const r=await fetch(new URL(path,root)); if(!r.ok) throw new Error(path+' HTTP '+r.status); return r.json();
};
const lines = f => f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.coordinates;
export function compact(feature) {
  const p=feature.properties;
  return {id:String(p.feature_id),name:p.name||'Unnamed stream',order:Number(p.order),color:p.color,
    source:p.color_source,position:p.observed_position??p.scale_position??null,
    discharge:p.discharge??null,updated:p.noaa_updated_at??null,paths:lines(feature)};
}
export async function loadStudyData(read=defaultRead) {
  const readDataset=async (folder)=>{
    const base='web/nwm/'+folder+'/';
    const manifest=await read(base+'manifest.json');
    const [geometry,flow]=await Promise.all([read(base+manifest.geometry),read(base+manifest.flow)]);
    return {geometry,flow,manifest};
  };
  const [national,regional,assignments,observations,launches,verified]=await Promise.all([
    readDataset('overview'), readDataset('data'),read('web/nwm/gauges/assignments.json'),
    read('web/nwm/gauges/observations.json'),read('web/nwm/launches/canonical.geojson'),
    read('data/verified_launches.json')
  ]);
  // Freeze eligibility at the committed observation refresh, not the viewer's clock.
  // This is explicitly a historical comparison, not a live safety map.
  const asOf=Date.parse(observations.refreshed_at);
  if(!Number.isFinite(asOf)) throw new Error('Observation snapshot has no valid refresh time');
  const age=observations.max_age_hours;
  const ids=new Set(verified.verified_ids||[]);
  function prepare({geometry,flow,manifest}) {
    const modeled=rivers(geometry,flow.records);
    const available=new Map(geometry.features.map(f=>[String(f.properties.feature_id),f.properties.order]));
    // No extra reaches or straight-line connections: retain only sections whose complete
    // documented geometry is in this snapshot. Endpoints stay modeled.
    const sections=eligibleSections(assignments,observations.records,asOf,age)
      .filter(s=>[...s.reach_ids,s.upstream_reach,s.downstream_reach].every(id=>available.has(String(id))));
    const subset={...assignments,sections};
    const colored=applyObserved(modeled,subset,observations.records,true,asOf,age);
    const gauges=connectedGauges(subset,observations.records,asOf,age).features.map(f=>({
      id:f.properties.id,name:f.properties.name,coords:f.geometry.coordinates,
      order:available.get(String(f.properties.reach_id))||0,color:f.properties.color,
      stage:f.properties.stage,updated:f.properties.timestamp
    }));
    return {rivers:colored.features.map(compact),gauges,flowDate:flow.noaa_updated_at,
      bounds:manifest.bbox,geometryFile:manifest.geometry,flowFile:manifest.flow,eligibleSections:sections.length};
  }
  return {national:prepare(national),regional:prepare(regional),observationDate:observations.refreshed_at,
    launches:launches.features.map(f=>({id:String(f.properties.id),name:f.properties.name||'Launch',
       coords:f.geometry.coordinates,verified:ids.has(String(f.properties.id)),
       waterway:f.properties.waterway||null,launchType:f.properties.launch_type||null})),
    launchCoverageComplete:launches.metadata.complete===true};
}
