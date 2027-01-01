// Living Watershed: the basemap is context, never a competing river network.
export const PAPER='#f3f6f0';
export const WATER='#dce9e4';
export const INK='#24443f';
export const NEUTRAL='#95a29b';
export const NEUTRAL_RGBA=[149,162,155,255];
export const LAUNCH_VERIFIED='#28654f';
export const LAUNCH_UNVERIFIED='#697e71';
export const FALLBACK_STYLE={version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':PAPER}}]};
const minimum=(layer,z)=>({...layer,minzoom:Math.max(layer.minzoom||0,z)});
export function quietBasemap(style){
  const layers=[];
  for(const original of style.layers){
    const l={...original,paint:{...original.paint},layout:{...original.layout}},source=l['source-layer']||'',id=l.id.toLowerCase();
    if(l.type==='background'){l.paint['background-color']=PAPER;layers.push(l);continue;}
    // NOAA linework is the sole river geometry. Preserve actual lake/coast
    // polygons, but not default waterway strokes or duplicate river labels.
    if(source==='waterway'&&l.type!=='symbol')continue;
    if(source==='water'&&l.type==='fill'){l.paint['fill-color']=WATER;l.paint['fill-opacity']=1;layers.push(l);continue;}
    if(l.type==='fill'&&['landcover','landuse','park'].includes(source)){
      l.paint['fill-color']=id.includes('park')||id.includes('wood')?'#e4ece0':'#e9eee5';
      l.paint['fill-opacity']=.45;layers.push(minimum(l,9));continue;
    }
    if(l.type==='line'&&source==='boundary'){
      l.paint['line-color']='#bac8bc';l.paint['line-opacity']=.52;l.paint['line-width']=.65;
      layers.push(minimum(l,4));continue;
    }
    if(l.type==='line'&&['transportation','transportation_name'].includes(source)){
      l.paint['line-color']=id.includes('casing')?'#c7d0c4':'#e1e5db';l.paint['line-opacity']=.85;
      layers.push(minimum(l,10));continue;
    }
    if(l.type==='fill'&&source==='building'){
      l.paint['fill-color']='#dfe6dc';l.paint['fill-opacity']=.45;layers.push(minimum(l,14));continue;
    }
    if(l.type==='symbol'&&['place','transportation_name','water_name','waterway'].includes(source)){
      l.paint['text-color']='#536b5f';l.paint['text-halo-color']=PAPER;l.paint['text-halo-width']=1.4;
      if(id.includes('country')||id.includes('state')||id.includes('continent'))continue;
      layers.push(minimum(l,source==='transportation_name'?12:source==='place'?8:source==='waterway'?10:9));continue;
    }
    // Keep land polygons where available to delineate coasts.
    if(l.type==='fill'&&['land','landmass'].includes(source)){l.paint['fill-color']=PAPER;layers.push(l);}
  }
  return {...style,layers};
}
export function riverBefore(map){
  return map.getStyle().layers?.find(l=>l.type==='symbol')?.id;
}
