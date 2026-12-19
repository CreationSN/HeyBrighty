import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Run the real client in a separate context with only native storage and networking replaced.
const source=readFileSync(new URL('../apps/mobile/lib/api.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function client({dev=true,host='192.168.1.40:8083',env={},fetch}={}) {
  const values=new Map();
  const storage={
    getItemAsync:async k=>values.get(k)??null,
    setItemAsync:async(k,v)=>values.set(k,v),
    deleteItemAsync:async k=>values.delete(k),
  };
  const exports={};
  vm.runInNewContext(code,{exports,URL,AbortController,setTimeout,clearTimeout,fetch,
    process:{env},__DEV__:dev,require:name=>name==='expo-secure-store'?storage:{__esModule:true,default:{expoConfig:{hostUri:host}}}});
  return exports;
}
test('mobile resolves LAN and refuses local or insecure release URLs',()=>{
  const dev=client();
  assert.equal(dev.getApiBaseUrl(),'http://192.168.1.40:8000');
  assert.equal(dev.getApiBaseUrl('demo'),'http://192.168.1.40:8001');
  assert.throws(()=>client({host:'localhost:8083'}).getApiBaseUrl());
  const prod=client({dev:false,env:{EXPO_PUBLIC_API_URL_PRODUCTION:'http://invalid',EXPO_PUBLIC_DEMO_API_URL:'https://demo.invalid'}});
  assert.throws(()=>prod.getApiBaseUrl());
  assert.throws(()=>prod.getApiBaseUrl('demo'));
  assert.equal(client({dev:false,env:{EXPO_PUBLIC_APP_ENV:'staging',EXPO_PUBLIC_API_URL_STAGING:'https://stage.invalid/'}}).getApiBaseUrl(),'https://stage.invalid');
});
test('simultaneous 401s rotate once and preserve demo isolation',async()=>{
  let count=0;
  const api=client({fetch:async(url,{headers})=>{
    if(url.endsWith('/refresh')){
      count++;
      assert.equal(headers.Authorization,'Bearer secret');
      return Response.json({access_token:'next',refresh_token:'new'});
    }
    return Response.json({}, {status:headers.Authorization==='Bearer next'?200:401});
  }});
  await api.saveAccessToken('demo',{access_token:'expired',refresh_token:'secret'});
  await Promise.all([1,2,3].map(()=>api.apiRequest('/v1/me',{environment:'demo'})));
  assert.equal(count,1);
  assert.equal(await api.readAccessToken('primary'),null);
  assert.equal(await api.readAccessToken('demo'),'next');
  await api.clearAccessToken('demo');
  assert.equal(await api.readAccessToken('demo'),null);
});
test('offline mutations fail once and show a useful error',async()=>{
  let count=0;
  const api=client({fetch:async()=>{count++;throw Error('offline')}});
  await assert.rejects(api.apiRequest('/v1/stamps',{method:'POST'}),/connection/);
  assert.equal(count,1);
});
