import {NEUTRAL} from './cartography.mjs';
import {COLORS} from './scale.mjs';
// The same progressively revealed stream order bands govern the tile and
// vector network. Major rivers remain at every subsequent zoom.
export const NOAA_LINE_POINTS=1;
export const NOAA_EXPORT_DPI=96;
export const WIDTH=NOAA_LINE_POINTS*NOAA_EXPORT_DPI/72;
export const TIERS=[{min:0,max:5,order:6,width:WIDTH},{min:5,max:7,order:5,width:WIDTH},{min:7,max:9,order:4,width:WIDTH},{min:9,max:11,order:3,width:WIDTH},{min:11,max:13,order:2,width:WIDTH},{min:13,max:24,order:1,width:WIDTH}];
export function zoomPolicy(zoom){return TIERS.find(t=>zoom<t.max)||TIERS.at(-1);}
export const displayOrder=['to-number',['coalesce',['get','display_order'],['get','order']],0];
export const orderFilter=minimum=>['>=',displayOrder,minimum];
export const ORDER_FILTER=orderFilter(6);
const order=displayOrder;
export const lineWidth=['interpolate',['linear'],['zoom'],
  0,['interpolate',['linear'],order,1,.32,6,.43,10,1.24],
  5,['interpolate',['linear'],order,1,.40,5,.65,10,2.1],
  9,['interpolate',['linear'],order,1,.55,4,.90,10,2.65],
  14,['interpolate',['linear'],order,1,.75,3,1.2,10,3.5],
  19,['interpolate',['linear'],order,1,1.0,3,1.5,10,4.4]];
export const flowPaint=['case',['==',['coalesce',['get','color'],COLORS.unavailable],COLORS.unavailable],NEUTRAL,['coalesce',['get','color'],NEUTRAL]];
export function lineLayer(id,source,extra={}){return {id,type:'line',source,layout:{'line-cap':'round','line-join':'round'},filter:ORDER_FILTER,paint:{'line-color':flowPaint,'line-width':lineWidth,'line-opacity':.97},...extra};}
