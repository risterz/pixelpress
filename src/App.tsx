import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, Check, ChevronDown, FileImage, FolderOpen, ImagePlus, Layers3, LockKeyhole, Monitor, Moon, Plus, ShieldCheck, Sun } from 'lucide-react'
import { MAX_FILES, MAX_FILE_BYTES, supportedBrowser } from './lib'
import { useQueue, bytes, canRedact, outputNameFor } from './hooks/useQueue'
import { usePreferences, type Theme } from './hooks/usePreferences'
import { DEFAULT_PREFIX, DEFAULT_TARGET_KB, numberedName, parseTargetKB, resultFormat, safePrefix } from './hooks/exportSettings'
import OutputSettings from './components/OutputSettings'
import FileQueue from './components/FileQueue'
import ResultPreview, { ClearConfirm } from './components/ResultPreview'
import RedactionEditor from './components/RedactionEditor'
import { readFolderSelection, readDroppedImages } from './lib/folders'
import type { Workflow } from './lib/variants'
import './components/batch-workflows.css'
import type { Settings } from './types'

type Modal = {kind:'preview'|'redact'|'compare';id:string;variantId?:string}|{kind:'clear'}

export default function App(){
  const {settings,setSettings,theme,setTheme}=usePreferences()
  const [rename,setRename]=useState(false),[prefix,setPrefix]=useState(DEFAULT_PREFIX)
  const [targetSize,setTargetSize]=useState(() => String(settings.targetBytes===undefined?DEFAULT_TARGET_KB:settings.targetBytes/1000))
  const [workflow,setWorkflow]=useState<Workflow>({mode:'single'}),[workflowValid,setWorkflowValid]=useState(true)
  const [exactValid,setExactValid]=useState(true)
  const invalidTarget=settings.targetBytes!==undefined&&parseTargetKB(targetSize)===undefined
  const invalidBudget=workflow.mode!=='compare'&&invalidTarget, invalidGeometry=workflow.mode!=='set'&&!exactValid
  const settingsReady=!invalidBudget&&!invalidGeometry&&workflowValid
  const renamePrefix=rename?safePrefix(prefix):undefined
  const [notice,setNotice]=useState({text:'',n:0}), announce=(text:string)=>setNotice(old=>({text,n:old.n+1}))
  useEffect(()=>{if(!notice.text)return;const id=window.setTimeout(()=>setNotice(v=>v.n===notice.n?{...v,text:''}:v),6500);return()=>window.clearTimeout(id)},[notice.n,notice.text])
  const q=useQueue(announce)
  const first=q.items[0]
  const exampleName=numberedName(renamePrefix??DEFAULT_PREFIX,first?.order??1,first?.result?resultFormat(first.result):settings.format)
  const folder=useRef<HTMLInputElement>(null),batchImport=useRef(0),readCount=useRef(0),[reading,setReading]=useState(false)
  useEffect(()=>()=>{batchImport.current++},[])
  async function drop(dt:DataTransfer){
    if(readCount.current>=2){announce('Two drops are still being read. Wait for them to finish before adding another folder.');return}
    const token=batchImport.current;readCount.current++;setReading(true)
    try {
      const {images,notice}=await readDroppedImages(dt)
      if(token===batchImport.current)q.add(images,notice)
    }catch{if(token===batchImport.current)announce('This folder could not be read. Try Add folder or choose individual files.')}
    finally{if(token===batchImport.current){readCount.current--;setReading(readCount.current>0)}}
  }
  function clearQueue(){batchImport.current++;readCount.current=0;setReading(false);q.clear()}
  const input=useRef<HTMLInputElement>(null), choose=useRef<HTMLButtonElement>(null), heading=useRef<HTMLHeadingElement>(null), dragDepth=useRef(0),[drag,setDrag]=useState(false)
  const [modal,setModal]=useState<Modal>(),[canRun]=useState(()=>supportedBrowser())
  const modalOpener=useRef<HTMLButtonElement>(null)
  const selected=modal&&'id' in modal?q.items.find(r=>r.id===modal.id):undefined
  const liveResult=selected?.status==='done'?selected:undefined
  const activeVariant=modal?.kind==='preview'?liveResult?.outputs?.find(v=>v.result&&(!modal.variantId||v.id===modal.variantId)):undefined
  const compareLeft=modal?.kind==='compare'?liveResult?.outputs?.find(v=>v.result&&v.settings.format==='jpeg'):undefined
  const compareRight=modal?.kind==='compare'?liveResult?.outputs?.find(v=>v.result&&v.settings.format==='webp'):undefined
  const displayed=activeVariant??(compareLeft?.result?compareRight:undefined)
  const active=displayed?.result&&liveResult?{...liveResult,result:displayed.result,used:displayed.settings}:undefined
  const editing=modal?.kind==='redact'&&selected&&canRedact(selected)?selected:undefined
  const editorRects=useMemo(()=>editing?.redactions.map(rect=>({...rect}))??[],[editing?.redactions])
  const dialogOpen=Boolean(active||editing)||modal?.kind==='clear'
  const closeDialog=()=>setModal(undefined)
  useLayoutEffect(()=>{
    if(dialogOpen||!modalOpener.current)return
    const opener=modalOpener.current
    modalOpener.current=null
    for(const target of [opener,choose.current,heading.current]){
      if(!target?.isConnected||target.matches(':disabled'))continue
      target.focus({preventScroll:true})
      if(target.ownerDocument.activeElement===target)break
    }
    setModal(undefined)
  },[dialogOpen])
  const open=()=>input.current?.click()
  const latest=useRef({q,canRun});latest.current={q,canRun}
  useEffect(()=>{
    const paste=(e:ClipboardEvent)=>{if(!latest.current.canRun||document.querySelector('dialog[open]'))return;const files=Array.from(e.clipboardData?.files??[]);if(files.length){e.preventDefault();latest.current.q.add(files)}}
    const key=(e:KeyboardEvent)=>{if(e.repeat)return;const l=latest.current;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='o'){e.preventDefault();if(!document.querySelector('dialog[open]')&&l.canRun)input.current?.click()}else if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&l.q.busy){e.preventDefault();l.q.cancelAll()}}
    const blockOutside=(e:DragEvent)=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault()}
    window.addEventListener('paste',paste);window.addEventListener('keydown',key);window.addEventListener('dragover',blockOutside);window.addEventListener('drop',blockOutside)
    return()=>{window.removeEventListener('paste',paste);window.removeEventListener('keydown',key);window.removeEventListener('dragover',blockOutside);window.removeEventListener('drop',blockOutside)}
  },[])
  function clear(opener:HTMLButtonElement){if(q.items.some(i=>i.result)||q.busy){modalOpener.current=opener;setModal({kind:'clear'})}else clearQueue()}
  function toggleTarget(enabled:boolean){
    setTargetSize(String(DEFAULT_TARGET_KB))
    setSettings({...settings,targetBytes:enabled?DEFAULT_TARGET_KB*1000:undefined})
  }
  function editTarget(value:string){
    setTargetSize(value)
    const targetBytes=parseTargetKB(value)
    if(targetBytes!==undefined)setSettings({...settings,targetBytes})
  }
  function applyRecipe(recipe:Settings){
    setWorkflow({mode:'single'});setWorkflowValid(true)
    const {format,quality,maxEdge,targetBytes,exact}=recipe
    setSettings({format,quality,maxEdge,targetBytes,exact:exact?{...exact}:undefined})
    setTargetSize(String(targetBytes===undefined?DEFAULT_TARGET_KB:targetBytes/1000))
    setExactValid(true)
    announce('Recipe applied to your next conversion.')
  }
  const ThemeIcon=theme==='dark'?Moon:theme==='light'?Sun:Monitor
  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to workspace</a>
    <header className="topbar"><div className="brand"><span className="brand-mark" aria-hidden="true"><Layers3 size={24} strokeWidth={2.2}/></span><span>PixelPress</span></div>
      <div className="topbar-end"><span className="privacy-badge"><ShieldCheck size={15}/>Local processing</span>
      <label className="theme-control"><ThemeIcon size={16}/><select aria-label="Theme" value={theme} onChange={e=>{const v=e.target.value as Theme;setTheme(v);announce('Theme set to '+v+'.')}}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select><ChevronDown size={13} aria-hidden="true"/></label></div>
    </header>
    <main id="main" className="workspace">
      <div className="page-intro"><div className="eyebrow"><span className="intro-icon" aria-hidden="true"><ArrowDownToLine size={14}/></span>Image workbench</div><h1 ref={heading} tabIndex={-1}>Batch image converter</h1><p>Resize, compress, and convert images right in your browser.</p></div>
      {!canRun&&<section className="unsupported" role="alert"><strong>This browser can’t run the image worker.</strong> Open PixelPress in a current version of Chrome, Edge, Firefox, or Safari with canvas workers enabled.</section>}
      <div className="work-grid"><div className="work-main">
        <section className={'dropzone'+(drag?' is-dragging':'')} aria-labelledby="drop-title" onDragEnter={e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files')){dragDepth.current++;setDrag(true)}}} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'}} onDragLeave={e=>{e.preventDefault();if(--dragDepth.current<=0){dragDepth.current=0;setDrag(false)}}} onDrop={e=>{e.preventDefault();dragDepth.current=0;setDrag(false);if(canRun)void drop(e.dataTransfer)}}>
          <div className="drop-graphic" aria-hidden="true"><span className="sheet-back"/><span className="sheet-front"><FileImage size={34} strokeWidth={1.65}/></span><span className="drop-plus"><Plus size={13} strokeWidth={2.5}/></span></div>
          <h2 id="drop-title">{drag?'Release to add images or folders':'Drop your images here'}</h2>
          <p className="drop-caption">PNG, JPEG, or WebP · Up to {bytes(MAX_FILE_BYTES)} each</p>
          <input ref={input} hidden type="file" id="file-input" multiple accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={e=>{q.add(Array.from(e.target.files??[]));e.target.value=''}}/>
          <input id="folder-input" type="file" hidden multiple ref={node=>{folder.current=node;if(node)node.setAttribute('webkitdirectory','')}} onChange={e=>{
            try {const {images,notice}=readFolderSelection(e.currentTarget.files??[]);q.add(images,notice)}
            catch{announce('This folder could not be read. Try choosing individual files instead.')}
            e.currentTarget.value=''
          }}/>
          <div className="intake-actions"><button ref={choose} className="btn btn-primary choose-files" type="button" disabled={!canRun} onClick={open}><ImagePlus size={17}/>Choose files</button>
          <button className="btn btn-secondary" type="button" disabled={!canRun} onClick={()=>folder.current?.click()}><FolderOpen size={17}/>Add folder</button></div>
          <span className="folder-help">{reading?'Reading folder…':'Drop a folder to keep its subfolders in the ZIP.'}</span>
          <span className="drop-footnote">or paste an image with <kbd>{/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl'}</kbd> + <kbd>V</kbd></span>
        </section>
        <FileQueue items={q.items} zipStage={q.zipStage} canConvert={canRun&&settingsReady} canEdit={canRun} invalidSettings={!settingsReady} invalidTarget={invalidBudget} invalidWorkflow={!workflowValid} renamePrefix={renamePrefix}
          onConvert={id=>{if(canRun&&settingsReady&&!dialogOpen)q.convert(settings,workflow,id)}} onCancel={id=>id?q.cancelJob(id):q.cancelAll()} onRemove={q.remove} onClear={clear}
          onPreview={(r,opener,v)=>{modalOpener.current=opener;setModal({kind:'preview',id:r.id,variantId:v?.id})}}
          onCompare={(r,opener)=>{modalOpener.current=opener;setModal({kind:'compare',id:r.id})}}
          onEdit={(r,opener)=>{if(q.canEditRedactions(r.id)){modalOpener.current=opener;setModal({kind:'redact',id:r.id})}}}
          onSave={(r,v)=>q.download(r,renamePrefix,v)} onZip={()=>{void q.zip(renamePrefix)}}/>
      </div><OutputSettings settings={settings} workflow={workflow} onWorkflow={setWorkflow} onWorkflowValidity={setWorkflowValid} onChange={s=>{setSettings(s);announce('Output settings updated.')}} targetSize={targetSize} invalidTarget={invalidTarget} onToggleTarget={toggleTarget} onTargetSize={editTarget} rename={rename} prefix={prefix} exampleName={exampleName} onToggleRename={setRename} onPrefix={setPrefix} onValidityChange={setExactValid} onApplyRecipe={applyRecipe}/></div>
      <footer className="footer"><span><LockKeyhole size={14}/>Your files stay on this device.</span><span>Up to {MAX_FILES} images per batch</span></footer>
    </main>
    <div className={'live-notice'+(notice.text?' has-notice':'')} role="status" aria-atomic="true">{notice.text&&<><Check size={15}/><span key={notice.n}>{notice.text}</span></>}</div>
    {active&&liveResult&&displayed&&<ResultPreview item={active} outputName={outputNameFor(liveResult,displayed,renamePrefix)}
      comparison={compareLeft?.result?{result:compareLeft.result,name:outputNameFor(liveResult,compareLeft,renamePrefix),onSave:()=>q.download(liveResult,renamePrefix,compareLeft)}:undefined}
      onClose={closeDialog} onSave={()=>q.download(liveResult,renamePrefix,displayed)}/>}
    {editing&&<RedactionEditor key={editing.id} file={editing.file} rects={editorRects} onClose={closeDialog} onApply={rects=>{if(q.saveRedactions(editing.id,rects))closeDialog()}}/>}
    {modal?.kind==='clear'&&<ClearConfirm onClose={closeDialog} onConfirm={()=>{closeDialog();clearQueue()}}/>}
  </div>
}
