import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ExcelJS=require('../web/vendor/exceljs-4.4.0.min.js');
globalThis.window={ExcelJS};
const {exportQuantityWorkbook}=await import('../web/quantity-excel.mjs');
const scope={window:{},document:{addEventListener(){}}};
vm.runInNewContext(fs.readFileSync(new URL('../web/quantity-estimate.js',import.meta.url),'utf8'),scope);
test('reviewed quantities export as numeric XLSX cells without prices, preserving specs and edited rows',async()=>{
 const q={standardLength:100,totalLength:250,scope:'完整断面（已含两侧）',rows:[{id:'a',name:'复核后的香樟',spec:'胸径15cm',unit:'株',quantity:3,repeat:true,price:null},{id:'b',name:'地被',spec:'',unit:'㎡',quantity:12.25,repeat:true,price:null}]};
 const before=JSON.stringify(q),buffer=await exportQuantityWorkbook({name:'测试道路'},q,scope.window.RoadscapeQuantity.calculate(q));
 const book=new ExcelJS.Workbook();await book.xlsx.load(buffer);const sheet=book.getWorksheet('工程量总量表');
 assert.equal(sheet.getCell('B6').value,'复核后的香樟');assert.equal(sheet.getCell('C6').value,'胸径15cm');
 assert.equal(sheet.getCell('E6').value,3);assert.equal(sheet.getCell('F6').value,8);assert.equal(sheet.getCell('F7').value,30.63);
 assert.equal(sheet.columnCount,7);assert.equal(sheet.rowCount,7);assert.equal(sheet.pageSetup.orientation,'landscape');assert.equal(JSON.stringify(q),before);
});

