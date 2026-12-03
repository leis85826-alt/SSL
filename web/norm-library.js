'use strict';
(()=>{
 let busy=false,query='',searchVersion=0;const cache=new Map();
 function list(){return db.norms.map(n=>`<article class="norm-card"><div><h3>${esc(n.name)}</h3><p>${esc(n.searchStatus||'尚未建立正文检索')}</p><small>${n.files?.length||0} 个原件</small></div><div><button class="text-btn" data-library="read" data-id="${esc(n.id)}">查看原件</button><button class="text-btn" data-library="index" data-id="${esc(n.id)}" ${busy?'disabled':''}>重新读取正文</button><button class="text-btn" data-rules-action="delete" data-id="${esc(n.id)}">删除</button></div></article>`).join('')||'<p class="empty-ref">上传规范后，即可搜索其中的文字内容。</p>';}
 RoadscapeRules.page=()=>header('规范资料库',['上传原件 · 全文检索'],`<label class="btn sage">＋ 上传规范<input id="library-upload" hidden type="file" multiple accept=".pdf,.docx,.doc,.txt,.md,image/*" ${busy?'disabled':''}></label>`)+`<section class="wide-page"><div class="norm-intro"><h2>上传规范，直接查找内容</h2><p>支持文字版 PDF、Word（.docx）、TXT、Markdown。名称自动取自文件名，无需录入条款。扫描件需先OCR；旧版Word和图片可保存原件。</p><p class="helper">原件和检索内容保存在此浏览器；不调用模型。PDF结果标注文件页码，Word和文本结果不标页码。</p></div><form id="library-search" class="input-row"><input class="input" name="query" aria-label="检索规范内容" placeholder="输入关键词，例如：行道树、种植间距、覆土厚度" maxlength="120" value="${esc(query)}"><button class="btn sage" type="submit">检索正文</button></form><p id="library-status" role="status">${busy?'正在读取规范，请稍候…':''}</p><div id="library-results" aria-live="polite"></div><section id="library-list">${list()}</section><p class="helper">旧规范点击“重新读取正文”后参与检索。规范与附件可随完整工作空间备份导出，恢复后可重新建立检索。</p></section>`;
 function status(text){const el=document.querySelector('#library-status');if(el)el.textContent=text;}
 async function index(n){const {readNorm}=await import('/norm-reader.mjs?v=20261203-library-01');let count=0;const issues=[];
  for(const f of n.files||[]){try{const record=await fileStore('get',f.id);if(!record)throw Error('此浏览器找不到原件');const pages=await readNorm(record.file,status);const id='norm-search-v1-'+f.id;await fileStore('put',{id,file:new File([JSON.stringify(pages)],'正文索引.json',{type:'application/json'})});cache.set(f.id,pages);count+=pages.filter(p=>p.text.trim()).length;
   }catch(e){issues.push(f.name+'：'+e.message);}}
  n.searchStatus=(count?'正文已就绪（'+count+' 页/文本段）':'正文尚不可检索')+(issues.length?'；'+issues.join('；'):'');n.updated=stamp();persist();
 }
 async function search(){const version=++searchVersion,keyword=query.trim();const out=document.querySelector('#library-results');if(!out)return;out.innerHTML='';if(!keyword){status('请输入需要查找的关键词。');return;}
  status('正在检索正文…');const {findPassages}=await import('/norm-reader.mjs?v=20261203-library-01');const hits=[];let unavailable=0;
  for(const n of db.norms)for(const f of n.files||[]){let pages=cache.get(f.id);if(!pages){try{const record=await fileStore('get','norm-search-v1-'+f.id);if(record){pages=JSON.parse(await record.file.text());cache.set(f.id,pages);}}catch{}}if(!pages){unavailable++;continue;}
   for(const hit of findPassages(pages,keyword)){if(hits.length<100)hits.push({...hit,norm:n.name,file:f});}}
  if(version!==searchVersion||!out.isConnected)return;
  out.innerHTML=hits.map((hit,i)=>`<article class="text-section"><h3>${esc(hit.norm)} · ${hit.page?'第 '+hit.page+' 页':'正文'}</h3><p class="helper">${esc(hit.file.name)}</p><p style="white-space:pre-wrap">${esc(hit.text)}</p><a class="text-btn" id="norm-hit-${i}" target="_blank" rel="noopener">打开对应原件 ↗</a></article>`).join('');
  status((hits.length?'找到 '+hits.length+' 条相关原文（最多显示100条，每份文件最多30条）。':'未找到匹配原文。')+(unavailable?' '+unavailable+' 份文件尚无可用正文，请先重新读取或OCR。':''));
  for(let i=0;i<hits.length;i++){const url=await fileUrl(hits[i].file.id);const a=document.getElementById('norm-hit-'+i);if(version===searchVersion&&a&&url)a.href=url+(hits[i].page?'#page='+hits[i].page:'');}
 }
 document.addEventListener('submit',e=>{if(e.target.id!=='library-search')return;e.preventDefault();query=e.target.elements.query.value;search().catch(e=>status(e.message));});
 document.addEventListener('change',async e=>{if(e.target.id!=='library-upload'||busy)return;const files=[...e.target.files];busy=true;render();
  try{for(const file of files){if(file.size>25*1024*1024){toast(file.name+'超过25MB，已跳过。');continue;}if(!/\.(pdf|docx?|txt|md)$/i.test(file.name)&&!file.type.startsWith('image/')){toast(file.name+'格式不支持，已跳过。');continue;}
   const id=uid();await fileStore('put',{id,file});const n={id:uid(),name:file.name.replace(/\.[^.]+$/,'').slice(0,160),number:'',region:'',level:'国家规范',notes:'',rules:[],files:[{id,name:file.name,type:file.type,size:file.size,category:'norm'}],updated:stamp()};db.norms.unshift(n);if(!persist()){db.norms.shift();throw Error('规范记录保存失败，请先导出备份。');}await index(n);}
  }catch(err){toast(err.message);}finally{busy=false;render();status('上传完成；可在下方查看各文件正文读取状态。');}
 });
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-library]');if(!b)return;const n=db.norms.find(n=>n.id===b.dataset.id);if(!n)return;
  if(b.dataset.library==='read'){modal(n.name,(n.files||[]).map(f=>`<p><a data-file-link="${esc(f.id)}" target="_blank" rel="noopener">${esc(f.name)} ↗</a></p>`).join(''));return;}
  if(busy)return;busy=true;render();try{await index(n);}catch(err){toast(err.message);}finally{busy=false;render();}
 });
})();

