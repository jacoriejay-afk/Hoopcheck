import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {careerSpotlightCopy,careerSpotlightCountry as chooseCareerSpotlightCountry} from '../../../lib/career/spotlight.ts';
import {countryFlag as webCountryFlag} from '../../../lib/countryFlag.ts';
import {countryFlag as nativeCountryFlag} from '../src/countryFlag.ts';
const careerSpotlightCountry=(rows)=>chooseCareerSpotlightCountry(rows,webCountryFlag);

test('suggests a listed public career country without falling back to private stops or unknown text',()=>{
 assert.equal(careerSpotlightCountry([
  {country:'Azerbaijan',is_public:false},{country:'Portugal',is_public:1},{country:'Not listed',is_public:true},
  {country:'France\u202E',is_public:true},{country:'  New Zealand ',is_public:true},{country:'Spain',is_public:true},
 ]),'New Zealand');
 assert.equal(careerSpotlightCountry([{country:'Austria',is_public:false},{country:'',is_public:true}]),null);
 assert.equal(careerSpotlightCountry([]),null);
 assert.equal(chooseCareerSpotlightCountry([{country:'Portugal',is_public:false},{country:'Austria',is_public:true}],nativeCountryFlag),'Austria');
 assert.equal(chooseCareerSpotlightCountry([{country:'Portugal',is_public:false}],nativeCountryFlag),null);
});
test('all 19 supported locales keep the recorded country separate from the sentence direction',()=>{
 const langs='en es fr de tr pt it el ar ru az pl zh ja sr fi he lt uk'.split(' ');
 assert.equal(new Set(langs.map(l=>careerSpotlightCopy(l,'Portugal').title)).size,19);
 for(const l of langs)assert.match(careerSpotlightCopy(l,'Portugal').prompt,/\u2068Portugal\u2069/u);
 assert.equal(careerSpotlightCopy('en-GB','Portugal').action,'Create a post');
});
test('only the exact, write-eligible owner sees a hint and the button opens a clean normal composer',()=>{
 const native=readFileSync(new URL('../components/PlayerCareer.tsx',import.meta.url),'utf8');
 const web=readFileSync(new URL('../../../components/PlayerJourney.tsx',import.meta.url),'utf8');
 assert.match(native,/playerId===uid&&role==="player"&&account\?\.features\.canWriteHoopFeed===true/);
 assert.match(web,/isOwnProfile&&canShareCareer&&shareOwner===playerId/);
 assert.match(web,/careerSpotlightCountry\(visibleStops\.filter\(stop=>stop\.player_id===playerId\),countryFlag\)/);
 assert.match(web,/href="\/feed#compose"/);
 assert.match(native,/pathname:"\/feed",params:\{compose:"1"\}/);
 assert.doesNotMatch(native+web,/publishSpotlight|uploadSpotlight|setDraft\(spotlight|composeCountry/);
});
