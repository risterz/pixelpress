import type { ExactSize, RedactionRect } from '../types'

export const EXACT_MIN_SIDE = 64
export const EXACT_MAX_SIDE = 4096
export const MAX_REDACTIONS = 24
const BOUNDARY_SLOP = 8*Number.EPSILON

export interface DrawBox {x:number;y:number;width:number;height:number}
export function exportDrawBox(sourceW:number,sourceH:number,width:number,height:number,mode?:ExactSize['mode']):DrawBox {
  if(!mode)return {x:0,y:0,width,height}
  const scale = mode==='cover'?Math.max(width/sourceW,height/sourceH):Math.min(width/sourceW,height/sourceH)
  const drawW = sourceW*scale, drawH = sourceH*scale
  return {x:(width-drawW)/2,y:(height-drawH)/2,width:drawW,height:drawH}
}

export function validExact(value:unknown):value is ExactSize {
  if(!value || typeof value!=='object')return false
  const {width,height,mode}=value as Partial<ExactSize>
  return typeof width==='number' && Number.isInteger(width) && width>=EXACT_MIN_SIDE && width<=EXACT_MAX_SIDE &&
    typeof height==='number' && Number.isInteger(height) && height>=EXACT_MIN_SIDE && height<=EXACT_MAX_SIDE &&
    (mode==='cover'||mode==='contain')
}

export function checkedRedactions(value:unknown):RedactionRect[] {
  const invalid=()=>new Error('One or more redactions are invalid. Review the solid black boxes before exporting again.')
  if(value===undefined)return []
  if(!Array.isArray(value)||value.length>MAX_REDACTIONS)throw invalid()
  const validated=[]
  for(const rect of value as unknown[]){
    if(!rect || typeof rect!=='object')throw invalid()
    const {x,y,width,height}=rect as Partial<RedactionRect>
    if(typeof x!=='number'||typeof y!=='number'||typeof width!=='number'||typeof height!=='number'||
       !Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(width)||!Number.isFinite(height)||
       x<0||y<0||x>=1||y>=1||width<=0||height<=0||
       x+width>1+BOUNDARY_SLOP||y+height>1+BOUNDARY_SLOP||
       !(x+width>x)||!(y+height>y))throw invalid()
    validated.push({x,y,width:Math.min(width,1-x),height:Math.min(height,1-y)})
  }
  return validated
}

/** Project a normalized box into integer pixel bounds, expanding partial and adjacent pixels. */
export function projectRedaction(rect:RedactionRect,draw:DrawBox,outW:number,outH:number,overlap=2):DrawBox|null {
  const x=draw.x+draw.width*rect.x,y=draw.y+draw.height*rect.y
  const right=draw.x+draw.width*(rect.x+rect.width),bottom=draw.y+draw.height*(rect.y+rect.height)
  // Clip after applying safety overlap so neighboring edge pixels are covered, even if the selection was cropped narrowly.
  // A projected mask cannot leak into Contain padding. At fractional edges its footprint may
  // cover the same partial pixel as the browser's scaled artwork, not pixels outside that footprint.
  const x0=Math.max(0,Math.floor(draw.x),Math.floor(x)-overlap),y0=Math.max(0,Math.floor(draw.y),Math.floor(y)-overlap)
  const x1=Math.min(outW,Math.ceil(draw.x+draw.width),Math.ceil(right)+overlap),y1=Math.min(outH,Math.ceil(draw.y+draw.height),Math.ceil(bottom)+overlap)
  if(x1<=x0||y1<=y0)return null
  return {x:x0,y:y0,width:x1-x0,height:y1-y0}
}

export function paintRedactions(ctx:OffscreenCanvasRenderingContext2D,boxes:RedactionRect[],draw:DrawBox,outW:number,outH:number):void{
  ctx.fillStyle='#000000'
  for(const rect of boxes){
    const region=projectRedaction(rect,draw,outW,outH)
    if(region)ctx.fillRect(region.x,region.y,region.width,region.height)
  }
}
