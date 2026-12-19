import {countryIsoCode} from "../countryFlag.ts";
// Curated entry points to the existing basketball directory; not a live team
// count, GPS feature, location recommendation, or claim of exhaustive coverage.
export const worldRegions = [
  {name:"Europe",countries:["Austria","Belgium","France","Germany","Greece","Italy","Lithuania","Portugal","Serbia","Spain","Türkiye","United Kingdom"]},
  {name:"Asia & Middle East",countries:["Azerbaijan","China","Georgia","Japan","Kazakhstan","Lebanon","Philippines","Qatar","Saudi Arabia","South Korea","United Arab Emirates"]},
  {name:"Americas",countries:["Argentina","Brazil","Canada","Chile","Colombia","Mexico","Puerto Rico","United States","Uruguay"]},
  {name:"Africa",countries:["Angola","Egypt","Kenya","Morocco","Rwanda","Senegal","South Africa","Tunisia"]},
  {name:"Oceania",countries:["Australia","New Zealand"]},
] as const;
export function worldSearchCountry(region:string,country:string):string|null {
  const entry=worldRegions.find(item=>item.name===region);
  return entry && (entry.countries as readonly string[]).includes(country) ? country : null;
}

/** Bind a world-origin search only to an exact curated country and matching query. */
export function worldRouteCountry(query: unknown, country: unknown): string {
  return typeof country === "string" && query === country && worldRegions.some(region =>
    (region.countries as readonly string[]).includes(country)
  ) ? country : "";
}

// Only curated HoopWorld locations can prefill Travel Mode. This never writes
// a preference; the signed-in account still has to press Save.
export function worldTravelCountry(value:unknown): string|null {
  if(typeof value!=="string" || !worldRouteCountry(value,value))return null;
  return countryIsoCode(value);
}

// Approximate representative country centers for a schematic globe. These
// are not venue coordinates, borders, device positions or live data.
const countryPoints: Record<string,readonly [number,number]> = {
 Austria:[47,14],Belgium:[50.8,4.5],France:[46,2],Germany:[51,10],Greece:[39,22],Italy:[42.5,12.5],Lithuania:[55,24],Portugal:[39.5,-8],Serbia:[44,21],Spain:[40,-4],"Türkiye":[39,35],"United Kingdom":[54,-2],
 Azerbaijan:[40.5,47.5],China:[35,104],Georgia:[42,43.5],Japan:[36,138],Kazakhstan:[48,68],Lebanon:[33.9,35.8],Philippines:[12.5,122],Qatar:[25.3,51.2],"Saudi Arabia":[24,45],"South Korea":[36,128],"United Arab Emirates":[24,54],
 Argentina:[-34,-64],Brazil:[-10,-53],Canada:[56,-106],Chile:[-30,-71],Colombia:[4,-74],Mexico:[23,-102],"Puerto Rico":[18.2,-66.5],"United States":[39,-98],Uruguay:[-33,-56],
 Angola:[-12,18],Egypt:[27,30],Kenya:[0,38],Morocco:[31,-7],Rwanda:[-2,30],Senegal:[14.5,-14.5],"South Africa":[-29,25],Tunisia:[34,9],
 Australia:[-25,134],"New Zealand":[-41,174],
};
export const regionCenters:Record<string,readonly [number,number]> = {
 Europe:[46,15],"Asia & Middle East":[30,85],Americas:[15,-80],Africa:[8,20],Oceania:[-27,150],
};
export function wrapLongitude(value:number):number {
 return Number.isFinite(value)?((value+180)%360+360)%360-180:0;
}
const radians=(value:number)=>value*Math.PI/180;
export function projectWorldPoint(latitude:number,longitude:number,centerLat:number,centerLon:number):{x:number;y:number;front:boolean}|null {
 if (![latitude,longitude,centerLat,centerLon].every(Number.isFinite) || Math.abs(latitude)>90 || Math.abs(centerLat)>90) return null;
 const a=radians(latitude),b=radians(centerLat),d=radians(wrapLongitude(longitude-centerLon));
 const depth=Math.sin(b)*Math.sin(a)+Math.cos(b)*Math.cos(a)*Math.cos(d);
 return {x:Math.cos(a)*Math.sin(d),y:Math.sin(b)*Math.cos(a)*Math.cos(d)-Math.cos(b)*Math.sin(a),front:depth>1e-8};
}
export function worldPins(centerLat:number,centerLon:number) {
 return worldRegions.flatMap(region=>region.countries.flatMap(country=>{
  const coordinate=countryPoints[country];
  if(!coordinate)return [];
  const point=projectWorldPoint(coordinate[0],coordinate[1],centerLat,centerLon);
  return point?.front?[{country,region:region.name,x:point.x,y:point.y}]:[];
 }));
}
