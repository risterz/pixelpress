export type Format = 'jpeg' | 'png' | 'webp'
export type ExactSize = {width:number;height:number;mode:'cover'|'contain'}
export type RedactionRect = {x:number;y:number;width:number;height:number}
export interface Settings { format: Format; quality: number; maxEdge: number; targetBytes?: number; exact?: ExactSize; redactions?: RedactionRect[] }
export interface ImageResult { blob: Blob; width: number; height: number; name: string; targetBytes?: number; qualityUsed?: number }
export interface JobOptions { signal?: AbortSignal; onProgress?: (stage: string) => void }
export type Reply<T> = { type: 'progress'; stage: string } | { type: 'done'; result: T } | { type: 'error'; message: string }
export interface ConvertRequest {file: File; settings: Settings}
export interface ZipRequest { results: (ImageResult & {folder?:import('../lib/folders').FolderRef})[] }
