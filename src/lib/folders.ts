// Files and their source paths are kept in memory for this queue only.
import { MAX_BATCH_BYTES, MAX_FILE_BYTES, MAX_FILES } from './limits'
export interface FolderRef {rootId:string;parts:string[]}
export interface PickedImage {file:File;folder?:FolderRef}
export interface IntakeResult {images:PickedImage[];notice:string}
const MAX_SCAN=10_000
export const MAX_FOLDER_DEPTH=16
let nextRoot=0
const rootId=()=> 'folder-'+(++nextRoot)
const validPart=(s:string)=>s.length>0&&s.length<=255&&s!=='.'&&s!=='..'&&!s.includes('/')&&!s.includes('\u0000')
const imageLike=(f:File)=>/\.(?:jpe?g|png|webp)$/i.test(f.name)||/^image\/(?:jpeg|png|webp)$/i.test(f.type)
class Intake {
  images:PickedImage[]=[]
  seen=0; total=0; skipped=0; problems=0; limit=false; scanLimit=false
  inspect():boolean{if(this.seen>=MAX_SCAN){this.scanLimit=true;return false}this.seen++;return true}
  add(file:File,folder?:FolderRef){
    if(folder&&!imageLike(file)){this.skipped++;return}
    if(this.images.length>=MAX_FILES){this.limit=true;return}
    if(file.size>MAX_FILE_BYTES||file.size+this.total>MAX_BATCH_BYTES){this.problems++;return}
    this.images.push({file,folder});this.total+=file.size
  }
  result():IntakeResult{
    return {images:this.images,notice:[
      this.skipped?this.skipped+' non-image '+(this.skipped===1?'file skipped.':'files skipped.'):'',
      this.problems?'Some entries were unreadable, too large, or had an unsupported path.':'',
      this.limit?'Stopped at '+MAX_FILES+' images per import.':'',
      this.scanLimit?'Scan stopped at '+MAX_SCAN.toLocaleString('en-US')+' entries. Import smaller folders to continue.':'',
      !this.images.length&&!this.problems&&!this.skipped&&!this.limit&&!this.scanLimit?'No images found in this selection.':'',
    ].filter(Boolean).join(' ')}
  }
}
function addRelative(intake:Intake,file:File,groups:Map<string,string>,expectFolder:boolean){
  const path=file.webkitRelativePath
  if(!path){if(expectFolder)intake.problems++;else intake.add(file);return}
  // A backslash can be a real character on Unix; it is never a directory separator here.
  if(path.length>4200){intake.problems++;return}
  const parts=path.split('/'), leaf=parts.pop()
  if(!leaf||leaf!==file.name||!parts.length||parts.length>MAX_FOLDER_DEPTH||parts.some(s=>!validPart(s))){intake.problems++;return}
  let id=groups.get(parts[0]);if(!id){id=rootId();groups.set(parts[0],id)}
  intake.add(file,{rootId:id,parts})
}
export function readFolderSelection(files:ArrayLike<File>):IntakeResult{
  const intake=new Intake(),groups=new Map<string,string>()
  for(let i=0;i<files.length;i++){
    if(intake.images.length>=MAX_FILES){intake.limit=true;break}
    if(!intake.inspect())break
    addRelative(intake,files[i],groups,true)
  }
  return intake.result()
}

type Captured={entry?:FileSystemEntry;file?:File}
const readFile=(e:FileSystemEntry)=>new Promise<File>((ok,no)=>(e as FileSystemFileEntry).file(ok,no))
const children=(r:FileSystemDirectoryReader)=>new Promise<FileSystemEntry[]>((ok,no)=>r.readEntries(ok,no))
// Capture all drag handles synchronously: the browser protects dataTransfer once drop returns.
export async function readDroppedImages(dt:DataTransfer):Promise<IntakeResult>{
  const intake=new Intake(),roots:Captured[]=[],groups=new Map<string,string>()
  const list=dt.items
  if(list?.length){
    for(let i=0;i<Math.min(list.length,MAX_SCAN);i++){
      const item=list[i];if(item.kind!=='file')continue
      let entry:FileSystemEntry|null=null
      try{entry=item.webkitGetAsEntry?.()??null}catch{/* fall back to native File */}
      if(entry)roots.push({entry})
      else {const file=item.getAsFile?.();if(file)roots.push({file});else intake.problems++}
    }
    if(list.length>MAX_SCAN)intake.scanLimit=true
  }
  if(!roots.length){
    const list=dt.files
    for(let i=0;i<Math.min(list.length,MAX_SCAN);i++)roots.push({file:list[i]})
    if(list.length>MAX_SCAN)intake.scanLimit=true
  }
  const stop=()=>{if(intake.images.length>=MAX_FILES){intake.limit=true;return true}return false}
  async function visit(entry:FileSystemEntry,id:string,parents:string[]):Promise<boolean>{
    if(stop()||!intake.inspect())return false
    if(entry.isDirectory){
      if(parents.length>=MAX_FOLDER_DEPTH||!validPart(entry.name)){intake.problems++;return true}
      const parts=[...parents,entry.name]
      try{
        const reader=(entry as FileSystemDirectoryEntry).createReader()
        while(true){
          const batch=await children(reader)
          if(!batch.length)break
          for(const child of batch)if(!await visit(child,id,parts))return false
        }
      }catch{intake.problems++}
    }else if(entry.isFile){
      try{const f=await readFile(entry);intake.add(f,parents.length?{rootId:id,parts:parents}:undefined)}catch{intake.problems++}
    }else intake.problems++
    return true
  }
  for(const r of roots){
    if(stop())break
    if(r.entry){if(!await visit(r.entry,rootId(),[]))break}
    else if(r.file){if(!intake.inspect())break;addRelative(intake,r.file,groups,false)}
  }
  return intake.result()
}
