import {unzipSync} from 'fflate';
const qs=s=>document.querySelector(s);
const assert=(x,m)=>{if(!x)throw Error(m)};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,why,limit=12000){const t=Date.now();while(Date.now()-t<limit){const x=fn();if(x)return x;await pause(20)}throw Error('Timed out: '+why)}
const bytes=async b=>new Uint8Array(await b.arrayBuffer());
const equal=(a,b)=>a?.length===b?.length&&a.every((v,i)=>v===b[i]);
function fixtureCanvas(width=320,height=180,kind='green',seed=5){
 const c=document.createElement('canvas');c.width=width;c.height=height;const x=c.getContext('2d');
 x.fillStyle='#18be51';x.fillRect(0,0,width,height);
 if(kind==='red'){x.fillStyle='#e32a31';x.fillRect(0,0,width,height);}
 if(kind==='stripes'||kind==='noise'){
  let s=seed;const rand=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return s>>>0};
  if(kind==='noise'){const im=x.createImageData(width,height);for(let i=0;i<im.data.length;i+=4){let v=rand();im.data.set([255&v,255&(v>>>8),255&(v>>>16),255],i)}x.putImageData(im,0,0);}
  else{for(let i=0;i<seed;i++){const v=rand();x.fillStyle='rgb('+[v&255,v>>>8&255,v>>>16&255].join(',')+')';x.fillRect(rand()%width,rand()%height,1+rand()%Math.max(2,width/2),1+rand()%Math.max(2,height/2));}}
 }
 return c;
}
async function file(c,name){return new File([await new Promise(r=>c.toBlob(r,'image/png'))],name,{type:'image/png'});}
async function decode(blob){
 const b=await createImageBitmap(blob);const c=new OffscreenCanvas(b.width,b.height);const x=c.getContext('2d');x.drawImage(b,0,0);b.close();
 return {width:c.width,height:c.height,at:(u=.5,v=.5)=>Array.from(x.getImageData(Math.floor(u*c.width),Math.floor(v*c.height),1,1).data)};
}
function signature(a,fmt){if(fmt==='png')return a[0]===137&&a[1]===80;if(fmt==='webp')return String.fromCharCode(...a.slice(0,4),...a.slice(8,12))==='RIFFWEBP';return a[0]===255&&a[1]===216;}
const records=()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k?.startsWith('pixelpress:')).map(k=>[k,localStorage.getItem(k)]);
const fromEntry=f=>({name:f.name,isFile:true,isDirectory:false,file(ok){queueMicrotask(()=>ok(f))}});
function directory(name,...batches){return {name,isFile:false,isDirectory:true,createReader(){let i=0;return {readEntries(ok){queueMicrotask(()=>ok(batches[i++]||[]))}}}};}
qs('#run').onclick=async()=>{
 qs('#run').disabled=true;let pass=0,fail=0,frame,d,w,markup='';const logs=[],old=records();
 const allRes=[], errors=[];let capture;const prod=new URL(location.href).searchParams.has('release');
 const write=(s)=>{logs.push(s);qs('#log').textContent=logs.join('\n')};
 const test=async(n,f)=>{try{const out=await f();pass++;write('PASS '+n+(out?' ('+out+')':''))}catch(e){fail++;write('FAIL '+n+': '+e.message)}qs('#state').textContent=pass+' passed, '+fail+' failed'};
 const fn=(s,root=d)=>root.querySelector(s);
 const rows=()=>[...d.querySelectorAll('[data-file-row]')];
 const variants=r=>[...r.querySelectorAll('[data-variant-id]')];
 const btn=(label,root=d)=>[...root.querySelectorAll('button')].find(b=>{const n=(b.getAttribute('aria-label')||b.textContent).trim();return label instanceof RegExp?label.test(n):n===label});
 const click=(label,root=d)=>{const b=btn(label,root);assert(b&&!b.disabled,'Unavailable: '+label);b.click();return b};
 const set=(e,value)=>{assert(e,'Missing input for '+value);const sel=e instanceof w.HTMLSelectElement;Object.getOwnPropertyDescriptor(sel?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype,'value').set.call(e,String(value));e.dispatchEvent(new w.Event(sel?'change':'input',{bubbles:true}))};
 async function mount(width=360){
  if(frame){allRes.push(...w.performance.getEntriesByType('resource').map(x=>x.name));frame.remove();}
  for(const [k] of records())localStorage.removeItem(k);
  frame=document.createElement('iframe');frame.style.cssText='display:block;width:'+width+'px;height:850px;border:0';frame.title='Test app at '+width+'px';qs('#frames').append(frame);
  if(prod){if(!markup){const r=await fetch('/__qa-release/entry.txt');assert(r.ok,'entry missing');markup=await r.text()}frame.srcdoc=markup;}else frame.src='/';
  await until(()=>frame.contentDocument?.querySelector('#workflow-mode'),'app mounted');
  w=frame.contentWindow;d=frame.contentDocument;w.addEventListener('error',ev=>errors.push(ev.message));w.addEventListener('unhandledrejection',ev=>errors.push(String(ev.reason)));
  capture=[];const blobs=new Map(),orig=w.URL.createObjectURL;
  w.URL.createObjectURL=function(obj){const u=orig.call(this,obj);blobs.set(u,obj);return u};
  d.addEventListener('click',e=>{const link=e.target.closest('a[download]');if(link){e.preventDefault();capture.push({name:link.download,blob:blobs.get(link.href)});}});
 }
 const fits=()=>d.documentElement.scrollWidth<=d.documentElement.clientWidth+1;
 function add(files,selector='#file-input'){const field=fn(selector);assert(field,'Missing '+selector);const dt=new w.DataTransfer();for(const f of files)dt.items.add(f);field.files=dt.files;for(let i=0;i<files.length;i++){if(files[i].webkitRelativePath&&!field.files[i].webkitRelativePath)Object.defineProperty(field.files[i],'webkitRelativePath',{value:files[i].webkitRelativePath});}field.dispatchEvent(new w.Event('change',{bubbles:true}));}
 function drop(...entries){const dt=new w.DataTransfer();
  Object.defineProperty(dt,'items',{value:entries.map(e=>({kind:'file',webkitGetAsEntry:()=>e,getAsFile:()=>null}))});
  Object.defineProperty(dt,'types',{value:['Files']});
  fn('.dropzone').dispatchEvent(new w.DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
 }
 const zip=async()=>{assert(btn('Download ZIP')&&!btn('Download ZIP').disabled,'ZIP not available');const i=capture.length;click('Download ZIP');const z=await until(()=>capture.slice(i).find(x=>x.blob?.type==='application/zip'),'ZIP');return unzipSync(await bytes(z.blob))};
 async function mode(v){set(fn('#workflow-mode'),v);await until(()=>fn('#workflow-mode').value===v,'mode '+v);await pause(35);}
 async function go(){click('Convert all');await until(()=>rows().length&&rows().every(r=>['done','error'].includes(r.dataset.status)),'work finished',55000);}
 async function choosePNG(){click('PNG');await until(()=>btn('PNG')?.getAttribute('aria-pressed')==='true','PNG selection committed');}
 const rowDone=()=>{const r=rows()[0];assert(r?.dataset.status==='done','Wrong row state: '+r?.textContent);return r;};
 const downloadable=r=>variants(r).filter(o=>Boolean(btn(/^Download /,o)&&!btn(/^Download /,o).disabled));
 const getExports=async r=>{const i=capture.length;let n=0;for(const v of downloadable(r)){click(/^Download /,v);n++;}assert(n,'No exported variant');return until(()=>capture.length>=i+n&&capture.slice(i,i+n).every(x=>x.blob)&&capture.slice(i,i+n),'all component outputs');};
 async function maskFirst(){
  click(/^Edit redactions /,rows()[0]);const m=await until(()=>fn('dialog[open]'),'mask editor');await until(()=>btn('Add rectangle',m)&&!btn('Add rectangle',m).disabled,'decoded mask source');
  click('Add rectangle',m);await until(()=>m.querySelector('[data-redaction-box]'),'new mask');click('Save redactions',m);
  await until(()=>!fn('dialog[open]')&&rows()[0].dataset.status==='queued','mask invalidation');
 }
 let before,filesA;
 try{
  await test('Folder chooser is available and keyboard accessible at 360px',async()=>{
   await mount();const f=fn('#folder-input');assert(f&&f.type==='file'&&f.hasAttribute('webkitdirectory'),'No directory-enabled input');
   let opened=0;f.addEventListener('click',e=>{e.preventDefault();opened++});click(/add folder/i);assert(opened===1,'Folder chooser was not invoked');assert(fits(),'Phone workspace overflow');
  });
  await test('Picker imports identically named leaves in different subfolders; ZIP preserves names and pixels',async()=>{
   const fa=await file(fixtureCanvas(),'tile.png'),fb=await file(fixtureCanvas(320,180,'red'),'tile.png');
   Object.defineProperty(fa,'webkitRelativePath',{value:'Game/UI/tile.png'});Object.defineProperty(fb,'webkitRelativePath',{value:'Game/characters/tile.png'});
   add([fa,fb],'#folder-input');await until(()=>rows().length===2,'nested picker files');await choosePNG();await go();const z=await zip();const keys=Object.keys(z);
   assert(keys.length===2&&keys.includes('Game/UI/tile.png')&&keys.includes('Game/characters/tile.png'),'Wrong paths: '+keys);
   assert((await decode(new Blob([z[keys.find(k=>k.includes('/UI/'))]]))).at()[1]>150,'Wrong UI file');assert((await decode(new Blob([z[keys.find(k=>k.includes('/characters/'))]]))).at()[0]>150,'Wrong character file');
   assert(fits(),'Nested paths break phone layout');return keys.join(', ');
  });
  await test('Directory drop walks a nested tree and reads the second reader batch',async()=>{
   await mount();const a=await file(fixtureCanvas(),'icon.png'),b=await file(fixtureCanvas(40,32,'red'),'icon.png');
   drop(directory('Sprites',[directory('Items',[fromEntry(a)])],[directory('Terrain',[directory('Desert',[fromEntry(b)])])]));
   await until(()=>rows().length===2,'nested directory-drop entries');await choosePNG();await go();const z=await zip();
   assert(Object.keys(z).sort().join(',')==='Sprites/Items/icon.png,Sprites/Terrain/Desert/icon.png','Wrong paths: '+Object.keys(z));
   const [tall,short]=await Promise.all([decode(new Blob([z['Sprites/Items/icon.png']])),decode(new Blob([z['Sprites/Terrain/Desert/icon.png']]))]);
   assert(tall.width===320&&short.width===40,'Wrong source image in tree');
  });
  await test('Export set validates sizes, can add/remove a row, and starts with three named outputs',async()=>{
   await mount();await mode('set');
   for(const [i,[s,width,height]] of [['screenshot',1920,1080],['thumbnail',1280,720],['square',1080,1080]].entries()){
    assert(fn('#set-suffix-'+i)?.value===s&&Number(fn('#set-width-'+i)?.value)===width&&Number(fn('#set-height-'+i)?.value)===height,'Wrong preset '+i);
   }
   click('Add output');await until(()=>fn('#set-width-3'),'fourth preset');click(/^Remove output 4\b/);await until(()=>!fn('#set-width-3'),'removed fourth');
   filesA=[await file(fixtureCanvas(),'gallery.png'),await file(fixtureCanvas(320,180,'red'),'other.png')];before=await bytes(filesA[0]);add(filesA);await until(()=>rows().length===2,'two set rows');click('PNG');
   set(fn('#set-width-0'),'0');await until(()=>btn('Convert all').disabled,'invalid exact set');set(fn('#set-width-0'),1920);await until(()=>!btn('Convert all').disabled,'valid set');
   set(fn('#set-fit'),'contain');await pause(20);assert(fits(),'Set editor overflows 360px');
  });
  await test('One run writes all three exact dimensions with transparent square padding; all six ZIP members match downloads',async()=>{
   await go();assert(rows().every(r=>r.dataset.status==='done'),'Set jobs failed: '+rows().map(r=>r.textContent));const z=await zip();assert(Object.keys(z).length===6,'Expected six ZIP members; got '+Object.keys(z));
   const out=await getExports(rowDone());assert(out.length===3,'Expected three downloadable sizes');
   for(const [label,width,height] of [['screenshot',1920,1080],['thumbnail',1280,720],['square',1080,1080]]){
    const key='gallery-'+label+'.png',e=out.find(x=>x.name===key);assert(e?.blob?.type==='image/png'&&equal(await bytes(e.blob),z[key]),'Output mismatch: '+key);
    const im=await decode(e.blob);assert(im.width===width&&im.height===height,'Wrong '+label+' dimensions: '+im.width+'x'+im.height);assert(im.at()[1]>140,'Center pixels incorrect');
    if(label==='square')assert(im.at(.5,.02)[3]===0,'Contain padding not transparent');
   }
   assert(fits(),'Set result overflows 360px');
  });
  await test('Changing a redaction hides every old variant and excludes it from ZIP',async()=>{
   await maskFirst();assert(downloadable(rows()[0]).length===0,'Stale variant visible');const z=await zip(),keys=Object.keys(z);assert(keys.length===3&&keys.every(k=>k.startsWith('other-')),'Stale masked source leaked: '+keys);
  });
  await test('Re-run bakes opaque mask into every size without changing original',async()=>{
   click(/^Convert /,rows()[0]);await until(()=>rows()[0].dataset.status==='done','masked set',40000);
   const z=await zip(),keys=Object.keys(z).filter(k=>k.startsWith('gallery-'));assert(keys.length===3,'Missing masked derivatives');
   for(const k of keys){const im=await decode(new Blob([z[k]]));assert(equal(im.at(),[0,0,0,255]),'Mask not opaque on '+k);}
   assert(equal(before,await bytes(filesA[0])),'Original bytes changed');
  });
  await test('Comparison encodes genuine JPEG and WebP under the same 500 KB ceiling',async()=>{
   await mount();await mode('compare');assert(fn('#compare-budget')?.value==='500','Wrong default budget');
   add([await file(fixtureCanvas(320,180,'noise'),'budget.png')]);await until(()=>rows().length===1,'comparison file');
   set(fn('#compare-budget'),0);await until(()=>btn('Convert all').disabled,'invalid budget disabled');set(fn('#compare-budget'),500);await until(()=>!btn('Convert all').disabled,'500 KB accepted');await go();
   const out=await getExports(rowDone());assert(out.length===2,'Missing format');const dims=[];
   for(const fmt of ['jpeg','webp']){
    const e=out.find(x=>x.blob.type==='image/'+fmt);assert(e&&e.blob.size>100&&e.blob.size<=500000&&signature(await bytes(e.blob),fmt),'Bad '+fmt+' codec/cap');
    const im=await decode(e.blob);dims.push([im.width,im.height].join('x'));assert(im.width===320&&im.height===180,'Unexpected resize for loose cap');
   }
   assert(dims[0]===dims[1],'Formats have different dimensions');return out.map(e=>e.blob.type+': '+e.blob.size+' B').join(', ');
  });
  await test('Compare dialog shows both decoded candidates and restores focus on close',async()=>{
   const r=rowDone(),opener=click(/^Compare JPEG and WebP/i,r),m=await until(()=>fn('dialog[open]'),'paired comparison');
   const imgs=await until(()=>{const els=[...m.querySelectorAll('img')];return els.length>=2&&els.every(i=>i.complete&&i.naturalWidth>0)&&els;},'both candidate images');
   assert(imgs.some(i=>/jpeg/i.test(i.alt))&&imgs.some(i=>/webp/i.test(i.alt)),'Format images lack distinct labels');
   assert(fits()&&m.scrollWidth<=m.clientWidth+1,'Compare preview overflows phone');
   let close=btn(/^close/i,m);assert(close,'Missing close');close.click();await until(()=>!fn('dialog[open]')&&d.activeElement===opener,'focus returns to comparison');
  });
  await test('Exact-size comparison preserves the successful codec when its peer cannot reach the same limit',async()=>{
   await mount();await mode('compare');const toggle=fn('#exact-enabled');assert(toggle,'No exact control in compare mode');toggle.click();
   for(const id of ['#exact-width','#exact-height']){set(await until(()=>fn(id),'compare exact dimension'),128);await pause(35);}
   const budget=fn('#compare-budget');assert(budget,'No compare budget');set(budget,1);
   const sample=await calibration();add([sample]);await until(()=>rows().length===1,'one-sided fixture');await go();
   const r=rowDone(),out=await getExports(r),v=variants(r);assert(v.length===2&&out.length===1,'Expected one encoded candidate and one failed variant: '+r.textContent);
   assert(/target|budget|limit/i.test(v.find(el=>!btn(/^Download /,el))?.textContent||''),'No actionable failed candidate');
   assert(out[0].blob.size<=1000&&signature(await bytes(out[0].blob),out[0].blob.type.endsWith('webp')?'webp':'jpeg'),'Oversized/invalid partial result');
   const keys=Object.keys(await zip());assert(keys.length===1&&keys[0]===out[0].name,'ZIP includes failed or different result');return out[0].blob.type+' '+out[0].blob.size+' B';
  });
  await test('Cancel stops variant work without stale downloads; retry can finish successfully',async()=>{
   await mount();await mode('set');add([await file(fixtureCanvas(768,512,'noise'),'cancel-set.png')]);await until(()=>rows().length===1,'cancel fixture');click('Convert all');
   const cancel=await until(()=>btn('Cancel all'),'cancel available');cancel.click();await until(()=>rows()[0].dataset.status==='cancelled','cancelled row');
   assert(!downloadable(rows()[0]).length&&btn('Download ZIP')?.disabled,'Cancelled outputs leaked');
   await mode('compare');click(/^Retry /,rows()[0]);await until(()=>rows()[0].dataset.status==='done','retry after cancel',25000);assert(downloadable(rowDone()).length===2,'Retry did not produce two candidates');
  });
  await test('Non-ASCII output names retain each variant suffix in the individual download and nested ZIP',async()=>{
   await mount();await mode('set');const source=await file(fixtureCanvas(96,96),'海'.repeat(70)+'.png');
   Object.defineProperty(source,'webkitRelativePath',{value:'Art/UI/'+source.name});add([source],'#folder-input');await until(()=>rows().length===1,'long-name folder import');await go();
   const out=await getExports(rowDone()),z=await zip();assert(Object.keys(z).length===3&&out.length===3,'Lost a long-name variant');
   for(const e of out)assert(/-(screenshot|thumbnail|square)\.(webp|jpg|png)$/.test(e.name)&&equal(z['Art/UI/'+e.name],await bytes(e.blob)),'Renamed or truncated variant: '+e.name);
  });
  await test('Two overlapping directory drops retain both roots with identical names',async()=>{
   await mount();const a=await file(fixtureCanvas(70,66),'icon.png'),b=await file(fixtureCanvas(99,99),'icon.png');
   drop(directory('Game',[fromEntry(a)]));drop(directory('Game',[fromEntry(b)]));await until(()=>rows().length===2,'two overlapping drops');await choosePNG();await go();
   const z=await zip(),keys=Object.keys(z);assert(keys.includes('Game/icon.png')&&keys.includes('Game (2)/icon.png')&&keys.length===2,'Root name collision: '+keys);
   const dims=await Promise.all(keys.map(async k=>(await decode(new Blob([z[k]]))).width));assert(dims.includes(70)&&dims.includes(99),'Wrong source in duplicate roots');
  });
  await test('No app errors, stored filenames, or external resource requests across all scenarios',()=>{
   const urls=allRes.concat(w.performance.getEntriesByType('resource').map(r=>r.name)).filter(n=>/^https?:/.test(n));assert(urls.length&&urls.every(n=>new URL(n).origin===location.origin),'External resource request');assert(urls.every(n=>!/(tile\.png|gallery\.png|budget\.png|cancel-set\.png|Sprites\/Terrain)/i.test(decodeURIComponent(n))),'Private name entered request');
   assert(records().every(([,v])=>!/(tile\.png|gallery\.png|budget\.png|cancel-set\.png|Sprites\/Terrain)/i.test(v)),'Private name saved');assert(!errors.length,'Browser errors: '+errors.join('; '));
  });
 }finally{
  frame?.remove();for(const [k] of records())localStorage.removeItem(k);for(const [k,v] of old)localStorage.setItem(k,v);
  qs('#state').textContent=(fail?'FAILED':'PASSED')+': '+pass+' passed, '+fail+' failed';document.title=(fail?'FAIL':'PASS')+' PixelPress batch QA';
 }
};
async function calibration(){
 for(const n of [4,8,12,16,24,32,48,80]){
  const c=fixtureCanvas(128,128,'stripes',n),oc=new OffscreenCanvas(128,128);oc.getContext('2d').drawImage(c,0,0);
  const blobs=await Promise.all(['image/jpeg','image/webp'].map(type=>oc.convertToBlob({type,quality:.35})));
  if(blobs.filter(b=>b.size<=950).length===1&&blobs.some(b=>b.size>1050))return file(c,'one-sided.png');
 }
 throw Error('Native codecs did not produce a stable one-sided 1 KB fixture');
}
