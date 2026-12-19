import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read=path=>readFileSync(new URL('../apps/'+path,import.meta.url),'utf8');
const tokens=JSON.parse(read('theme.json'));

function luminance(hex){
  return hex.slice(1).match(/../g).reduce((sum,pair,i)=>{
    const x=parseInt(pair,16)/255;
    const channel=x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;
    return sum+channel*[0.2126,0.7152,0.0722][i];
  },0);
}

for(const [mode,colors] of Object.entries(tokens)){
  test(mode+' semantic text, controls and status contrast',()=>{
    function check(fg,bg,min=4.5){
      const a=luminance(colors[fg])+0.05,b=luminance(colors[bg])+0.05;
      const ratio=Math.max(a/b,b/a);
      assert.ok(ratio>=min,mode+' '+fg+' on '+bg+' '+ratio);
    }
    for(const bg of ['background','surface','input','elevated']){
      for(const fg of ['text','secondaryText','muted','primary','secondary','success','error','warning','information']){
        check(fg,bg);
      }
      check('outline',bg,3);
    }
    check('disabledText','disabled');
    check('onButton','button');
    check('stampFill','button',3);
    check('qrInk','qrPaper');
  });
}

test('screen styles contain no color literals',()=>{
  for(const name of readdirSync(new URL('../apps/mobile/app/',import.meta.url))){
    if(name.endsWith('.tsx'))assert.doesNotMatch(read('mobile/app/'+name),/#[0-9a-f]{3,8}\b|rgba?\(/i,name);
  }
});
test('offline preference restore defaults to system and accepts only known modes',async()=>{
  let saved=null,dark=false;
  const exports={};
  const source=ts.transpileModule(read('mobile/lib/theme.ts'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  vm.runInNewContext(source,{exports,require:name=>{
    if(name==='react')return {createContext:()=>({}),useContext:()=>({dark})};
    if(name.includes('storage'))return {__esModule:true,default:{getItem:async key=>{
      assert.equal(key,'heybrighty.appearance');return saved;
    }}};
    return {__esModule:true,default:tokens};
  }});
  for(const value of [null,'','invalid','system','light','dark']){
    saved=value;
    assert.equal(await exports.readMode(),value==='dark'||value==='light'?value:'system');
  }
  const styles=exports.themed(colors=>colors.background);
  assert.equal(styles(),tokens.light.background);
  dark=true;
  assert.equal(styles(),tokens.dark.background);
});
