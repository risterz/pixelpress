// Unit verification of planning, sanitized names and serial orchestration. No codec quality or
// browser claim is inferred from the deterministic worker transport used in the orchestration cases.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {build} from 'esbuild'
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'pixelpress-variants-'))
let count=0
async function test(title,fn){await fn();console.log('PASS '+title);count++}
try{
  const entry=path.join(tmp,'variants.mjs')
  await build({entryPoints:[path.join(root,'src/lib/variants.ts')],bundle:true,platform:'node',format:'esm',target:'es2022',outfile:entry,logLevel:'silent'})
  const {planOutputs,runOutputs,variantName,DEFAULT_EXPORT_SIZES}=await import(pathToFileURL(entry))
  const base={format:'png',quality:.84,maxEdge:2048}, set={mode:'set',sizes:DEFAULT_EXPORT_SIZES,fit:'cover'}
  const compare={mode:'compare',targetBytes:500_000}
  let active=0,peak=0,requests=[],simulate
  globalThis.Worker=class{
    stopped=false
    constructor(){active++;peak=Math.max(peak,active)}
    terminate(){if(!this.stopped){this.stopped=true;active--}}
    postMessage(job){requests.push(job);queueMicrotask(()=>{if(!this.stopped){let msg;try{msg=simulate(job,this)}catch(e){msg={type:'error',message:e.message}}if(msg&&!this.stopped)this.onmessage?.({data:msg})}})}
  }
  const file=new File(['fixture'],'game.art.png',{type:'image/png'})
  const result=(format,n=500,width=320,height=160)=>({type:'done',result:{blob:new Blob([new Uint8Array(n)],{type:'image/'+format}),width,height,name:'game.art.'+(format==='jpeg'?'jpg':format)}})
  await test('Set default outputs and override of single geometry only',()=>{
    const p=planOutputs({...base,exact:{width:64,height:64,mode:'contain'},targetBytes:9000},set)
    assert.deepEqual(p.map(v=>[v.suffix,v.settings.exact]),[['screenshot',{width:1920,height:1080,mode:'cover'}],['thumbnail',{width:1280,height:720,mode:'cover'}],['square',{width:1080,height:1080,mode:'cover'}]])
    assert.ok(p.every(v=>v.settings.targetBytes===9000&&v.settings.format==='png'))
  })
  await test('Snapshot masks and nested exact values are independent on every output',()=>{
    const input={...base,exact:{width:96,height:81,mode:'contain'},redactions:[{x:.1,y:.1,width:.4,height:.6}]}
    const p=planOutputs(input,compare)
    assert.notEqual(p[0].settings.redactions[0],p[1].settings.redactions[0])
    input.exact.width=300;input.redactions[0].width=.2
    assert.equal(p[0].settings.exact.width,96);assert.equal(p[1].settings.redactions[0].width,.4)
    assert.throws(()=>planOutputs({...base,redactions:[{x:-.1,y:0,width:1,height:1}]},set),/redactions are invalid/i)
  })
  await test('Set accepts 2–6 only; filename path characters, duplicate suffixes and invalid dimensions refused',()=>{
    for(const sizes of [[DEFAULT_EXPORT_SIZES[0]],Array.from({length:7},(_,i)=>({...DEFAULT_EXPORT_SIZES[0],suffix:'out'+i})),
      [DEFAULT_EXPORT_SIZES[0],{...DEFAULT_EXPORT_SIZES[1],suffix:'SCREENSHOT'}],
      [DEFAULT_EXPORT_SIZES[0],{...DEFAULT_EXPORT_SIZES[1],suffix:'../x'}],
      [DEFAULT_EXPORT_SIZES[0],{...DEFAULT_EXPORT_SIZES[1],width:0}],
      [DEFAULT_EXPORT_SIZES[0],{...DEFAULT_EXPORT_SIZES[1],height:74.1}]])assert.throws(()=>planOutputs(base,{...set,sizes}))
    assert.equal(planOutputs(base,{...set,sizes:Array.from({length:6},(_,i)=>({...DEFAULT_EXPORT_SIZES[0],suffix:'out'+i}))}).length,6)
  })
  await test('Comparison plans exactly two known codecs under one validated decimal cap',()=>{
    assert.deepEqual(planOutputs({...base,targetBytes:2000},compare).map(x=>[x.id,x.settings.format,x.settings.targetBytes]),[['compare-jpeg','jpeg',500000],['compare-webp','webp',500000]])
    for(const bytes of [0,999,500500,32001000,Infinity])assert.throws(()=>planOutputs(base,{...compare,targetBytes:bytes}))
  })
  await test('Long filenames reserve the distinct suffix and actual extension after batch prefix',()=>{
    const r=result('jpeg').result
    assert.equal(variantName(r,2,undefined,'thumbnail'),'game.art-thumbnail.jpg');assert.equal(variantName(r,2,'gallery','thumbnail'),'gallery-002-thumbnail.jpg')
    r.name='恐'.repeat(100)+'.jpg';const a=variantName(r,1,undefined,'x'.repeat(24))
    assert.ok(a.endsWith('-'+'x'.repeat(24)+'.jpg'));assert.ok(new TextEncoder().encode(a).length<=240)
    assert.equal(variantName(r,2,'gallery',''),'gallery-002.jpg')
  })
  await test('Set outputs are serialized, checked and retain successful siblings with reasons for failures',async()=>{
    peak=0;requests=[]
    simulate=({settings:s})=>s.exact.width===1280?{type:'error',message:'Could not reach target'}:result(s.format,600,s.exact.width,s.exact.height)
    const p=await runOutputs(file,planOutputs({...base,targetBytes:1000},set))
    assert.equal(peak,1);assert.equal(active,0);assert.equal(requests.length,3);assert.equal(p.filter(x=>x.result).length,2);assert.match(p[1].error,/target/i)
  })
  await test('Unequal codec fits are re-encoded at a common longest edge, without resizing one side in the UI',async()=>{
    requests=[]
    simulate=({settings:s})=>{const edge=s.format==='jpeg'?Math.min(s.maxEdge||1000,400):Math.min(s.maxEdge||1000,800);return result(s.format,450,edge,edge/2)}
    const p=await runOutputs(file,planOutputs(base,compare))
    assert.deepEqual(requests.map(j=>[j.settings.format,j.settings.maxEdge]),[['jpeg',2048],['webp',2048],['webp',400]])
    assert.ok(p.every(x=>x.result.width===400&&x.result.height===200&&x.result.blob.size<=compare.targetBytes))
  })
  await test('Failed alignment never discards the original valid encoding',async()=>{
    requests=[]
    simulate=({settings:s})=>s.maxEdge===200?{type:'error',message:'retry unavailable'}:result(s.format,400,s.format==='jpeg'?200:400,100)
    const p=await runOutputs(file,planOutputs(base,compare))
    assert.equal(requests.length,3);assert.deepEqual(p.map(x=>x.result.width),[200,400])
  })
  await test('Failed measured cap, mismatched dimensions and unexpected MIME are not downloadable output',async()=>{
    const exact={width:64,height:64,mode:'cover'},config={mode:'compare',targetBytes:1000}
    simulate=({settings:s})=>s.format==='jpeg'?result('jpeg',1001,64,64):result('webp',333,64,64)
    const p=await runOutputs(file,planOutputs({...base,exact},config));assert.ok(!p[0].result&&p[0].error);assert.equal(p[1].result.blob.size,333)
    simulate=({settings:s})=>s.format==='jpeg'?result('jpeg',333,65,64):result('png',333,64,64)
    assert.ok((await runOutputs(file,planOutputs({...base,exact},config))).every(x=>x.error&&!x.result))
  })
  await test('Memory budget applies cumulatively, not separately to each variant',async()=>{
    simulate=({settings:s})=>result(s.format,600,420,140)
    const p=await runOutputs(file,planOutputs(base,compare),{maxResultBytes:1000})
    assert.ok(p[0].result);assert.ok(!p[1].result&&p[1].error.includes('memory limit'))
  })
  await test('Abort while the second encoder is running drops all results and terminates the worker',async()=>{
    const ctl=new AbortController(),seen=[]
    simulate=({settings:s})=>{if(s.format==='webp'){ctl.abort();return}return result(s.format,300)}
    await assert.rejects(runOutputs(file,planOutputs(base,compare),{signal:ctl.signal,onVariant:v=>seen.push(v)}),e=>e.name==='AbortError')
    assert.equal(active,0);assert.equal(seen.length,0)
  })
  console.log('PASS',count,'variant unit groups')
}finally{await fs.rm(tmp,{recursive:true,force:true})}
