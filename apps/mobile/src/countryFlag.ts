// Mirrored verbatim from lib/countryFlag.ts for standalone Metro bundling.
const countryCodes: Record<string,string> = { "türkiye":"TR","turkiye":"TR","turkey":"TR","azerbaijan":"AZ","greece":"GR","portugal":"PT","austria":"AT","spain":"ES","italy":"IT","france":"FR","germany":"DE","serbia":"RS","croatia":"HR","slovenia":"SI","lithuania":"LT","latvia":"LV","estonia":"EE","poland":"PL","finland":"FI","sweden":"SE","norway":"NO","denmark":"DK","belgium":"BE","netherlands":"NL","switzerland":"CH","georgia":"GE","israel":"IL","cyprus":"CY","romania":"RO","bulgaria":"BG","hungary":"HU","slovakia":"SK","czechia":"CZ","czech republic":"CZ","ukraine":"UA","united kingdom":"GB","england":"GB","ireland":"IE","usa":"US","united states":"US","canada":"CA","australia":"AU","japan":"JP","china":"CN","south korea":"KR","philippines":"PH","brazil":"BR","argentina":"AR","mexico":"MX","turkmenistan":"TM","kazakhstan":"KZ" };
Object.assign(countryCodes, {
  "kenya":"KE","puerto rico":"PR",
  "albania": "AL",
  "andorra": "AD",
  "armenia": "AM",
  "belarus": "BY",
  "bosnia and herzegovina": "BA",
  "iceland": "IS",
  "kosovo": "XK",
  "luxembourg": "LU",
  "malta": "MT",
  "moldova": "MD",
  "montenegro": "ME",
  "north macedonia": "MK",
  "russia": "RU",
  "india": "IN",
  "indonesia": "ID",
  "lebanon": "LB",
  "jordan": "JO",
  "saudi arabia": "SA",
  "united arab emirates": "AE",
  "qatar": "QA",
  "bahrain": "BH",
  "iran": "IR",
  "iraq": "IQ",
  "uzbekistan": "UZ",
  "mongolia": "MN",
  "kyrgyzstan": "KG",
  "tajikistan": "TJ",
  "afghanistan": "AF",
  "bangladesh": "BD",
  "bhutan": "BT",
  "brunei": "BN",
  "cambodia": "KH",
  "laos": "LA",
  "malaysia": "MY",
  "maldives": "MV",
  "myanmar": "MM",
  "nepal": "NP",
  "north korea": "KP",
  "pakistan": "PK",
  "singapore": "SG",
  "sri lanka": "LK",
  "taiwan": "TW",
  "vietnam": "VN",
  "palestine": "PS",
  "egypt": "EG",
  "tunisia": "TN",
  "morocco": "MA",
  "algeria": "DZ",
  "nigeria": "NG",
  "senegal": "SN",
  "south africa": "ZA",
  "angola": "AO",
  "cameroon": "CM",
  "rwanda": "RW",
  "chile": "CL",
  "colombia": "CO",
  "uruguay": "UY",
  "venezuela": "VE",
  "peru": "PE",
  "new zealand": "NZ",
  "fiji": "FJ",
  "guam": "GU",
  "samoa": "WS",
  "american samoa": "AS",
  "new caledonia": "NC",
  "french polynesia": "PF",
  "papua new guinea": "PG",
});

export function countryIsoCode(country?: string|null): string|null {
  if(!country) return null;
  const value=country.trim();
  const code=/^[A-Za-z]{2}$/.test(value)?value.toUpperCase():countryCodes[value.toLocaleLowerCase()];
  return code && /^[A-Z]{2}$/.test(code) ? code : null;
}
export function countryFlag(country?: string|null): string|null {
  const code=countryIsoCode(country);
  return code ? [...code].map(c=>String.fromCodePoint(127397+c.charCodeAt(0))).join('') : null;
}

// Deduplicate aliases while retaining the directory's existing country codes.
export const countryChoices = Array.from(new Map(Object.entries(countryCodes).map(([name,code])=>[code,{code,name:name.replace(/(^|\s)\S/g,letter=>letter.toUpperCase())}])).values()).sort((a,b)=>a.name.localeCompare(b.name));
