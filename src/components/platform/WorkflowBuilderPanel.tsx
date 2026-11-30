import React, { useState } from 'react';
import {
  Workflow,
  Play,
  Plus,
  Pause,
  Trash2,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { generateContentWithRetry } from '../../lib/gemini';
import {
  AgentConfig,
  BrandMemory,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowRunLog,
} from '../../lib/platformTypes';

interface WorkflowBuilderPanelProps {
  isDark: boolean;
  brandMemory: BrandMemory;
  agents: AgentConfig[];
  workflows: WorkflowDefinition[];
  logs: WorkflowRunLog[];
  onUpdateWorkflows: (next: WorkflowDefinition[]) => void;
  onAddLog: (log: WorkflowRunLog) => void;
  onLogActivity: (category: 'workflow', title: string, detail: string) => void;
}

export const WorkflowBuilderPanel: React.FC<WorkflowBuilderPanelProps> = ({
  isDark,
  brandMemory,
  agents,
  workflows,
  logs,
  onUpdateWorkflows,
  onAddLog,
  onLogActivity,
}) => {
  const [selectedId, setSelectedId] = useState<string>(workflows[0]?.id || '');
  const [samplePayload, setSamplePayload] = useState<string>(
    JSON.stringify({ orderId: 'ORD-9012', total: 145, customerEmail: 'buyer@example.com', urgent: false }, null, 2)
  );
  const [runningId, setRunningId] = useState<string | null>(null);
  const [lastRunDetail, setLastRunDetail] = useState<string>('');

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTrigger, setNewTrigger] = useState<WorkflowDefinition['triggerType']>('new_order');
  const [newCron, setNewCron] = useState('On event');

  const activeWf = workflows.find((w) => w.id === selectedId) || workflows[0] || null;

  const surfaceClass = isDark ? 'bg-[#0e0e0e] border-[#222] text-white' : 'bg-white border-neutral-200 text-neutral-900';
  const subSurfaceClass = isDark ? 'bg-[#141414] border-[#262626]' : 'bg-neutral-50 border-neutral-200';
  const inputClass = isDark
    ? 'bg-[#090909] border-[#282828] text-white placeholder-neutral-500 focus:border-[#00ff9d]'
    : 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400 focus:border-black';

  const handleRunWorkflow = async (wf: WorkflowDefinition) => {
    if (!wf.active || runningId) return;
    setRunningId(wf.id);
    setLastRunDetail('');
    const t0 = Date.now();

    try {
      let parsedPayload: Record<string, any> = {};
      try {
        parsedPayload = JSON.parse(samplePayload || '{}');
      } catch {
        parsedPayload = { rawInput: samplePayload };
      }

      const trace: string[] = [];
      let shouldStop = false;

      for (const node of wf.nodes) {
        if (node.kind === 'trigger') {
          trace.push(`[Trigger] ${node.label} fired with payload keys: ${Object.keys(parsedPayload).join(', ') || 'none'}`);
        } else if (node.kind === 'condition') {
          const fieldVal = parsedPayload[node.conditionField || 'total'];
          const expected = node.conditionValue || '0';
          let pass = true;
          if (node.conditionOp === 'gt') pass = Number(fieldVal) > Number(expected);
          else if (node.conditionOp === 'lt') pass = Number(fieldVal) < Number(expected);
          else if (node.conditionOp === 'equals') pass = String(fieldVal) === expected;
          else if (node.conditionOp === 'contains') pass = String(fieldVal || '').toLowerCase().includes(expected.toLowerCase());

          trace.push(`[Condition] ${node.conditionField || 'value'} ${node.conditionOp || 'gt'} ${expected} -> ${pass ? 'PASSED' : 'SKIPPED'}`);
          if (!pass) {
            shouldStop = true;
            break;
          }
        } else if (node.kind === 'agent') {
          const agent = agents.find((a) => a.id === node.agentId) || agents[0];
          const aiRes = await generateContentWithRetry({
            model: agent.modelPreference || 'gemini-4-hydrogen',
            systemInstruction: `${agent.systemPrompt}\nBrand: ${brandMemory.brandName} (${brandMemory.currency}). Keep workflow action output concise and structured.`,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Execute workflow node "${node.label}" (${node.configSummary}) for event payload:\n${JSON.stringify(parsedPayload)}`,
                  },
                ],
              },
            ],
          });
          trace.push(`[Agent: ${agent.name}] ${aiRes.text.slice(0, 600)}`);
        } else if (node.kind === 'action') {
          if (node.actionType === 'send_webhook' && node.webhookUrl) {
            const whRes = await fetch('/api/connectors/test', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: node.webhookUrl, method: 'POST', payload: parsedPayload }),
            });
            const whData = await whRes.json();
            trace.push(`[Webhook] ${node.webhookUrl} -> HTTP ${whData.status || (whData.ok ? 200 : 'Error')}`);
          } else {
            trace.push(`[Action] Executed ${node.label}: ${node.configSummary}`);
          }
        }
      }

      const summary = trace.join('\n\n');
      setLastRunDetail(summary);

      const durationMs = Date.now() - t0;
      onAddLog({
        id: `wflog_${Date.now()}`,
        workflowId: wf.id,
        workflowName: wf.name,
        status: shouldStop ? 'skipped' : 'success',
        summary,
        timestamp: Date.now(),
        durationMs,
      });

      onUpdateWorkflows(
        workflows.map((w) =>
          w.id === wf.id ? { ...w, lastRunAt: Date.now(), runCount: w.runCount + 1 } : w
        )
      );
      onLogActivity('workflow', `Executed "${wf.name}"`, `${shouldStop ? 'Condition skipped' : 'Completed'} in ${durationMs}ms`);
    } catch (err: any) {
      const durationMs = Date.now() - t0;
      const errMsg = err?.message || 'Workflow execution failed';
      setLastRunDetail(errMsg);
      onAddLog({
        id: `wflog_${Date.now()}`,
        workflowId: wf.id,
        workflowName: wf.name,
        status: 'failed',
        summary: errMsg,
        timestamp: Date.now(),
        durationMs,
      });
    } finally {
      setRunningId(null);
    }
  };

  const handleCreateWorkflow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created: WorkflowDefinition = {
      id: `wf_${Date.now()}`,
      name: newName.trim(),
      description: `Automated ${newTrigger.replace('_', ' ')} pipeline`,
      triggerType: newTrigger,
      scheduleCron: newCron,
      active: true,
      runCount: 0,
      nodes: [
        { id: 'n1', kind: 'trigger', label: `Trigger: ${newTrigger}`, configSummary: newCron },
        { id: 'n2', kind: 'agent', label: 'Agent: Dev / Haven Processing', configSummary: 'Analyze event and prepare action', agentId: 'haven', actionType: 'run_agent' },
      ],
    };
    onUpdateWorkflows([created, ...workflows]);
    setSelectedId(created.id);
    setNewName('');
    setShowCreate(false);
    onLogActivity('workflow', 'Created Workflow', created.name);
  };

  const handleAddNode = (kind: WorkflowNode['kind']) => {
    if (!activeWf) return;
    const node: WorkflowNode =
      kind === 'condition'
        ? {
            id: `n_${Date.now()}`,
            kind: 'condition',
            label: 'Condition: Value Check',
            configSummary: 'total > 50',
            conditionField: 'total',
            conditionOp: 'gt',
            conditionValue: '50',
          }
        : kind === 'agent'
        ? {
            id: `n_${Date.now()}`,
            kind: 'agent',
            label: 'Agent Step',
            configSummary: 'Run specialized AI agent',
            agentId: agents[0]?.id || 'dev',
            actionType: 'run_agent',
          }
        : {
            id: `n_${Date.now()}`,
            kind: 'action',
            label: 'Action: Log & Notify',
            configSummary: 'Record audit event',
            actionType: 'log_activity',
          };

    onUpdateWorkflows(
      workflows.map((w) => (w.id === activeWf.id ? { ...w, nodes: [...w.nodes, node] } : w))
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Workflows Sidebar */}
      <aside className={`lg:col-span-4 rounded-xl border p-4 space-y-3 ${surfaceClass}`}>
        <div className="flex items-center justify-between border-b border-neutral-800/30 pb-2">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Workflow size={15} className="text-[#00ff9d]" /> Automations ({workflows.length})
          </h2>
          <button
            onClick={() => setShowCreate(!showCreate)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-semibold ${isDark ? 'border-[#333] text-[#00ff9d]' : 'border-neutral-300'}`}
          >
            <Plus size={12} /> New
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreateWorkflow} className={`rounded-lg border p-3 space-y-2 text-xs ${subSurfaceClass}`}>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Workflow name..."
              className={`w-full rounded border px-2.5 py-1.5 outline-none ${inputClass}`}
            />
            <select
              value={newTrigger}
              onChange={(e) => setNewTrigger(e.target.value as any)}
              className={`w-full rounded border px-2.5 py-1.5 outline-none ${inputClass}`}
            >
              <option value="new_order">Trigger: New Order</option>
              <option value="new_lead">Trigger: New Lead</option>
              <option value="form_submit">Trigger: Form Submission</option>
              <option value="scheduled">Trigger: Scheduled Cron</option>
              <option value="webhook">Trigger: Inbound Webhook</option>
            </select>
            <input
              value={newCron}
              onChange={(e) => setNewCron(e.target.value)}
              placeholder="Schedule (e.g. On event or 0 9 * * *)"
              className={`w-full rounded border px-2.5 py-1.5 outline-none ${inputClass}`}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-2 py-1 opacity-70">Cancel</button>
              <button type="submit" className="px-3 py-1 rounded bg-[#00ff9d] text-black font-bold">Create</button>
            </div>
          </form>
        )}

        <div className="space-y-2">
          {workflows.map((wf) => {
            const selected = activeWf?.id === wf.id;
            return (
              <div
                key={wf.id}
                onClick={() => setSelectedId(wf.id)}
                className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                  selected
                    ? isDark ? 'bg-[#1a1a1a] border-[#00ff9d]/70' : 'bg-neutral-100 border-black'
                    : isDark ? 'bg-[#0b0b0b] border-[#222] hover:border-[#383838]' : 'bg-white border-neutral-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold truncate">{wf.name}</span>
                  <span className={wf.active ? 'text-emerald-500 font-semibold' : 'opacity-50'}>
                    {wf.active ? 'Active' : 'Paused'}
                  </span>
                </div>
                <div className="text-[11px] opacity-65 mt-1 tabular-nums">
                  {wf.nodes.length} nodes · {wf.runCount} runs · {wf.scheduleCron || 'On event'}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Node Editor & Live Runner */}
      <section className="lg:col-span-8 space-y-6">
        {activeWf && (
          <div className={`rounded-xl border p-5 space-y-5 ${surfaceClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/30 pb-3">
              <div>
                <h3 className="text-base font-bold">{activeWf.name}</h3>
                <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>{activeWf.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    onUpdateWorkflows(
                      workflows.map((w) => (w.id === activeWf.id ? { ...w, active: !w.active } : w))
                    )
                  }
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}
                >
                  {activeWf.active ? <Pause size={12} /> : <Play size={12} />}
                  {activeWf.active ? 'Pause' : 'Resume'}
                </button>
                <button
                  onClick={() => handleRunWorkflow(activeWf)}
                  disabled={!activeWf.active || runningId === activeWf.id}
                  className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold ${
                    isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white'
                  } disabled:opacity-40`}
                >
                  {runningId === activeWf.id ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
                  {runningId === activeWf.id ? 'Executing...' : 'Run Workflow Live'}
                </button>
              </div>
            </div>

            {/* Visual Connected Node Pipeline */}
            <div className="flex flex-wrap items-center gap-2">
              {activeWf.nodes.map((node, idx) => (
                <React.Fragment key={node.id}>
                  <div className={`rounded-lg border p-3 min-w-[180px] flex-1 space-y-1.5 ${subSurfaceClass}`}>
                    <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider opacity-60">
                      <span>{node.kind}</span>
                      {idx > 0 && (
                        <button
                          onClick={() =>
                            onUpdateWorkflows(
                              workflows.map((w) =>
                                w.id === activeWf.id
                                  ? { ...w, nodes: w.nodes.filter((n) => n.id !== node.id) }
                                  : w
                              )
                            )
                          }
                          className="hover:text-red-500"
                          title="Remove node"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                    <div className="text-xs font-bold">{node.label}</div>
                    <div className="text-[11px] opacity-70">{node.configSummary}</div>
                    {node.kind === 'agent' && (
                      <select
                        value={node.agentId || ''}
                        onChange={(e) => {
                          const nextAgent = agents.find((a) => a.id === e.target.value);
                          onUpdateWorkflows(
                            workflows.map((w) =>
                              w.id === activeWf.id
                                ? {
                                    ...w,
                                    nodes: w.nodes.map((n) =>
                                      n.id === node.id
                                        ? {
                                            ...n,
                                            agentId: e.target.value,
                                            label: `Agent: ${nextAgent?.name || e.target.value}`,
                                          }
                                        : n
                                    ),
                                  }
                                : w
                            )
                          );
                        }}
                        className={`w-full rounded border px-2 py-1 text-[11px] outline-none mt-1 ${inputClass}`}
                      >
                        {agents.map((a) => (
                          <option key={a.id} value={a.id}>{a.name} ({a.role})</option>
                        ))}
                      </select>
                    )}
                  </div>
                  {idx < activeWf.nodes.length - 1 && (
                    <ArrowRight size={16} className="opacity-40 hidden sm:block shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="opacity-60">Add Node:</span>
              <button onClick={() => handleAddNode('condition')} className={`px-2.5 py-1 rounded border ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}>+ Condition Branch</button>
              <button onClick={() => handleAddNode('agent')} className={`px-2.5 py-1 rounded border ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}>+ AI Agent Step</button>
              <button onClick={() => handleAddNode('action')} className={`px-2.5 py-1 rounded border ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}>+ System Action</button>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block font-semibold opacity-75">Test Event Payload (JSON)</label>
              <textarea
                value={samplePayload}
                onChange={(e) => setSamplePayload(e.target.value)}
                className={`w-full rounded-lg border p-3 font-mono text-xs min-h-[84px] outline-none ${inputClass}`}
              />
            </div>

            {lastRunDetail && (
              <div className={`rounded-lg border p-4 space-y-2 text-xs ${subSurfaceClass}`}>
                <div className="font-bold text-[#00ff9d]">Latest Execution Trace</div>
                <pre className="whitespace-pre-wrap font-mono text-[11px] opacity-90">{lastRunDetail}</pre>
              </div>
            )}
          </div>
        )}

        {/* Execution History */}
        <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
          <h3 className="text-sm font-bold">Workflow Execution Logs</h3>
          {logs.length === 0 ? (
            <div className={`rounded-lg border p-6 text-center text-xs opacity-60 ${subSurfaceClass}`}>
              No runs recorded yet. Click Run Workflow Live above to test your pipeline end-to-end.
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {logs.slice(0, 12).map((log) => (
                <div key={log.id} className={`rounded-lg border p-3 text-xs space-y-1 ${subSurfaceClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold flex items-center gap-1.5">
                      {log.status === 'success' ? (
                        <CheckCircle2 size={13} className="text-emerald-500" />
                      ) : (
                        <AlertCircle size={13} className="text-amber-500" />
                      )}
                      {log.workflowName}
                    </span>
                    <span className="tabular-nums opacity-60">
                      {log.durationMs}ms · {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="opacity-75 line-clamp-2 font-mono text-[11px]">{log.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
