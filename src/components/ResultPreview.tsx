import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { ArrowLeftRight, Download, X } from 'lucide-react'
import { bytes, displaySettings, type Item } from '../hooks/useQueue'
import { inspectImage, type Header } from '../lib/header'
import { exactBytes } from '../hooks/exportSettings'
import type { ImageResult } from '../types'
import './preview.css'

interface Dimensions { width: number; height: number }
interface Photo { blob: Blob; url?: string; size?: Dimensions; failed?: boolean }
type Magnification = 1 | 2 | 4
const magnifications: readonly Magnification[] = [1, 2, 4]

function usePhoto(blob?: Blob) {
  const [loaded, setLoaded] = useState<Photo>()
  useEffect(() => {
    if (!blob) return
    let url: string
    try {
      url = URL.createObjectURL(blob)
    } catch {
      setLoaded({ blob, failed: true })
      return
    }
    setLoaded({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])
  const photo = loaded?.blob === blob ? loaded : undefined
  const update = (image: HTMLImageElement, failed = false) => {
    const url = image.getAttribute('src')
    const { naturalWidth: width, naturalHeight: height } = image
    const size = width > 0 && height > 0 ? { width, height } : undefined
    setLoaded(old => old?.url && old.url === url ? { ...old, size, failed: failed || !size } : old)
  }
  return { photo, update }
}

function useSourceHeader(file?: File) {
  const [found, setFound] = useState<{ file: File; header: Header }>()
  useEffect(() => {
    if(!file)return
    let current = true
    void inspectImage(file).then(header => {
      if (current) setFound({ file, header })
    }, () => { /* Preview may still be shown using the browser's decoded dimensions. */ })
    return () => { current = false }
  }, [file])
  return found && found.file === file ? found.header : undefined
}

function useModal() {
  const el = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = el.current
    if (!d) return
    d.showModal()
    return () => { if (d.open) d.close() }
  }, [])
  return el
}

function formatLabel(type: string | undefined, filename: string) {
  if (type === 'image/jpeg' || type === 'image/jpg' || (!type && /\.jpe?g$/i.test(filename))) return 'JPEG'
  if (type === 'image/png' || (!type && /\.png$/i.test(filename))) return 'PNG'
  if (type === 'image/webp' || (!type && /\.webp$/i.test(filename))) return 'WebP'
  return 'Image'
}

function dimsLabel(size?: Dimensions) {
  return size ? size.width + ' × ' + size.height + ' px' : 'Dimensions unavailable'
}

function displayedSourceSize(header?: Header, decoded?: Dimensions): Dimensions | undefined {
  if (!header || !decoded) return decoded ?? header
  const rotated = (header.width > header.height) !== (decoded.width > decoded.height)
  return rotated ? { width: header.height, height: header.width } : header
}

function aligns(source: Dimensions, output: Dimensions) {
  const ratioKept = source.width * output.height === source.height * output.width
  if (ratioKept) return true
  // Resizing rounds only the minor edge. Never hide a visible mismatch caused by tiny dimensions.
  const landscape = source.width >= source.height
  const expectedMinor = landscape
    ? source.height * output.width / source.width
    : source.width * output.height / source.height
  const error = Math.abs((landscape ? output.height : output.width) - expectedMinor)
  return error <= .50000001 && error <= expectedMinor * .01
}

function panOffset(fraction: number, position: number) {
  return (1 - fraction) * (fraction > 1 ? position : 50) + '%'
}

interface PreviewProps {
  item: Item
  outputName?: string
  comparison?: {result:ImageResult;name:string;onSave:()=>void}
  onClose: () => void
  onSave: () => void
}

export default function ResultPreview({ item, outputName, comparison, onClose, onSave }: PreviewProps) {
  const el = useModal()
  const original = usePhoto(comparison?.result.blob??item.file)
  const converted = usePhoto(item.result?.blob)
  const sourceHeader = useSourceHeader(comparison?undefined:item.file)
  const titleId = useId(), revealId = useId(), hintId = useId()
  const [reveal, setReveal] = useState(50)
  const [zoom, setZoom] = useState<Magnification>(1)
  const [panX, setPanX] = useState(50), [panY, setPanY] = useState(50)
  const pointer = useRef<number | null>(null)
  const originalSize = comparison?{width:comparison.result.width,height:comparison.result.height}:displayedSourceSize(sourceHeader, original.photo?.size)
  const resultSize = item.result ? { width: item.result.width, height: item.result.height } : converted.photo?.size
  const failed = original.photo?.failed || converted.photo?.failed
  const ready = Boolean(original.photo?.size && converted.photo?.size && originalSize && resultSize && !failed)
  const overlay = Boolean(ready && originalSize && resultSize && (comparison?originalSize.width===resultSize.width&&originalSize.height===resultSize.height:aligns(originalSize, resultSize)))
  const ratio = originalSize ? originalSize.width / originalSize.height : 1.5
  const frame = Math.max(.9, Math.min(1.85, ratio))
  const xFraction = Math.min(1, ratio / frame) * zoom
  const yFraction = Math.min(1, frame / ratio) * zoom
  const overlayStyle = overlay ? {
    '--preview-reveal': reveal + '%',
    '--preview-ratio': frame,
    '--preview-width': (100 * xFraction) + '%',
    '--preview-height': (100 * yFraction) + '%',
    '--preview-left': panOffset(xFraction, panX),
    '--preview-top': panOffset(yFraction, panY),
  } as CSSProperties : undefined
  const leftLabel=comparison?'WebP':'Converted',rightLabel=comparison?'JPEG':'Original'
  const position = reveal === 0 ? rightLabel+' only' : reveal === 100 ? leftLabel+' only' : reveal + (comparison?'% WebP':'% converted')
  const resultName = outputName || item.result?.name
  const sourceFormat = comparison?'JPEG':formatLabel(sourceHeader ? 'image/' + sourceHeader.format : item.file.type, item.file.name)
  const resultFormat = formatLabel(item.result?.blob.type, resultName || '')

  function wipe(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    if (width) setReveal(Math.round(Math.max(0, Math.min(100, (event.clientX - left) * 100 / width))))
  }
  function startWipe(event: PointerEvent<HTMLDivElement>) {
    if (!overlay || !event.isPrimary || event.button !== 0) return
    pointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    wipe(event)
  }
  function endWipe(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId === pointer.current) pointer.current = null
  }
  function center() {
    setPanX(50)
    setPanY(50)
  }
  function changeZoom(value: Magnification) {
    setZoom(value)
    if (value === 1) center()
  }

  return <dialog
    aria-labelledby={titleId}
    className="modal preview-modal"
    ref={el}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose()
    }}
  >
    <div className="panel-head">
      <div><span className="eyebrow">Output inspection</span><h2 id={titleId}>{comparison?'Compare formats':'Compare images'}</h2></div>
      <button type="button" className="btn btn-icon" aria-label="Close preview" onClick={onClose}><X size={20}/></button>
    </div>
    <p className="preview-name">{item.file.name}</p>
    <div className="compare-specs">
      <div className="compare-spec compare-spec-result">
        <strong>{leftLabel}</strong>
        {resultName && resultName !== item.file.name && <span className="compare-output-name">{resultName}</span>}
        <span>{resultFormat} · {comparison?exactBytes(item.result?.blob.size??0):bytes(item.result?.blob.size ?? 0)}</span>
        <span>{dimsLabel(resultSize)}</span>
      </div>
      <div className="compare-spec">
        <strong>{rightLabel}</strong>
        {comparison&&<span className="compare-output-name">{comparison.name}</span>}
        <span>{sourceFormat} · {comparison?exactBytes(comparison.result.blob.size):bytes(item.file.size)}</span>
        <span>{dimsLabel(originalSize)}</span>
      </div>
    </div>
    <div
      className="compare-optics"
      data-preview-mode={overlay ? 'overlay' : 'side-by-side'}
      data-reveal={reveal}
      data-zoom={zoom}
      style={overlayStyle}
      onPointerDown={startWipe}
      onPointerMove={event => { if (event.pointerId === pointer.current) wipe(event) }}
      onPointerUp={endWipe}
      onPointerCancel={endWipe}
      onLostPointerCapture={endWipe}
    >
      <div className="compare-picture compare-picture-result">
        {converted.photo?.url && !converted.photo.failed && <img src={converted.photo.url} draggable={false} decoding="async" alt={comparison?'WebP export':'Converted image'}
          onLoad={event => converted.update(event.currentTarget)} onError={event => converted.update(event.currentTarget, true)} />}
      </div>
      <div className="compare-picture compare-picture-original">
        {original.photo?.url && !original.photo.failed && <img src={original.photo.url} draggable={false} decoding="async" alt={comparison?'JPEG export':'Original image'}
          onLoad={event => original.update(event.currentTarget)} onError={event => original.update(event.currentTarget, true)} />}
      </div>
      {overlay && <span className="compare-divider" aria-hidden="true"><ArrowLeftRight size={19}/></span>}
    </div>
    {overlay ? <div className="compare-tools">
      <div className="compare-reveal">
        <div className="compare-control-title">
          <label htmlFor={revealId}>{comparison?'Reveal WebP image':'Reveal converted image'}</label><span className="compare-value" aria-hidden="true">{position}</span>
        </div>
        <input id={revealId} type="range" min="0" max="100" step="1" value={reveal} aria-valuetext={position}
          aria-describedby={hintId} onChange={event => setReveal(event.currentTarget.valueAsNumber)}
          onKeyDown={event => {
            if (event.key !== 'Home' && event.key !== 'End') return
            event.preventDefault()
            setReveal(event.key === 'Home' ? 0 : 100)
          }} />
        <p id={hintId} className="compare-hint">{comparison?'Drag the divider or use the slider. Home shows JPEG; End shows WebP.':'Drag the divider or use the slider. Home shows only the original; End shows only the result.'}</p>
      </div>
      <div className="compare-zoom" role="group" aria-label="Image zoom">
        <strong>Zoom</strong>
        {magnifications.map(value => <button key={value} type="button" className="btn compare-zoom-button"
          aria-pressed={zoom === value} aria-label={'Zoom ' + value + '×'} onClick={() => changeZoom(value)}>{value}×</button>)}
      </div>
      {zoom > 1 && <div className="compare-pan">
        <label>Pan horizontally
          <input type="range" min="0" max="100" step="1" value={panX} disabled={xFraction <= 1}
            onChange={event => setPanX(event.currentTarget.valueAsNumber)} />
        </label>
        <label>Pan vertically
          <input type="range" min="0" max="100" step="1" value={panY} disabled={yFraction <= 1}
            onChange={event => setPanY(event.currentTarget.valueAsNumber)} />
        </label>
        <button className="btn btn-secondary" type="button" onClick={center}>Center image</button>
      </div>}
    </div> : <p className="compare-fallback" role="status">
      {failed ? 'The browser could not display one of these files. You can still download the result.'
        : ready ? (comparison?'The exported pixel dimensions differ. Both images are shown without stretching.':'The aspect ratios differ. Both images are shown without stretching.')
        : 'Loading image previews…'}
    </p>}
    <div className="batch-bar">
      <span>{comparison?'Same budget: '+((item.used?.targetBytes??0)/1000).toLocaleString()+' KB per format. JPEG uses white where WebP can keep transparency.':item.used && displaySettings(item.used, item.result)}</span>
      {comparison&&<button type="button" className="btn btn-secondary" onClick={comparison.onSave}><Download size={16}/>Download JPEG</button>}
      <button type="button" className="btn btn-primary" disabled={!item.result} onClick={onSave}><Download size={16}/>{comparison?'Download WebP':'Download image'}</button>
    </div>
  </dialog>
}

export function ClearConfirm({onClose,onConfirm}:{onClose:()=>void;onConfirm:()=>void}){
 const el=useModal()
 return <dialog ref={el} className="modal confirm-modal" aria-labelledby="clear-title" onCancel={e=>{e.preventDefault();onClose()}}><h2 id="clear-title">Clear this queue?</h2><p>This removes these files and any results from PixelPress. Your original files and saved downloads are not changed.</p><div className="confirm-actions"><button type="button" className="btn btn-secondary" onClick={onClose}>Keep files</button><button type="button" className="btn btn-primary" onClick={onConfirm}>Clear files</button></div></dialog>
}
