export const normalize=text=>String(text).normalize('NFKC').replace(/\s+/g,'').toLowerCase();
export function passageCitation(hit){return hit.text+'\n\n出处：'+hit.norm+'\n文件：'+hit.file.name+'\n位置：'+(hit.page?'PDF文件第 '+hit.page+' 页':'正文（无固定页码）');}
export function passageContext(pages,hit){return pages.slice(Math.max(0,hit.pageIndex-1),hit.pageIndex+2).map((p,i)=>{
 const index=Math.max(0,hit.pageIndex-1)+i,start=index<hit.pageIndex?Math.max(0,p.text.length-1000):index===hit.pageIndex?Math.max(0,hit.start-800):0;
 return {page:p.page,text:p.text.slice(start,start+(index===hit.pageIndex?3000:1000)),current:index===hit.pageIndex};
});}
export function highlightParts(text,query){
 const needle=normalize(query),source=String(text),map=[];let normalized='',offset=0;
 for(const ch of source){const value=normalize(ch);for(let i=0;i<value.length;i++)map.push([offset,offset+ch.length]);normalized+=value;offset+=ch.length;}
 if(!needle)return [{text:source,match:false}];const parts=[];let cursor=0,at=0;
 while((at=normalized.indexOf(needle,at))>=0){const start=map[at][0],end=map[at+needle.length-1][1];if(start>cursor)parts.push({text:source.slice(cursor,start),match:false});parts.push({text:source.slice(start,end),match:true});cursor=end;at+=needle.length;}
 if(cursor<source.length)parts.push({text:source.slice(cursor),match:false});return parts;
}
export function findPassages(pages,query,limit=30){
 const needle=normalize(query);if(!needle)return [];
 const results=[];
 for(const [pageIndex,page] of pages.entries()){const text=String(page.text),normalized=normalize(text),at=normalized.indexOf(needle);if(at<0)continue;
  // Locate the hit in the original text so snippets retain whitespace and punctuation.
  let offset=0,count=0;for(const ch of text){if(count>=Math.max(0,at-100))break;count+=normalize(ch).length;offset+=ch.length;}
  results.push({page:page.page||null,pageIndex,start:offset,text:text.slice(offset,offset+700)});if(results.length>=limit)break;
 }return results;
}
export async function docxXML(buffer){
 const bytes=new Uint8Array(buffer),view=new DataView(buffer);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw Error('DOCX文件结构不完整。');let at=view.getUint32(end+16,true);const count=view.getUint16(end+10,true),decoder=new TextDecoder();
 for(let i=0;i<count;i++){if(at+46>bytes.length||view.getUint32(at,true)!==0x02014b50)throw Error('DOCX目录损坏。');const method=view.getUint16(at+10,true),compressed=view.getUint32(at+20,true),size=view.getUint32(at+24,true),len=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true),offset=view.getUint32(at+42,true);const name=decoder.decode(bytes.subarray(at+46,at+46+len));at+=46+len+extra+comment;
  if(name!=='word/document.xml')continue;
  if(view.getUint16(at-46-len-extra-comment+8,true)&1)throw Error('暂不能读取加密DOCX。');
  if(size>20000000||offset+30>bytes.length)throw Error('DOCX正文过大或损坏。');
  if(view.getUint32(offset,true)!==0x04034b50)throw Error('DOCX正文损坏。');
  const start=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);if(start+compressed>bytes.length)throw Error('DOCX正文不完整。');
  const data=bytes.slice(start,start+compressed);if(method===0)return decoder.decode(data);if(method!==8)throw Error('DOCX压缩格式暂不支持。');
  const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const chunks=[];let total=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>20000000)throw Error('DOCX正文过大，请拆分。');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
 }throw Error('DOCX未找到正文，请另存为标准DOCX。');
}
export async function readNorm(file,status=()=>{},dependencies={}){
 const name=file.name.toLowerCase();let pages=[];
 if(/\.(txt|md)$/.test(name))pages=[{page:null,text:await file.text()}];
 else if(name.endsWith('.docx')){const xml=await docxXML(await file.arrayBuffer()),doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('DOCX正文格式损坏。');const text=Array.from(doc.getElementsByTagNameNS('*','p'),p=>Array.from(p.getElementsByTagNameNS('*','t'),t=>t.textContent).join('')).join('\n');pages=[{page:null,text}];}
 else if(name.endsWith('.pdf')){const pdfjs=dependencies.pdfjs||await import('/vendor/pdf-4.10.38.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker-4.10.38.min.mjs';const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true,disableFontFace:true}).promise;
  try{if(pdf.numPages>1000)throw Error('PDF超过1000页，请按卷拆分后上传。');let size=0;
   for(let i=1;i<=pdf.numPages;i++){status('读取 '+file.name+' · 第 '+i+'/'+pdf.numPages+' 页');const page=await pdf.getPage(i),content=await page.getTextContent();let text='';for(const item of content.items)if('str' in item)text+=item.str+(item.hasEOL?'\n':' ');size+=text.length;if(size>5000000)throw Error('正文超过500万字，请按卷拆分。');pages.push({page:i,text});page.cleanup();}
  }finally{await pdf.destroy();}
 }else throw Error('此格式已留存原件，暂不能检索正文；请转为文字版PDF、DOCX或TXT后上传。');
 if(!pages.some(p=>p.text.trim()))throw Error('未提取到文字，可能是扫描件；请先OCR后再建立检索。');
 if(pages.reduce((sum,p)=>sum+p.text.length,0)>5000000)throw Error('正文超过500万字，请拆分文件。');
 return pages;
}

