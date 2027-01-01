import {TIERS,NOAA_EXPORT_DPI} from './policy.mjs';
import {NEUTRAL_RGBA} from './cartography.mjs';
// NOAA renders its own geographic flowlines; no national GeoJSON download.
export const NATIONAL_BOUNDS=[[-125,24],[-66,50]];
export const DOMAINS=[
  {id:'conus',service:'static_nwm_flowlines',bounds:NATIONAL_BOUNDS},
  {id:'alaska',service:'static_nwm_flowlines_ak',bounds:[[-180,50],[-129,72]]},
  {id:'hawaii',service:'static_nwm_flowlines_hi',bounds:[[-160.5,18.8],[-154.5,22.5]]},
  {id:'prvi',service:'static_nwm_flowlines_prvi',bounds:[[-68.1,17.6],[-64.4,18.6]]}
];
export function geometryTileUrl(domain,order=6,upper=null){
  const expression='strm_order >= '+order+(upper===null?'':' AND strm_order < '+upper);
  const layer={id:0,source:{type:'mapLayer',mapLayerId:0},minScale:0,maxScale:0,
    definitionExpression:expression,
    drawingInfo:{renderer:{type:'simple',symbol:{type:'esriSLS',style:'esriSLSSolid',color:NEUTRAL_RGBA,width:order>=6?.75:order>=4?.58:.48}}}};
  return 'https://maps.water.noaa.gov/server/rest/services/reference/'+domain.service+'/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&dpi='+NOAA_EXPORT_DPI+'&format=png32&transparent=true&f=image&dynamicLayers='+encodeURIComponent(JSON.stringify([layer]));
}
export function addNationalGeometry(map,before){
  const ids=[];
  // The major-river band never disappears. One cumulative detail layer adds
  // smaller rivers at the current tier, avoiding six simultaneous NOAA tiles
  // per screen tile at local scales.
  for(const domain of DOMAINS)for(const [i,tier] of TIERS.entries()){
    const id='national-'+domain.id+'-'+tier.order;ids.push(id);
    map.addSource(id,{type:'raster',tileSize:256,bounds:domain.bounds.flat(),tiles:[geometryTileUrl(domain,tier.order,i?TIERS[0].order:null)]});
    map.addLayer({id,type:'raster',source:id,minzoom:tier.min,maxzoom:i?tier.max:24,paint:{'raster-fade-duration':180,'raster-opacity':.8}},before);
  }
  return ids;
}
