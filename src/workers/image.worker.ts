import type { ConvertRequest, ImageResult, Reply } from '../types'
import { inspectImage } from '../lib/header'
import { MAX_PIXELS, MAX_SIDE } from '../lib/limits'
import { checkedRedactions, exportDrawBox, paintRedactions, validExact } from '../lib/geometry'
import { outputName } from '../lib/names'
import { encodeUnderTarget, TARGET_MAX_BYTES, TARGET_MIN_BYTES } from '../lib/target'

const port = self as unknown as {onmessage: ((e: MessageEvent<ConvertRequest>) => void) | null; postMessage: (reply: Reply<ImageResult>) => void }
const progress=(stage:string)=>port.postMessage({type:'progress',stage})

port.onmessage = async ({data:{file, settings}}) => {
  let bitmap:ImageBitmap|undefined, surface:OffscreenCanvas|undefined, scrubbed:OffscreenCanvas|undefined
  try {
    if (!settings || !['jpeg','png','webp'].includes(settings.format) || !Number.isFinite(settings.quality) || settings.quality<0 || settings.quality>1 ||
        !Number.isInteger(settings.maxEdge) || settings.maxEdge<0 || settings.maxEdge>MAX_SIDE)
      throw new Error('Invalid export settings. Choose a preset and try again.')
    const exact=settings.exact
    if(exact!==undefined && !validExact(exact))
      throw new Error('Enter exact dimensions from 64 to 4,096 pixels and choose Cover or Contain.')
    const redactions=checkedRedactions(settings.redactions)
    const targetBytes=settings.targetBytes
    if(targetBytes!==undefined && (!Number.isInteger(targetBytes) || targetBytes<TARGET_MIN_BYTES || targetBytes>TARGET_MAX_BYTES))
      throw new Error('Enter a whole-number file-size target between 1 and 32,000 KB.')
    progress('Checking header')
    const header=await inspectImage(file)
    if(typeof createImageBitmap!=='function' || typeof OffscreenCanvas!=='function')
      throw new Error('This browser cannot convert images locally. Try a recent Chrome, Edge, Firefox or Safari browser.')
    progress('Decoding image')
    try { bitmap=await createImageBitmap(file, { imageOrientation: 'from-image' }) }
    catch {throw new Error('This image could not be decoded. Open and re-save a still JPEG, PNG or WebP image, then try again.')}
    const w=bitmap.width, h=bitmap.height
    if(!w||!h||w*h>MAX_PIXELS || w>MAX_SIDE || h>MAX_SIDE ||
       !((w===header.width && h===header.height)||(h===header.width && w===header.height)))
      throw new Error('Decoded dimensions do not match the image header or safety limits. Re-save the image before trying again.')
    const originalEdge=Math.max(w,h), initialEdge=exact?Math.max(exact.width,exact.height):settings.maxEdge?Math.min(originalEdge,settings.maxEdge):originalEdge
    const sizeAt=(edge:number)=>exact ? {width:exact.width,height:exact.height} : {width:Math.max(1,Math.round(w*edge/originalEdge)),height:Math.max(1,Math.round(h*edge/originalEdge))}
    if(redactions.length){
      progress('Flattening solid redactions')
      scrubbed=new OffscreenCanvas(w,h)
      const scrubCtx=scrubbed.getContext('2d')
      if(!scrubCtx)throw new Error('Local memory is unavailable for safe redaction. Try a smaller source image or close other tabs.')
      scrubCtx.imageSmoothingEnabled=false
      scrubCtx.drawImage(bitmap,0,0)
      // First scrub source-space pixels so a resampling kernel cannot sample the covered original.
      paintRedactions(scrubCtx,redactions,{x:0,y:0,width:w,height:h},w,h)
      bitmap.close()
      bitmap=undefined
    }
    let drawnEdge=0, pass=0
    const mime='image/'+settings.format
    const source=scrubbed??bitmap
    if(!source)throw new Error('The image pixels are unavailable. Re-add the source and retry.')
    const encode=async(edge:number,quality?:number)=>{
      if(drawnEdge!==edge){
        progress('Drawing pixels')
        const {width,height}=sizeAt(edge)
        if(surface){surface.width=1;surface.height=1}
        surface=new OffscreenCanvas(width,height)
        const ctx=surface.getContext('2d',{alpha:settings.format!=='jpeg'})
        if(!ctx) throw new Error('Local canvas memory is unavailable. Try a smaller image or close other tabs.')
        ctx.imageSmoothingEnabled=true
        ctx.imageSmoothingQuality='high'
        if(settings.format==='jpeg'){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height)}
        const draw=exportDrawBox(w,h,width,height,exact?.mode)
        ctx.drawImage(source,draw.x,draw.y,draw.width,draw.height)
        // Apply the matching projected mask after scaling and before the first and every subsequent encode of this canvas.
        if(redactions.length)paintRedactions(ctx,redactions,draw,width,height)
        if(targetBytes===undefined){bitmap?.close();bitmap=undefined;if(scrubbed){scrubbed.width=1;scrubbed.height=1}}
        drawnEdge=edge
      }
      progress(targetBytes===undefined ? 'Encoding '+settings.format.toUpperCase() : 'Testing file size, pass '+(++pass))
      const blob=await surface!.convertToBlob(quality===undefined ? {type:mime} : {type:mime,quality})
      if(blob.type!==mime || !blob.size) throw new Error('This browser cannot encode '+settings.format.toUpperCase()+'. Choose PNG or use a different browser.')
      return blob
    }
    const fitted=targetBytes===undefined
      ? {edge:initialEdge,blob:await encode(initialEdge,settings.format==='png'?undefined:settings.quality),quality:undefined}
      : await encodeUnderTarget({format:settings.format,quality:settings.quality,initialEdge,targetBytes,fixedDimensions:exact!==undefined}, encode)
    if(targetBytes!==undefined && fitted.blob.size>targetBytes)
      throw new Error('Could not reach this file-size target. Increase the target and retry.')
    port.postMessage({type:'done',result:{blob:fitted.blob,...sizeAt(fitted.edge),name:outputName(file.name,settings.format),
      ...(targetBytes===undefined?{}:{targetBytes}), ...(fitted.quality===undefined?{}:{qualityUsed:fitted.quality})}})
  }catch(e){
    port.postMessage({type:'error',message: e instanceof DOMException ? 'The browser could not finish this image. Try a smaller size, close other tabs and retry.' : (e instanceof Error ? e.message : 'Conversion failed. Re-save the source image and try again.')})
  }finally{
    bitmap?.close()
    if(surface){surface.width=1;surface.height=1}
    if(scrubbed){scrubbed.width=1;scrubbed.height=1}
  }
}
