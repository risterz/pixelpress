// Run with node tests/folders.mjs after npm ci. Uses real Files and ZIP bytes plus
// a deterministic directory reader for multi-batch browser traversal boundaries.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import ts from 'typescript'
import {unzipSync} from 'fflate'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'pixelpress-folders-'))
let total=0
const check=async(name,fn)=>{await fn();total++;console.log('PASS',name)}
try{
  for(const f of ['lib/folders','lib/folderZip','lib/names','lib/limits','workers/zip.worker']){
    await fs.mkdir(path.join(tmp,path.dirname(f)),{recursive:true})
    const source=await fs.readFile(path.join(root,'src',f+'.ts'),'utf8')
    await fs.writeFile(path.join(tmp,f+'.js'),ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)
  }
  await fs.symlink(path.join(root,'node_modules'),path.join(tmp,'node_modules'),'dir')
  const require=createRequire(import.meta.url)
  const {readFolderSelection:pick,readDroppedImages:drop}=require(path.join(tmp,'lib/folders.js'))
  const {zipOutputNames:paths}=require(path.join(tmp,'lib/folderZip.js'))
  const {MAX_FILES,MAX_ZIP_ENTRIES}=require(path.join(tmp,'lib/limits.js'))
  const file=(name,rel,src='image')=>{const f=new File([src],name);if(rel!==undefined)Object.defineProperty(f,'webkitRelativePath',{value:rel});return f}
  const fentry=f=>({isFile:true,isDirectory:false,name:f.name,file(ok){ok(f)}})
  const de=(name,batches)=>({isDirectory:true,isFile:false,name,createReader(){let n=0;return {readEntries(ok){ok(batches[n++]??[])}}}})
  const dt=(...entries)=>({items:entries.map(entry=>({kind:'file',webkitGetAsEntry:()=>entry})),files:[]})
  const item=(name,parts,id='a')=>({name,format:'webp',folder:parts&&{rootId:id,parts}})
  await check('Picker retains selected root, nested names and source bytes, skips non-images',()=>{
    const f=file('帧.png','Game/UI/帧.png'),r=pick([f,file('info.md','Game/UI/info.md')])
    assert.equal(r.images[0].file,f);assert.deepEqual(r.images[0].folder.parts,['Game','UI']);assert.match(r.notice,/1 non-image file skipped/)
  })
  await check('Two imports of a same-named root keep distinct identities',()=>{
    const f=file('a.png','Game/UI/a.png');assert.notEqual(pick([f]).images[0].folder.rootId,pick([f]).images[0].folder.rootId)
  })
  await check('Invalid, stripped or over-deep picker paths are not quietly flattened',()=>{
    const invalid=['/a.png','a.png','Game/../a.png','Game/./a.png','Game//a.png','Game/b.png','d/'.repeat(17)+'a.png']
    for(const p of invalid){const r=pick([file('a.png',p)]);assert.equal(r.images.length,0);assert.match(r.notice,/unsupported path/)}
  })
  await check('Folder picker stops at 200 supported images without visiting extra records',()=>{
    const f=file('a.png','Game/a.png'),files=new Proxy({length:100_000},{get(t,k){if(k==='length')return t.length;assert.ok(Number(k)<MAX_FILES);return f}})
    const r=pick(files);assert.equal(r.images.length,MAX_FILES);assert.match(r.notice,/200 images/)
  })
  await check('Folder picker caps scan of non-images',()=>{
    const f=file('text.md','Game/text.md'),files=new Proxy({length:100_000},{get(t,k){if(k==='length')return t.length;assert.ok(Number(k)<10_000);return f}})
    const r=pick(files);assert.equal(r.images.length,0);assert.match(r.notice,/10,000 entries/)
  })
  await check('Drag/drop reads all native batches and keeps both nested and loose images',async()=>{
    let alive=true
    const frames=Array.from({length:103},(_,i)=>fentry(file('frame'+i+'.png')))
    const ref=dt(de('Game',[[de('UI',[frames.slice(0,100),frames.slice(100)])]]),fentry(file('loose.png')))
    for(const i of ref.items){const get=i.webkitGetAsEntry;i.webkitGetAsEntry=()=>{assert.ok(alive);return get()}}
    const p=drop(ref);alive=false
    const r=await p;assert.equal(r.images.length,104);assert.deepEqual(r.images[102].folder.parts,['Game','UI']);assert.equal(r.images[103].folder,undefined)
  })
  await check('Unbounded directory reader obeys scan limit after at most 10,000 records',async()=>{
    let calls=0
    const entry={isDirectory:true,name:'Assets',createReader(){return {readEntries(ok){calls++;ok([fentry(file('a.txt'))])}}}}
    const r=await drop(dt(entry));assert.equal(r.images.length,0);assert.match(r.notice,/10,000 entries/);assert.ok(calls<=10000)
  })
  await check('Unreadable subtree does not hide a valid sibling; ordinary flat drop works',async()=>{
    const r=await drop(dt(de('Game',[[{isDirectory:true,name:'bad',createReader(){throw Error('unreadable')}},fentry(file('x.webp'))]])))
    assert.equal(r.images.length,1);assert.match(r.notice,/unreadable/)
    const flat=await drop({items:[],files:[file('x.webp')]});assert.equal(flat.images[0].folder,undefined)
  })
  await check('Repeated folders, case-fold collisions and file-versus-directory collisions all stay unique',()=>{
    const r=paths([item('Logo.png',['Game','UI']),item('logo.png',['Game','UI']),item('Logo.png',['Game','ui']),item('logo.png',['Game','UI'],'second'),item('ui.webp',['Game']),item('x.png',['Game','ui.webp'])])
    assert.deepEqual(r,['Game/UI/Logo.webp','Game/UI/logo (2).webp','Game/ui (2)/Logo.webp','Game (2)/UI/logo.webp','Game/ui (2).webp','Game/ui.webp/x.webp'])
  })
  await check('Sanitizing folder labels preserves separate originals, Unicode, safe names and extensions',()=>{
    const r=paths([item('a.png',['CON','服:装']),item('b.png',['CON','服?装']),item('c.png',['CON','服:装']),item('COM¹.txt',['CON','sub\\dir']),item('foo.png',['CON','😀'.repeat(120)])])
    assert.deepEqual(r.slice(0,4),['_CON/服_装/a.webp','_CON/服_装 (2)/b.webp','_CON/服_装/c.webp','_CON/sub_dir/_COM¹.webp'])
    assert.ok(r[4].split('/').every(s=>Buffer.byteLength(s)<=128))
  })
  await check('Long CJK export-set suffixes survive ZIP packing without altering the individual filename',()=>{
    const {outputName}=require(path.join(tmp,'lib/names.js'))
    const root=['素材','場景'],suffixes=['screenshot','thumbnail','square']
    const leaves=suffixes.map(s=>outputName('龍'.repeat(68)+'-'+s+'.webp','webp'))
    const r=paths(leaves.map(name=>item(name,root)))
    assert.deepEqual(r.map(p=>p.split('/').at(-1)),leaves)
    suffixes.forEach((s,i)=>assert.ok(r[i].endsWith('-'+s+'.webp')))
    const huge=outputName('😀'.repeat(100)+'.png','png')
    assert.ok(Buffer.byteLength(huge)<=240);assert.equal(outputName(huge,'png'),huge)
  })
  await check('Archive rejects malformed directory metadata rather than flattening or escaping root',()=>{
    for(const part of ['..','.','/absolute','a/b','a\u0000b',''])assert.throws(()=>paths([item('a.png',['Top',part])]),/folder path is invalid/)
  })
  await check('Actual ZIP preserves two identically named leaves from separate directories, exact bytes, and flat files',async()=>{
    const replies=[];globalThis.self={postMessage:m=>replies.push(m)}
    require(path.join(tmp,'workers/zip.worker.js'))
    const results=['x','y','z'].map((txt,i)=>({name:'测试.png',blob:new Blob([txt],{type:'image/png'}),...(i<2?{folder:{rootId:'one',parts:['Game',i?'B':'A']}}:{})}))
    await globalThis.self.onmessage({data:{results}})
    const reply=replies.at(-1);assert.equal(reply.type,'done')
    const entries=unzipSync(new Uint8Array(await reply.result.arrayBuffer()))
    assert.deepEqual(Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,Buffer.from(v).toString()])),{'Game/A/测试.png':'x','Game/B/测试.png':'y','测试.png':'z'})
    const all=Array.from({length:MAX_ZIP_ENTRIES},()=>results[2]);await globalThis.self.onmessage({data:{results:all}});assert.equal(replies.at(-1).type,'done')
    await globalThis.self.onmessage({data:{results:[...all,results[2]]}});assert.match(replies.at(-1).message,/1200/)
  })
  console.log('PASS',total,'folder groups total')
}finally{await fs.rm(tmp,{recursive:true,force:true})}
