import type { Format } from '../types'

export const TARGET_MIN_BYTES = 1_000
export const TARGET_MAX_BYTES = 32_000_000
const MIN_EDGE = 64
const QUALITY_FLOOR = 0.35
const SCALE_STEPS = 7
const EDGE_REFINEMENTS = 3
const QUALITY_REFINEMENTS = 4

interface Candidate { blob:Blob; edge:number; quality?:number }
interface TargetOptions { format:Format; initialEdge:number; quality:number; targetBytes:number; fixedDimensions?:boolean }
type Encode = (edge:number, quality?:number) => Promise<Blob>

/** Finds a measured fit. Encoded sizes may not vary monotonically across browser codecs. */
export async function encodeUnderTarget(options:TargetOptions, encode:Encode):Promise<Candidate> {
  const {format, initialEdge, quality, targetBytes}=options
  const maxQuality = format==='png' ? undefined : quality
  const minQuality = maxQuality === undefined ? undefined : Math.min(maxQuality, QUALITY_FLOOR)
  const edgeFloor = Math.min(initialEdge, MIN_EDGE)
  const first = {edge:initialEdge,quality:maxQuality,blob:await encode(initialEdge,maxQuality)}
  if(first.blob.size<=targetBytes)return first

  let hit:Candidate|undefined
  let failedEdge = initialEdge
  let current = first
  if(minQuality!==maxQuality) current={edge:initialEdge,quality:minQuality,blob:await encode(initialEdge,minQuality)}
  if(current.blob.size<=targetBytes) hit=current

  if(!hit && options.fixedDimensions)
    throw new Error('Could not reach this file-size target at the exact dimensions. Increase the target, choose smaller exact dimensions, or try a different format.')
  if(!hit){
    for(let i=0;i<=SCALE_STEPS && current.edge>edgeFloor;i++){
      const factor=Math.max(0.50,Math.min(0.89,0.99*Math.sqrt(targetBytes/current.blob.size)))
      const edge = i===SCALE_STEPS ? edgeFloor : Math.max(edgeFloor,Math.min(current.edge-1,Math.floor(current.edge*factor)))
      current={edge,quality:minQuality,blob:await encode(edge,minQuality)}
      if(current.blob.size<=targetBytes){hit=current;break}
      failedEdge=edge
    }
    if(!hit)throw new Error('Could not reach this file-size target. Increase the target or choose a smaller Max Edge; JPEG or WebP may also help if your output format can change.')
    // Reclaim some resolution lost to the geometric step. Only exact-size checks can mark a hit.
    for(let i=0;i<EDGE_REFINEMENTS && failedEdge-hit.edge>2;i++){
      const edge = Math.floor((hit.edge+failedEdge)/2)
      const trial={edge,quality:minQuality,blob:await encode(edge,minQuality)}
      if(trial.blob.size<=targetBytes) hit=trial
      else failedEdge=edge
    }
    if(minQuality!==maxQuality){
      const trial={edge:hit.edge,quality:maxQuality,blob:await encode(hit.edge,maxQuality)}
      if(trial.blob.size<=targetBytes)return trial
    }
  }

  const fitQuality = hit.quality
  if(fitQuality===undefined || maxQuality===undefined || fitQuality===maxQuality) return hit
  let low = fitQuality, high = maxQuality
  for(let i=0;i<QUALITY_REFINEMENTS && high-low>0.015;i++){
    const qualityAt=(low+high)/2
    const trial:Candidate = {edge:hit.edge,quality:qualityAt,blob:await encode(hit.edge,qualityAt)}
    if(trial.blob.size<=targetBytes){hit=trial;low=qualityAt}
    else high=qualityAt
  }
  return hit
}
