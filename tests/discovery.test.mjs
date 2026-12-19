import test from 'node:test';
import assert from 'node:assert/strict';

const get = (params='')=>fetch('http://127.0.0.1:8000/v1/discover?'+params);
test('discovery returns only records provided by the database',async ()=>{
  const response=await get();
  assert.equal(response.status,200);
  const venues=await response.json();
  assert.ok(Array.isArray(venues));
  for(const venue of venues){
    assert.equal(typeof venue.slug,'string');
    assert.equal(typeof venue.name,'string');
    assert.equal(typeof venue.city,'string');
    assert.equal(typeof venue.description,'string');
  }
  assert.ok(!venues.some(v=>['lumi','sade','hidden'].includes(v.slug)));
});
test('bilingual selection and search',async ()=>{
  for(const lang of ['fi','en']){
    const response=await get('q=nonexistent-test-query&lang='+lang);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),[]);
  }
});
test('validate inputs',async ()=>{
  assert.equal((await get('lang=de')).status,422);
  assert.equal((await get('q='+'x'.repeat(81))).status,422);
});
