import { Zip, ZipPassThrough } from 'fflate'
import { zipOutputNames, type ZipPlanItem } from '../lib/folderZip'
import { MAX_ARCHIVE_BYTES,MAX_ZIP_ENTRIES } from '../lib/limits'
import type { Reply, ZipRequest } from '../types'

const port=self as unknown as {onmessage:((e:MessageEvent<ZipRequest>)=>void)|null;postMessage:(reply:Reply<Blob>)=>void}
port.onmessage=async ({data:{results}})=>{
  let zip: Zip|undefined
  try{
    if (!results.length || results.length>MAX_ZIP_ENTRIES) throw new Error('Choose 1 to '+MAX_ZIP_ENTRIES+' finished outputs for a ZIP.')
    const bytes = results.reduce((sum,r)=>sum+r.blob.size,0)
    if(bytes>MAX_ARCHIVE_BYTES)throw new Error('The results exceed the 192 MiB ZIP limit. Download images individually or make a smaller batch.')
    const parts:Blob[]=[]
    let done=false,zipError:Error|undefined
    zip=new Zip((err,chunk,final)=>{
      if(err){zipError=err;return}
      if(chunk.byteLength){parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))}
      if(final)done=true
    })
    const paths=zipOutputNames(results.map((r):ZipPlanItem=>{
      const format=r.blob.type==='image/jpeg'?'jpeg':r.blob.type==='image/webp'?'webp':r.blob.type==='image/png'?'png':null
      if(!format || !r.blob.size)throw new Error('A result is missing. Convert it again before downloading a ZIP.')
      return {name:r.name,format,folder:r.folder}
    }))
    for(const [i,r] of results.entries()){
      const f=new ZipPassThrough(paths[i])
      zip.add(f)
      // STORE avoids recompressing already compressed pixels. At most one 256 KiB source slice is read at a time.
      for(let offset=0;offset<r.blob.size;offset+=262144){
        const end=Math.min(offset+262144,r.blob.size)
        f.push(new Uint8Array(await r.blob.slice(offset,end).arrayBuffer()),end===r.blob.size)
        if(zipError)throw zipError
      }
      port.postMessage({type:'progress',stage:'Packed '+(i+1)+' of '+results.length})
    }
    zip.end()
    if(zipError)throw zipError
    if(!done)throw new Error('The ZIP could not finish. Download images individually or retry.')
    port.postMessage({type:'done',result:new Blob(parts,{type:'application/zip'})})
  }catch(e){
    zip?.terminate()
    port.postMessage({type:'error',message:e instanceof Error?e.message:'The ZIP could not be made. Download images individually or retry.'})
  }
}
