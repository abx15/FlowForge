'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ReactFlow, addEdge, Background, Controls, MiniMap, useEdgesState, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

type SavedWorkflow = { id: string; name: string; status: string; versions: Array<{ graph: { nodes?: Node[]; edges?: Edge[] } }> };
const initialNodes: Node[] = [{ id: 'trigger-1', type: 'input', position: { x: 80, y: 130 }, data: { label: 'When this happens', nodeType: 'trigger.manual' } }];
const initialEdges: Edge[] = [];

export default function WorkflowEditorPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [workflow,setWorkflow]=useState<SavedWorkflow|null>(null);
  const [nodes,setNodes,onNodesChange]=useNodesState(initialNodes);
  const [edges,setEdges,onEdgesChange]=useEdgesState(initialEdges);
  const [workspaceId,setWorkspaceId]=useState('');
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  const [running,setRunning]=useState(false);
  const [newLabel,setNewLabel]=useState('Send a message');
  const [error,setError]=useState('');
  useEffect(()=>{let alive=true;(async()=>{try{const ws=await fetch('/api/proxy/workspaces');if(ws.status===401){router.push('/login');return;}const list=await ws.json();const firstWorkspace=list[0];if(!firstWorkspace)throw new Error('No workspace found.');const wid=firstWorkspace.id;if(!alive)return;setWorkspaceId(wid);const response=await fetch('/api/proxy/workflows/'+params.id,{headers:{'x-workspace-id':wid}});if(!response.ok)throw new Error('Workflow could not be loaded.');const data:SavedWorkflow=await response.json();if(!alive)return;setWorkflow(data);const graph=data.versions?.[0]?.graph;if(graph?.nodes?.length)setNodes(graph.nodes);if(graph?.edges)setEdges(graph.edges);}catch(e){if(alive)setError(e instanceof Error?e.message:'Unable to load workflow.')}})();return()=>{alive=false}},[params.id,router,setEdges,setNodes]);
  const onConnect=useCallback((connection:Connection)=>setEdges(current=>addEdge({...connection,animated:true},current)),[setEdges]);
  const addAction=()=>{const id='action-'+crypto.randomUUID();setNodes(current=>[...current,{id,position:{x:320,y:180+current.length*30},data:{label:newLabel,nodeType:'output.log'},type:'default'}]);};
  async function run(){if(!workflow||!workspaceId)return;setRunning(true);setMessage('');setError('');try{const response=await fetch('/api/proxy/workflows/'+workflow.id+'/run',{method:'POST',headers:{'content-type':'application/json','x-workspace-id':workspaceId},body:JSON.stringify({input:{}})});const data=await response.json();if(!response.ok)throw new Error(data.message??'Could not start workflow.');setMessage('Execution queued · '+data.executionId);for(let attempt=0;attempt<12;attempt++){await new Promise(resolve=>setTimeout(resolve,1500));const statusResponse=await fetch('/api/proxy/executions/'+data.executionId,{headers:{'x-workspace-id':workspaceId}});if(!statusResponse.ok)break;const status=await statusResponse.json();if(status.status==='SUCCEEDED'){setMessage('Execution completed successfully');break;}if(status.status==='FAILED'){throw new Error(status.error?.message??'Workflow execution failed.');}}}catch(e){setError(e instanceof Error?e.message:'Could not start workflow.')}finally{setRunning(false)}}
  async function save(){if(!workflow||!workspaceId)return;setSaving(true);setMessage('');setError('');try{const response=await fetch('/api/proxy/workflows/'+workflow.id,{method:'PATCH',headers:{'content-type':'application/json','x-workspace-id':workspaceId},body:JSON.stringify({graph:{nodes,edges,viewport:{x:0,y:0,zoom:1}}})});const data=await response.json();if(!response.ok)throw new Error(data.message??'Save failed.');setMessage('Saved successfully');}catch(e){setError(e instanceof Error?e.message:'Unable to save workflow.')}finally{setSaving(false)}}
  return <main className="editor-shell"><header className="editor-top"><a className="auth-brand" href="/"> <span>F</span> FlowForge</a><div className="editor-title"><small>WORKFLOW BUILDER</small><strong>{workflow?.name??'Loading workflow…'}</strong></div><div className="editor-actions"><a href="/workflows">All workflows</a><button className="run-button" onClick={run} disabled={running||!workflow}>{running?'Starting…':'▶ Run'}</button><button onClick={save} disabled={saving||!workflow}>{saving?'Saving…':'Save changes'}</button></div></header>{error&&<p className="auth-error editor-alert">{error}</p>}<div className="editor-body"><aside className="node-library"><p className="eyebrow">NODE LIBRARY</p><h3>Build your flow</h3><p>Connect a trigger to actions. Add nodes and arrange them on the canvas.</p><div className="library-node"><span>◉</span><div><b>Trigger</b><small>Starts the workflow</small></div></div><div className="library-node"><span>✦</span><div><b>Action</b><small>Performs a task</small></div></div><label>Add action node<input value={newLabel} onChange={e=>setNewLabel(e.target.value)} maxLength={80}/></label><button className="add-node" onClick={addAction}>＋ Add to canvas</button><p className="library-note">Execution is not enabled yet. Saving stores a new workflow version.</p></aside><section className="canvas-wrap"><div className="canvas-hint">Drag nodes to arrange · Connect handles to build your flow</div><ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} fitView deleteKeyCode={['Backspace','Delete']}><Background gap={20} size={1}/><MiniMap/><Controls/></ReactFlow></section></div>{message&&<div className="save-toast">{message}</div>}</main>;
}
