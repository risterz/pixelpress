import { useCallback, useEffect, useRef, useState } from 'react'
import { makeZip, MAX_FILES, MAX_BATCH_BYTES, MAX_FILE_BYTES } from '../lib'
import { checkedRedactions } from '../lib/geometry'
import type { Settings, ImageResult, RedactionRect } from '../types'
import type { FolderRef, PickedImage } from '../lib/folders'
import { planOutputs, runOutputs, variantName, type Workflow, type VariantOutput } from '../lib/variants'

export type Status = 'queued' | 'waiting' | 'processing' | 'done' | 'error' | 'cancelled'
export interface Item { id:string; order:number; file:File; folder?:FolderRef; mode?:Workflow['mode']; outputs?:VariantOutput[]; status:Status; stage?:string; error?:string; result?:ImageResult; used?:Settings; redactions:readonly Readonly<RedactionRect>[] }
export const resultBytes=(row:Item)=>row.outputs?.reduce((n,v)=>n+(v.result?.blob.size??0),0)??0
export const outputNameFor=(row:Item,v:VariantOutput,prefix?:string)=>v.result?variantName(v.result,row.order,prefix,v.suffix):''
const noRedactions:Item['redactions']=Object.freeze([])
let nextId=0
const concurrency= Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2)-1))
const inProgress=(row:Item)=>row.status==='waiting'||row.status==='processing'
export const canRedact=(row:Item)=>row.file.size>0&&!inProgress(row)

function sameRects(a:Item['redactions'],b:Item['redactions']):boolean {
  if(a.length!==b.length)return false
  const key=({x,y,width,height}:RedactionRect)=>[x,y,width,height].join(':')
  return a.map(key).sort().join(';')===b.map(key).sort().join(';')
}
function plan(settings:Settings,row:Item):Settings {
  return {
    format:settings.format, quality:settings.quality, maxEdge:settings.maxEdge, targetBytes:settings.targetBytes,
    exact:settings.exact?{...settings.exact}:undefined,
    redactions:row.redactions.length?row.redactions.map(rect=>({...rect})):undefined,
  }
}
export function bytes(b:number) {
  if(b<1024) return b+' B'
  if(b<1024**2) return Number((b/1024).toFixed(1))+' KB'
  return Number((b/1024**2).toFixed(1))+' MB'
}
export function displaySettings(s:Settings,result?:ImageResult) {
  const cap = result?.targetBytes ?? s.targetBytes
  const quality = result?.qualityUsed ?? s.quality
  return (s.format==='jpeg'?'JPEG':s.format==='webp'?'WebP':'PNG') + ' · ' +
    (s.exact ? s.exact.width+' × '+s.exact.height+' px exact · '+(s.exact.mode==='cover'?'Crop to fill':'Fit with padding') : (cap ? (s.maxEdge ? s.maxEdge+' px max' : 'Auto size') : (s.maxEdge ? s.maxEdge+' px max' : 'Original size'))) +
    (s.format==='png'?'':' · '+Math.round(quality*100)+'%'+(cap&&result?.qualityUsed!==undefined?' encoded':'')) +
    (cap?' · '+(cap/1000).toLocaleString()+' KB cap':'') +
    (s.redactions?.length?' · '+s.redactions.length+(s.redactions.length===1?' redaction':' redactions'):'')
}
function save(blob:Blob,name:string) {
  const url=URL.createObjectURL(blob), link=document.createElement('a')
  try {link.href=url;link.download=name;document.body.append(link);link.click()} finally {link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
export function useQueue(announce:(s:string)=>void) {
  const [items,setItems]=useState<Item[]>([]), list=useRef<Item[]>([]), nextOrder=useRef(0)
  const running=useRef(new Map<string,AbortController>()), queue=useRef<Array<{id:string;settings:Settings;variants:VariantOutput[];mode:Workflow['mode']}>>([])
  const [zipStage,setZipStage]=useState(''), zipController=useRef<AbortController|null>(null)
  const mounted=useRef(true), completed=useRef({ok:0,failed:0})
  const change=useCallback((fn:(rows:Item[])=>Item[])=>{list.current=fn(list.current);if(mounted.current)setItems(list.current)},[])
  const patch=(id:string, value:Partial<Item>)=>change(rows=>rows.map(r=>r.id===id?{...r,...value}:r))
  function cancelJob(id:string) {
    const row=list.current.find(r=>r.id===id)
    if(!row||!inProgress(row))return
    queue.current=queue.current.filter(q=>q.id!==id)
    running.current.get(id)?.abort()
    patch(id,{status:'cancelled',stage:undefined,error:undefined});announce('Conversion cancelled.')
  }
  function pump(){
    while(mounted.current && queue.current.length){
      // Only one worker at a time while masks are scheduled: masking uses a second RGBA surface.
      const substantial=queue.current.some(j=>j.settings.redactions?.length||j.mode!=='single')||list.current.some(r=>r.status==='processing'&&(r.used?.redactions?.length||r.mode!=='single'))
      if(running.current.size>=(substantial?1:concurrency))return
      const j=queue.current.shift()!, row=list.current.find(i=>i.id===j.id)
      if(!row || row.status!=='waiting')continue
      const ctl=new AbortController();running.current.set(j.id,ctl)
      patch(j.id,{status:'processing',stage:'Starting worker'})
      const current=()=>mounted.current&&!ctl.signal.aborted&&running.current.get(j.id)===ctl&&list.current.some(r=>r.id===j.id&&r.status==='processing'&&r.used===j.settings)
      const held=()=>list.current.reduce((n,r)=>n+(r.id===j.id?0:resultBytes(r)),0)
      void runOutputs(row.file,j.variants,{signal:ctl.signal,maxResultBytes:Math.max(0,MAX_BATCH_BYTES-held()),onProgress:stage=>{if(current())patch(j.id,{stage})}})
      .then(outputs=>{
        if(!current())return
        // A concurrent conversion can finish while this worker runs. Recheck every retained blob.
        let allowance=MAX_BATCH_BYTES-held()
        const kept=outputs.map(v=>{
          if(!v.result)return v
          if(v.result.blob.size>allowance)return {...v,result:undefined,error:'The results memory limit is '+bytes(MAX_BATCH_BYTES)+'. Download and remove finished images, then retry.'}
          allowance-=v.result.blob.size
          return v
        })
        const first=kept.find(v=>v.result)
        if(first?.result){
          patch(j.id,{outputs:kept,result:first.result,status:'done',stage:undefined})
          completed.current.ok++
          if(kept.some(v=>!v.result))completed.current.failed++
        }else{
          patch(j.id,{outputs:kept,status:'error',stage:undefined,error:j.mode==='single'?kept[0]?.error||'No export could be created.':'None of the requested outputs could be created. See the reason for each below.'})
          completed.current.failed++
        }
      }).catch((err:unknown)=>{
        if(!current())return
        patch(j.id,{status:'error',error:err instanceof Error?err.message:'Conversion failed. Retry or choose another file.',stage:undefined});completed.current.failed++
      }).finally(()=>{
        if(running.current.get(j.id)===ctl)running.current.delete(j.id)
        if(!mounted.current)return
        if(queue.current.length)pump()
        else if(!running.current.size&&(completed.current.ok||completed.current.failed)){const c=completed.current;announce(c.ok+' converted'+(c.failed?', '+c.failed+' failed':'')+'.');completed.current={ok:0,failed:0}}
      })
    }
  }
  function convert(settings:Settings,workflow:Workflow,id?:string){
    const chosen=list.current.filter(r=> (!id || r.id===id) && (id ? !inProgress(r) : r.status==='queued'||r.status==='cancelled'))
    if(!chosen.length)return
    if(chosen.some(row=>row.result))zipController.current?.abort()
    try {
      const jobs=chosen.map(row=>{const used=plan(settings,row);return {id:row.id,settings:used,variants:planOutputs(used,workflow),mode:workflow.mode}})
      const selected=new Map(jobs.map(j=>[j.id,j]))
      change(rows=>rows.map(r=>{const j=selected.get(r.id);return j?{...r,result:undefined,outputs:undefined,error:undefined,used:j.settings,mode:j.mode,status:'waiting',stage:undefined}:r}))
      queue.current.push(...jobs);announce('Queued '+chosen.length+' for conversion.');pump()
    } catch(error){announce(error instanceof Error?error.message:'Check your export settings.')}
  }
  function canEditRedactions(id:string){
    const row=list.current.find(r=>r.id===id)
    return !zipController.current&&Boolean(row&&canRedact(row))
  }
  function saveRedactions(id:string,rects:RedactionRect[]):boolean {
    const row=list.current.find(r=>r.id===id)
    if(!row||!canRedact(row))return false
    let cleaned:RedactionRect[]
    try{cleaned=checkedRedactions(rects)}
    catch{
      announce('Could not save these redactions. Check that every mask is inside the image.')
      return false
    }
    if(sameRects(row.redactions,cleaned))return true
    // Invalidate all access to the old result before React redraws any controls.
    zipController.current?.abort()
    const redactions=Object.freeze(cleaned.map(rect=>Object.freeze(rect)))
    patch(id,{redactions,result:undefined,outputs:undefined,mode:undefined,used:undefined,error:undefined,stage:undefined,status:'queued'})
    announce(redactions.length?'Redactions saved. Convert this image to export the masked version.':'Redactions cleared. Convert this image again to export it.')
    return true
  }
  function add(files:(File|PickedImage)[],notice=''){
    if(!files.length){if(notice)announce(notice);return}
    if(!list.current.length)nextOrder.current=0
    let retained=list.current.reduce((s,r)=>s+r.file.size,0), skipped=0, limit='', added=0
    const append:Item[]=[]
    for(const pick of files) {
      const {file,folder}='file' in pick?pick:{file:pick,folder:undefined}
      if(list.current.length+append.length>=MAX_FILES){skipped++;limit='Queue limit: '+MAX_FILES+' files.'; continue}
      if(file.size>MAX_FILE_BYTES){skipped++;limit='Each file must be '+bytes(MAX_FILE_BYTES)+' or smaller.';continue}
      if(retained+file.size>MAX_BATCH_BYTES){skipped++;limit='Total source limit: '+bytes(MAX_BATCH_BYTES)+'.'; continue}
      retained+=file.size;added++;const err=file.size===0?'This file is empty. Choose a non-empty image.':undefined
      append.push({id:'f'+(++nextId),order:++nextOrder.current,file,folder,status:err?'error':'queued',error:err,redactions:noRedactions})
    }
    change(rows=>[...rows,...append])
    announce([added?'Added '+added+(added===1?' file.':' files.'):'', skipped?'Skipped '+skipped+'. '+limit:'',notice].filter(Boolean).join(' '))
  }
  function cancelAll(){
    queue.current=[];for(const c of running.current.values())c.abort()
    zipController.current?.abort()
    change(rows=>rows.map(r=> r.status==='processing'||r.status==='waiting'?{...r,status:'cancelled',stage:undefined}:r))
    announce('Active work cancelled. Finished results are kept.')
  }
  function remove(id:string){queue.current=queue.current.filter(q=>q.id!==id);running.current.get(id)?.abort();zipController.current?.abort();change(r=>r.filter(x=>x.id!==id));announce('File removed.')}
  function clear(){cancelAll();change(()=>[]);announce('Queue cleared.')}
  function download(displayed:Item,prefix?:string,variant?:VariantOutput){
    const row=list.current.find(r=>r.id===displayed.id)
    const selected=variant??displayed.outputs?.find(v=>v.result)
    const match=row?.outputs?.find(v=>v===selected)
    if(!row||row.status!=='done'||!match?.result||row.result!==displayed.result)return
    try{save(match.result.blob,outputNameFor(row,match,prefix));announce('Download requested. Check your browser downloads if it does not appear.')}catch{announce('Download could not start. Allow downloads for this page and try again.')}
  }
  async function zip(prefix?:string){
    if(zipController.current)return
    const results=list.current.flatMap(r=>r.status==='done'?(r.outputs??[]).flatMap(v=>v.result?[{...v.result,name:outputNameFor(r,v,prefix),folder:r.folder}]:[]):[]);if(!results.length)return
    const c=new AbortController();zipController.current=c;setZipStage('Preparing ZIP');announce('Preparing ZIP.')
    try{const blob=await makeZip(results,{signal:c.signal,onProgress:s=>{if(mounted.current&&!c.signal.aborted)setZipStage(s)}});if(!c.signal.aborted&&mounted.current){save(blob,'PixelPress-images.zip');announce('ZIP download requested. Check your browser downloads.')}}
    catch(e){if(mounted.current&&!c.signal.aborted)announce(e instanceof Error?e.message:'ZIP failed. Try downloading images individually.')}
    finally{if(c===zipController.current){zipController.current=null;if(mounted.current)setZipStage('')}}
  }
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;queue.current=[];for(const c of running.current.values())c.abort();zipController.current?.abort()}},[])
  const busy=items.some(r=>r.status==='waiting'||r.status==='processing')||Boolean(zipStage)
  useEffect(()=>{if(!busy)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard)},[busy])
  return {items,add,remove,clear,convert,cancelAll,cancelJob,download,zip,zipStage,busy,canEditRedactions,saveRedactions}
}
