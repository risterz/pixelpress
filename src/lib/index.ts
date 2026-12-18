import type { ConvertRequest, ImageResult, JobOptions, Reply, Settings, ZipRequest } from '../types'
export { MAX_FILE_BYTES, MAX_BATCH_BYTES, MAX_FILES, MAX_PIXELS, MAX_SIDE, MAX_ARCHIVE_BYTES } from './limits'
export { TARGET_MIN_BYTES, TARGET_MAX_BYTES } from './target'
export { EXACT_MIN_SIDE, EXACT_MAX_SIDE, MAX_REDACTIONS } from './geometry'

export function supportedBrowser():boolean{
  return typeof Worker==='function' && typeof createImageBitmap==='function' && typeof OffscreenCanvas==='function' &&
    typeof OffscreenCanvas.prototype.convertToBlob==='function' && typeof Blob.prototype.arrayBuffer==='function' && typeof URL.createObjectURL==='function'
}
function ask<R,T>(create:()=>Worker, request:T, {signal,onProgress}:JobOptions, totalMs?:number):Promise<R>{
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new DOMException('Cancelled','AbortError'));return}
    let worker:Worker
    try {worker=create()}catch{reject(new Error('The local worker could not start. Reload the app in a supported browser, then retry.'));return}
    let finished=false
    let timer:ReturnType<typeof setTimeout>
    let total:ReturnType<typeof setTimeout>|undefined
    const clean=()=>{finished=true;clearTimeout(timer);clearTimeout(total);signal?.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;worker.terminate()}
    const fail=(error:Error)=>{if(!finished){clean();reject(error)}}
    const abort=()=>fail(new DOMException('Cancelled','AbortError'))
    const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>fail(new Error('The local worker stopped responding. Try a smaller file or a different browser.')),150_000)}
    signal?.addEventListener('abort',abort,{once:true})
    worker.onmessage=({data}:MessageEvent<Reply<R>>)=>{
      if(finished)return
      if(data.type==='progress'){arm();onProgress?.(data.stage)}
      else if(data.type==='done'){clean();resolve(data.result)}
      else fail(new Error(data.message || 'The local worker could not finish. Try again.'))
    }
    worker.onerror=(event)=>{event.preventDefault();fail(new Error('The processing worker stopped. Try a smaller file or reload the app and retry.'))}
    worker.onmessageerror=()=>fail(new Error('The worker could not read an image result. Retry or download the other images.'))
    arm()
    if(totalMs!==undefined)total=setTimeout(()=>fail(new Error('This image took too long to convert. Choose a smaller Max Edge and try again.')),totalMs)
    try{worker.postMessage(request)}catch{fail(new Error('The browser could not send the file to its local worker. Choose the file again.'))}
  })
}
export function convertImage(file:File,settings:Settings,options:JobOptions={}):Promise<ImageResult>{
  return ask<ImageResult,ConvertRequest>(()=>new Worker(new URL('../workers/image.worker.ts',import.meta.url),{type:'module'}),{file,settings},options,120_000)
}
export function makeZip(results:ZipRequest['results'], options:JobOptions={}):Promise<Blob>{
  return ask<Blob,ZipRequest>(()=>new Worker(new URL('../workers/zip.worker.ts',import.meta.url),{type:'module'}),{results},options)
}
