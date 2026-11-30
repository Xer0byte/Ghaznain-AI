import React, { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Play,
  Check,
  RefreshCw,
  ArrowUpRight,
  GitBranch,
  Clock,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { generateContentWithRetry, generateContentStreamWithRetry } from '../../lib/gemini';
import {
  AgentConfig,
  BrandMemory,
  OrchestrationRun,
  OrchestrationStep,
} from '../../lib/platformTypes';

interface OrchestratorPanelProps {
  isDark: boolean;
  brandMemory: BrandMemory;
  agents: AgentConfig[];
  orchestrations: OrchestrationRun[];
  onSaveOrchestration: (run: OrchestrationRun) => void;
  onDeleteOrchestration: (id: string) => void;
  onSendCodeToSandbox: (output: string) => void;
  onLogActivity: (category: 'orchestrator' | 'agent', title: string, detail: string) => void;
  onTrackTokens: (tokens: number) => void;
}

const PRESET_GOALS = [
  'Launch an eco-friendly skincare ecommerce store with landing page code, 7-day social campaign, sales follow-up pipeline, support triage guide, and monthly bookkeeping template.',
  'Design a B2B SaaS booking portal with database schema, sales outreach proposal, email follow-up schedule, and competitor growth plan.',
  'Audit our digital storefront, create high-converting product copy, organize customer support escalation rules, and prepare Q4 expense categories.',
];

export const OrchestratorPanel: React.FC<OrchestratorPanelProps> = ({
  isDark,
  brandMemory,
  agents,
  orchestrations,
  onSaveOrchestration,
  onDeleteOrchestration,
  onSendCodeToSandbox,
  onLogActivity,
  onTrackTokens,
}) => {
  const [goalInput, setGoalInput] = useState('');
  const [isPlanning, setIsPlanning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(orchestrations[0]?.id || null);
  const [runningStepId, setRunningStepId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const activeRun = orchestrations.find((r) => r.id === activeRunId) || orchestrations[0] || null;
  const enabledAgents = agents.filter((a) => a.enabled);

  const surfaceClass = isDark ? 'bg-[#0e0e0e] border-[#222] text-white' : 'bg-white border-neutral-200 text-neutral-900';
  const subSurfaceClass = isDark ? 'bg-[#141414] border-[#262626]' : 'bg-neutral-50 border-neutral-200';
  const inputClass = isDark
    ? 'bg-[#090909] border-[#282828] text-white placeholder-neutral-500 focus:border-[#00ff9d]'
    : 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400 focus:border-black';

  const brandHeader = `Brand: ${brandMemory.brandName} | Niche: ${brandMemory.niche} | Market: ${brandMemory.market} | Currency: ${brandMemory.currency} | Tone: ${brandMemory.tone}`;

  const executeSingleStep = async (run: OrchestrationRun, stepId: string): Promise<OrchestrationRun> => {
    const stepIdx = run.steps.findIndex((s) => s.id === stepId);
    if (stepIdx === -1) return run;

    const targetStep = run.steps[stepIdx];
    const agent = agents.find((a) => a.id === targetStep.agentId) || agents[0];

    const startedRun: OrchestrationRun = {
      ...run,
      status: 'running',
      steps: run.steps.map((s) =>
        s.id === stepId ? { ...s, status: 'running', startedAt: Date.now(), error: undefined } : s
      ),
    };
    onSaveOrchestration(startedRun);
    setRunningStepId(stepId);

    const completedPriorContext = startedRun.steps
      .filter((s) => s.status === 'completed' && s.output.trim())
      .map((s) => `### Output from ${s.agentName} (${s.title}):\n${s.output.slice(0, 3500)}`)
      .join('\n\n');

    try {
      const prompt = `PROJECT GOAL: ${startedRun.goal}
${brandHeader}

YOUR ASSIGNED ORCHESTRATION TASK:
- Step Title: ${targetStep.title}
- Execution ID: ${targetStep.executionId}
- Instructions: ${targetStep.instructions}

${completedPriorContext ? `SHARED CONTEXT FROM PREVIOUS AGENTS:\n${completedPriorContext}` : ''}

Deliver complete, ready-to-use work for this step.${
        agent.id === 'dev'
          ? ' Include runnable [FILE: index.html] or multi-file [FILE: ...] blocks if UI/code is requested.'
          : ''
      }`;

      const stream = await generateContentStreamWithRetry({
        model: agent.modelPreference || 'gemini-4-hydrogen',
        systemInstruction: `${agent.systemPrompt}\n\nYou are collaborating inside a coordinated multi-agent execution graph. Honor all safety and approval boundaries.`,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      });

      let accumulated = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          accumulated += chunk.text;
          onSaveOrchestration({
            ...startedRun,
            steps: startedRun.steps.map((s) =>
              s.id === stepId ? { ...s, status: 'running', output: accumulated } : s
            ),
          });
        }
      }

      onTrackTokens(Math.ceil((prompt.length + accumulated.length) / 4));

      const finalStatus = targetStep.requiresApproval ? 'awaiting_approval' : 'completed';
      const updatedSteps: OrchestrationStep[] = startedRun.steps.map((s) =>
        s.id === stepId
          ? { ...s, status: finalStatus, output: accumulated, completedAt: Date.now() }
          : s
      );
      const allDone = updatedSteps.every((s) => s.status === 'completed');
      const hasPaused = updatedSteps.some((s) => s.status === 'awaiting_approval');

      const finishedRun: OrchestrationRun = {
        ...startedRun,
        status: allDone ? 'completed' : hasPaused ? 'paused' : 'running',
        steps: updatedSteps,
      };
      onSaveOrchestration(finishedRun);
      onLogActivity('orchestrator', `${agent.name} ${finalStatus === 'awaiting_approval' ? 'awaiting approval' : 'completed step'}`, `${targetStep.title} (${targetStep.executionId})`);
      return finishedRun;
    } catch (err: any) {
      const failedRun: OrchestrationRun = {
        ...startedRun,
        status: 'failed',
        steps: startedRun.steps.map((s) =>
          s.id === stepId ? { ...s, status: 'failed', error: err?.message || 'Step failed' } : s
        ),
      };
      onSaveOrchestration(failedRun);
      return failedRun;
    } finally {
      setRunningStepId(null);
    }
  };

  const handlePlanAndRun = async (autoExecute: boolean) => {
    const goal = goalInput.trim();
    if (!goal || isPlanning) return;
    if (enabledAgents.length === 0) {
      setErrorMsg('Enable at least one agent in the Agent Team tab before running orchestration.');
      return;
    }

    setErrorMsg('');
    setIsPlanning(true);

    try {
      const agentCatalog = enabledAgents
        .map((a) => `- id: "${a.id}", name: "${a.name}", role: "${a.role}", requireApproval: ${a.requireApproval}`)
        .join('\n');

      const result = await generateContentWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction:
          'You are the Xer0byte Multi-Agent Orchestrator. Break the user goal into 3 to 5 clear, sequential tasks assigned strictly to the enabled agent IDs provided. Return pure JSON matching the schema.',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `USER GOAL: ${goal}\n${brandHeader}\n\nAVAILABLE ENABLED AGENTS:\n${agentCatalog}\n\nCreate an execution plan JSON array under key "steps" with fields: agentId, title, instructions, requiresApproval (boolean).`,
              },
            ],
          },
        ],
        responseMimeType: 'application/json',
      });

      const rawText = (result.text || '{}').replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(rawText);
      const rawSteps: any[] = Array.isArray(parsed?.steps) ? parsed.steps : [];

      if (rawSteps.length === 0) {
        throw new Error('Orchestrator could not parse an execution plan.');
      }

      const runId = 'orch_' + Date.now();
      const steps: OrchestrationStep[] = rawSteps.slice(0, 6).map((st, idx) => {
        const matchedAgent =
          enabledAgents.find((a) => a.id === st.agentId) ||
          enabledAgents.find((a) => a.name.toLowerCase() === String(st.agentId || '').toLowerCase()) ||
          enabledAgents[idx % enabledAgents.length];
        return {
          id: `step_${idx + 1}_${Date.now()}`,
          executionId: `EXE-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
          agentId: matchedAgent.id,
          agentName: matchedAgent.name,
          title: String(st.title || `Task ${idx + 1}`),
          instructions: String(st.instructions || goal),
          dependsOn: idx > 0 ? [`step_${idx}`] : [],
          requiresApproval: Boolean(st.requiresApproval ?? matchedAgent.requireApproval),
          status: 'queued',
          output: '',
        };
      });

      let currentRun: OrchestrationRun = {
        id: runId,
        goal,
        createdAt: Date.now(),
        status: autoExecute ? 'running' : 'paused',
        steps,
      };
      onSaveOrchestration(currentRun);
      setActiveRunId(runId);
      setGoalInput('');
      onLogActivity('orchestrator', 'Created multi-agent plan', `${steps.length} steps for "${goal.slice(0, 60)}"`);

      if (autoExecute) {
        for (const step of steps) {
          currentRun = await executeSingleStep(currentRun, step.id);
          const updatedStep = currentRun.steps.find((s) => s.id === step.id);
          if (!updatedStep || updatedStep.status === 'failed' || updatedStep.status === 'awaiting_approval') {
            break;
          }
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to generate orchestration plan.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleApproveAndContinue = async (run: OrchestrationRun, stepId: string) => {
    let updatedRun: OrchestrationRun = {
      ...run,
      status: 'running',
      steps: run.steps.map((s) => (s.id === stepId ? { ...s, status: 'completed' } : s)),
    };
    onSaveOrchestration(updatedRun);
    onLogActivity('orchestrator', 'Approved checkpoint', `Approved step ${stepId}`);

    const remaining = updatedRun.steps.filter((s) => s.status === 'queued');
    for (const nextStep of remaining) {
      updatedRun = await executeSingleStep(updatedRun, nextStep.id);
      const justRan = updatedRun.steps.find((s) => s.id === nextStep.id);
      if (!justRan || justRan.status === 'failed' || justRan.status === 'awaiting_approval') {
        break;
      }
    }
    const allCompleted = updatedRun.steps.every((s) => s.status === 'completed');
    if (allCompleted) {
      onSaveOrchestration({ ...updatedRun, status: 'completed' });
    }
  };

  return (
    <div className="space-y-6">
      <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <GitBranch size={18} className="text-[#00ff9d]" /> Multi-Agent Task Orchestrator
            </h2>
            <p className={`text-xs mt-1 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
              Describe a business or engineering goal once. The orchestrator divides tasks across {enabledAgents.length} active agents, shares permitted context, and pauses at approval checkpoints.
            </p>
          </div>
          <span className="text-xs opacity-70 tabular-nums">
            {enabledAgents.length} / {agents.length} agents active
          </span>
        </div>

        <textarea
          value={goalInput}
          onChange={(e) => setGoalInput(e.target.value)}
          placeholder="Example: Build an online coffee gear store with landing page code, social launch calendar, lead qualification script, support SOP, and expense ledger..."
          className={`w-full rounded-lg border p-3 text-sm min-h-[88px] outline-none ${inputClass}`}
        />

        <div className="flex flex-wrap gap-2">
          {PRESET_GOALS.map((preset, i) => (
            <button
              key={i}
              onClick={() => setGoalInput(preset)}
              className={`text-left text-xs px-3 py-1.5 rounded-lg border transition-colors truncate max-w-xs ${
                isDark ? 'border-[#2a2a2a] text-neutral-300 hover:border-[#00ff9d]' : 'border-neutral-300 text-neutral-700 hover:border-black'
              }`}
              title={preset}
            >
              Preset {i + 1}: {preset.slice(0, 44)}...
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={() => handlePlanAndRun(false)}
            disabled={!goalInput.trim() || isPlanning}
            className={`px-4 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              isDark ? 'border-[#333] text-neutral-200 hover:border-white' : 'border-neutral-300 text-neutral-800 hover:border-black'
            } disabled:opacity-40`}
          >
            Generate Plan Only
          </button>
          <button
            onClick={() => handlePlanAndRun(true)}
            disabled={!goalInput.trim() || isPlanning}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white hover:bg-neutral-800'
            } disabled:opacity-40`}
          >
            {isPlanning ? <RefreshCw size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {isPlanning ? 'Planning Graph...' : 'Plan & Execute Pipeline'}
          </button>
        </div>
      </div>

      {/* Runs List + Step Graph */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className={`lg:col-span-4 rounded-xl border p-4 space-y-3 ${surfaceClass}`}>
          <h3 className="text-sm font-bold">Execution Runs</h3>
          {orchestrations.length === 0 ? (
            <div className={`rounded-lg border p-6 text-center text-xs ${subSurfaceClass} opacity-60`}>
              No orchestration runs yet. Enter a goal above to dispatch a multi-agent plan.
            </div>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {orchestrations.map((run) => {
                const selected = activeRun?.id === run.id;
                const completedCount = run.steps.filter((s) => s.status === 'completed').length;
                return (
                  <div
                    key={run.id}
                    onClick={() => setActiveRunId(run.id)}
                    className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                      selected
                        ? isDark ? 'bg-[#191919] border-[#00ff9d]/70' : 'bg-neutral-100 border-black'
                        : isDark ? 'bg-[#0b0b0b] border-[#222] hover:border-[#383838]' : 'bg-white border-neutral-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold capitalize">{run.status}</span>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums opacity-60">{completedCount}/{run.steps.length} steps</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteOrchestration(run.id);
                          }}
                          className="opacity-50 hover:text-red-500 hover:opacity-100"
                          title="Delete run"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs mt-1.5 line-clamp-2 opacity-85">{run.goal}</p>
                    <div className="text-[11px] opacity-50 mt-1 tabular-nums">
                      {new Date(run.createdAt).toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        <section className="lg:col-span-8 space-y-4">
          {!activeRun ? (
            <div className={`rounded-xl border p-10 text-center text-xs opacity-60 ${surfaceClass}`}>
              Select or create a multi-agent orchestration run to inspect step dependencies, execution IDs, and outputs.
            </div>
          ) : (
            <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/30 pb-3">
                <div className="min-w-0">
                  <div className="text-xs opacity-60">Orchestration Graph · {activeRun.status}</div>
                  <h3 className="text-base font-bold mt-0.5">{activeRun.goal}</h3>
                </div>
                <button
                  onClick={async () => {
                    let cur = activeRun;
                    for (const step of cur.steps.filter((s) => s.status === 'queued' || s.status === 'failed')) {
                      cur = await executeSingleStep(cur, step.id);
                      const updated = cur.steps.find((s) => s.id === step.id);
                      if (!updated || updated.status === 'failed' || updated.status === 'awaiting_approval') break;
                    }
                  }}
                  disabled={Boolean(runningStepId)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white'
                  } disabled:opacity-40`}
                >
                  <Play size={12} /> Run Queued Steps
                </button>
              </div>

              <div className="space-y-4">
                {activeRun.steps.map((step, idx) => (
                  <div key={step.id} className={`rounded-lg border p-4 space-y-3 ${subSurfaceClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold">0{idx + 1}. {step.title}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#00ff9d]">{step.agentName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono opacity-60 tabular-nums">{step.executionId}</span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        {step.status === 'awaiting_approval' && (
                          <button
                            onClick={() => handleApproveAndContinue(activeRun, step.id)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500 text-black font-bold hover:bg-amber-400"
                          >
                            <Check size={12} /> Approve & Continue
                          </button>
                        )}
                        <button
                          onClick={() => executeSingleStep(activeRun, step.id)}
                          disabled={Boolean(runningStepId)}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium ${
                            isDark ? 'border-[#333] hover:border-white' : 'border-neutral-300 hover:border-black'
                          } disabled:opacity-40`}
                        >
                          {runningStepId === step.id ? <RefreshCw size={11} className="animate-spin" /> : <Play size={11} />}
                          {step.output ? 'Re-run' : 'Run Step'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs opacity-70">
                      <span>Status: <strong className={
                        step.status === 'completed' ? 'text-emerald-500' :
                        step.status === 'awaiting_approval' ? 'text-amber-500' :
                        step.status === 'failed' ? 'text-red-500' : ''
                      }>{step.status.replace('_', ' ')}</strong></span>
                      {step.requiresApproval && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="flex items-center gap-1"><ShieldAlert size={12} /> Approval Checkpoint</span>
                        </>
                      )}
                      {step.completedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="flex items-center gap-1 tabular-nums"><Clock size={12} /> {new Date(step.completedAt).toLocaleTimeString()}</span>
                        </>
                      )}
                    </div>

                    <p className="text-xs opacity-80">{step.instructions}</p>

                    {step.error && (
                      <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded p-2">
                        {step.error}
                      </div>
                    )}

                    {step.output && (
                      <div className={`rounded-lg border p-3.5 space-y-2 ${isDark ? 'bg-[#0b0b0b] border-[#222]' : 'bg-white border-neutral-200'}`}>
                        <div className="flex items-center justify-between border-b border-neutral-800/30 pb-2 text-xs">
                          <span className="font-semibold">Step Output</span>
                          {step.agentId === 'dev' && (
                            <button
                              onClick={() => onSendCodeToSandbox(step.output)}
                              className="flex items-center gap-1 text-[#00ff9d] font-semibold hover:underline"
                            >
                              Open in Neural Sandbox <ArrowUpRight size={12} />
                            </button>
                          )}
                        </div>
                        <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed max-h-72 overflow-y-auto">
                          <Markdown remarkPlugins={[remarkGfm]}>{step.output}</Markdown>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
