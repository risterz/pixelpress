import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { inspectImage } from '../lib/header'
import { MAX_PIXELS, MAX_SIDE } from '../lib/limits'
import { MAX_REDACTIONS } from '../lib/geometry'
import type { RedactionRect } from '../types'
import './redaction.css'

interface Props {
  file: File
  rects: RedactionRect[]
  onApply: (rects: RedactionRect[]) => void
  onClose: () => void
}
interface Point { x: number; y: number }
interface Drag { id: number; start: Point; end: Point }
type RectField = keyof RedactionRect
type Preview = { file: File; width: number; height: number } | { file: File; error: string }

const smallest = .0001
const fields = [
  ['x', 'Left (%)'], ['y', 'Top (%)'], ['width', 'Width (%)'], ['height', 'Height (%)'],
] as const

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function rectBetween(a: Point, b: Point): RedactionRect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
}

function position(event: PointerEvent<HTMLElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect()
  return {
    x: clamp((event.clientX - bounds.left) / Math.max(Number.EPSILON, bounds.width), 0, 1),
    y: clamp((event.clientY - bounds.top) / Math.max(Number.EPSILON, bounds.height), 0, 1),
  }
}

function fieldBounds(rect: RedactionRect, field: RectField) {
  if (field === 'x') return [0, 1 - rect.width] as const
  if (field === 'y') return [0, 1 - rect.height] as const
  const limit = field === 'width' ? 1 - rect.x : 1 - rect.y
  return [Math.min(smallest, limit), limit] as const
}

function patchField(rect: RedactionRect, field: RectField, value: number): RedactionRect {
  const [min, max] = fieldBounds(rect, field)
  return { ...rect, [field]: clamp(value, min, max) }
}

function boxStyle(rect: RedactionRect): CSSProperties {
  return { left: (100 * rect.x) + '%', top: (100 * rect.y) + '%', width: (100 * rect.width) + '%', height: (100 * rect.height) + '%' }
}

function shown(value: number) {
  return Number((100 * value).toFixed(4))
}

function PercentField({ field, label, rect, onChange }: {
  field: RectField; label: string; rect: RedactionRect; onChange: (value: number) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [min, max] = fieldBounds(rect, field)
  return <label className="redaction-field">
    <span>{label}</span>
    <input type="number" inputMode="decimal" min={shown(min)} max={shown(max)} step="any"
      value={editing ?? shown(rect[field])}
      onFocus={() => setEditing(String(shown(rect[field])))}
      onChange={event => {
        const { value, valueAsNumber } = event.currentTarget
        setEditing(value)
        if (value !== '' && Number.isFinite(valueAsNumber)) onChange(valueAsNumber / 100)
      }}
      onBlur={() => setEditing(null)}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          const delta = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? .01 : .001)
          const next = clamp(rect[field] + delta, min, max)
          setEditing(String(shown(next)))
          onChange(next)
        }
      }}
    />
  </label>
}

export default function RedactionEditor({ file, rects, onApply, onClose }: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const title = useId(), instructions = useId()
  const drag = useRef<Drag | null>(null)
  const [dragBox, setDragBox] = useState<RedactionRect>()
  const [draft, setDraft] = useState(() => rects.map(rect => ({ ...rect })))
  const [selected, setSelected] = useState(0)
  const [preview, setPreview] = useState<Preview>()
  const current = preview?.file === file ? preview : undefined
  const ready = current && 'width' in current ? current : undefined
  const selectedRect = draft[selected]
  const full = draft.length >= MAX_REDACTIONS

  useLayoutEffect(() => {
    const el = modal.current
    if (!el) return
    el.showModal()
    return () => { if (el.open) el.close() }
  }, [])

  useEffect(() => {
    let stale = false
    const surface = canvas.current
    if (!surface) return
    async function draw(target: HTMLCanvasElement) {
      let bitmap: ImageBitmap | undefined
      let decoding = false
      try {
        if (typeof createImageBitmap !== 'function') throw new Error('This browser cannot show the redaction preview. Open PixelPress in a current browser with local image processing enabled.')
        const header = await inspectImage(file)
        if (stale) return
        decoding = true
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
        if (stale) return
        const { width, height } = bitmap
        if (!width || !height || width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS ||
          !((width === header.width && height === header.height) || (width === header.height && height === header.width))) {
          throw new Error('Decoded dimensions do not match the image header or safety limits. Re-save the image and try again.')
        }
        const scale = Math.min(1, 1536 / Math.max(width, height))
        target.width = Math.max(1, Math.round(width * scale))
        target.height = Math.max(1, Math.round(height * scale))
        const context = target.getContext('2d')
        if (!context) throw new Error('Local preview memory is unavailable. Try a smaller image.')
        context.imageSmoothingQuality = 'high'
        context.drawImage(bitmap, 0, 0, target.width, target.height)
        setPreview({ file, width, height })
      } catch (error) {
        if (stale) return
        setPreview({ file, error: error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : decoding ? 'This image could not be decoded for redaction. Re-save it as a still PNG, JPEG, or WebP and try again.'
            : 'This image could not be opened for redaction. Choose a saved PNG, JPEG, or WebP image.' })
      } finally {
        bitmap?.close()
      }
    }
    void draw(surface)
    return () => {
      stale = true
      surface.width = 1
      surface.height = 1
    }
  }, [file])

  function append(rect: RedactionRect) {
    if (!ready || full) return
    setDraft(old => old.length >= MAX_REDACTIONS ? old : [...old, rect])
    setSelected(draft.length)
  }

  function remove(index: number) {
    setDraft(old => old.filter((_, i) => i !== index))
    setSelected(old => old > index ? old - 1 : old === index ? Math.min(old, Math.max(0, draft.length - 2)) : old)
  }

  function cancelDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    setDragBox(undefined)
  }

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (!ready || !event.isPrimary || event.button !== 0) return
    const point = position(event)
    drag.current = { id: event.pointerId, start: point, end: point }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id !== event.pointerId || full) return
    drag.current.end = position(event)
    setDragBox(rectBetween(drag.current.start, drag.current.end))
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id !== event.pointerId) return
    const { start } = drag.current
    const end = position(event)
    const box = rectBetween(start, end)
    cancelDrag(event)
    const bounds = event.currentTarget.getBoundingClientRect()
    if (box.width * bounds.width >= 3 && box.height * bounds.height >= 3) {
      append(box)
      return
    }
    for (let index = draft.length - 1; index >= 0; index--) {
      const region = draft[index]
      if (end.x >= region.x && end.x <= region.x + region.width && end.y >= region.y && end.y <= region.y + region.height) {
        setSelected(index)
        break
      }
    }
  }

  return <dialog className="modal redaction-modal" ref={modal} aria-labelledby={title} aria-describedby={instructions}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose()
    }}>
    <header className="panel-head">
      <div><span className="eyebrow">Protect details</span><h2 id={title}>Redact image</h2></div>
      <button type="button" className="btn btn-icon" aria-label="Close redaction editor" onClick={onClose}><X size={20}/></button>
    </header>
    <p className="preview-name">{file.name}</p>
    <p id={instructions} className="redaction-instructions">Drag to mark an area, or add a rectangle and enter its position and size. Black blocks cover only the selected pixels after you convert again. Your original stays unchanged.</p>

    <div className="redaction-well" hidden={!ready}>
      <div className="redaction-image" data-redaction-image style={ready ? { '--redaction-ratio': ready.width / ready.height } as CSSProperties : undefined}
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}>
        <canvas ref={canvas} role="img" aria-label="Original image with temporary black redaction rectangles" />
        {draft.map((box, index) => <span className="redaction-box" data-redaction-box="" data-selected={selected === index}
          style={boxStyle(box)} key={index} aria-hidden="true" />)}
        {dragBox && <span className="redaction-box redaction-box-drawing" style={boxStyle(dragBox)} aria-hidden="true" />}
      </div>
    </div>
    {!ready && <p className="redaction-status" role="status">{current && 'error' in current ? current.error : 'Preparing a local preview…'}</p>}

    <div className="redaction-toolbar">
      <button type="button" className="btn btn-secondary" disabled={!ready || full}
        onClick={() => append({ x: .35, y: .35, width: .3, height: .3 })}><Plus size={17}/>Add rectangle</button>
      <button type="button" className="btn btn-text" disabled={!draft.length} onClick={() => { setDraft([]); setSelected(0) }}>Clear rectangles</button>
      <span role="status" className="redaction-count">{draft.length} / {MAX_REDACTIONS} rectangles{full ? ' · Limit reached' : ''}</span>
    </div>

    {draft.length > 0 && <div className="redaction-controls">
      <div className="redaction-buttons" role="group" aria-label="Choose a rectangle">
        {draft.map((_, index) => <button type="button" className="btn" key={index} aria-pressed={selected === index}
          onClick={() => setSelected(index)}>Rectangle {index + 1}</button>)}
      </div>
      {selectedRect && <fieldset className="redaction-properties" key={selected}>
        <legend>Rectangle {selected + 1} position and size</legend>
        <div className="redaction-fields">
          {fields.map(([field, label]) => <PercentField key={field} field={field} label={label} rect={selectedRect}
            onChange={value => setDraft(old => old.map((box, index) => index === selected ? patchField(box, field, value) : box))} />)}
        </div>
        <button className="btn btn-text" type="button" onClick={() => remove(selected)}>Remove rectangle {selected + 1}</button>
      </fieldset>}
    </div>}

    <p className="redaction-note">After converting, preview the result and check the file you export before sharing it.</p>
    <footer className="redaction-footer">
      <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
      <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => onApply(draft.map(rect => ({ ...rect })))}>
        <Check size={17}/>Save redactions
      </button>
    </footer>
  </dialog>
}
