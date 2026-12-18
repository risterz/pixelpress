import type {Format} from '../types'
import type {FolderRef} from './folders'
import {outputName} from './names'

const enc=new TextEncoder()
function clipUtf8(value:string,max:number):string{
  let result='',bytes=0
  for(const ch of value){const n=enc.encode(ch).length;if(bytes+n>max)break;bytes+=n;result+=ch}
  return result
}
const invalid=/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu
const reserved=/^(?:aux|con|nul|prn|conin\$|conout\$|(?:com|lpt)[1-9¹²³])(?:\s*\.|$)/i
function segment(name:string,otherwise:string):string{
  const safe=clipUtf8(name.normalize('NFC').replace(invalid,'_').replace(/^[.\s]+|[.\s]+$/g,''),120).replace(/[.\s]+$/g,'')||otherwise
  return reserved.test(safe)?'_'+safe:safe
}
const key=(value:string)=>value.normalize('NFC').toLowerCase()
interface Tree {path:string;children:Map<string,Tree>;used:Set<string>}
function tree(path:string):Tree{return {path,children:new Map(),used:new Set()}}
function reserve(parent:Tree,base:string,ext=''):string{
  let name=base+ext,n=2
  while(parent.used.has(key(name)))name=base+' ('+(n++)+')'+ext
  parent.used.add(key(name))
  return name
}
export interface ZipPlanItem {name:string;format:Format;folder?:FolderRef}
// Reserve directory names before file leaves: a file and folder may not share a
// case-folded name on Windows. Identity uses original folder names, not labels.
export function zipOutputNames(entries:readonly ZipPlanItem[]):string[]{
  const root=tree('')
  const dirs=entries.map(({folder})=>{
    if(folder===undefined)return root
    if(!folder||typeof folder.rootId!=='string'||!folder.rootId.length||folder.rootId.length>100||!Array.isArray(folder.parts)||!folder.parts.length||folder.parts.length>16)
      throw new Error('A folder path is invalid. Remove it and choose the folder again.')
    let dir=root
    for(const [depth,part] of folder.parts.entries()){
      if(typeof part!=='string'||!part.length||part.length>255||part==='.'||part==='..'||part.includes('/')||part.includes('\u0000'))
        throw new Error('A folder path is invalid. Remove it and choose the folder again.')
      const identity=depth===0?JSON.stringify([folder.rootId,part]):part
      let child=dir.children.get(identity)
      if(!child){child=tree(dir.path+reserve(dir,segment(part,'folder'))+'/');dir.children.set(identity,child)}
      dir=child
    }
    return dir
  })
  return entries.map((r,i)=>{
    const out=outputName(r.name,r.format),dot=out.lastIndexOf('.'),dir=dirs[i]
    return dir.path+reserve(dir,out.slice(0,dot),out.slice(dot))
  })
}
