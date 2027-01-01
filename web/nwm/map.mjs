import {attachNationalReservoirs,combineReservoirData} from './national-reservoirs.mjs';
import {mergeReservoirContext,interpolateReservoirs,applyReservoirColors} from './reservoirs.mjs';
import {mergeActualGeometry,applyGeometryFlow} from './geometry-flow.mjs';
import {quietBasemap,FALLBACK_STYLE,riverBefore,PAPER,INK,LAUNCH_VERIFIED,LAUNCH_UNVERIFIED} from './cartography.mjs';
import {attachLiveColors} from './live.mjs';
import {lineLayer,zoomPolicy,WIDTH,NOAA_EXPORT_DPI,orderFilter} from './policy.mjs';
import {observedPosition} from './gauges.mjs';
import {rivers} from './scale.mjs';
import {addNationalGeometry,DOMAINS,NATIONAL_BOUNDS} from './national.mjs';
const bounds=[[-88.5,41.2],[-87.0,42.5]];
let basemapAvailable=true;
const basemap=await fetch('https://tiles.openfreemap.org/styles/liberty',{signal:AbortSignal.timeout(15000)}).then(response=>{
  if(!response.ok)throw new Error('Basemap unavailable');return response.json();
}).catch(()=>{basemapAvailable=false;return FALLBACK_STYLE;});
// Context is deliberately quiet; NOAA linework and relative conditions lead.
export const map=new maplibregl.Map({container:'map',style:quietBasemap(basemap),bounds:NATIONAL_BOUNDS,fitBoundsOptions:{padding:24},maxZoom:19});
if(!basemapAvailable)document.getElementById('basemap-note').hidden=false;
map.addControl(new maplibregl.NavigationControl());
map.addControl(new maplibregl.ScaleControl({maxWidth:90,unit:'imperial'}),'bottom-left');
map.on('moveend',()=>{for(const menu of document.querySelectorAll('.region-menu[open]'))menu.open=false;});
map.on('error',event=>{if(event.sourceId?.startsWith('national-'))document.getElementById('national-error').hidden=false;});
document.getElementById('pepin').onclick=()=>map.fitBounds([[-92.66,44.35],[-92.0,44.68]],{padding:45});
document.getElementById('chicago').onclick=()=>map.fitBounds(bounds,{padding:25});
for(const domain of DOMAINS)document.getElementById(domain.id).onclick=()=>map.fitBounds(domain.bounds,{padding:25});
const status=document.getElementById('status');
async function get(path){const r=await fetch(path);if(!r.ok)throw new Error(path+' HTTP '+r.status);return r.json();}
function popup(lines,xy){const node=document.createElement('div'),title=document.createElement('strong'),details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');title.textContent=lines[0];const primary=document.createElement('p');primary.textContent=lines[1]||'';primary.className='popup-primary';summary.textContent='Technical details';body.textContent=lines.slice(2).join('\n');details.append(summary,body);node.append(title,primary,details);const instance=new maplibregl.Popup().setLngLat(xy).setDOMContent(node).addTo(map);details.addEventListener('toggle',()=>instance.setLngLat(xy));}
map.once('style.load',async()=>{
  const before=riverBefore(map);
  const nationalIds=addNationalGeometry(map,before);
  let overview=null,live=null,assignments={sections:[]},observations={},freshnessHours=36,connectedGeometry=null,reservoirGeometry=null,reservoirBodies=null,reservoirTopology=null,reservoirFlow=[],seedReservoirs=null,nationalReservoirs=null;
  const modeled=new Map(),empty={type:'FeatureCollection',features:[]};
  let analysis=null,gapEstimates=new Map(),displayOrders=new Map(),worker=null,workerBusy=false,workerDirty=false,workerTimer=null,workerSequence=0,workerSent={},analysisFailure='';
  // Geometry routing is CPU work; do it off the map's UI thread. The newest
  // viewport is queued once, rather than rebuilding for each network response.
  function requestGeometryAnalysis(){
    if(!connectedGeometry&&!modeled.get('nwm-live')?.features.length)return;
    workerDirty=true;clearTimeout(workerTimer);workerTimer=setTimeout(runGeometryAnalysis,300);
  }
  function runGeometryAnalysis(){
    if(workerBusy||!workerDirty)return;
    workerDirty=false;
    try{
      if(!worker){
        worker=new Worker(new URL('./geometry-worker.mjs',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>{
          if(data.sequence!==workerSequence)return;
          workerBusy=false;
          if(data.error){analysisFailure=data.error;analysis=null;gapEstimates=new Map();displayOrders=new Map();console.warn('Geometry analysis unavailable',data.error);}
          else{analysisFailure='';analysis=data.analysis;gapEstimates=data.gaps;displayOrders=data.displayOrders||new Map();}
          sync();if(workerDirty)requestGeometryAnalysis();
        };
        worker.onerror=error=>{workerBusy=false;analysisFailure='Geometry worker unavailable';analysis=null;gapEstimates=new Map();displayOrders=new Map();console.warn(error);sync();worker.terminate();worker=null;workerSent={};};
      }
      const liveData=modeled.get('nwm-live')||empty,overviewData=modeled.get('nwm-national-colors');
      const message={sequence:++workerSequence,observations,maxAge:freshnessHours,hints:assignments};
      if(workerSent.connected!==connectedGeometry){message.geometry=connectedGeometry;workerSent.connected=connectedGeometry;}
      if(workerSent.live!==liveData){message.live=liveData;workerSent.live=liveData;}
      if(workerSent.overview!==overviewData&&overviewData){
        message.overview=overviewData.features.map(f=>[String(f.properties.feature_id),{scale_position:f.properties.scale_position,color:f.properties.color}]);workerSent.overview=overviewData;
      }
      workerBusy=true;worker.postMessage(message);
    }catch(error){workerBusy=false;analysisFailure=error.message;console.warn(error);}
  }
  function withGeometricConditions(data,enabled){
    const actual=mergeActualGeometry(data,connectedGeometry);
    const colored=applyGeometryFlow(actual,analysis,enabled);
    // Only missing modeled positions may receive a bracketed visual estimate.
    return {...colored,features:colored.features.map(f=>{
      const p=f.properties,id=String(p.feature_id),gap=gapEstimates.get(id),display=displayOrders.get(id);
      const changed=gap&&p.color_source==='Modeled NWM'&&p.scale_position==null?{...p,...gap}:p;
      return display||changed!==p?{...f,properties:{...changed,...(display?{display_order:display}:{})}}:f;
    })};
  }
  map.addSource('reservoirs',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  map.addLayer({id:'reservoir-fills',type:'fill',source:'reservoirs',paint:{'fill-color':['get','color'],'fill-opacity':['case',['get','available'],.35,.10]}},before);
  map.addLayer({id:'reservoir-outlines',type:'line',source:'reservoirs',paint:{'line-color':['get','color'],'line-width':WIDTH,'line-dasharray':[3,2]}},before);
  map.addSource('connected-gauges',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  map.addLayer({id:'connected-gauges',type:'circle',source:'connected-gauges',minzoom:8,paint:{'circle-color':['get','color'],'circle-radius':['interpolate',['linear'],['zoom'],8,3.3,13,4.8],'circle-stroke-color':INK,'circle-stroke-width':1.1}});
  map.on('click','connected-gauges',e=>{if(map.getLayer('launches')&&map.queryRenderedFeatures(e.point,{layers:['launches']}).length)return;const p=e.features[0].properties;popup([p.name+' ('+p.id+')','Stage: '+p.stage+' ft','Low: '+p.low+' ft · flood: '+p.flood+' ft','Scale position: '+p.position,'Observation: '+p.timestamp,'Geometry-connected gauge neighbors: '+p.sections,'Matched NWM reach: '+p.matched_reach,'Distance from gauge to mapped river: '+p.snap_m+' m','Reference: '+p.reference_source],e.features[0].geometry.coordinates);});
  function sync(){
    const comparing=document.getElementById('noaa-comparison').checked;
    const order=zoomPolicy(map.getZoom()).order;
    document.getElementById('gauge-status').textContent=analysisFailure?'Geometry routing unavailable; modeled colors and continuous linework retained. '+analysisFailure:analysis?(analysis.paths.length+' geometry-connected gauge brackets · '+analysis.estimates.size+' estimated reaches · '+analysis.matched+' eligible gauges matched to linework. Inferred colors are not measured discharge.'): 'Matching eligible gauges to touching NOAA linework…';
    for(const id of nationalIds)map.setLayoutProperty(id,'visibility',!comparing&&document.getElementById('national-geometry').checked?'visible':'none');
    const reservoirEnabled=document.getElementById('reservoirs').checked;
    const prepared=new Map();
    for(const [id,data] of modeled){
      if(!map.getLayer(id))continue;
      map.setFilter(id,orderFilter(order));
      map.setLayoutProperty(id,'visibility',comparing?'none':'visible');
      const context=reservoirEnabled?mergeReservoirContext(data,reservoirGeometry,reservoirFlow):data;
      prepared.set(id,withGeometricConditions(context,!comparing&&document.getElementById('gauge-colors').checked));
    }
    // The overview provides offscreen anchors; live exact-ID values override it when present.
    const all=new Map();for(const id of ['nwm-national-colors','nwm-live'])for(const f of prepared.get(id)?.features||[])all.set(String(f.properties.feature_id),f);
    const estimated=interpolateReservoirs({features:[...all.values()]},reservoirEnabled?reservoirBodies:null,reservoirTopology);
    map.getSource('reservoirs').setData(estimated.waterbodies);
    for(const id of ['reservoir-fills','reservoir-outlines']){map.setLayoutProperty(id,'visibility',reservoirEnabled&&!comparing?'visible':'none');map.setFilter(id,['>=',['get','order'],order]);}
    for(const [id,data] of prepared)map.getSource(id).setData(applyReservoirColors(data,estimated.estimates));
    const colored=estimated.waterbodies.features.filter(f=>f.properties.available).length;
    if(reservoirBodies)document.getElementById('reservoir-status').textContent=colored+' / '+reservoirBodies.features.length+' loaded waterbodies have bracketed color estimates. Natural-lake/reservoir classification is unavailable. Unsupported boundaries remain gray.';
    if(map.getLayer('noaa-comparison'))map.setLayoutProperty('noaa-comparison','visibility',comparing?'visible':'none');
    const gauges={...empty,features:(analysis?.gauges.features||[]).filter(f=>observedPosition(observations[f.properties.id],Date.now(),freshnessHours)!==null)};
    map.getSource('connected-gauges').setData(gauges);
    map.setFilter('connected-gauges',['>=',['get','connection_order'],order]);
    map.setLayoutProperty('connected-gauges','visibility',!comparing&&document.getElementById('show-gauges').checked?'visible':'none');
    map.moveLayer('connected-gauges');
    if(map.getLayer('launches'))map.moveLayer('launches');
    if(map.getLayer('launches'))map.setLayoutProperty('launches','visibility',document.getElementById('launches').checked?'visible':'none');
    document.getElementById('legend').style.display=comparing?'none':'flex';
    document.getElementById('comparison-note').hidden=!comparing;
    document.getElementById('anomaly-legend').hidden=!comparing;
  }
  for(const id of ['reservoirs','national-geometry','gauge-colors','noaa-comparison','launches','show-gauges'])document.getElementById(id).addEventListener('change',sync);
  map.on('zoom',()=>{for(const id of ['reservoir-fills','reservoir-outlines'])map.setFilter(id,['>=',['get','order'],zoomPolicy(map.getZoom()).order]);for(const id of modeled.keys())if(map.getLayer(id))map.setFilter(id,orderFilter(zoomPolicy(map.getZoom()).order));map.setFilter('connected-gauges',['>=',['get','connection_order'],zoomPolicy(map.getZoom()).order]);});
  // Stage observations refresh without reconstructing topology. Recheck freshness each minute.
  get('web/nwm/gauges/assignments.json').then(a=>{assignments=a;requestGeometryAnalysis();}).catch(()=>{});
  get('web/nwm/gauges/observations.json').then(o=>{
    observations=o.records||{};freshnessHours=Number.isFinite(o.max_age_hours)&&o.max_age_hours>0?o.max_age_hours:36;requestGeometryAnalysis();sync();
  }).catch(()=>{document.getElementById('gauge-status').textContent='Gauge observations unavailable; modeled colors retained.';});
  function updateReservoirData(){const data=combineReservoirData([seedReservoirs,nationalReservoirs]);reservoirBodies=data.waterbodies;reservoirGeometry=data.geometry;reservoirTopology=data.topology;reservoirFlow=data.flow.records;sync();}
  attachNationalReservoirs(map,data=>{nationalReservoirs=data;updateReservoirData();},text=>document.getElementById('national-reservoir-status').textContent=text);
  Promise.all(['waterbodies.geojson','context.geojson','topology.json','flow.json'].map(name=>get('web/nwm/reservoirs/'+name).catch(()=>null))).then(([b,g,t,f])=>{if(!b)throw Error('Waterbody geometry unavailable');seedReservoirs={waterbodies:b,geometry:g,topology:t,flow:f};updateReservoirData();}).catch(()=>{document.getElementById('reservoir-status').textContent='Reservoir data unavailable; river colors remain available.';});
  setInterval(()=>get('web/nwm/reservoirs/flow.json?time='+Date.now()).then(f=>{if(seedReservoirs){seedReservoirs.flow=f;updateReservoirData();}}).catch(()=>{}),15*60000);
  get('web/nwm/gauges/geometry.geojson').then(g=>{connectedGeometry=g;requestGeometryAnalysis();sync();}).catch(()=>{});
  setInterval(()=>{sync();requestGeometryAnalysis();},60000);
  setInterval(()=>get('web/nwm/gauges/observations.json?time='+Date.now()).then(o=>{observations=o.records||{};freshnessHours=Number.isFinite(o.max_age_hours)&&o.max_age_hours>0?o.max_age_hours:36;requestGeometryAnalysis();sync();}).catch(()=>{}),15*60000);
  map.on('click',event=>{
    if(map.queryRenderedFeatures(event.point,{layers:['connected-gauges']}).length)return;
    if(map.getLayer('launches')&&map.queryRenderedFeatures(event.point,{layers:['launches']}).length)return;
    for(const id of ['nwm-live','nwm-national-colors']){
      if(!map.getLayer(id))continue;
      const feature=map.queryRenderedFeatures([[event.point.x-5,event.point.y-5],[event.point.x+5,event.point.y+5]],{layers:[id]})[0];if(!feature)continue;
      const p=feature.properties,lines=[(p.name||'River')+' · '+p.color_source,p.geometry_position!==undefined?'Gauge-bracketed relative conditions · estimate':p.discharge!=null?'Modeled discharge: '+Number(p.discharge).toLocaleString()+' ft³/s':'Flow reference unavailable or inferred','NWM feature ID: '+p.feature_id];
      if(p.geometry_provenance){const g=JSON.parse(p.geometry_provenance);lines.push('Estimated normalized flow color: '+p.geometry_position,'Path: '+g.method,'Gauge brackets: '+g.gauge_a.name+' / '+g.gauge_b.name,'Gauge readings: '+g.gauge_a.stage+' ft ('+g.gauge_a.timestamp+') / '+g.gauge_b.stage+' ft ('+g.gauge_b.timestamp+')','Gauge anchors: '+g.position_a+' / '+g.position_b,'Gauge-to-river distances: '+g.snap_m.join(' / ')+' m','Visual interpolation only; no discharge or stage is synthesized.');}
      if(p.inferred_position!==undefined)lines.push('Estimated color position: '+p.inferred_position,'Bracketing reach IDs: '+p.gap_upstream+' → '+p.gap_downstream,'Visual estimate only; no numerical flow values inferred.');
      if(p.gauge_provenance){const g=JSON.parse(p.gauge_provenance);lines.push('Observed section position: '+p.observed_position,'Path confidence: '+g.confidence,'Method: '+g.method,'Covered reach IDs: '+g.reach_ids.join(', '));
        for(const key of ['upstream_observation','downstream_observation']){const o=g[key];lines.push(o.name+' ('+o.id+'): '+o.stage+' ft · low '+o.low+' ft · flood '+o.flood+' ft · position '+o.position+' · '+o.timestamp+' · '+o.reference_source);}}
      lines.push(...[['Modeled discharge','discharge'],['Low anchor','low'],['Central anchor','average'],['Upper anchor','flood']].map(([label,key])=>label+': '+(p[key]??'unavailable')+(p[key]==null?'':' ft³/s')),'Modeled scale position: '+(p.scale_position??'unavailable'),'NOAA update: '+(p.noaa_updated_at??'unavailable'));
      if(p.reservoir_id)lines.push('Waterbody: '+p.reservoir_name+' ('+p.reservoir_id+')','Method: '+p.inference_method);
      popup(lines,event.lngLat);return;
    }
    const body=map.queryRenderedFeatures(event.point,{layers:['reservoir-fills']})[0];
    if(body){const p=body.properties;popup([p.name+' · '+(p.available?'Estimated reservoir color':'Reservoir estimate unavailable'),'NOAA waterbody ID: '+p.waterbody_id,'Classification: '+p.classification,'Color is a visual estimate, not a reservoir discharge, depth or operating condition.','Estimated scale position: '+(p.inferred_position??'unavailable'),'Anchor scale: '+(p.anchor_mode??'unavailable'),'Upstream reach IDs: '+(p.upstream_anchor_ids??'unavailable'),'Downstream reach IDs: '+(p.downstream_anchor_ids??'unavailable'),'Upstream position: '+(p.upstream_position??'unavailable'),'Downstream position: '+(p.downstream_position??'unavailable'),'Method: '+(p.method??p.unavailable_reason),'Geometry: '+p.geometry_source,'Anchor values and timestamps (modeled discharge/references in ft³/s; observed stages in gauge provenance in ft): '+(p.anchor_provenance??'unavailable')],event.lngLat);}
  });
  get('web/nwm/anomaly-legend.json').then(data=>{const node=document.getElementById('anomaly-legend'),heading=document.createElement('strong');heading.textContent=data.layer.layerName;node.append(heading,document.createElement('br'));for(const item of data.layer.legend){const row=document.createElement('span'),img=document.createElement('img');img.alt='';img.src='data:image/png;base64,'+item.imageData;row.append(img,document.createTextNode(item.label));node.append(row);}}).catch(()=>{document.getElementById('anomaly-legend').textContent='NOAA legend unavailable';});
  const anomaly='https://maps.water.noaa.gov/server/rest/services/nwm/ana_anomaly/MapServer';
  map.addSource('noaa-comparison',{type:'raster',tileSize:256,tiles:[anomaly+'/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&dpi='+NOAA_EXPORT_DPI+'&layers=show:0&format=png32&transparent=true&f=image']});
  map.addLayer({id:'noaa-comparison',type:'raster',source:'noaa-comparison',layout:{visibility:'none'}});
  // Each resource can fail without blocking any of the others.
  const launchesReady=(async()=>{
    try{
      const data=await get('web/nwm/launches/canonical.geojson');
      const registry=await get('data/verified_launches.json').catch(()=>({verified_ids:[]}));
      const verified=new Set(registry.verified_ids||[]);
      for(const f of data.features)f.properties={...f.properties,atlas_verified:verified.has(String(f.properties.id))};
      map.addSource('launches',{type:'geojson',data});
      map.addLayer({id:'launches',type:'circle',source:'launches',minzoom:10,paint:{'circle-radius':['interpolate',['linear'],['zoom'],10,3.6,14,5.5],'circle-color':['case',['get','atlas_verified'],LAUNCH_VERIFIED,PAPER],'circle-stroke-color':['case',['get','atlas_verified'],PAPER,LAUNCH_UNVERIFIED],'circle-stroke-width':1.4}});
      map.on('click','launches',e=>{const f=e.features[0];popup([f.properties.name||'Launch',...Object.entries(f.properties).map(([k,v])=>k+': '+(v&&typeof v==='object'?JSON.stringify(v,null,2):v))],f.geometry.coordinates);});
      status.textContent=data.features.length+' canonical launch records · '+(data.metadata.complete?'Complete source retrieval':'Incomplete national OSM coverage — curated locations retained');sync();
    }catch(error){status.textContent='Launch inventory unavailable: '+error.message;}
  })();
  // Attach live requests before (and independently of) loading the overview.
  modeled.set('nwm-national-colors',empty);
  map.addSource('nwm-national-colors',{type:'geojson',data:empty});
  map.addLayer(lineLayer('nwm-national-colors','nwm-national-colors',{maxzoom:5}),before);
  modeled.set('nwm-live',empty);
  live=attachLiveColors(map,text=>{document.getElementById('live-status').textContent=text;document.getElementById('map-status').textContent=text;},data=>{modeled.set('nwm-live',data);requestGeometryAnalysis();sync();});
  sync();
  try{
    const manifest=await get('web/nwm/overview/manifest.json');
    const [geometry,flow]=await Promise.all([get('web/nwm/overview/'+manifest.geometry),get('web/nwm/overview/'+manifest.flow)]);
    overview=rivers(geometry,flow.records);modeled.set('nwm-national-colors',overview);
    requestGeometryAnalysis();
    document.getElementById('national-overview').textContent=overview.features.length+' national major-river reaches';
    document.getElementById('updated').textContent='NOAA overview: '+(flow.noaa_updated_at??'unavailable');sync();
  }catch(error){document.getElementById('national-overview').textContent='National snapshot unavailable; independent live colors and geometry remain available.';}
});
