import test from 'node:test';import assert from 'node:assert/strict';
import * as api from '../web/norm-reader.mjs';import fs from 'node:fs';import vm from 'node:vm';
test('highlight keeps original whitespace and matches full-width characters without treating query as HTML',()=>{
 const text='<script>行 道\n树</script> 行道树 ＧＢ';const parts=api.highlightParts(text,'行道树');assert.equal(parts.map(x=>x.text).join(''),text);assert.deepEqual(parts.filter(x=>x.match).map(x=>x.text),['行 道\n树','行道树']);assert.equal(api.highlightParts('ＧＢ','gb')[0].match,true);
});
test('context preserves actual neighboring pages and brackets the hit in long text',()=>{
 const pages=[{page:4,text:'前页内容'},{page:5,text:'前'.repeat(3000)+'树池要求'+'后'.repeat(4000)},{page:6,text:'后页内容'}];const hit=api.findPassages(pages,'树池')[0];const context=api.passageContext(pages,hit);assert.deepEqual(context.map(x=>x.page),[4,5,6]);assert.match(context[1].text,/树池要求/);assert.ok(context[1].text.length<=3000);assert.equal(context[1].current,true);
});
test('citation contains original text, source filename and file page; no invented Word page',()=>{
 const h={text:'原文片段',norm:'道路规范',file:{name:'规范.pdf'},page:9};assert.match(api.passageCitation(h),/原文片段[\s\S]*规范.pdf[\s\S]*第 9 页/);assert.match(api.passageCitation({...h,page:null}),/无固定页码/);
});
function app(db,canSave=true){const handlers={},out={innerHTML:'',isConnected:true},status={},copied=[],modals=[];const scope={RoadscapeRules:{},db,reader:api,document:{addEventListener(k,f){handlers[k]=f},querySelector(s){return s==='#library-results'?out:s==='#library-status'?status:null}},esc:t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),header:()=>'',persist:()=>canSave,render(){},toast(){},modal:(...args)=>modals.push(args),navigator:{clipboard:{writeText:async x=>copied.push(x)}},fileStore:async()=>({file:{text:async()=>JSON.stringify([{page:1,text:'行道树种植要求'}])}})};
 const source=fs.readFileSync(new URL('../web/norm-library.js',import.meta.url),'utf8').replaceAll("import('/norm-reader.mjs?v=20261203-tools-02')",'Promise.resolve(reader)');vm.runInNewContext(source,scope);
 return {out,copied,modals,scope,search:async()=>handlers.submit({preventDefault(){},target:{id:'library-search',elements:{query:{value:'行道树'}}}}),click:async(a,i=0)=>handlers.click({target:{closest:()=>({dataset:{library:a,hit:String(i)}})}})};
}
test('search results allow save, reload favorites, copy source, remove and safely escape markup',async()=>{
 const db={norms:[{id:'n',name:'<img src=x>',files:[{id:'f',name:'规范.pdf'}]}]},x=app(db);await x.search();await new Promise(r=>setTimeout(r,0));assert.match(x.out.innerHTML,/<mark>行道树<\/mark>/);assert.ok(!x.out.innerHTML.includes('<img src=x>'));
 await x.click('save');assert.equal(db.norms[0].savedPassages.length,1);await x.click('copy');assert.match(x.copied[0],/规范.pdf/);await x.click('context');assert.match(x.modals[0][1],/前后文|命中位置/);
 const reloaded=app(JSON.parse(JSON.stringify(db)));await reloaded.click('show-saved');assert.match(reloaded.scope.RoadscapeRules.page(),/行道树种植要求/);
 await x.click('save');assert.equal(db.norms[0].savedPassages.length,0);
});
test('failed favorite persistence restores prior data',async()=>{const db={norms:[{id:'n',name:'规范',files:[{id:'f',name:'规范.pdf'}]}]},x=app(db,false);await x.search();await new Promise(r=>setTimeout(r,0));await x.click('save');assert.equal(db.norms[0].savedPassages.length,0);});

