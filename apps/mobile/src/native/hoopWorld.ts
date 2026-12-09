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
