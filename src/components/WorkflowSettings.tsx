import { useState } from 'react'
import { DEFAULT_EXPORT_SIZES, MAX_SET_OUTPUTS, MIN_SET_OUTPUTS, planOutputs, type ExportSize, type Workflow } from '../lib/variants'
import { parseTargetKB } from '../hooks/exportSettings'
import './workflow-settings.css'

interface Props {workflow:Workflow;onChange:(next:Workflow)=>void;onValid:(valid:boolean)=>void}
interface Draft {key:number;suffix:string;width:string;height:string}
const testSettings={format:'webp',quality:0.82,maxEdge:0} as const
const asDraft=(size:ExportSize,key:number):Draft=>({key,suffix:size.suffix,width:String(size.width),height:String(size.height)})
const fromDraft=(v:string)=>/^\d+$/.test(v)?Number(v):NaN
const makeWorkflow=(rows:Draft[],fit:'cover'|'contain'):Workflow=>({mode:'set',fit,sizes:rows.map(r=>({suffix:r.suffix,width:fromDraft(r.width),height:fromDraft(r.height)}))})
export default function WorkflowSettings({workflow,onChange,onValid}:Props){
  const [rows,setRows]=useState(()=> (workflow.mode==='set'?workflow.sizes:DEFAULT_EXPORT_SIZES).map(asDraft))
  const [fit,setFit]=useState<'cover'|'contain'>(workflow.mode==='set'?workflow.fit:'cover')
  const [cap,setCap]=useState(()=>workflow.mode==='compare'?String(workflow.targetBytes/1000):'500')
  const [error,setError]=useState('')
  const accept=(w:Workflow)=>{onValid(true);setError('');onChange(w)}
  function updateSet(next:Draft[],nextFit=fit){
    setRows(next);setFit(nextFit)
    try{const w=makeWorkflow(next,nextFit);planOutputs(testSettings,w);accept(w)}
    catch(e){onValid(false);setError(e instanceof Error?e.message:'Check the output sizes and filename suffixes.')}
  }
  function setMode(mode:string){
    if(mode==='compare'){const bytes=parseTargetKB(cap)??500000;setCap(String(bytes/1000));accept({mode:'compare',targetBytes:bytes})}
    else if(mode==='set'){
      try{const w=makeWorkflow(rows,fit);planOutputs(testSettings,w);accept(w)}
      catch{const next=DEFAULT_EXPORT_SIZES.map(asDraft);setRows(next);accept(makeWorkflow(next,fit))}
    }else accept({mode:'single'})
  }
  function edit(key:number,k:'width'|'height'|'suffix',v:string){updateSet(rows.map(r=>r.key===key?{...r,[k]:v}:r))}
  function add(){
    if(rows.length>=MAX_SET_OUTPUTS)return
    let n=1;while(rows.some(r=>r.suffix.toLowerCase()==='output-'+n))n++
    updateSet([...rows,{key:Math.max(0,...rows.map(r=>r.key))+1,suffix:'output-'+n,width:'1080',height:'1080'}])
  }
  return <section className="setting-group pp-workflow" aria-labelledby="workflow-heading">
    <div className="field"><label htmlFor="workflow-mode" id="workflow-heading">Export workflow</label>
      <select id="workflow-mode" value={workflow.mode} onChange={e=>setMode(e.currentTarget.value)}>
        <option value="single">Single export</option><option value="set">Export set</option><option value="compare">Compare JPEG and WebP</option>
      </select></div>
    {workflow.mode==='single'&&<p className="field-hint">Make one output per source image.</p>}
    {workflow.mode==='compare'&&<div className="field">
      <label htmlFor="compare-budget">Comparison limit per format (KB)</label>
      <input id="compare-budget" type="number" min="1" max="32000" step="1" inputMode="numeric" value={cap} aria-invalid={Boolean(error)} aria-describedby="compare-explain workflow-error"
       onChange={e=>{const value=e.currentTarget.value,bytes=parseTargetKB(value);setCap(value);if(bytes)accept({mode:'compare',targetBytes:bytes});else{onValid(false);setError('Enter a whole number from 1 to 32,000 KB.')}}}/>
      <p className="field-hint" id="compare-explain">Two encodes of the same image, each under this limit. 500 KB = 500,000 bytes. Check the actual sizes and pick the one you prefer.</p>
    </div>}
    {workflow.mode==='set'&&<>
      <p className="field-hint" id="set-explain">Create 2–6 exact-size files per image. Each suffix is added to its filename. Small sources can be enlarged.</p>
      {rows.map((r,i)=><fieldset className="workflow-row" key={r.key}><legend>Output {i+1}</legend>
        <div className="field"><label htmlFor={'set-suffix-'+i}>Filename suffix</label><input id={'set-suffix-'+i} type="text" maxLength={48} autoComplete="off" spellCheck={false} value={r.suffix} onChange={e=>edit(r.key,'suffix',e.currentTarget.value)}/></div>
        <div className="exact-dimensions">{(['width','height'] as const).map(k=><div className="field" key={k}>
          <label htmlFor={'set-'+k+'-'+i}>{k==='width'?'Width':'Height'} (px)</label>
          <input id={'set-'+k+'-'+i} type="number" min="64" max="4096" step="1" inputMode="numeric" value={r[k]} onChange={e=>edit(r.key,k,e.currentTarget.value)}/>
        </div>)}</div>
        <button type="button" className="btn btn-text" disabled={rows.length<=MIN_SET_OUTPUTS} aria-label={'Remove output '+(i+1)} onClick={()=>updateSet(rows.filter(x=>x.key!==r.key))}>Remove output</button>
      </fieldset>)}
      <button type="button" className="btn add-output" disabled={rows.length>=MAX_SET_OUTPUTS} onClick={add}>Add output</button>
      <div className="field"><label htmlFor="set-fit">Fit for all sizes</label>
        <select id="set-fit" value={fit} onChange={e=>updateSet(rows,e.currentTarget.value==='contain'?'contain':'cover')}><option value="cover">Cover (center crop)</option><option value="contain">Contain (padding)</option></select>
      </div>
    </>}
    <p role="status" aria-live="polite" className="field-error workflow-error" id="workflow-error">{error}</p>
  </section>
}
