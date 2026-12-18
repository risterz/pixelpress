import { unzipSync } from 'fflate';
import { convertImage } from '../src/lib/index.ts';

const $ = s => document.querySelector(s);
const assert = (pass, text) => { if (!pass) throw new Error(text); };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(get, reason, limit = 16000) {
  const start = performance.now();
  while (performance.now() - start < limit) { const res = get(); if (res) return res; await wait(30); }
  throw Error('Timed out: ' + reason);
}
async function rejects(work, expected) {
  try { await work; } catch (e) { assert(expected.test(String(e)), 'Unexpected failure: ' + e); return; }
  throw Error('Expected an error, got an output');
}
const base = { format: 'png', quality: .93, maxEdge: 0 };
const expected = { red:[207,25,37,255], green:[19,186,63,255], blue:[28,62,220,255], orange:[243,137,31,255], black:[0,0,0,255], white:[255,255,255,255], clear:[0,0,0,0] };
async function makeFile(name = 'rainbow-fixture-local.png', type = 'bands') {
  const c = document.createElement('canvas'); c.width=320;c.height=192;
  const x = c.getContext('2d');
  function fill([r,g,b],a,bx,w,h) { x.fillStyle = 'rgb('+r+','+g+','+b+')'; x.fillRect(a,bx,w,h); }
  if (type === 'noise') {
    const im=x.createImageData(c.width,c.height); let rnd=0xb617351f;
    for(let i=0;i<im.data.length;i+=4){rnd^=rnd<<13;rnd^=rnd>>>17;rnd^=rnd<<5;im.data.set([rnd&255,rnd>>>8&255,rnd>>>16&255,255],i);}
    x.putImageData(im,0,0);
  } else {
    fill(expected.red,0,0,80,192);fill(expected.green,80,0,160,192);fill(expected.blue,240,0,80,192);
    fill(expected.orange,146,142,28,50);
    if(type==='clear')x.clearRect(0,0,80,72);
  }
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));
  return new File([blob],name,{type:'image/png'});
}
async function decoded(blob) {
  const b=await createImageBitmap(blob), c=new OffscreenCanvas(b.width,b.height), x=c.getContext('2d');
  x.drawImage(b,0,0);b.close();
  return { width:c.width,height:c.height, at:(a,b)=>Array.from(x.getImageData(a,b,1,1).data) };
}
function color(p,a,b,key,tolerance=0) {
  const value=p.at(a,b);const want=expected[key];
  assert(value.every((channel,i)=>Math.abs(channel-want[i])<=tolerance),
    key+' expected at '+a+','+b+', got '+value.join(','));
}
function shape(res,img,w,h,mime) {
  assert(res.width===w&&res.height===h&&img.width===w&&img.height===h&&res.blob.type===mime,
    'Expected '+w+'×'+h+' '+mime+'; got '+img.width+'×'+img.height+' '+res.blob.type);
}
function same(a,b){return Boolean(a&&b&&a.length===b.length&&a.every((v,i)=>v===b[i]));}
const bytes=async blob=>new Uint8Array(await blob.arrayBuffer());
const prefKey='pixelpress:preferences:v1';
function appDriver(frame) {
  const w=frame.contentWindow,d=frame.contentDocument;
  const sel=(css)=>d.querySelector(css);
  const label=(name,root=d)=>[...root.querySelectorAll('label')].find(l=>l.textContent.trim()===name || l.textContent.trim().startsWith(name+'\n'))?.control
    || root.querySelector('[aria-label="'+name+'"]');
  const btn=(name,root=d)=>[...root.querySelectorAll('button')].find(b=>{
    const raw=(b.getAttribute('aria-label')||b.textContent).trim();
    return typeof name==='string'?raw===name:name.test(raw);
  });
  const set=(input,value)=>{
    assert(input,'Setting field missing');
    const proto=input instanceof w.HTMLSelectElement?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(input,value);
    input.dispatchEvent(new w.Event(input instanceof w.HTMLSelectElement?'change':'input',{bubbles:true}));
  };
  const click=(name,root=d)=>{const b=btn(name,root);assert(b&&!b.disabled,'Unavailable button: '+name);b.click();return b;};
  const add=files=>{
    const fi=sel('#file-input'), dt=new w.DataTransfer();
    for(const f of files)dt.items.add(f);
    fi.files=dt.files;fi.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  const capture=()=>{
    const made=new Map(), values=[], create=w.URL.createObjectURL;
    w.URL.createObjectURL=object=>{const url=create.call(w.URL,object);made.set(url,object);return url;};
    const visit=e=>{const a=e.target.closest('a[download]');if(a){e.preventDefault();values.push({name:a.download,blob:made.get(a.href)});}};
    d.addEventListener('click',visit);
    return { values, close(){d.removeEventListener('click',visit);w.URL.createObjectURL=create;} };
  };
  return {w,d,sel,label,btn,set,click,add,capture,rows:()=>[...d.querySelectorAll('[data-file-row]')],fits:()=>d.documentElement.scrollWidth<=d.documentElement.clientWidth+1};
}

$('#run').onclick=async()=>{
  $('#run').disabled=true;
  let passed=0,failed=0,app,frame,markup;
  const retiredResources=[];
  const existingPrefs=localStorage.getItem(prefKey);
  const oldRecords=new Map(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k?.startsWith('pixelpress:')).map(k=>[k,localStorage.getItem(k)]));
  for(const key of oldRecords.keys())localStorage.removeItem(key);
  const test=async(name,fn)=>{
    try{const note=await fn();passed++;$('#log').textContent+='PASS '+name+(note?' ('+note+')':'')+'\n';}
    catch(e){failed++;$('#log').textContent+='FAIL '+name+': '+e.message+'\n';}
    $('#state').textContent=passed+' passed, '+failed+' failed';
  };
  const prod=new URL(location.href).searchParams.has('release');
  const fit=(width,height,mode)=>({width,height,mode});
  let source,backup;
  async function load(){
    if(frame){
      if(app)retiredResources.push(...app.w.performance.getEntriesByType('resource').map(r=>r.name));
      frame.remove();
    }
    frame=document.createElement('iframe');frame.title='PixelPress studio at 360px';
    frame.style.cssText='display:block;width:360px;height:900px;border:0';
    $('#frames').append(frame);
    if(prod){
      if(!markup){const r=await fetch('/__qa-release/entry.txt');assert(r.ok,'Production entry missing');markup=await r.text();}
      frame.srcdoc=markup;
    }else frame.src='/';
    await until(()=>frame.contentDocument?.querySelector('#file-input'),'release app mounted');
    app=appDriver(frame);
  }
  async function openMask(row=app.rows()[0]){
    const restore=app.click(/^Edit redactions /,row);
    const modal=await until(()=>app.sel('dialog[open]'),'redaction editor open');
    assert(/redact image/i.test(modal.textContent),'Wrong dialog');
    await until(()=>modal.querySelector('[data-redaction-image]')?.getBoundingClientRect().width>0&&!app.btn('Add rectangle',modal)?.disabled,'rendered and editable image box');
    return {modal,restore};
  }
  function stored(){return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(k=>k?.startsWith('pixelpress:')).map(k=>[k,localStorage.getItem(k)]);}
  try{
    source=await makeFile();backup=await bytes(source);
    await test('Cover crops centered and does not stretch, despite Max Edge',async()=>{
      const r=await convertImage(source,{...base,maxEdge:64,exact:fit(128,192,'cover')});
      const p=await decoded(r.blob);shape(r,p,128,192,'image/png');
      color(p,5,50,'green');color(p,123,50,'green');color(p,64,160,'orange');color(p,38,160,'green');
    });
    for(const format of ['png','jpeg','webp'])await test(format.toUpperCase()+' contain padding, colors and no stretch',async()=>{
      const r=await convertImage(source,{...base,format,exact:fit(192,192,'contain')});
      const p=await decoded(r.blob);shape(r,p,192,192,'image/'+format);
      color(p,96,8,format==='jpeg'?'white':'clear',format==='jpeg'?7:0);
      color(p,96,177,format==='jpeg'?'white':'clear',format==='jpeg'?7:0);
      for(const [a,key] of [[14,'red'],[80,'green'],[170,'blue']])color(p,a,75,key,format==='png'?0:23);
    });
    await test('Exact can upscale and preserves dimensions under a successful cap',async()=>{
      const r=await convertImage(source,{...base,format:'jpeg',exact:fit(400,240,'contain'),targetBytes:22000});
      const p=await decoded(r.blob);shape(r,p,400,240,'image/jpeg');
      assert(r.blob.size<=22000,'Cap exceeded');return r.blob.size+' / 22,000 B';
    });
    await test('Unattainable exact PNG cap never silently shrinks',async()=>{
      await rejects(convertImage(await makeFile('studio-noise.png','noise'),{...base,exact:fit(256,256,'cover'),targetBytes:1000}),/target|fit/i);
    });
    await test('PNG redaction projects original rectangle through centered crop',async()=>{
      const r=await convertImage(source,{...base,exact:fit(128,192,'cover'),redactions:[{x:.4,y:.25,width:.2,height:.25}]});
      const p=await decoded(r.blob);shape(r,p,128,192,'image/png');
      color(p,64,56,'black');color(p,34,91,'black');color(p,15,56,'green');color(p,64,125,'green');
    });
    await test('JPEG redaction through contain on full-opacity baked output',async()=>{
      const r=await convertImage(source,{...base,format:'jpeg',exact:fit(192,192,'contain'),redactions:[{x:.3,y:.1,width:.25,height:.4}]});
      const p=await decoded(r.blob);shape(r,p,192,192,'image/jpeg');
      color(p,83,70,'black',12);color(p,20,70,'red',20);color(p,173,70,'blue',20);color(p,83,16,'white',6);
    });
    await test('Masks over transparent PNG source pixels bake opaque black',async()=>{
      const r=await convertImage(await makeFile('transparent-local.png','clear'),{...base,redactions:[{x:.05,y:.05,width:.1,height:.15}]});
      const p=await decoded(r.blob);shape(r,p,320,192,'image/png');
      color(p,25,28,'black');color(p,6,7,'clear');color(p,150,50,'green');
    });
    await test('EXIF rotation 6 redacts visible orientation not raw coordinates',async()=>{
      const response=await fetch('/tests/fixtures/rotated-exif6.jpeg');assert(response.ok,'Rotation fixture unavailable');
      const f=new File([await response.blob()],'synthetic-exif.jpg',{type:'image/jpeg'});
      const r=await convertImage(f,{...base,redactions:[{x:0,y:.1,width:.3,height:.25}]});
      const p=await decoded(r.blob);shape(r,p,80,120,'image/png');
      color(p,8,22,'black');color(p,60,22,'red',12);color(p,10,95,'green',12);
    });
    await test('Original source remains unchanged',async()=>assert(source.name==='rainbow-fixture-local.png'&&same(backup,await bytes(source)),'Source file changed'));
    await test('Production exact inputs and invalid draft gate at 360px',async()=>{
      await load();
      assert(!localStorage.getItem('pixelpress:recipes:v1'),'A new session wrote recipes without Save');
      app.click('PNG');
      await until(()=>app.btn('PNG').getAttribute('aria-pressed')==='true','PNG selected');
      app.sel('#exact-enabled').click();
      const width=await until(()=>app.sel('#exact-width'),'visible exact fields');
      assert(width.value==='1080'&&app.sel('#exact-height').value==='1080','wrong default exact dimensions');
      app.add([source,new File([source],'untouched-local.png',{type:'image/png'})]);
      await until(()=>app.rows().length===2,'present two rows');
      app.set(width,'1');
      await until(()=>app.btn('Convert all')?.disabled&&app.btn(/^Convert /,app.rows()[0])?.disabled,'invalid width blocks batch and row');
      app.set(width,'128');
      await until(()=>!app.btn('Convert all')?.disabled,'valid width re-enables');
      app.set(app.sel('#exact-height'),'192');
      await until(()=>JSON.parse(localStorage.getItem(prefKey))?.settings?.exact?.height===192,'exact height committed');
      assert(app.fits(),'Exact inputs overflow 360px '+app.d.documentElement.scrollWidth+'/'+app.d.documentElement.clientWidth);
      app.click('Convert all');
      await until(()=>app.rows().every(r=>r.dataset.status==='done'),'both original results');
      assert(app.fits(),'Exact results overflow phone width');
    });
    await test('Invalid cap or dimensions cannot queue a run; old unchanged exports remain',async()=>{
      const exactWidth=app.sel('#exact-width');
      app.set(exactWidth,'1');
      await until(()=>app.btn(/^Retry /,app.rows()[0])?.disabled,'invalid exact disables retry');
      assert(app.btn(/^Download /,app.rows()[0])&&!app.btn(/^Download /,app.rows()[0]).disabled,'valid prior export lost due to draft exact input');
      app.set(exactWidth,'128');
      await until(()=>!app.btn(/^Retry /,app.rows()[0])?.disabled,'corrected exact permits retry');
      app.sel('#target-enabled').click();
      const target=await until(()=>app.sel('#target-size'),'target field visible');
      app.set(target,'0');
      await until(()=>app.btn(/^Retry /,app.rows()[0])?.disabled,'invalid cap gates retry');
      assert(app.rows().every(r=>r.dataset.status==='done'),'Changed draft mutated finished outputs');
      app.sel('#target-enabled').click();
      await until(()=>!app.sel('#target-size'),'target mode disabled');
    });
    await test('Cancel/escape discard redaction drafts and restore opener focus',async()=>{
      const first=await openMask();
      app.click('Add rectangle',first.modal);
      await until(()=>first.modal.querySelectorAll('[data-redaction-box]').length===1,'unsaved draft only');
      app.click('Cancel',first.modal);
      await until(()=>!app.sel('dialog[open]')&&app.d.activeElement===first.restore,'cancel and focus return');
      assert(app.rows()[0].dataset.status==='done'&&app.btn(/^Preview /,app.rows()[0]),'cancel removed existing result');
      const second=await openMask();
      assert(second.modal.querySelectorAll('[data-redaction-box]').length===0,'Cancel committed the draft');
      app.click('Add rectangle',second.modal);
      await until(()=>second.modal.querySelector('[data-redaction-box]'),'unsaved Escape draft');
      if(typeof second.modal.requestClose==='function')second.modal.requestClose();
      else second.modal.dispatchEvent(new app.w.Event('cancel',{cancelable:true}));
      await until(()=>!app.sel('dialog[open]')&&app.d.activeElement===second.restore,'Escape native cancel and focus return');
      const third=await openMask();
      assert(!third.modal.querySelector('[data-redaction-box]'),'Escape committed a draft');
      app.click('Save redactions',third.modal);
      await until(()=>!app.sel('dialog[open]'),'unchanged Save closes');
      assert(app.rows()[0].dataset.status==='done'&&app.btn(/^Download /,app.rows()[0]),'Unchanged Save unnecessarily invalidated the result');
    });
    await test('Committed mask invalidates that result and excludes it from ZIP',async()=>{
      const {modal,restore}=await openMask();
      app.click('Add rectangle',modal);
      await until(()=>modal.querySelector('[data-redaction-box]'),'default rectangle');
      const setRect=async(label,value)=>{
        const input=await until(()=>app.label(label,modal),'numeric '+label);
        app.set(input,value);
        await until(()=>Math.abs(Number(input.value)-Number(value))<=.15,label+' changed');
        await wait(30);
      };
      await setRect('Left (%)','40');await setRect('Top (%)','25');await setRect('Width (%)','20');await setRect('Height (%)','25');
      assert(app.fits()&&modal.scrollWidth<=modal.clientWidth+1,'Redaction dialog overflows at 360px');
      app.click('Save redactions',modal);
      await until(()=>!app.sel('dialog[open]')&&app.rows()[0].dataset.status==='queued'&&app.d.activeElement===restore,'invalidated and returned focus');
      assert(!app.btn(/^Download /,app.rows()[0])&&!app.btn(/^Preview /,app.rows()[0]),'Stale individual export or preview exposed');
      assert(app.rows()[1].dataset.status==='done','Changing one mask invalidated unrelated finished image');
      const c=app.capture();
      try{
        app.click('Download ZIP');
        const exportItem=await until(()=>c.values.find(v=>v.blob?.type==='application/zip'),'ZIP after change');
        const archive=unzipSync(await bytes(exportItem.blob));
        assert(Object.keys(archive).join(',')==='untouched-local.png','Stale redacted source still present in ZIP');
      }finally{c.close();}
    });
    await test('Reconverted queue result bakes projected mask and matches ZIP bytes',async()=>{
      app.click(/^Convert /,app.rows()[0]);
      await until(()=>app.rows()[0].dataset.status==='done','masked reconversion');
      const c=app.capture();
      try{
        app.click(/^Download /,app.rows()[0]);app.click('Download ZIP');
        const individual=await until(()=>c.values.find(v=>v.blob?.type==='image/png'),'masked PNG download');
        const z=await until(()=>c.values.find(v=>v.blob?.type==='application/zip'),'masked ZIP download');
        const actual=await decoded(individual.blob);
        assert(actual.width===128&&actual.height===192,'Wrong exact export dimensions');
        color(actual,64,56,'black');color(actual,34,91,'black');color(actual,15,56,'green');color(actual,64,125,'green');
        const archive=unzipSync(await bytes(z.blob));
        assert(Object.keys(archive).length===2&&same(archive[individual.name],await bytes(individual.blob)),'ZIP does not contain exact masked individual bytes');
      }finally{c.close();}
    });
    await test('Saving a recipe is opt-in and stores settings, never filenames/masks',async()=>{
      const key='pixelpress:recipes:v1';
      assert(localStorage.getItem(key)===null,'Recipe data written automatically');
      app.set(app.sel('#recipe-name'),'Studio portrait');
      await until(()=>!app.btn('Save recipe')?.disabled,'valid recipe name enables Save');
      app.click('Save recipe');
      const recipe=await until(()=>JSON.parse(localStorage.getItem(key))?.recipes?.[0],'saved recipe');
      assert(recipe.name==='Studio portrait'&&recipe.settings.format==='png'&&recipe.settings.exact.width===128&&recipe.settings.exact.height===192&&recipe.settings.exact.mode==='cover','Wrong saved settings');
      assert(Object.keys(recipe.settings).every(k=>['format','quality','maxEdge','exact','targetBytes'].includes(k)),'Recipe retained unapproved field');
      assert(stored().every(([,record])=>!/(rainbow-fixture|untouched-local|redactions|data:image)/i.test(record)),'Private filenames/masks entered local storage');
    });
    await test('Removing the mask invalidates the opaque result, reconvert restores pixels',async()=>{
      const {modal}=await openMask();
      app.click('Clear rectangles',modal);
      await until(()=>!modal.querySelector('[data-redaction-box]'),'mask deletion staged');
      app.click('Save redactions',modal);
      await until(()=>app.rows()[0].dataset.status==='queued','deleted mask invalidates export');
      assert(!app.btn(/^Download /,app.rows()[0]),'Old opaque result still offered');
      app.click(/^Convert /,app.rows()[0]);
      await until(()=>app.rows()[0].dataset.status==='done','unmasked reconversion');
      const c=app.capture();
      try{
        app.click(/^Download /,app.rows()[0]);
        const exp=await until(()=>c.values.find(v=>v.blob?.type==='image/png'),'unmasked download');
        color(await decoded(exp.blob),64,56,'green');
      }finally{c.close();}
    });
    await test('Recipe survives reload/apply, then delete persists',async()=>{
      await load();
      assert(app.rows().length===0,'Original files persisted beyond reload');
      const recipe=app.sel('#saved-recipe');
      assert(Array.from(recipe.options).some(o=>o.value==='Studio portrait'),'Saved recipe missing after reload');
      app.click('JPEG');
      await until(()=>app.btn('JPEG')?.getAttribute('aria-pressed')==='true','changed format');
      const width=app.sel('#exact-width');
      app.set(width,'');
      await until(()=>width.getAttribute('aria-invalid')==='true','invalid exact draft before applying');
      app.sel('#target-enabled').click();
      const target=await until(()=>app.sel('#target-size'),'cap field');
      app.set(target,'');
      await until(()=>target.getAttribute('aria-invalid')==='true','invalid cap draft before applying');
      app.set(recipe,'Studio portrait');
      await until(()=>!app.btn('Apply recipe')?.disabled,'saved recipe selected');
      app.click('Apply recipe');
      await until(()=>app.btn('PNG')?.getAttribute('aria-pressed')==='true','recipe applied');
      assert(app.sel('#exact-width')?.value==='128'&&app.sel('#exact-height')?.value==='192'&&app.sel('#exact-fit')?.value==='cover'&&!app.sel('#target-size'),'Recipe restored wrong dimensions or cap draft');
      app.click('Delete recipe');
      const confirm=app.sel('dialog[open]');
      if(confirm&&app.btn(/Delete/,confirm))app.click(/Delete/,confirm);
      await until(()=>!JSON.parse(localStorage.getItem('pixelpress:recipes:v1')||'null')?.recipes?.length,'recipe removed from store');
      await load();
      assert(!app.sel('#saved-recipe')||!Array.from(app.sel('#saved-recipe').options).some(o=>o.value==='Studio portrait'),'Recipe returned after reload');
    });
    await test('Corrupt recipe JSON does not block app or retain corrupt input',async()=>{
      localStorage.setItem('pixelpress:recipes:v1','{broken and deliberately not JSON');
      await load();
      assert(app.rows().length===0&&app.fits(),'Corrupt recipe state broke the workspace');
      const picker=app.sel('#saved-recipe');
      assert((!picker||Array.from(picker.options).every(o=>!o.value))&&/some saved recipes could not be read/i.test(app.d.body.textContent),'Corrupt entry appeared as a recipe or warning missing');
      app.set(app.sel('#recipe-name'),'After corruption');
      await until(()=>!app.btn('Save recipe')?.disabled,'save usable after corrupt record');
      app.click('Save recipe');
      await until(()=>{try{return JSON.parse(localStorage.getItem('pixelpress:recipes:v1'))?.recipes?.[0]?.name==='After corruption';}catch{return false;}},'new save replaces corrupt record');
    });
    await test('App resource requests do not send filenames or contact other origins',()=>{
      const urls=retiredResources.concat([performance,app.w.performance].flatMap(p=>p.getEntriesByType('resource').map(r=>r.name))).filter(n=>/^https?:/.test(n));
      assert(urls.length>0&&urls.every(n=>new URL(n).origin===location.origin),'External source requested');
      assert(urls.every(n=>!/(rainbow-fixture-local|untouched-local|studio-noise|transparent-local|After corruption)/i.test(decodeURIComponent(n))),'Private names in HTTP requests');
    });
    $('#escape').disabled=false;
    $('#escape').onclick=async()=>{
      if(!app.rows().length){app.add([source]);await until(()=>app.rows().length,'manual fixture');}
      const {modal,restore}=await openMask();
      app.click('Add rectangle',modal);
      $('#key-state').textContent='Draft added; press Escape';
      const monitor=new app.w.MutationObserver(()=>{
        if(!app.sel('dialog[open]')){
          monitor.disconnect();$('#key-state').textContent=app.d.activeElement===restore?'Closed; focus returned':'Closed but focus did not return';
        }
      });
      monitor.observe(app.d.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
    };
  }catch(e){failed++;$('#log').textContent+='FAIL Setup: '+e.message+'\n';}
  finally{
    for(const [key] of stored())localStorage.removeItem(key);
    for(const [key,record] of oldRecords)localStorage.setItem(key,record);
    if(existingPrefs===null)localStorage.removeItem(prefKey);
    $('#state').textContent=(failed?'FAILED':'PASSED')+': '+passed+' passed, '+failed+' failed';
    document.title=(failed?'FAIL':'PASS')+' PixelPress 1.2 release QA';
  }
};
