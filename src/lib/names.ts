import type { Format } from '../types'
export function outputName(name: string, format: Format): string {
  const leaf = name.split(/[\\/]/).pop() || 'image'
  let stem=leaf.normalize('NFC').replace(/\.[^.]*$/,'')
    .replace(/[<>:"|?*\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g,'_')
    .replace(/^[.\s]+|[.\s]+$/g,'')||'image'
  if(/^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])(?:\s*\.|$)/i.test(stem))stem='_'+stem
  const ext='.'+(format==='jpeg'?'jpg':format), enc=new TextEncoder()
  // POSIX filesystems commonly cap names at 255 bytes. Leave collision room for a ZIP suffix.
  let kept='',bytes=ext.length,count=0
  for(const c of stem){const n=enc.encode(c).length;if(++count>80||bytes+n>240)break;kept+=c;bytes+=n}
  return (kept.replace(/[.\s]+$/g,'')||'image')+ext
}
export function distinctName(name: string, used: Set<string>): string {
  const dot = name.lastIndexOf('.')
  const stem = dot >= 0 ? name.slice(0, dot) : name, ext = dot >= 0 ? name.slice(dot) : ''
  let candidate = name, n = 2
  while (used.has(candidate.normalize('NFC').toLowerCase())) candidate = stem + ' (' + n++ + ')' + ext
  used.add(candidate.normalize('NFC').toLowerCase())
  return candidate
}
