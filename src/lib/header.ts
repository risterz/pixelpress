import { MAX_FILE_BYTES, MAX_PIXELS, MAX_SIDE } from './limits'
import type { Format } from '../types'

export interface Header { format: Format; width: number; height: number }
const bad = () => new Error('The image header could not be read. Save a fresh copy and try again.')
const animation = () => new Error('Animated images are not supported. Export a single still frame and add it again.')
function checked(format: Format, width: number, height: number): Header {
  if (!width || !height) throw bad()
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS)
    throw new Error('Image is too large to decode safely. Use 24 megapixels or fewer and at most 16,384 px per side.')
  return { format, width, height }
}
const tag = (b: Uint8Array, p: number) => String.fromCharCode(...b.subarray(p, p+4))
const u16be = (b: Uint8Array,p:number) => b[p]*256+b[p+1]
const u16le = (b: Uint8Array,p:number) => b[p]+b[p+1]*256
const u24le = (b: Uint8Array,p:number) => b[p]+b[p+1]*256+b[p+2]*65536
const u32be = (b: Uint8Array,p:number) => b[p]*16777216+b[p+1]*65536+b[p+2]*256+b[p+3]
const u32le = (b: Uint8Array,p:number) => u24le(b,p)+b[p+3]*16777216

export async function inspectImage(file: Blob): Promise<Header> {
  if (!file.size) throw new Error('This file is empty. Choose a saved image and try again.')
  if (file.size > MAX_FILE_BYTES) throw new Error('This file exceeds 32 MiB. Choose a smaller image.')
  const b = new Uint8Array(await file.slice(0,Math.min(file.size, 65536)).arrayBuffer())
  async function bytes(offset:number, len:number) {
    if (offset < 0 || offset+len>file.size) throw bad()
    return offset+len<=b.length ? b.subarray(offset,offset+len) : new Uint8Array(await file.slice(offset,offset+len).arrayBuffer())
  }
  if (b.length>=24 && b[0] === 137 && tag(b, 1) === 'PNG\r' && b[5] === 10 && b[6]===26 && b[7]===10) {
    if (u32be(b,8)!==13 || tag(b,12)!=='IHDR') throw bad()
    const h=checked('png',u32be(b,16),u32be(b,20))
    let pos=33
    for (let i=0;i<2048 && pos+12<=file.size;i++) {
      const chunk=await bytes(pos,8), size=u32be(chunk,0), typ=tag(chunk,4)
      if (pos+12+size>file.size) throw bad()
      if (typ==='acTL'||typ==='fcTL'||typ==='fdAT') throw animation()
      if (typ==='IDAT') return h
      if (typ==='IHDR'||typ==='IEND') throw bad()
      pos+=12+size
    }
    throw bad()
  }
  if (b[0]===255 && b[1]===216) {
    // JPEG's SOF holds the pre-orientation dimensions. A later axis swap is safe.
    let pos=2
    for (let i=0;i<2048 && pos+4<=file.size;i++) {
      const head=await bytes(pos,4)
      if (head[0]!==255) throw bad()
      const marker=head[1]
      if (marker===255) {pos++;continue}
      if (marker===0xda || marker===0xd9 || marker===0) throw bad()
      if (marker===0x01 || (marker>=0xd0 && marker<=0xd7)) {pos+=2;continue}
      const size=u16be(head,2)
      if (size<2 || pos+2+size>file.size) throw bad()
      if ((marker>=0xc0 && marker<=0xcf) && ![0xc4,0xc8,0xcc].includes(marker)) {
        if (size<8) throw bad()
        const sof=await bytes(pos+4,5)
        return checked('jpeg',u16be(sof,3),u16be(sof,1))
      }
      pos+=2+size
    }
    throw bad()
  }
  if (b.length>=20 && tag(b,0)==='RIFF' && tag(b,8)==='WEBP') {
    const end=u32le(b,4)+8
    if(end>file.size || end<20)throw bad()
    let ext:Header|undefined, pos=12
    for(let i=0;i<2048 && pos+8<=end;i++){
      const head=await bytes(pos,8), typ=tag(head,0), size=u32le(head,4)
      if (pos+8+size>end) throw bad()
      if (typ==='ANIM'||typ==='ANMF') throw animation()
      if(typ==='VP8X'){
        if(size!==10 || ext)throw bad()
        const x=await bytes(pos+8,10)
        if(x[0]&2)throw animation()
        ext=checked('webp',1+u24le(x,4),1+u24le(x,7))
      }else if(typ==='VP8 ' || typ==='VP8L'){
        let h:Header
        if(typ==='VP8 '){
          if(size<10)throw bad()
          const x=await bytes(pos+8,10)
          if((x[0]&1)!==0||x[3]!==0x9d||x[4]!==0x01||x[5]!==0x2a)throw bad()
          h=checked('webp',u16le(x,6)&0x3fff,u16le(x,8)&0x3fff)
        }else{
          if(size<5)throw bad()
          const x=await bytes(pos+8,5)
          if(x[0]!==0x2f)throw bad()
          h=checked('webp',1+(u16le(x,1)&0x3fff),1+(((x[2]>>6)|(x[3]<<2)|(x[4]<<10))&0x3fff))
        }
        if(ext && (ext.width!==h.width || ext.height!==h.height))throw bad()
        return h
      }
      pos+=8+size+(size&1)
    }
    throw bad()
  }
  throw new Error('Unsupported or damaged image. Add a still JPEG, PNG or WebP file.')
}
