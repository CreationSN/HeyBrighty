import test from 'node:test';
import assert from 'node:assert/strict';

const demoApi = process.env.HEYBRIGHTY_DEMO_API_URL || 'http://127.0.0.1:8001';
const primaryApi = process.env.HEYBRIGHTY_API_URL || 'http://127.0.0.1:8000';

async function demoSession(role) {
  const response = await fetch(`${demoApi}/v1/demo/session`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({role}),
  });
  assert.equal(response.status, 200);
  return (await response.json()).access_token;
}

test('isolated demo serves customer and business data without enabling demo login on primary', async () => {
  const health = await fetch(`${demoApi}/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).database, 'connected');

  const directoryResponse = await fetch(`${demoApi}/v1/discover?lang=en`);
  assert.equal(directoryResponse.status, 200);
  const directory = await directoryResponse.json();
  assert.equal(directory.length, 20);
  assert.ok(directory.every(item => typeof item.name === 'string' && typeof item.description === 'string'));

  const customerToken = await demoSession('customer');
  const customerHeaders = {Authorization: `Bearer ${customerToken}`};
  const customer = await fetch(`${demoApi}/v1/me`, {headers: customerHeaders});
  assert.equal(customer.status, 200);
  assert.match((await customer.json()).email, /^demo\.customer\d+@example\.test$/);

  const wallet = await fetch(`${demoApi}/v1/me/wallet`, {headers: customerHeaders});
  assert.equal(wallet.status, 200);
  assert.equal((await wallet.json()).memberships.length, 1);

  const businessToken = await demoSession('business');
  const businessHeaders = {Authorization: `Bearer ${businessToken}`};
  const businessesResponse = await fetch(`${demoApi}/v1/businesses`, {headers: businessHeaders});
  assert.equal(businessesResponse.status, 200);
  const businesses = await businessesResponse.json();
  assert.equal(businesses.length, 1);

  const metrics = await fetch(`${demoApi}/v1/businesses/${businesses[0].id}/metrics`, {headers: businessHeaders});
  assert.equal(metrics.status, 200);
  assert.equal((await metrics.json()).visits, 25);

  const primaryDemoLogin = await fetch(`${primaryApi}/v1/demo/session`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({role: 'customer'}),
  });
  assert.equal(primaryDemoLogin.status, 404);
});

test('demo discovery, offers, cards and Brighty use published records', async () => {
  const headers = {authorization:'Bearer '+await demoSession('customer'), 'content-type':'application/json'};
  const get = async path => {
    const r = await fetch(demoApi + path, {headers});
    assert.equal(r.status,200,path);
    return r.json();
  };
  const offers = await get('/v1/public/offers?lang=en');
  assert.equal(offers.length,40);
  for (const city of ['Espoo','Kuopio','Turku','Tampere','Helsinki']) {
    const rows = await get('/v1/discover?city='+city);
    assert.equal(rows.length,4);
    for(const row of rows) {
      const details=await get('/v1/public/locations/'+row.slug+'?lang=en');
      assert.ok(details.programs.length && details.opening_hours.length);
      assert.equal(details.offers.length,2);
      if(row.slug==='demo-location-04'){
        assert.equal(city,'Kuopio');
        assert.equal(details.category,'restaurant');
        assert.equal(details.business_name,'Kallansilta Bistro (Demo)');
        assert.ok(details.offers.some(o=>o.title==='20% off salmon soup'));
        const fi=await get('/v1/public/locations/'+row.slug+'?lang=fi');
        assert.ok(fi.offers.some(o=>o.title==='Lohikeitto −20 %'));
      }
      assert.ok(details.offers.every(o=>o.business_id===row.business_id));
    }
  }
  for(const [message,source] of [['Show me offers in Espoo','marketing.offers'],['Find Kuopio businesses','business.locations'],['my rewards','loyalty.memberships'],['xyzzy',null]]) {
    const r=await fetch(demoApi+'/v1/chat',{method:'POST',headers,body:JSON.stringify({message,locale:'en'})});
    assert.equal(r.status,200);
    const chat=await r.json();
    assert.equal(chat.live_model_configured,false);
    if(source) {
      assert.ok(chat.evidence.length);
      assert.ok(chat.evidence.every(e=>e.source===source && chat.answer.includes(e.name)));
      if(message.includes('Espoo')) assert.ok(chat.evidence.every(e=>e.name.includes('Espoo')));
    } else assert.deepEqual(chat.evidence,[]);
  }
});

test('employee, customer, admin and guest permissions remain separate', async () => {
  for(const role of ['employee','customer','admin','business','guest']) {
    const headers=role==='guest'?{}:{authorization:'Bearer '+await demoSession(role)};
    const admin=await fetch(demoApi+'/v1/admin/operations',{headers});
    assert.equal(admin.status,role==='guest'?401:role==='admin'?200:403,role);
    if(role==='employee') {
      const [b]=await (await fetch(demoApi+'/v1/businesses',{headers})).json();
      assert.equal(b.role,'staff');
      assert.equal((await fetch(demoApi+'/v1/businesses/'+b.id+'/metrics',{headers})).status,403);
    }
    assert.equal((await fetch(primaryApi+'/v1/me',{headers})).status,401);
  }
});
