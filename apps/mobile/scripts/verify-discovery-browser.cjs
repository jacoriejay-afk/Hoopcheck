/* eslint-disable @typescript-eslint/no-require-imports -- Isolated local browser regression harness. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const baseUrl = process.env.NATIVE_TEST_URL || 'http://127.0.0.1:8090';
if (!['127.0.0.1', 'localhost'].includes(new URL(baseUrl).hostname)) throw new Error('This fixture harness only runs against localhost');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const uid = '11111111-1111-4111-8111-111111111111';
const teamId = '22222222-2222-4222-8222-222222222222';
const leagueId = '33333333-3333-4333-8333-333333333333';
const user = { id: uid, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test', user_metadata: { account_type: 'player' } };
const token = Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url')+'.fixture';
const rows = {
  profiles: [{ id: uid, display_name: 'Olympia Player', username: 'olympia', country: 'France' }],
  teams: [{ id: '44444444-4444-4444-8444-444444444444', name: 'Olympia Men', country: 'France', city: 'Paris', league_name: 'Fixture League' }],
  womens_teams: [{ id: teamId, name: 'Olympia Women', country: 'France', city: 'Paris', league_id: leagueId, league_name: 'Olympia Women League' }],
  leagues: [{ id: '55555555-5555-4555-8555-555555555555', name: 'Olympia Men League', country: 'France', level: 'Professional' }],
  womens_leagues: [{ id: leagueId, name: 'Olympia Women League', country: 'France', level: 'Professional' }],
  coaches: [{ id: '66666666-6666-4666-8666-666666666666', name: 'Olympia Coach', country: 'France' }],
};
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  fs.mkdirSync('/tmp/hoopcheck-native-ui', { recursive: true });
  try {
    for (const theme of ['light','dark']) {
      const context = await browser.newContext({ viewport: require("./compact-layout.cjs").viewport, colorScheme: theme });
      const requests = [];
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === new URL(baseUrl).origin) return route.continue();
        requests.push(url.hostname+url.pathname);
        const json = body => route.fulfill({ status: 200, contentType: 'application/json', headers: {'access-control-allow-origin':'*'}, body: JSON.stringify(body) });
        if (url.hostname === 'fixture.supabase.co') {
          if (url.pathname === '/auth/v1/user') return json(user);
          if (url.pathname === '/rest/v1/rpc/get_own_profile') { const request=route.request();if(request.method()==='OPTIONS')return json({});assert.equal(request.method(),'POST');assert.equal(request.headers().authorization,'Bearer '+token);assert.deepEqual(request.postDataJSON()||{},{});return json({...rows.profiles[0],account_type:'player',preferred_language:'en'}); }
          if (['/rest/v1/rpc/search_public_players_by_username','/rest/v1/rpc/search_public_players_page'].includes(url.pathname)) return json(rows.profiles);
          if (url.pathname.startsWith('/rest/v1/')) return json(rows[url.pathname.split('/').pop()] || []);
        }
        if (url.hostname === 'api.test' && url.pathname === '/api/mobile/bootstrap') return json({user:{id:uid,displayName:'Fixture Member',accountType:'player'},entitlements:{tier:'free',hasPaidMembership:false,canReadHoopFeed:true,canWriteHoopFeed:true,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:false}});
        if (url.hostname === 'api.test' && url.pathname === '/api/review-access') return json({canReadFull:false,canWrite:false,reviews:[{id:'secret',body:'MUST NOT RENDER PRIVATE REVIEW',title:'Secret',overall_rating:5,created_at:'2026-11-18'}]});
        return route.abort();
      });
      await context.addInitScript(({token,user,theme}) => {
        localStorage.setItem('sb-fixture-auth-token', JSON.stringify({access_token:token,refresh_token:'fixture',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600,user}));
        localStorage.setItem('hoopcheck:device-preferences:v1',JSON.stringify({haptics:false,appLock:false,onboardingDone:true,theme}));
      }, {token,user,theme});
      const page = await context.newPage();
      page.on('pageerror', error => console.log('PAGEERROR',error.message));
      await page.goto(baseUrl);
      await page.getByRole('heading',{name:'Quick access',exact:true}).waitFor({timeout:15000}).catch(async e=>{console.log('URL',page.url());console.log('BODY',await page.locator('body').innerText()); console.log('REQUESTS',requests); await require("./compact-layout.cjs").capture(page, {path:'/tmp/hoopcheck-native-ui/failure.png'}); throw e;});
      await page.getByRole('button',{name:'Open account menu',exact:true}).click();
      await page.getByRole('menuitem',{name:'Search',exact:true}).click();
      await page.getByRole('textbox',{name:'Search basketball directory',exact:true}).waitFor();
      await page.getByRole('button',{name:'Cancel search',exact:true}).click();
      await page.getByRole('button',{name:'Open account menu',exact:true}).waitFor();
      await page.getByRole('button',{name:'Search',exact:true}).click();
      const homeSearch=page.getByRole('textbox',{name:'Search basketball directory',exact:true});
      await homeSearch.fill('Olympia');
      await homeSearch.press('Enter');
      await page.waitForURL(url => url.pathname === '/search');
      await page.getByRole('textbox',{name:'Search players, coaches, teams, or leagues',exact:true}).waitFor();
      await page.getByText('Olympia Women',{exact:true}).filter({visible:true}).waitFor();
      await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/search-${theme}.png`,fullPage:true});
      await page.getByText('Olympia Women',{exact:true}).filter({visible:true}).click();
      await page.getByRole('heading',{name:'Olympia Women',exact:true}).waitFor();
      await page.getByRole('tab',{name:'Reviews',exact:true}).filter({visible:true}).click();
      await page.getByText('Review access follows your HoopCheck membership and account permissions.',{exact:true}).waitFor();
      assert.equal(await page.getByText('MUST NOT RENDER PRIVATE REVIEW').count(),0);
      await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/womens-profile-${theme}.png`,fullPage:true});
      await page.getByRole('tab',{name:'Overview',exact:true}).filter({visible:true}).click();
      await page.getByText('Open league profile',{exact:true}).click();
      await page.getByRole('heading',{name:'Olympia Women League',exact:true}).waitFor();
      await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/womens-league-${theme}.png`,fullPage:true});
      await page.getByText('Olympia Women',{exact:true}).filter({visible:true}).click();
      await page.getByRole('heading',{name:'Olympia Women',exact:true}).waitFor();
      await page.getByTestId('orange-dock-home').click();
      await page.getByRole('link',{name:'Explore directory',exact:true}).click();
      await page.waitForURL(url => url.pathname === '/search');
      const directorySearch=page.getByRole('textbox',{name:'Search players, coaches, teams, or leagues',exact:true});
      await directorySearch.fill('');
      await page.getByTestId('directory-teams').filter({visible:true}).click();
      await page.waitForURL(url => url.pathname === '/teams');
      await page.getByRole('heading',{name:'Men’s teams',exact:true}).waitFor();
      await page.getByRole('link',{name:/Olympia Men, France/}).waitFor();
      await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/mens-${theme}.png`,fullPage:true});
      await page.getByRole('link',{name:'Women’s teams',exact:true}).click();
      await page.getByRole('heading',{name:'Women’s teams',exact:true}).waitFor();
      await page.getByRole('link',{name:/Olympia Women, France/}).waitFor();
      await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/womens-${theme}.png`,fullPage:true});
      await page.goto(`${baseUrl}/search`);
      const world=page.getByTestId('hoopworld');
      await world.getByRole('heading',{name:'HoopWorld',exact:true}).waitFor();
      const globe=world.getByTestId('hoopworld-globe');
      await globe.waitFor({state:'visible'});
      await world.getByRole('button',{name:'Hide globe',exact:true}).click();
      await globe.waitFor({state:'hidden'});
      await world.getByRole('button',{name:'Americas',exact:true}).click();
      const mexico=world.getByRole('link',{name:'Search basketball directory for Mexico',exact:true});
      await mexico.waitFor();
      await require("./compact-layout.cjs").capture(page, {path:`/tmp/hoopcheck-native-ui/hoopworld-${theme}.png`,fullPage:true});
      await world.getByRole('button',{name:'Show interactive globe',exact:true}).click();
      await world.getByRole('button',{name:'Rotate globe west'}).click();
      await world.getByRole('button',{name:'Hide globe',exact:true}).click();
      await mexico.click();
      await page.waitForURL(url=>url.pathname==='/search'&&url.searchParams.get('q')==='Mexico'&&url.searchParams.get('worldCountry')==='Mexico');
      const mexicoFilters=page.getByRole('button',{name:/Filters · Mexico$/});
      await mexicoFilters.click();
      assert.equal(await mexicoFilters.getAttribute('aria-expanded'),'true');
      const countrySearch=page.getByRole('textbox',{name:'Search countries',exact:true});
      await countrySearch.fill('Fr');
      const france=page.getByRole('button',{name:'France',exact:true});
      await france.click();
      await page.getByRole('button',{name:/Filters · France$/}).waitFor();
      assert.equal(await france.getAttribute('aria-pressed'),'true');
      assert.ok(requests.every(x=>x.startsWith('fixture.supabase.co/')||x.startsWith('api.test/')), 'Unexpected outbound request attempted');
      console.log(`PASS ${theme}: homepage/search/team/league/tab/directory/permission guard`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
