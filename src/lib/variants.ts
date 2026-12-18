import type { ExactSize, ImageResult, JobOptions, Settings } from '../types'
import { convertImage } from './index'
import { checkedRedactions, validExact } from './geometry'
import { MAX_BATCH_BYTES } from './limits'
import { outputName } from './names'
import { exportName, resultFormat, validSavedTarget } from '../hooks/exportSettings'

export interface ExportSize { suffix:string; width:number; height:number }
export type Workflow = {mode:'single'} | {mode:'set';sizes:ExportSize[];fit:ExactSize['mode']} | {mode:'compare';targetBytes:number}
export const DEFAULT_EXPORT_SIZES: ExportSize[] = [
  {suffix:'screenshot',width:1920,height:1080},
  {suffix:'thumbnail',width:1280,height:720},
  {suffix:'square',width:1080,height:1080},
]
export const MIN_SET_OUTPUTS=2, MAX_SET_OUTPUTS=6
export interface VariantOutput {
  id:string;label:string;suffix:string;settings:Settings
  result?:ImageResult;error?:string
}
type RunOptions=JobOptions & {onVariant?:(output:VariantOutput)=>void;maxResultBytes?:number}

export function validSuffix(raw:string):boolean{
  // Keep suffixes recognizable and never silently collapse two different names into one.
  return typeof raw==='string' && raw===raw.trim() && /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]{0,23}$/u.test(raw)
}
function snapshot(s:Settings):Settings {
  const redactions=checkedRedactions(s.redactions)
  return {...s,exact:s.exact?{...s.exact}:undefined,redactions:redactions.length?redactions:undefined}
}
export function planOutputs(base:Settings, workflow:Workflow):VariantOutput[]{
  if(workflow.mode==='single')return [{id:'single',label:'Image',suffix:'',settings:snapshot(base)}]
  if(workflow.mode==='compare'){
    if(!validSavedTarget(workflow.targetBytes))throw new Error('Enter a whole comparison limit from 1 to 32,000 KB.')
    return (['jpeg','webp'] as const).map(format=>({id:'compare-'+format,label:format==='jpeg'?'JPEG':'WebP',suffix:'',
      settings:snapshot({...base,format,targetBytes:workflow.targetBytes})}))
  }
  if(!Array.isArray(workflow.sizes)||workflow.sizes.length<MIN_SET_OUTPUTS||workflow.sizes.length>MAX_SET_OUTPUTS)throw new Error('Choose 2 to 6 outputs in the export set.')
  const seen=new Set<string>()
  return workflow.sizes.map((size,i)=>{
    if(!size||!validSuffix(size.suffix))throw new Error('Use 1–24 letters, numbers, hyphens or underscores for each filename suffix. Start with a letter or number.')
    const suffix=size.suffix.normalize('NFC'), key=suffix.toLowerCase()
    if(seen.has(key))throw new Error('Give each output a different filename suffix.')
    seen.add(key)
    const exact={width:size.width,height:size.height,mode:workflow.fit}
    if(!validExact(exact))throw new Error('Each output needs a width and height from 64 to 4,096 whole pixels, plus Cover or Contain.')
    return {id:'set-'+(i+1),label:suffix,suffix,settings:snapshot({...base,exact})}
  })
}
export function variantName(result:ImageResult,order:number,prefix:string|undefined,suffix:string):string {
  const ordinary=exportName(result,order,prefix)
  if(!suffix)return ordinary
  if(!validSuffix(suffix))throw new Error('Invalid output suffix.')
  const format=resultFormat(result), extension=format==='jpeg'?'jpg':format
  const stem=ordinary.replace(/\.[^.]+$/,'')
  // Reserve room for the suffix within the same 80-codepoint stem limit the ZIP writer applies.
  // Match the shared ZIP/single-leaf bound of 240 UTF-8 bytes and leave room for the suffix.
  const tail='-'+suffix.normalize('NFC'), enc=new TextEncoder()
  const maxLen=80-Array.from(tail).length, budget=240-enc.encode(tail+'.'+extension).length
  let kept='',count=0,bytes=0
  for(const c of stem){
    const b=enc.encode(c).length
    if(++count>maxLen || bytes+b>budget)break
    kept+=c;bytes+=b
  }
  return outputName((kept.replace(/[.\s]+$/g,'')||'image')+tail+'.'+extension,format)
}

function check(signal:AbortSignal|undefined){
  if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
}
async function encode(file:File,v:VariantOutput,options:RunOptions,available:number):Promise<VariantOutput>{
  check(options.signal)
  try{
    if(available<=0)throw new Error('Result memory limit reached. Download and remove finished images before retrying.')
    const result=await convertImage(file,v.settings,{signal:options.signal,onProgress:stage=>options.onProgress?.(v.id==='single'?stage:v.label+' · '+stage)})
    check(options.signal)
    if(!result.blob.size||result.blob.type!=='image/'+v.settings.format)throw new Error('The browser could not encode the selected format.')
    if(v.settings.exact&&(result.width!==v.settings.exact.width||result.height!==v.settings.exact.height))
      throw new Error('The export did not match the requested exact dimensions.')
    if(v.settings.targetBytes!==undefined&&result.blob.size>v.settings.targetBytes)
      throw new Error('The encoded result exceeded the requested byte limit.')
    if(result.blob.size>available)throw new Error('Result memory limit reached. Download and remove finished images before retrying.')
    return {...v,result,error:undefined}
  }catch(err){
    check(options.signal)
    if(err instanceof DOMException&&err.name==='AbortError')throw err
    return {...v,result:undefined,error:err instanceof Error?err.message:'This output could not be converted.'}
  }
}
export async function runOutputs(file:File,plan:VariantOutput[],options:RunOptions={}):Promise<VariantOutput[]> {
  if(plan.length<1||plan.length>MAX_SET_OUTPUTS)throw new Error('Invalid output count.')
  const budget=Math.min(MAX_BATCH_BYTES,Math.max(0,options.maxResultBytes??MAX_BATCH_BYTES))
  const done:VariantOutput[]=[];let held=0
  for(const v of plan){
    const out=await encode(file,v,options,budget-held)
    done.push(out);held+=out.result?.blob.size??0
  }
  // Preserve the source aspect ratio. Without exact mode, two codecs may independently pick
  // different longest edges. Re-encode only the larger one against the smaller proven fit.
  // Codec size is nonmonotonic, so attempts are bounded and a failed match never discards a good file.
  if(done.length===2&&done[0].id==='compare-jpeg'&&done[1].id==='compare-webp'&&!done[0].settings.exact){
    for(let i=0;i<3;i++){
      const a=done[0].result,b=done[1].result
      if(!a||!b||(a.width===b.width&&a.height===b.height))break
      const ae=Math.max(a.width,a.height),be=Math.max(b.width,b.height)
      if(ae===be)break
      const bigger=ae>be?0:1, old=done[bigger], remaining=Math.min(ae,be)
      const candidate:VariantOutput={id:old.id,suffix:old.suffix,label:old.label,settings:{...old.settings,maxEdge:remaining}}
      const matched=await encode(file,candidate,options,budget-held+old.result!.blob.size)
      if(!matched.result)break
      held+=matched.result.blob.size-old.result!.blob.size
      done[bigger]=matched
    }
  }
  check(options.signal)
  for(const output of done)options.onVariant?.(output)
  return done
}
