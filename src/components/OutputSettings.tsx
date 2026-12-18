import { useRef, useState } from 'react'
import { SlidersHorizontal, Info, Check } from 'lucide-react'
import type { Format, Settings } from '../types'
import { MIN_TARGET_KB, MAX_TARGET_KB } from '../hooks/exportSettings'
import { EXACT_MIN_SIDE, EXACT_MAX_SIDE } from '../lib'
import { MAX_EDGE_OPTIONS, validExactSide } from '../hooks/usePreferences'
import { MAX_RECIPES, useRecipes } from '../hooks/useRecipes'
import WorkflowSettings from './WorkflowSettings'
import type { Workflow } from '../lib/variants'
import './output-settings.css'
const formats: {v:Format,n:string}[]=[{v:'jpeg',n:'JPEG'},{v:'png',n:'PNG'},{v:'webp',n:'WebP'}]
const presets=[{name:'Small',quality:.65,maxEdge:1280},{name:'Balanced',quality:.82,maxEdge:2048},{name:'Detailed',quality:.94,maxEdge:0}]
interface Props {
  settings:Settings
  workflow:Workflow
  onWorkflow:(w:Workflow)=>void
  onWorkflowValidity:(v:boolean)=>void
  onChange:(s:Settings)=>void
  onValidityChange:(valid:boolean)=>void
  onApplyRecipe:(s:Settings)=>void
  targetSize:string
  invalidTarget:boolean
  onToggleTarget:(enabled:boolean)=>void
  onTargetSize:(value:string)=>void
  rename:boolean
  prefix:string
  exampleName:string
  onToggleRename:(enabled:boolean)=>void
  onPrefix:(value:string)=>void
}
const DEFAULT_EXACT = { width:1080, height:1080, mode:'cover' } as const
type ExactDraft = { width:string; height:string }
function fields(exact: Settings['exact']): ExactDraft {
  return { width:String(exact?.width ?? DEFAULT_EXACT.width), height:String(exact?.height ?? DEFAULT_EXACT.height) }
}
function exactNumber(raw: string) {
  if (!/^\d+$/.test(raw)) return
  const n = Number(raw)
  return validExactSide(n) ? n : undefined
}
export default function OutputSettings({settings,workflow,onWorkflow,onWorkflowValidity,onChange,onValidityChange,onApplyRecipe,targetSize,invalidTarget,onToggleTarget,onTargetSize,rename,prefix,exampleName,onToggleRename,onPrefix}:Props) {
  const update=(v:Partial<Settings>)=>onChange({...settings,...v})
  const exact=settings.exact, targetOn=settings.targetBytes!==undefined
  const [draft,setDraft]=useState(()=>fields(exact))
  const invalidWidth=exact!==undefined&&exactNumber(draft.width)===undefined
  const invalidHeight=exact!==undefined&&exactNumber(draft.height)===undefined
  const invalidExact=invalidWidth||invalidHeight
  const {recipes,storage,save,remove}=useRecipes()
  const [selected,setSelected]=useState(()=>recipes[0]?.name??'')
  const [recipeName,setRecipeName]=useState('')
  const recipeInput=useRef<HTMLInputElement>(null)
  const [recipeError,setRecipeError]=useState('')
  const [recipeNotice,setRecipeNotice]=useState('')
  const recipe=recipes.find(r=>r.name===selected)
  const canSave=workflow.mode==='single'&&Boolean(recipeName.trim())&&!invalidExact&&!invalidTarget&&recipes.length<MAX_RECIPES
  function toggleExact(enabled:boolean){
    setDraft(fields(undefined))
    onValidityChange(true)
    update({exact:enabled?{...DEFAULT_EXACT}:undefined})
  }
  function editExact(field:keyof ExactDraft,value:string){
    const next={...draft,[field]:value}
    const width=exactNumber(next.width), height=exactNumber(next.height)
    setDraft(next)
    onValidityChange(width!==undefined&&height!==undefined)
    if(exact&&width!==undefined&&height!==undefined)update({exact:{width,height,mode:exact.mode}})
  }
  function saveRecipe(){
    if(!canSave)return
    const result=save(recipeName,settings)
    if('error' in result){setRecipeError(result.error);setRecipeNotice('');return}
    setRecipeError('');setRecipeName('');setSelected(result.name)
    setRecipeNotice('Saved recipe “'+result.name+'”.')
  }
  function applyRecipe(){
    if(!recipe)return
    setDraft(fields(recipe.settings.exact))
    onValidityChange(true)
    onApplyRecipe(recipe.settings)
    setRecipeNotice('Applied recipe “'+recipe.name+'”.')
  }
  function deleteRecipe(){
    if(!recipe)return
    const next=remove(recipe.name)
    setSelected(next)
    if(!next)recipeInput.current?.focus()
    setRecipeNotice('Deleted recipe “'+recipe.name+'”.')
  }
  return <aside className="settings-panel panel" aria-labelledby="settings-title">
    <div className="panel-head"><div className="section-heading"><SlidersHorizontal size={19} aria-hidden="true"/><h2 id="settings-title">Output settings</h2></div></div>
    <div className="settings-body">
      <WorkflowSettings workflow={workflow} onChange={onWorkflow} onValid={onWorkflowValidity}/>
      {workflow.mode==='compare'&&<p className="field-hint">Compare always produces JPEG and WebP at the comparison budget. JPEG uses a white background; WebP can keep transparency.</p>}
      <fieldset hidden={workflow.mode==='compare'} className="setting-group"><legend>Output format</legend>
        <div className="segmented">{formats.map(f=><button type="button" key={f.v} aria-pressed={settings.format===f.v} onClick={()=>update({format:f.v})}>{f.n}</button>)}</div>
        <p className="field-hint">{settings.format==='jpeg'?'Best for photos. Transparency becomes white.':settings.format==='png'?'Lossless pixels with transparency. May produce larger files.':'Compact images with support for transparency.'}</p>
      </fieldset>
      <fieldset className="setting-group"><legend>Preset</legend><div className="preset-grid">{presets.map(p=>{const active=settings.maxEdge===p.maxEdge&&settings.quality===p.quality;return <button type="button" key={p.name} aria-pressed={active} onClick={()=>update({maxEdge:p.maxEdge,quality:p.quality})}>{active&&<Check size={14} aria-hidden="true"/>}{p.name}</button>})}</div></fieldset>
      <div className="setting-group"><div className="field-label"><label htmlFor="quality">Quality</label><output htmlFor="quality">{settings.format==='png'&&workflow.mode!=='compare'?'Lossless':Math.round(settings.quality*100)+'%'}</output></div><input className="range" id="quality" type="range" min="10" max="100" step="1" value={Math.round(settings.quality*100)} disabled={settings.format==='png'&&workflow.mode!=='compare'} onChange={e=>update({quality:Number(e.target.value)/100})}/><div className="range-caption" aria-hidden="true"><span>Smaller file</span><span>Higher detail</span></div></div>
      <div className="setting-group"><label htmlFor="max-edge">Longest edge</label><select id="max-edge" className="field" value={settings.maxEdge} disabled={Boolean(exact)||workflow.mode==='set'} onChange={e=>update({maxEdge:Number(e.target.value)})}>{MAX_EDGE_OPTIONS.map(n=><option value={n} key={n}>{n?n.toLocaleString()+' px':'Original dimensions'}</option>)}</select><p className="field-hint">{workflow.mode==='set'?'Each export uses its set dimensions.':exact?'Exact output size overrides this setting.':'Keeps the aspect ratio. Never enlarges an image.'}</p></div>
      <div className="setting-group setting-option" hidden={workflow.mode==='set'}>
        <label className="option-toggle" htmlFor="exact-enabled"><input type="checkbox" id="exact-enabled" checked={Boolean(exact)} onChange={e=>toggleExact(e.currentTarget.checked)} aria-describedby="exact-hint"/><span>Exact output size</span></label>
        <p className="field-hint" id="exact-hint">Fits every export into fixed dimensions. Small images may be enlarged.</p>
        {exact&&<>
          <div className="exact-dimensions">
            <div className="field"><label htmlFor="exact-width">Width (px)</label><input type="number" id="exact-width" inputMode="numeric" value={draft.width} min={EXACT_MIN_SIDE} max={EXACT_MAX_SIDE} step="1" aria-invalid={invalidWidth} aria-describedby={invalidWidth?'exact-error':undefined} onChange={e=>editExact('width',e.currentTarget.value)}/></div>
            <div className="field"><label htmlFor="exact-height">Height (px)</label><input type="number" id="exact-height" inputMode="numeric" value={draft.height} min={EXACT_MIN_SIDE} max={EXACT_MAX_SIDE} step="1" aria-invalid={invalidHeight} aria-describedby={invalidHeight?'exact-error':undefined} onChange={e=>editExact('height',e.currentTarget.value)}/></div>
          </div>
          {invalidExact&&<p className="field-error" id="exact-error">Use a whole number from {EXACT_MIN_SIDE} to {EXACT_MAX_SIDE.toLocaleString()} for both dimensions.</p>}
          <div className="field">
            <label htmlFor="exact-fit">Fit</label><select id="exact-fit" value={exact.mode} aria-describedby="exact-fit-hint" onChange={e=>update({exact:{...exact,mode:e.currentTarget.value==='contain'?'contain':'cover'}})}><option value="cover">Cover (center crop)</option><option value="contain">Contain (padding)</option></select>
            <p className="field-hint" id="exact-fit-hint">{exact.mode==='cover'?'Fills the frame and crops the edges as needed.':'Keeps the full image. Padding is transparent in PNG or WebP and white in JPEG.'}</p>
          </div>
        </>}
      </div>
      <div className="setting-group setting-option" hidden={workflow.mode==='compare'}>
        <label className="option-toggle" htmlFor="target-enabled"><input type="checkbox" id="target-enabled" checked={targetOn} onChange={e=>onToggleTarget(e.currentTarget.checked)} aria-describedby="target-hint"/><span>Target file size</span></label>
        <p className="field-hint" id="target-hint">{(exact||workflow.mode==='set')?'The width and height stay fixed. JPEG and WebP may lower quality; if the image still exceeds the limit, no export is created.':'Set a maximum size per image. JPEG and WebP may lower quality first, then resize. PNG can only resize.'}</p>
        {targetOn&&<div className="field">
          <label htmlFor="target-size">Target size (KB)</label>
          <input id="target-size" type="number" min={MIN_TARGET_KB} max={MAX_TARGET_KB} step="1" inputMode="numeric" value={targetSize} onChange={e=>onTargetSize(e.currentTarget.value)} aria-invalid={invalidTarget} aria-describedby={invalidTarget?'target-unit target-error':'target-unit'}/>
          <p className="field-hint" id="target-unit">1 KB = 1,000 bytes. If an image can’t fit, no export is created.</p>
          {invalidTarget&&<p className="field-error" id="target-error">Enter a whole number from {MIN_TARGET_KB} to {MAX_TARGET_KB.toLocaleString()}.</p>}
        </div>}
      </div>
      <div className="setting-group setting-option">
        <label className="option-toggle" htmlFor="rename-enabled"><input type="checkbox" id="rename-enabled" checked={rename} onChange={e=>onToggleRename(e.currentTarget.checked)} aria-describedby="rename-hint"/><span>Rename exports</span></label>
        <p className="field-hint" id="rename-hint">Use numbered image names in individual downloads and ZIP archives. Original file names stay the same.</p>
        {rename&&<div className="field">
          <label htmlFor="filename-prefix">Filename prefix</label>
          <input id="filename-prefix" type="text" maxLength={96} autoComplete="off" spellCheck={false} value={prefix} onChange={e=>onPrefix(e.currentTarget.value)} aria-describedby="rename-preview rename-order"/>
          <p className="field-hint" id="rename-preview">Example download: <code>{exampleName}</code></p>
          <p className="field-hint" id="rename-order">Removing files leaves gaps. An empty queue starts again at 001.</p>
        </div>}
      </div>
      <fieldset className="setting-group setting-option recipe-options">
        <legend>Saved recipes</legend>
        <p className="field-hint" id="recipe-hint">Save up to {MAX_RECIPES} output setups in this browser. Recipes store single-output settings, not workflows, images, redactions, or filename prefixes.</p>
        <div className="field recipe-name">
          <label htmlFor="recipe-name">Recipe name</label>
          <input type="text" id="recipe-name" ref={recipeInput} maxLength={80} autoComplete="off" value={recipeName} aria-invalid={Boolean(recipeError)} aria-describedby={recipeError?'recipe-hint recipe-error':'recipe-hint'} onChange={e=>{setRecipeName(e.currentTarget.value);setRecipeError('')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();saveRecipe()}}}/>
          <button className="btn" type="button" disabled={!canSave} onClick={saveRecipe}>Save recipe</button>
        </div>
        {recipeError&&<p className="field-error" id="recipe-error" role="alert">{recipeError}</p>}
        {recipes.length===MAX_RECIPES&&<p className="field-hint">Delete a recipe to save another.</p>}
        {storage!=='available'&&<p className="field-error" role="status">{storage==='unavailable'?'Browser storage is unavailable. Changes to recipes last until this page closes.':'Some saved recipes could not be read. Any valid recipes are shown below.'}</p>}
        {recipes.length>0&&<div className="field">
          <label htmlFor="saved-recipe">Saved recipe</label><select id="saved-recipe" value={selected} onChange={e=>{setSelected(e.currentTarget.value);setRecipeNotice('')}}>{recipes.map(r=><option key={r.name} value={r.name}>{r.name}</option>)}</select>
          <div className="recipe-actions"><button className="btn" type="button" disabled={!recipe} onClick={applyRecipe}>Apply recipe</button><button className="btn recipe-delete" type="button" disabled={!recipe} onClick={deleteRecipe}>Delete recipe</button></div>
        </div>}
        <p className="field-hint recipe-notice" role="status" aria-atomic="true">{recipeNotice}</p>
      </fieldset>
      <p className="settings-note"><Info size={16} aria-hidden="true"/><span>Conversion settings apply to the next run. Export names change as soon as you edit them.</span></p>
    </div></aside>
}
