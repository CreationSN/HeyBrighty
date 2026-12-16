import test from 'node:test';
import assert from 'node:assert/strict';

const get = (params='')=>fetch('http://127.0.0.1:8000/v1/discover?'+params);
test('only published fixtures are visible',async ()=>{
  const venues=await (await get()).json();
  assert.deepEqual(venues.map(v=>v.slug).sort(),['lumi','sade']);
  assert.deepEqual(Object.keys(venues[0]).sort(),['city','description','name','slug']);
});
test('bilingual selection and search',async ()=>{
  for(const [lang,expected] of [['fi','Teetä ja leivonnaisia'],['en','Tea and pastries']]){
    const results=await (await get('q=LUMI&lang='+lang)).json();
    assert.equal(results.length,1);
    assert.equal(results[0].description,expected);
  }
  assert.deepEqual(await (await get('q=Private')).json(),[]);
});
test('validate inputs',async ()=>{
  assert.equal((await get('lang=de')).status,422);
  assert.equal((await get('q='+'x'.repeat(81))).status,422);
});
