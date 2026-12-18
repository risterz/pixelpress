// Independent domain and ZIP tests. Node 22.12+ with npm ci; no network or browser required.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {unzipSync} from 'fflate';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'pixelpress-core-'));
let n=0;
async function check(label,fn){await fn();n++;console.log('PASS',label)}
try{
  for(const f of ['lib/header','lib/limits','lib/names','lib/folderZip','lib/target','lib/geometry','hooks/exportSettings','workers/zip.worker']){
    await fs.mkdir(path.dirname(path.join(tmp,f)),{recursive:true});
    const src=await fs.readFile(path.join(root,'src',f+'.ts'),'utf8');
    const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
    await fs.writeFile(path.join(tmp,f+'.js'),outputText);
  }
  await fs.symlink(path.join(root,'node_modules'),path.join(tmp,'node_modules'),'dir');
  const require=createRequire(import.meta.url);
  const {inspectImage}=require(path.join(tmp,'lib/header'));
  const {outputName,distinctName}=require(path.join(tmp,'lib/names'));
  const {parseTargetKB,safePrefix,exportName}=require(path.join(tmp,'hooks/exportSettings'));
  const {validExact,checkedRedactions,exportDrawBox,projectRedaction,MAX_REDACTIONS}=require(path.join(tmp,'lib/geometry'));
  const {encodeUnderTarget,TARGET_MIN_BYTES,TARGET_MAX_BYTES}=require(path.join(tmp,'lib/target'));
  const {MAX_FILES,MAX_ZIP_ENTRIES,MAX_ARCHIVE_BYTES}=require(path.join(tmp,'lib/limits'));
  let reply=[];globalThis.self={postMessage(m){reply.push(m)}};
  require(path.join(tmp,'workers/zip.worker'));
  const runZip=async(results)=>{reply=[];await globalThis.self.onmessage({data:{results}});return reply};
  const file=async(name)=>new Blob([await fs.readFile(path.join(root,'tests/fixtures',name))]);
  for (const fmt of ['jpeg','png','webp']) await check('Real fixture dimensions: '+fmt,async()=>assert.deepEqual(await inspectImage(await file('flat.'+fmt)),{format:fmt,width:7,height:3}));
  for(const fmt of ['png','webp']) await check('Animated images are not silently flattened: '+fmt,async()=>assert.rejects(inspectImage(await file('animation.'+fmt)),/animated/i));
  await check('Empty input actionable error',()=>assert.rejects(inspectImage(new Blob()),/empty/i));
  await check('Damaged input actionable error',()=>assert.rejects(inspectImage(new Blob(['plain text'])),/unsupported|damaged/i));
  await check('File type inferred from contents, not name',async()=>assert.equal((await inspectImage(new File([await file('flat.png')],'photo.jpg',{type:'image/jpeg'}))).format,'png'));
  await check('Valid GIF not admitted by different MIME',async()=>assert.rejects(inspectImage(new Blob(['GIF89a'],{type:'image/png'})),/unsupported|damaged/i));
  await check('Transparent file extension converted to chosen type',()=>assert.equal(outputName('照片.great.png','jpeg'),'照片.great.jpg'));
  await check('Unsafe output characters replaced',()=>assert.equal(outputName('CON?.png','webp'),'CON_.webp'));
  await check('Reserved Windows devices renamed',()=>assert.equal(outputName('NUL.png','jpeg'),'_NUL.jpg'));
  await check('Long output names bounded',()=>assert.ok(Array.from(outputName('a'.repeat(500)+'.png','png')).length<=84));
  await check('Duplicate collision handling handles names case-insensitively',()=>{const used=new Set();assert.equal(distinctName('Photo.png',used),'Photo.png');assert.equal(distinctName('PHOTO.png',used),'PHOTO (2).png');});
  await check('No empty archives',async()=>assert.equal((await runZip([])).at(-1).type,'error'));
  await check('Too many output entries refused before reading input',async()=>{assert.equal(MAX_FILES,200);assert.equal(MAX_ZIP_ENTRIES,1200);const r=(await runZip(Array.from({length:MAX_ZIP_ENTRIES+1},()=>({get blob(){throw Error('read too soon')}})))).at(-1);assert.equal(r.type,'error');assert.match(r.message,/1 to 1200 finished outputs/)});
  await check('Archive input cap checked before reading chunks',async()=>assert.equal((await runZip([{blob:{size:MAX_ARCHIVE_BYTES+1}}])).at(-1).type,'error'));
  await check('ZIP archive byte fidelity, Unicode naming, progress for 105 results',async()=>{
    const input=new Blob([await file('flat.png')],{type:'image/png'}),source=new Uint8Array(await input.arrayBuffer());
    const result=await runZip(Array.from({length:105},(_,i)=>({name:i<2?'Mélati.png':('图像'+i+'.png'),blob:input,width:7,height:3})));
    assert.equal(result.filter(r=>r.type==='progress').length,105);assert.equal(result.at(-1).type,'done');assert.equal(result.at(-1).result.type,'application/zip');
    const contents=unzipSync(new Uint8Array(await result.at(-1).result.arrayBuffer()));assert.equal(Object.keys(contents).length,105);for(const name of ['Mélati.png','Mélati (2).png','图像100.png'])assert.deepEqual(contents[name],source);
  });

  const model=(size)=>new Blob([new Uint8Array(Math.ceil(size))]);
  const search=(format,edge,quality,targetBytes,codec,tries=[])=>encodeUnderTarget({format,initialEdge:edge,quality,targetBytes},async(ew,eq)=>{ tries.push([ew,eq]); return model(codec(ew,eq)); });
  await check('Exact decimal KB boundaries and an exact cap accepted once',async()=>{
    const trials=[];
    assert.equal(TARGET_MIN_BYTES,1000);assert.equal(TARGET_MAX_BYTES,32000000);
    const v=await search('jpeg',300,.83,500000,()=>500000,trials);
    assert.equal(v.blob.size,500000);assert.deepEqual(trials,[[300,.83]]);
  });
  await check('Quality is reduced before resolution and never exceeds the configured maximum',async()=>{
    const trials=[];
    const v=await search('webp',500,.9,290000,(edge,q)=>edge*edge*(.4+q),trials);
    assert.equal(v.edge,500);assert.ok(v.quality>.35&&v.quality<=.9&&v.blob.size<=290000);
    assert.ok(trials.every(([e,q])=>e===500&&q<=.9));
  });
  await check('PNG exact-byte search is bounded, never uses quality or upscales',async()=>{
    const trials=[];
    const v=await search('png',500,.9,80000,e=>e*e*3+30,trials);
    assert.ok(v.edge<500&&v.edge>=64&&v.blob.size<=80000);
    assert.ok(trials.length<=18&&trials.every(([e,q])=>e<=500&&q===undefined));
  });
  await check('Irregular codec sizes cannot return a blob above target',async()=>{
    const trials=[];
    const v=await search('jpeg',511,.94,14000,(e,q)=>e*e*(q+.2)+(e%7===0?50000:0),trials);
    assert.ok(v.edge<=511&&v.blob.size<=14000);
    assert.ok(trials.length<=20&&trials.every(([e,q])=>e<=511&&q<=.94));
  });
  await check('Impossible target bounded at small native dimensions; reports failure',async()=>{
    const trials=[];
    await assert.rejects(search('png',31,.94,1000,()=>1500,trials),/could not reach this file-size target/i);
    assert.deepEqual(trials,[[31,undefined]]);
  });
  await check('Encoder errors propagate instead of being presented as successful caps',async()=>{
    const error = Error('codec unavailable');
    await assert.rejects(encodeUnderTarget({format:'webp',initialEdge:500,quality:.94,targetBytes:1000},async()=>{throw error}),e=>e===error);
  });

  await check('KB parser maps exactly 500 KB to 500,000 bytes and rejects invalid settings',()=>{
    assert.equal(parseTargetKB('500'),500000);assert.equal(parseTargetKB('32000'),32000000);
    for(const bad of ['', '0','32001','-4','.2','2.5','Infinity','2e3'])assert.equal(parseTargetKB(bad),undefined);
  });
  await check('Rename prefix strips path punctuation and controls; bounds and fallback',()=>{
    assert.equal(safePrefix(' ../bad:*?\\name '),'bad-name');
    assert.equal(safePrefix('\u200e／'), 'image');
    assert.equal(safePrefix('NUL.txt'),'image-NUL.txt');
    assert.ok(new TextEncoder().encode(safePrefix('😀'.repeat(300))).length<=120);
  });
  await check('Renamed extension uses actual codec and missing slots do not renumber',()=>{
    const r={name:'original.png',blob:new Blob(['irrelevant'],{type:'image/jpeg'}),width:1,height:1};
    const prefix=safePrefix('travel');
    assert.equal(exportName(r,1,prefix),'travel-001.jpg');
    assert.equal(exportName(r,3,prefix),'travel-003.jpg');
    assert.equal(exportName(r,3),'original.png');
    assert.equal(r.name,'original.png');
  });

  await check('Exact bounds reject fractional, small, oversized or unsupported requests',()=>{
    assert.ok(validExact({width:64,height:4096,mode:'cover'}));
    assert.ok(validExact({width:4096,height:64,mode:'contain'}));
    for(const bad of [null,{width:63,height:64,mode:'contain'},{width:64.1,height:64,mode:'cover'},{width:64,height:4097,mode:'cover'},{width:64,height:64,mode:'stretch'}])assert.ok(!validExact(bad));
  });
  await check('Centered cover and contain use one uniform scale',()=>{
    assert.deepEqual(exportDrawBox(320,192,128,192,'cover'),{x:-96,y:0,width:320,height:192});
    const box=exportDrawBox(320,192,192,192,'contain');
    assert.equal(box.width,192);assert.ok(Math.abs(box.height-115.2)<1e-8);assert.ok(Math.abs(box.y-38.4)<1e-8);
  });
  await check('Projection removes fully cropped regions and clips adjacent opaque coverage',()=>{
    const cover=exportDrawBox(320,192,128,192,'cover');
    assert.equal(projectRedaction({x:0,y:.1,width:.2,height:.2},cover,128,192),null);
    const sub=projectRedaction({x:.4,y:.25,width:.2,height:.25},cover,128,192);
    assert.ok(sub.x<=32&&sub.x+sub.width>=96&&sub.y<=48&&sub.y+sub.height>=96);
  });
  await check('Contain-edge redaction stays in bitmap footprint and padding remains free',()=>{
    const d=exportDrawBox(320,192,192,192,'contain');
    const r=projectRedaction({x:0,y:0,width:1,height:1},d,192,192);
    assert.deepEqual(r,{x:0,y:38,width:192,height:116});
  });
  await check('Invalid and excessive masks reject instead of being silently skipped',()=>{
    const legal={x:0,y:0,width:1,height:1};
    assert.equal(checkedRedactions(Array.from({length:MAX_REDACTIONS},()=>legal)).length,24);
    for(const bad of [null,[{...legal,width:0}],[{...legal,x:-1}],[{...legal,y:.99}],Array.from({length:25},()=>legal)])assert.throws(()=>checkedRedactions(bad),/redactions are invalid/i);
  });
  console.log('PASS',n,'groups total');
} finally {await fs.rm(tmp,{recursive:true,force:true});}
