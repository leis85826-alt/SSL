import test from 'node:test';import assert from 'node:assert/strict';
import {readNorm,findPassages,docxXML} from '../web/norm-reader.mjs';
import {deflateRawSync} from 'node:zlib';
test('Chinese keywords match across PDF spaces and line breaks and retain page reference',()=>{
 const hits=findPassages([{page:3,text:'行 道\n树的种植间距为设计确定。'},{page:4,text:'其他内容'}],'行道树');assert.equal(hits.length,1);assert.equal(hits[0].page,3);assert.match(hits[0].text,/种植间距/);assert.equal(findPassages(hits,'不存在').length,0);assert.equal(findPassages(hits,' ').length,0);
});
test('TXT body is available without manually entered clauses',async()=>{const pages=await readNorm(new File(['绿化带覆土要求'],'规范.txt'));assert.equal(findPassages(pages,'覆土')[0].page,null);});
test('PDF extraction preserves actual file page numbers and releases document',async()=>{
 let destroyed=false;const pdf={numPages:2,getPage:async page=>({getTextContent:async()=>({items:[{str:'第'+page+'页行道树',hasEOL:true}]}),cleanup(){}}),destroy:async()=>{destroyed=true;}};
 const pages=await readNorm(new File(['pdf'],'规范.pdf'),()=>{},{pdfjs:{GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve(pdf)})}});assert.equal(findPassages(pages,'第2页')[0].page,2);assert.equal(destroyed,true);
});
test('scans and legacy Word report unavailable content instead of false empty search success',async()=>{
 await assert.rejects(readNorm(new File([''],'扫描.pdf'),()=>{},{pdfjs:{GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[]}),cleanup(){}}),destroy:async()=>{}})})}}),/OCR/);
 await assert.rejects(readNorm(new File([''],'旧版.doc')),/暂不能检索/);
});
test('DOCX native ZIP reader extracts compressed Unicode XML and rejects corrupt files',async()=>{
 const xml='<w:document xmlns:w="word"><w:p><w:r><w:t>道路绿化规范正文</w:t></w:r></w:p></w:document>',raw=Buffer.from(xml),data=deflateRawSync(raw),name=Buffer.from('word/document.xml');
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(8,8);local.writeUInt16LE(name.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(8,10);central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,10);end.writeUInt32LE(local.length+name.length+data.length,16);
 const zip=Buffer.concat([local,name,data,central,name,end]);assert.equal(await docxXML(zip.buffer.slice(zip.byteOffset,zip.byteOffset+zip.length)),xml);
 await assert.rejects(docxXML(new ArrayBuffer(10)),/结构不完整/);
});

