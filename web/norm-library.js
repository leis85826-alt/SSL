'use strict';
(()=>{
 let busy=false,query='',searchVersion=0,lastHits=[],showSaved=false,readerAPI=null;const cache=new Map();
 const saved=()=>db.norms.flatMap(n=>(n.savedPassages||[]).map(h=>({...h,norm:n.name,normId:n.id})));
 const key=h=>JSON.stringify([h.file.id,h.pageIndex,h.start,h.text]);
 const isSaved=h=>db.norms.find(n=>n.id===h.normId)?.savedPassages?.some(x=>key(x)===key(h));
 const visible=()=> (showSaved?saved():lastHits).filter(h=>db.norms.some(n=>n.id===h.normId));
 const marked=(text,q)=>readerAPI?readerAPI.highlightParts(text,q).map(p=>p.match?'<mark>'+esc(p.text)+'</mark>':esc(p.text)).join(''):esc(text);
 function results(){return visible().map((h,i)=>`<article class="text-section"><h3>${esc(h.norm)} · ${h.page?'PDF文件第 '+h.page+' 页':'正文'}</h3><p class="helper">${esc(h.file.name)}</p><p style="white-space:pre-wrap">${marked(h.text,h.query)}</p><div class="image-actions"><button class="text-btn" data-library="context" data-hit="${i}">查看前后文</button><button class="text-btn" data-library="copy" data-hit="${i}">复制条文与出处</button><button class="text-btn" data-library="save" data-hit="${i}">${isSaved(h)?'取消收藏':'收藏条文'}</button><button class="text-btn" data-library="original" data-hit="${i}">打开对应原件 ↗</button></div></article>`).join('')||(showSaved?'<p class="helper">尚未收藏条文。搜索后点击“收藏条文”。</p>':'');}
 function refreshResults(){const out=document.querySelector('#library-results');if(out)out.innerHTML=results();const title=document.querySelector('#library-result-title');if(title)title.textContent=showSaved?'我的收藏':'搜索结果';const count=document.querySelector('#library-saved-count');if(count)count.textContent=saved().length;}
 async function pagesFor(id){if(cache.has(id))return cache.get(id);const record=await fileStore('get','norm-search-v1-'+id);if(!record)return null;const pages=JSON.parse(await record.file.text());cache.set(id,pages);return pages;}
 async function hitAction(action,h){readerAPI=await import('/norm-reader.mjs?v=20261203-tools-02');
  if(action==='save'){const n=db.norms.find(n=>n.id===h.normId);if(!n)return;const before=n.savedPassages||[];if(!isSaved(h)&&before.length>=500)throw Error('每份规范最多收藏500条。');n.savedPassages=isSaved(h)?before.filter(x=>key(x)!==key(h)):[...before,{file:h.file,page:h.page,pageIndex:h.pageIndex,start:h.start,text:h.text,query:h.query}];if(!persist()){n.savedPassages=before;throw Error('收藏保存失败，请先导出备份。');}refreshResults();return;}
  if(action==='copy'){const text=readerAPI.passageCitation(h);try{await navigator.clipboard.writeText(text);toast('已复制原文与出处。');}catch{modal('复制条文与出处',`<p>自动复制不可用，请选中下方文字复制。</p><textarea class="input" rows="12" readonly>${esc(text)}</textarea>`);}return;}
  if(action==='original'){const url=await fileUrl(h.file.id);if(!url)throw Error('此浏览器找不到原件。');modal(h.norm,`<p><a href="${esc(url+(h.page?'#page='+h.page:''))}" target="_blank" rel="noopener">打开${h.page?'PDF文件第 '+h.page+' 页':'原件'} ↗</a></p>`);return;}
  const pages=await pagesFor(h.file.id);if(!pages)throw Error('正文索引不存在，请重新读取该规范。');
  modal(h.norm+' · 前后文',`<p class="helper">显示命中位置附近及相邻页的部分原文，完整条文请对照原件。PDF页码是文件页序，可能与印刷页码不同。</p>${readerAPI.passageContext(pages,h).map(p=>`<h3>${p.page?'PDF文件第 '+p.page+' 页':'正文'}${p.current?' · 命中位置':''}</h3><p style="white-space:pre-wrap">${marked(p.text,h.query)}</p>`).join('')}`);
 }

 function list(){return db.norms.map(n=>`<article class="norm-card"><div><h3>${esc(n.name)}</h3><p>${esc(n.indexState==='reading'?'正在读取':n.indexState==='ready'?'可检索':n.indexState==='ocr'?'需要 OCR':n.indexState==='partial'?'部分可检索':n.searchStatus?.startsWith('正文已就绪')?'可检索':n.searchStatus?'读取未完成':'尚未建立正文检索')}</p><small>${n.files?.length||0} 个原件 · ${esc(n.searchStatus||'')}</small></div><div><button class="text-btn" data-library="read" data-id="${esc(n.id)}">查看原件</button><button class="text-btn" data-library="index" data-id="${esc(n.id)}" ${busy?'disabled':''}>重新读取正文</button><button class="text-btn" data-rules-action="delete" data-id="${esc(n.id)}">删除</button></div></article>`).join('')||'<p class="empty-ref">上传规范后，即可搜索其中的文字内容。</p>';}
 RoadscapeRules.page=()=>header('规范资料库',['上传原件 · 全文检索'],`<label class="btn sage">＋ 上传规范<input id="library-upload" hidden type="file" multiple accept=".pdf,.docx,.doc,.txt,.md,image/*" ${busy?'disabled':''}></label>`)+`<section class="wide-page"><div class="norm-intro"><h2>上传规范，直接查找内容</h2><p>支持文字版 PDF、Word（.docx）、TXT、Markdown。名称自动取自文件名，无需录入条款。扫描件需先OCR；旧版Word和图片可保存原件。</p><p class="helper">原件和检索内容保存在此浏览器；不调用模型。PDF结果标注文件页码，Word和文本结果不标页码。</p></div><form id="library-search" class="input-row"><input class="input" name="query" aria-label="检索规范内容" placeholder="输入关键词，例如：行道树、种植间距、覆土厚度" maxlength="120" value="${esc(query)}"><button class="btn sage" type="submit">检索正文</button></form><p id="library-status" role="status">${busy?'正在读取规范，请稍候…':''}</p><div class="image-actions"><button class="text-btn" data-library="show-results">搜索结果</button><button class="text-btn" data-library="show-saved">我的收藏（<span id="library-saved-count">${saved().length}</span>）</button></div><h3 id="library-result-title">${showSaved?'我的收藏':'搜索结果'}</h3><div id="library-results" aria-live="polite">${results()}</div><section id="library-list">${list()}</section><p class="helper">旧规范点击“重新读取正文”后参与检索。规范与附件可随完整工作空间备份导出，恢复后可重新建立检索。</p></section>`;
 function status(text){const el=document.querySelector('#library-status');if(el)el.textContent=text;}
 async function index(n){n.indexState='reading';const listEl=document.querySelector('#library-list');if(listEl)listEl.innerHTML=list();const {readNorm}=await import('/norm-reader.mjs?v=20261203-tools-02');let count=0;const issues=[];
  for(const f of n.files||[]){try{const record=await fileStore('get',f.id);if(!record)throw Error('此浏览器找不到原件');const pages=await readNorm(record.file,status);const id='norm-search-v1-'+f.id;await fileStore('put',{id,file:new File([JSON.stringify(pages)],'正文索引.json',{type:'application/json'})});cache.set(f.id,pages);count+=pages.filter(p=>p.text.trim()).length;
   }catch(e){issues.push(f.name+'：'+e.message);}}
  n.searchStatus=(count?'正文已就绪（'+count+' 页/文本段）':'正文尚不可检索')+(issues.length?'；'+issues.join('；'):'');n.indexState=count?(issues.length?'partial':'ready'):(issues.some(x=>x.includes('OCR'))?'ocr':'unavailable');n.updated=stamp();persist();
 }
 async function search(){const version=++searchVersion,keyword=query.trim();const out=document.querySelector('#library-results');if(!out)return;out.innerHTML='';if(!keyword){lastHits=[];status('请输入需要查找的关键词。');return;}
  status('正在检索正文…');const {findPassages}=await import('/norm-reader.mjs?v=20261203-tools-02');readerAPI=await import('/norm-reader.mjs?v=20261203-tools-02');const hits=[];let unavailable=0;
  for(const n of db.norms)for(const f of n.files||[]){let pages=cache.get(f.id);if(!pages){try{const record=await fileStore('get','norm-search-v1-'+f.id);if(record){pages=JSON.parse(await record.file.text());cache.set(f.id,pages);}}catch{}}if(!pages){unavailable++;continue;}
   for(const hit of findPassages(pages,keyword)){if(hits.length<100)hits.push({...hit,norm:n.name,normId:n.id,file:f,query:keyword});}}
  if(version!==searchVersion||!out.isConnected)return;
  lastHits=hits;showSaved=false;refreshResults();
  status((hits.length?'找到 '+hits.length+' 条相关原文（最多显示100条，每份文件最多30条）。':'未找到匹配原文。')+(unavailable?' '+unavailable+' 份文件尚无可用正文，请先重新读取或OCR。':''));
 }
 document.addEventListener('submit',e=>{if(e.target.id!=='library-search')return;e.preventDefault();query=e.target.elements.query.value;search().catch(e=>status(e.message));});
 document.addEventListener('change',async e=>{if(e.target.id!=='library-upload'||busy)return;const files=[...e.target.files];busy=true;render();
  try{for(const file of files){if(file.size>25*1024*1024){toast(file.name+'超过25MB，已跳过。');continue;}if(!/\.(pdf|docx?|txt|md)$/i.test(file.name)&&!file.type.startsWith('image/')){toast(file.name+'格式不支持，已跳过。');continue;}
   const id=uid();await fileStore('put',{id,file});const n={id:uid(),name:file.name.replace(/\.[^.]+$/,'').slice(0,160),number:'',region:'',level:'国家规范',notes:'',rules:[],files:[{id,name:file.name,type:file.type,size:file.size,category:'norm'}],updated:stamp()};db.norms.unshift(n);if(!persist()){db.norms.shift();throw Error('规范记录保存失败，请先导出备份。');}await index(n);}
  }catch(err){toast(err.message);}finally{busy=false;render();status('上传完成；可在下方查看各文件正文读取状态。');}
 });
 document.addEventListener('click',async e=>{const b=e.target.closest('[data-library]');if(!b)return;const action=b.dataset.library;
  if(action==='show-saved'||action==='show-results'){showSaved=action==='show-saved';render();return;}
  if(b.dataset.hit!==undefined){try{const hit=visible()[Number(b.dataset.hit)];if(hit)await hitAction(action,hit);}catch(err){toast(err.message);}return;}
  const n=db.norms.find(n=>n.id===b.dataset.id);if(!n)return;
  if(b.dataset.library==='read'){modal(n.name,(n.files||[]).map(f=>`<p><a data-file-link="${esc(f.id)}" target="_blank" rel="noopener">${esc(f.name)} ↗</a></p>`).join(''));return;}
  if(busy)return;busy=true;render();try{await index(n);}catch(err){toast(err.message);}finally{busy=false;render();}
 });
})();

