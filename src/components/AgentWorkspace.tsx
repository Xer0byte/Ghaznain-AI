import React, { useState, useEffect, useRef } from 'react';
import * as mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bot,
  Mail,
  Store,
  Calculator,
  Check,
  Copy,
  Send,
  Plus,
  Trash2,
  FileUp,
  Sparkles,
  ArrowUpRight,
  Sliders,
  Download,
  RefreshCw,
  X,
  Play,
  GitBranch,
  Database,
  Workflow,
  Globe,
  BarChart3,
  ShieldCheck,
  Code2,
  History,
  FolderKanban,
} from 'lucide-react';
import { generateContentStreamWithRetry } from '../lib/gemini';
import { STARTER_TEMPLATES, StarterTemplate } from '../lib/templates';
import {
  copyToClipboard,
  downloadTextFile,
  extractUrlsFromText,
  fetchWebUrlsData,
  formatWebUrlsForPrompt,
} from '../lib/utils';
import { firestoreService } from '../services/firestoreService';
import {
  AgentConfig,
  AgentExecutionRecord,
  BUILTIN_PLATFORM_AGENTS,
  WorkspaceActivityEvent,
  WorkspaceState,
  createDefaultWorkspaceState,
} from '../lib/platformTypes';
import { OrchestratorPanel } from './platform/OrchestratorPanel';
import { DatabaseCloudPanel } from './platform/DatabaseCloudPanel';
import { WorkflowBuilderPanel } from './platform/WorkflowBuilderPanel';
import { IntegrationsSeoPanel } from './platform/IntegrationsSeoPanel';
import { CommerceAnalyticsPanel } from './platform/CommerceAnalyticsPanel';

type PlatformTab =
  | 'orchestrator'
  | 'agents'
  | 'onemail'
  | 'database'
  | 'workflows'
  | 'commerce'
  | 'seo'
  | 'analytics';

interface AgentWorkspaceProps {
  theme: 'dark' | 'light';
  user: any;
  onLaunchTemplate: (template: StarterTemplate) => void;
  onLaunchCustomSandbox: (prompt: string) => void;
  onOpenCodeInSandbox?: (rawOutput: string) => void;
  onSendToMainChat: (text: string) => void;
}

const WORKSPACES_STORAGE_KEY = 'xer0byteWorkspaces_v1';
const ACTIVE_WORKSPACE_KEY = 'xer0byteActiveWorkspaceId_v1';
const ACTIVE_TABLES_STORAGE_KEY = 'xer0byteActiveWorkspaceTables';

function hydrateWorkspace(raw: any, fallbackOwner?: string): WorkspaceState {
  const base = createDefaultWorkspaceState(
    raw?.id || 'ws_default',
    raw?.name || 'Xer0byte Main Workspace',
    fallbackOwner
  );
  if (!raw || typeof raw !== 'object') return base;

  // Ensure all 7 builtin agents exist even if upgrading from older saved state
  const existingAgents: AgentConfig[] = Array.isArray(raw.agents) ? raw.agents : [];
  const mergedBuiltins = BUILTIN_PLATFORM_AGENTS.map((b) => {
    const saved = existingAgents.find((a) => a.id === b.id);
    return saved ? { ...b, ...saved, isBuiltin: true } : b;
  });
  const customOnly = existingAgents.filter((a) => !BUILTIN_PLATFORM_AGENTS.some((b) => b.id === a.id));

  return {
    ...base,
    ...raw,
    brandMemory: { ...base.brandMemory, ...(raw.brandMemory || {}) },
    agents: [...mergedBuiltins, ...customOnly],
    executions: Array.isArray(raw.executions) ? raw.executions : base.executions,
    orchestrations: Array.isArray(raw.orchestrations) ? raw.orchestrations : base.orchestrations,
    tables: Array.isArray(raw.tables) && raw.tables.length > 0 ? raw.tables : base.tables,
    secretsMeta: Array.isArray(raw.secretsMeta) && raw.secretsMeta.length > 0 ? raw.secretsMeta : base.secretsMeta,
    workflows: Array.isArray(raw.workflows) && raw.workflows.length > 0 ? raw.workflows : base.workflows,
    workflowLogs: Array.isArray(raw.workflowLogs) ? raw.workflowLogs : base.workflowLogs,
    connectors: Array.isArray(raw.connectors) && raw.connectors.length > 0 ? raw.connectors : base.connectors,
    socialPosts: Array.isArray(raw.socialPosts) ? raw.socialPosts : base.socialPosts,
    products: Array.isArray(raw.products) && raw.products.length > 0 ? raw.products : base.products,
    orders: Array.isArray(raw.orders) ? raw.orders : base.orders,
    coupons: Array.isArray(raw.coupons) ? raw.coupons : base.coupons,
    deployments: Array.isArray(raw.deployments) && raw.deployments.length > 0 ? raw.deployments : base.deployments,
    teamMembers: Array.isArray(raw.teamMembers) && raw.teamMembers.length > 0 ? raw.teamMembers : base.teamMembers,
    activities: Array.isArray(raw.activities) && raw.activities.length > 0 ? raw.activities : base.activities,
    totalTokensTracked: typeof raw.totalTokensTracked === 'number' ? raw.totalTokensTracked : 0,
  };
}

export const AgentWorkspace: React.FC<AgentWorkspaceProps> = ({
  theme,
  user,
  onLaunchTemplate,
  onLaunchCustomSandbox,
  onOpenCodeInSandbox,
  onSendToMainChat,
}) => {
  const isDark = theme === 'dark';

  const [workspaces, setWorkspaces] = useState<WorkspaceState[]>(() => {
    try {
      const saved = localStorage.getItem(WORKSPACES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((w) => hydrateWorkspace(w, user?.email));
        }
      }
    } catch {
      // Fallback to default
    }
    return [createDefaultWorkspaceState('ws_default', 'Xer0byte Main Workspace', user?.email)];
  });

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    return localStorage.getItem(ACTIVE_WORKSPACE_KEY) || 'ws_default';
  });

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  const [activeTab, setActiveTab] = useState<PlatformTab>('orchestrator');
  const [showBrandEditor, setShowBrandEditor] = useState(false);
  const [showNewWorkspaceModal, setShowNewWorkspaceModal] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [confirmDeleteWs, setConfirmDeleteWs] = useState(false);

  // Sync from Firestore when signed in
  const remoteHydratedRef = useRef(false);
  useEffect(() => {
    if (!user?.id) return;
    const unsub = firestoreService.subscribeToWorkspaces(user.id, (docs) => {
      if (!Array.isArray(docs) || docs.length === 0) return;
      const hydrated: WorkspaceState[] = [];
      for (const docItem of docs) {
        try {
          const parsedPayload =
            typeof docItem.payload === 'string'
              ? JSON.parse(docItem.payload)
              : docItem.payload || docItem;
          hydrated.push(
            hydrateWorkspace(
              { ...parsedPayload, id: docItem.id, name: docItem.name || parsedPayload?.name },
              user.email
            )
          );
        } catch {
          // Ignore malformed doc
        }
      }
      if (hydrated.length > 0) {
        remoteHydratedRef.current = true;
        setWorkspaces(hydrated);
      }
    });
    return () => unsub();
  }, [user?.id, user?.email]);

  // Persist workspaces locally + mirror tables for Sandbox Full-Stack export + debounced Firestore save
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(workspaces));
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, activeWorkspace.id);
      localStorage.setItem(ACTIVE_TABLES_STORAGE_KEY, JSON.stringify(activeWorkspace.tables));
    } catch {
      // Ignore quota errors
    }

    if (user?.id) {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        firestoreService.saveWorkspaceState(
          user.id,
          activeWorkspace.id,
          activeWorkspace.name,
          activeWorkspace
        );
      }, 900);
    }
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [workspaces, activeWorkspace, user?.id]);

  const updateActiveWorkspace = (updater: (prev: WorkspaceState) => WorkspaceState) => {
    setWorkspaces((prev) =>
      prev.map((ws) => (ws.id === activeWorkspace.id ? updater(ws) : ws))
    );
  };

  const logActivity = (
    category: WorkspaceActivityEvent['category'],
    title: string,
    detail: string
  ) => {
    const evt: WorkspaceActivityEvent = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category,
      title,
      detail,
      timestamp: Date.now(),
    };
    updateActiveWorkspace((ws) => ({
      ...ws,
      activities: [evt, ...ws.activities].slice(0, 60),
    }));
  };

  const trackTokens = (tokens: number) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      totalTokensTracked: (ws.totalTokensTracked || 0) + Math.max(0, tokens),
    }));
  };

  // Agent Team state
  const allAgents = activeWorkspace.agents;
  const [selectedAgentId, setSelectedAgentId] = useState<string>('dev');
  const activeAgent = allAgents.find((a) => a.id === selectedAgentId) || allAgents[0];

  const [agentTaskInput, setAgentTaskInput] = useState('');
  const [agentAttachedText, setAgentAttachedText] = useState('');
  const [agentOutput, setAgentOutput] = useState('');
  const [isRunningAgent, setIsRunningAgent] = useState(false);
  const [showAgentHistory, setShowAgentHistory] = useState(false);
  const [showNewAgentModal, setShowNewAgentModal] = useState(false);
  const [newAgentForm, setNewAgentForm] = useState({
    name: '',
    role: '',
    description: '',
    systemPrompt: '',
  });

  // OneMAIL state
  const [rawInboxText, setRawInboxText] = useState('');
  const [triageFocus, setTriageFocus] = useState<'briefing' | 'replies' | 'actions' | 'schedule'>('briefing');
  const [inboxOutput, setInboxOutput] = useState('');
  const [isTriaging, setIsTriaging] = useState(false);

  // Commerce Studio state
  const [templateCategory, setTemplateCategory] = useState<string>('All');
  const [productName, setProductName] = useState('');
  const [productSpecs, setProductSpecs] = useState('');
  const [targetLang, setTargetLang] = useState<
    'English' | 'English + Roman Urdu' | 'English + Chinese' | 'Arabic'
  >('English');
  const [productImage, setProductImage] = useState<{
    data: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [listingOutput, setListingOutput] = useState('');
  const [isGeneratingListing, setIsGeneratingListing] = useState(false);

  // Unit Economics state
  const [calcPrice, setCalcPrice] = useState(49);
  const [calcCogs, setCalcCogs] = useState(14);
  const [calcShipping, setCalcShipping] = useState(6);
  const [calcFeePct, setCalcFeePct] = useState(3.2);
  const [calcCpa, setCalcCpa] = useState(11);

  const feeAmount = calcPrice * (calcFeePct / 100);
  const grossProfitBeforeAds = calcPrice - calcCogs - calcShipping - feeAmount;
  const netProfit = grossProfitBeforeAds - calcCpa;
  const netMarginPct = calcPrice > 0 ? (netProfit / calcPrice) * 100 : 0;
  const breakEvenRoas = grossProfitBeforeAds > 0 ? calcPrice / grossProfitBeforeAds : 0;

  const brandMemory = activeWorkspace.brandMemory;
  const brandContextBlock = `ACTIVE BUSINESS MEMORY (${activeWorkspace.name}):
- Brand: ${brandMemory.brandName}
- Founder / Operator: ${brandMemory.founderName}
- Industry / Niche: ${brandMemory.niche}
- Primary Markets: ${brandMemory.market}
- Default Currency: ${brandMemory.currency}
- Brand Voice: ${brandMemory.tone}
- Core Offerings: ${brandMemory.productsOrServices}`;

  const handleCreateWorkspace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceName.trim()) return;
    const id = `ws_${Date.now()}`;
    const created = createDefaultWorkspaceState(id, newWorkspaceName.trim(), user?.email);
    created.brandMemory.brandName = newWorkspaceName.trim();
    setWorkspaces((prev) => [created, ...prev]);
    setActiveWorkspaceId(id);
    setNewWorkspaceName('');
    setShowNewWorkspaceModal(false);
  };

  const handleDeleteActiveWorkspace = async () => {
    if (workspaces.length <= 1) return;
    const idToDelete = activeWorkspace.id;
    const remaining = workspaces.filter((w) => w.id !== idToDelete);
    setWorkspaces(remaining);
    setActiveWorkspaceId(remaining[0].id);
    setConfirmDeleteWs(false);
    if (user?.id) {
      await firestoreService.deleteWorkspaceState(user.id, idToDelete);
    }
  };

  const handleRunAgent = async (overridePrompt?: string) => {
    if (!activeAgent.enabled) {
      setAgentOutput(`${activeAgent.name} is currently paused. Enable this agent in the left sidebar to run tasks.`);
      return;
    }
    const promptToRun = (overridePrompt ?? agentTaskInput).trim() || activeAgent.samplePrompt;
    if (!promptToRun || isRunningAgent) return;

    setIsRunningAgent(true);
    setAgentOutput('');
    const execId = `EX-${Date.now().toString(36).toUpperCase()}`;

    try {
      const baseText = `${promptToRun}${agentAttachedText ? `\n\nATTACHED DATA / CONTEXT:\n${agentAttachedText}` : ''}`;
      const detectedUrls = extractUrlsFromText(baseText, 5);
      let urlContextAppend = '';
      if (detectedUrls.length > 0) {
        setAgentOutput(`Reading live data from ${detectedUrls.join(', ')}...`);
        const webResults = await fetchWebUrlsData(detectedUrls);
        urlContextAppend = formatWebUrlsForPrompt(webResults, {
          includeRawHtml: false,
          cloneMode: false,
        });
        setAgentOutput('');
      }

      const fullPrompt = `${baseText}${urlContextAppend}`;
      const stream = await generateContentStreamWithRetry({
        model: activeAgent.modelPreference || 'gemini-4-hydrogen',
        systemInstruction: `${activeAgent.systemPrompt}\n\n${brandContextBlock}\n\nAllowed Tools: ${activeAgent.allowedTools.join(', ')}.\nRules: Output high-signal, actionable business work. Use Markdown tables where structured comparison helps. Never fabricate fake client metrics or credentials.`,
        contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
        tools: detectedUrls.length > 0 ? [{ urlContext: {} }] : undefined,
      });

      let accumulated = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          accumulated += chunk.text;
          setAgentOutput(accumulated);
        }
      }

      if (accumulated.trim()) {
        const estTokens = Math.ceil((fullPrompt.length + accumulated.length) / 4);
        const rec: AgentExecutionRecord = {
          id: `${Date.now()}`,
          executionId: execId,
          agentId: activeAgent.id,
          agentName: activeAgent.name,
          agentRole: activeAgent.role,
          prompt: promptToRun,
          output: accumulated,
          status: activeAgent.requireApproval ? 'pending' : 'approved',
          modelUsed: activeAgent.modelPreference || 'gemini-4-hydrogen',
          tokensEstimated: estTokens,
          timestamp: Date.now(),
        };

        updateActiveWorkspace((ws) => ({
          ...ws,
          agents: ws.agents.map((a) =>
            a.id === activeAgent.id
              ? { ...a, runCount: (a.runCount || 0) + 1, lastRunAt: Date.now() }
              : a
          ),
          executions: [rec, ...ws.executions].slice(0, 40),
          totalTokensTracked: (ws.totalTokensTracked || 0) + estTokens,
          activities: [
            {
              id: `act_${Date.now()}`,
              category: 'agent' as const,
              title: `${activeAgent.name} executed ${execId}`,
              detail: promptToRun.slice(0, 120),
              timestamp: Date.now(),
            },
            ...ws.activities,
          ].slice(0, 60),
        }));
      }
    } catch (err: any) {
      setAgentOutput(`Error running agent: ${err?.message || 'Unable to connect to AI service.'}`);
    } finally {
      setIsRunningAgent(false);
    }
  };

  const handleAgentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    let extracted = '';
    try {
      if (lower.endsWith('.docx')) {
        const buf = await file.arrayBuffer();
        const res = await mammoth.extractRawText({ arrayBuffer: buf });
        extracted = res.value || '';
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        extracted = wb.SheetNames.map((name) => {
          const sheet = wb.Sheets[name];
          return `Sheet: ${name}\n${XLSX.utils.sheet_to_csv(sheet)}`;
        }).join('\n\n');
      } else if (
        file.type.startsWith('text/') ||
        /\.(txt|md|csv|json|ts|tsx|js|jsx|html|css|xml|yaml|yml|sql|py|log)$/i.test(lower)
      ) {
        extracted = await file.text();
      } else {
        extracted = `[Attached binary file: ${file.name} (${file.type || 'unknown'}, ${Math.round(file.size / 1024)} KB). Upload plain text, CSV, JSON, DOCX, XLSX, or Markdown for inline inspection.]`;
      }
    } catch (err: any) {
      extracted = `[Unable to parse ${file.name}: ${err?.message || 'unsupported format'}]`;
    }
    setAgentAttachedText((prev) =>
      prev
        ? `${prev}\n\n--- ${file.name} ---\n${extracted.slice(0, 40000)}`
        : `--- ${file.name} ---\n${extracted.slice(0, 40000)}`
    );
    e.target.value = '';
  };

  const handleCreateCustomAgent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentForm.name.trim() || !newAgentForm.role.trim()) return;
    const created: AgentConfig = {
      id: 'custom-' + Date.now(),
      name: newAgentForm.name.trim(),
      role: newAgentForm.role.trim(),
      description: newAgentForm.description.trim() || 'Custom autonomous workflow agent.',
      systemPrompt:
        newAgentForm.systemPrompt.trim() ||
        `You are ${newAgentForm.name}, ${newAgentForm.role}. Deliver precise, practical outputs.`,
      samplePrompt: `Run primary workflow for ${newAgentForm.role}.`,
      enabled: true,
      requireApproval: true,
      allowedTools: ['web_read', 'markdown_report'],
      modelPreference: 'gemini-4-hydrogen',
      runCount: 0,
      isBuiltin: false,
    };
    updateActiveWorkspace((ws) => ({
      ...ws,
      agents: [...ws.agents, created],
    }));
    logActivity('agent', `Created custom agent ${created.name}`, created.role);
    setSelectedAgentId(created.id);
    setNewAgentForm({ name: '', role: '', description: '', systemPrompt: '' });
    setShowNewAgentModal(false);
  };

  const handleRunOneMail = async () => {
    if (!rawInboxText.trim() || isTriaging) return;
    setIsTriaging(true);
    setInboxOutput('');

    const focusPrompt =
      triageFocus === 'briefing'
        ? 'Classify every thread by intent (Urgent, Sales Lead, Support, Finance/Invoice, Low Priority), build a concise Priority Table, and provide an Executive Morning Briefing.'
        : triageFocus === 'replies'
        ? 'For each important email/message below, write a ready-to-send, crisp, polite reply aligned with the brand voice.'
        : triageFocus === 'schedule'
        ? 'Extract every meeting request, follow-up window, payment deadline, and calendar reminder into a time-blocked CourierOne schedule table with recommended send times.'
        : 'Extract every concrete follow-up task, deadline, owner, and risk into an actionable checklist.';

    try {
      const stream = await generateContentStreamWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction: `You are OneMAIL & CourierOne, an executive inbox triage, scheduling, & daily briefing AI agent.\n\n${brandContextBlock}\n\nFocus mode: ${focusPrompt}`,
        contents: [{ role: 'user', parts: [{ text: `RAW INBOX / MESSAGE THREADS:\n\n${rawInboxText}` }] }],
      });

      let accumulated = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          accumulated += chunk.text;
          setInboxOutput(accumulated);
        }
      }
      if (accumulated) {
        trackTokens(Math.ceil((rawInboxText.length + accumulated.length) / 4));
        logActivity('agent', `OneMAIL ${triageFocus} completed`, `Processed ${rawInboxText.length} chars`);
      }
    } catch (err: any) {
      setInboxOutput(`Error triaging inbox: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsTriaging(false);
    }
  };

  const handleProductImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = reader.result as string;
      const b64 = res.includes(',') ? res.split(',')[1] : res;
      setProductImage({ data: b64, mimeType: file.type || 'image/png', name: file.name });
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateListing = async () => {
    if ((!productName.trim() && !productSpecs.trim() && !productImage) || isGeneratingListing) return;
    setIsGeneratingListing(true);
    setListingOutput('');

    try {
      const detectedUrls = extractUrlsFromText(`${productName} ${productSpecs}`, 3);
      let webContextBlock = '';
      if (detectedUrls.length > 0) {
        const webResults = await fetchWebUrlsData(detectedUrls);
        webContextBlock = formatWebUrlsForPrompt(webResults, {
          includeRawHtml: false,
          cloneMode: false,
        });
      }

      const parts: any[] = [
        {
          text: `Product Name: ${productName || 'Analyze from attached image or link'}\nDetails / Audience / Price: ${productSpecs || 'Standard retail positioning'}${webContextBlock}\nTarget Localization: ${targetLang}\n\nGenerate a complete e-commerce launch pack:\n1. High-converting Shopify / Amazon Title (SEO + clarity)\n2. 5 Benefit-driven Bullet Points\n3. Answer-First Product Description + 3 GEO/FAQ questions\n4. 3 Meta / TikTok Ad Hooks + 1 Short UGC Video Script\n5. Clean JSON-LD Product Schema snippet ready for storefront deployment.`,
        },
      ];
      if (productImage) {
        parts.push({ inlineData: { data: productImage.data, mimeType: productImage.mimeType } });
      }

      const stream = await generateContentStreamWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction: `You are an elite E-Commerce Merchandising, SEO/GEO, and Paid Acquisition AI.\n\n${brandContextBlock}\n\nWrite crisp, factual, conversion-oriented copy without fabricated claims or fake reviews.`,
        contents: [{ role: 'user', parts }],
        tools: detectedUrls.length > 0 ? [{ urlContext: {} }] : undefined,
      });

      let accumulated = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          accumulated += chunk.text;
          setListingOutput(accumulated);
        }
      }
      if (accumulated) {
        trackTokens(Math.ceil(accumulated.length / 4) + 300);
        logActivity('commerce', 'Generated SEO/GEO Product Pack', productName || 'Visual product analysis');
      }
    } catch (err: any) {
      setListingOutput(`Error generating listing: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsGeneratingListing(false);
    }
  };

  const handleOpenInSandboxClick = (rawOutput: string) => {
    if (onOpenCodeInSandbox) {
      onOpenCodeInSandbox(rawOutput);
    } else {
      onLaunchCustomSandbox(`Build and refine this implementation in Neural Sandbox:\n\n${rawOutput.slice(0, 6000)}`);
    }
  };

  const filteredTemplates =
    templateCategory === 'All'
      ? STARTER_TEMPLATES
      : STARTER_TEMPLATES.filter((t) => t.category === templateCategory);

  const surfaceClass = isDark
    ? 'bg-[#0e0e0e] border-[#222] text-white'
    : 'bg-white border-neutral-200 text-neutral-900';
  const subSurfaceClass = isDark
    ? 'bg-[#141414] border-[#262626]'
    : 'bg-neutral-50 border-neutral-200';
  const inputClass = isDark
    ? 'bg-[#090909] border-[#282828] text-white placeholder-neutral-500 focus:border-[#00ff9d]'
    : 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400 focus:border-black';

  const navItems: Array<{ id: PlatformTab; label: string; icon: any }> = [
    { id: 'orchestrator', label: 'Orchestrator', icon: GitBranch },
    { id: 'agents', label: 'Agent Team', icon: Bot },
    { id: 'onemail', label: 'OneMAIL & Schedule', icon: Mail },
    { id: 'database', label: 'AI Cloud & DB', icon: Database },
    { id: 'workflows', label: 'Workflows', icon: Workflow },
    { id: 'commerce', label: 'Storefront & Studio', icon: Store },
    { id: 'seo', label: 'SEO, Connectors & API', icon: Globe },
    { id: 'analytics', label: 'Analytics, Deploy & Team', icon: BarChart3 },
  ];

  const outputHasCode =
    /\[FILE:|```(?:html|tsx|jsx|ts|js|sql|css)|<!doctype|<html/i.test(agentOutput);

  return (
    <div
      className={`flex-1 flex flex-col h-full w-full overflow-y-auto pt-6 pb-12 px-4 sm:px-6 md:px-10 ${
        isDark ? 'bg-black text-white' : 'bg-neutral-50 text-neutral-900'
      }`}
    >
      <div className="w-full max-w-6xl mx-auto space-y-6">
        {/* Top Bar + Multi-Workspace Switcher */}
        <header
          className={`flex flex-col gap-4 pb-5 border-b ${
            isDark ? 'border-[#222]' : 'border-neutral-200'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
                AI Business & App Platform
              </h1>
              <p
                className={`text-xs md:text-sm mt-1 ${
                  isDark ? 'text-neutral-400' : 'text-neutral-600'
                }`}
              >
                {brandMemory.brandName} · {brandMemory.market} · {brandMemory.currency} ·{' '}
                <span className="tabular-nums">
                  {activeWorkspace.executions.length} agent runs
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                  isDark ? 'bg-[#111] border-[#262626]' : 'bg-white border-neutral-300'
                }`}
              >
                <FolderKanban size={13} className="text-[#00ff9d] shrink-0" />
                <select
                  value={activeWorkspace.id}
                  onChange={(e) => setActiveWorkspaceId(e.target.value)}
                  className="bg-transparent outline-none font-semibold text-xs pr-1"
                  aria-label="Active Workspace"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id} className="bg-neutral-900 text-white">
                      {ws.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setShowNewWorkspaceModal(true)}
                  className="px-1.5 py-0.5 rounded hover:bg-neutral-700/40 text-[#00ff9d] font-bold"
                  title="Create Isolated Workspace"
                >
                  +
                </button>
                {workspaces.length > 1 && (
                  <button
                    onClick={() => setConfirmDeleteWs(true)}
                    className="p-0.5 opacity-60 hover:opacity-100 hover:text-red-500"
                    title="Delete Current Workspace"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              <button
                onClick={() => setShowBrandEditor(!showBrandEditor)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  showBrandEditor
                    ? 'border-[#00ff9d] text-[#00ff9d]'
                    : isDark
                    ? 'border-[#282828] text-neutral-300 hover:border-neutral-600'
                    : 'border-neutral-300 text-neutral-700 hover:border-black'
                }`}
              >
                <Sliders size={14} /> Brand Memory
              </button>
            </div>
          </div>

          {confirmDeleteWs && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs">
              <span>Delete workspace &quot;{activeWorkspace.name}&quot; and its isolated workflows/tables?</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDeleteActiveWorkspace}
                  className="px-3 py-1 rounded bg-red-600 text-white font-semibold"
                >
                  Confirm Delete
                </button>
                <button
                  onClick={() => setConfirmDeleteWs(false)}
                  className="px-3 py-1 rounded border border-neutral-500/40"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Horizontal Platform Navigation */}
          <nav className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? isDark
                        ? 'bg-[#00ff9d] text-black border-[#00ff9d]'
                        : 'bg-black text-white border-black'
                      : isDark
                      ? 'bg-[#0e0e0e] border-[#222] text-neutral-400 hover:text-white hover:border-[#383838]'
                      : 'bg-white border-neutral-200 text-neutral-600 hover:text-black hover:border-neutral-400'
                  }`}
                >
                  <Icon size={14} /> {item.label}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Persistent Brand Memory Drawer */}
        {showBrandEditor && (
          <section className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold">Shared Business Memory ({activeWorkspace.name})</h2>
                <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                  Injected automatically into the Orchestrator, all 7 agents, OneMAIL, SEO/GEO audits, and Storefront generators.
                </p>
              </div>
              <button
                onClick={() => setShowBrandEditor(false)}
                className="p-1 opacity-60 hover:opacity-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1 opacity-70">Brand / Store Name</label>
                <input
                  value={brandMemory.brandName}
                  onChange={(e) =>
                    updateActiveWorkspace((ws) => ({
                      ...ws,
                      brandMemory: { ...ws.brandMemory, brandName: e.target.value },
                    }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1 opacity-70">Founder / Operator</label>
                <input
                  value={brandMemory.founderName}
                  onChange={(e) =>
                    updateActiveWorkspace((ws) => ({
                      ...ws,
                      brandMemory: { ...ws.brandMemory, founderName: e.target.value },
                    }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1 opacity-70">Target Markets</label>
                <input
                  value={brandMemory.market}
                  onChange={(e) =>
                    updateActiveWorkspace((ws) => ({
                      ...ws,
                      brandMemory: { ...ws.brandMemory, market: e.target.value },
                    }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1 opacity-70">Currency</label>
                <input
                  value={brandMemory.currency}
                  onChange={(e) =>
                    updateActiveWorkspace((ws) => ({
                      ...ws,
                      brandMemory: { ...ws.brandMemory, currency: e.target.value },
                    }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1 opacity-70">Industry / Niche</label>
                <input
                  value={brandMemory.niche}
                  onChange={(e) =>
                    updateActiveWorkspace((ws) => ({
                      ...ws,
                      brandMemory: { ...ws.brandMemory, niche: e.target.value },
                    }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1 opacity-70">Brand Tone</label>
                <input
                  value={brandMemory.tone}
                  onChange={(e) =>
                    updateActiveWorkspace((ws) => ({
                      ...ws,
                      brandMemory: { ...ws.brandMemory, tone: e.target.value },
                    }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
            </div>
            <div className="text-xs">
              <label className="block font-medium mb-1 opacity-70">Core Products / Services</label>
              <input
                value={brandMemory.productsOrServices}
                onChange={(e) =>
                  updateActiveWorkspace((ws) => ({
                    ...ws,
                    brandMemory: { ...ws.brandMemory, productsOrServices: e.target.value },
                  }))
                }
                className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              />
            </div>
          </section>
        )}

        {/* TAB: MULTI-AGENT ORCHESTRATOR */}
        {activeTab === 'orchestrator' && (
          <OrchestratorPanel
            isDark={isDark}
            brandMemory={brandMemory}
            agents={allAgents}
            orchestrations={activeWorkspace.orchestrations}
            onSaveOrchestration={(run) =>
              updateActiveWorkspace((ws) => {
                const exists = ws.orchestrations.some((r) => r.id === run.id);
                return {
                  ...ws,
                  orchestrations: exists
                    ? ws.orchestrations.map((r) => (r.id === run.id ? run : r))
                    : [run, ...ws.orchestrations],
                };
              })
            }
            onDeleteOrchestration={(id) =>
              updateActiveWorkspace((ws) => ({
                ...ws,
                orchestrations: ws.orchestrations.filter((r) => r.id !== id),
              }))
            }
            onSendCodeToSandbox={handleOpenInSandboxClick}
            onLogActivity={(cat, title, detail) => logActivity(cat, title, detail)}
            onTrackTokens={trackTokens}
          />
        )}

        {/* TAB: AGENT TEAM (7 SPECIALIZED + CUSTOM + PERMISSIONS + APPROVAL QUEUE) */}
        {activeTab === 'agents' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <aside className={`lg:col-span-4 rounded-xl border p-4 space-y-3 ${surfaceClass}`}>
              <div className="flex items-center justify-between pb-2 border-b border-neutral-800/40">
                <div>
                  <h2 className="text-sm font-bold">Specialized Agents ({allAgents.length})</h2>
                  <p className="text-[11px] opacity-60">Toggle status, permissions &amp; gates</p>
                </div>
                <button
                  onClick={() => setShowNewAgentModal(true)}
                  className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md border ${
                    isDark
                      ? 'border-[#333] hover:border-[#00ff9d] text-[#00ff9d]'
                      : 'border-neutral-300 hover:border-black'
                  }`}
                >
                  <Plus size={12} /> Custom
                </button>
              </div>
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {allAgents.map((agent) => {
                  const selected = agent.id === activeAgent.id;
                  return (
                    <div
                      key={agent.id}
                      onClick={() => setSelectedAgentId(agent.id)}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        selected
                          ? isDark
                            ? 'bg-[#191919] border-[#00ff9d]/70'
                            : 'bg-neutral-100 border-black'
                          : isDark
                          ? 'bg-[#0b0b0b] border-[#202020] hover:border-[#383838]'
                          : 'bg-white border-neutral-200 hover:border-neutral-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm">{agent.name}</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateActiveWorkspace((ws) => ({
                                ...ws,
                                agents: ws.agents.map((a) =>
                                  a.id === agent.id ? { ...a, enabled: !a.enabled } : a
                                ),
                              }));
                            }}
                            className={`text-[11px] font-semibold ${
                              agent.enabled ? 'text-[#00ff9d]' : 'text-neutral-500'
                            }`}
                          >
                            {agent.enabled ? 'Active' : 'Paused'}
                          </button>
                          {!agent.isBuiltin && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateActiveWorkspace((ws) => ({
                                  ...ws,
                                  agents: ws.agents.filter((c) => c.id !== agent.id),
                                }));
                              }}
                              className="text-neutral-500 hover:text-red-500"
                              title="Remove custom agent"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                        {agent.role}
                      </div>
                      <div className="flex items-center justify-between mt-1.5 text-[11px] opacity-60 tabular-nums">
                        <span>{agent.runCount || 0} runs</span>
                        <span>{agent.requireApproval ? 'Approval Gate On' : 'Auto-Approve'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>

            <section className="lg:col-span-8 space-y-6">
              <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold">
                      {activeAgent.name} — {activeAgent.role}
                    </h2>
                    <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      {activeAgent.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeAgent.requireApproval}
                          onChange={(e) =>
                            updateActiveWorkspace((ws) => ({
                              ...ws,
                              agents: ws.agents.map((a) =>
                                a.id === activeAgent.id
                                  ? { ...a, requireApproval: e.target.checked }
                                  : a
                              ),
                            }))
                          }
                        />
                        <ShieldCheck size={13} className="text-[#00ff9d]" />
                        <span>Require Human Approval</span>
                      </label>
                      <span className="opacity-60">
                        Tools: {activeAgent.allowedTools.join(', ')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowAgentHistory((v) => !v)}
                      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border ${
                        isDark
                          ? 'border-[#333] text-neutral-300 hover:border-white'
                          : 'border-neutral-300 text-neutral-700 hover:border-black'
                      }`}
                    >
                      <History size={13} /> History ({activeWorkspace.executions.length})
                    </button>
                    <button
                      onClick={() => {
                        setAgentTaskInput(activeAgent.samplePrompt);
                        handleRunAgent(activeAgent.samplePrompt);
                      }}
                      className={`text-xs font-medium px-3 py-1.5 rounded-lg border ${
                        isDark
                          ? 'border-[#333] text-neutral-300 hover:border-white'
                          : 'border-neutral-300 text-neutral-700 hover:border-black'
                      }`}
                    >
                      Run Sample
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <textarea
                    value={agentTaskInput}
                    onChange={(e) => setAgentTaskInput(e.target.value)}
                    placeholder={`Assign a task to ${activeAgent.name} (e.g. "${activeAgent.samplePrompt}")`}
                    className={`w-full rounded-lg border p-3 text-sm min-h-[96px] outline-none resize-y ${inputClass}`}
                  />
                  {agentAttachedText && (
                    <div
                      className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${subSurfaceClass}`}
                    >
                      <span className="truncate">
                        Context attached ({agentAttachedText.length} chars)
                      </span>
                      <button
                        onClick={() => setAgentAttachedText('')}
                        className="text-red-500 font-medium ml-2"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                        isDark
                          ? 'border-[#2c2c2c] text-neutral-300 hover:border-neutral-500'
                          : 'border-neutral-300 text-neutral-700 hover:border-black'
                      }`}
                    >
                      <FileUp size={14} /> Attach CSV / Log / Brief
                      <input
                        type="file"
                        accept=".csv,.txt,.json,.md,.log"
                        onChange={handleAgentFileUpload}
                        className="hidden"
                      />
                    </label>
                    <button
                      onClick={() => handleRunAgent()}
                      disabled={isRunningAgent || !activeAgent.enabled}
                      className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-colors ${
                        isDark
                          ? 'bg-[#00ff9d] text-black hover:bg-white'
                          : 'bg-black text-white hover:bg-neutral-800'
                      } disabled:opacity-50`}
                    >
                      {isRunningAgent ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : (
                        <Play size={14} />
                      )}
                      {isRunningAgent ? 'Executing...' : `Run ${activeAgent.name}`}
                    </button>
                  </div>
                </div>

                {agentOutput && (
                  <div className={`rounded-lg border p-4 space-y-3 ${subSurfaceClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-800/40 pb-2">
                      <span className="text-xs font-semibold">Latest Agent Draft</span>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          onClick={() => copyToClipboard(agentOutput)}
                          className="text-xs flex items-center gap-1 opacity-75 hover:opacity-100"
                        >
                          <Copy size={12} /> Copy
                        </button>
                        <button
                          onClick={() =>
                            downloadTextFile(`${activeAgent.name.toLowerCase()}_output.md`, agentOutput)
                          }
                          className="text-xs flex items-center gap-1 opacity-75 hover:opacity-100"
                        >
                          <Download size={12} /> Export
                        </button>
                        {outputHasCode && (
                          <button
                            onClick={() => handleOpenInSandboxClick(agentOutput)}
                            className="text-xs flex items-center gap-1 text-[#00ff9d] font-semibold hover:underline"
                          >
                            <Code2 size={12} /> Open Code in Sandbox
                          </button>
                        )}
                        <button
                          onClick={() =>
                            onSendToMainChat(
                              `Continue refining this draft from ${activeAgent.name} (${activeAgent.role}):\n\n${agentOutput}`
                            )
                          }
                          className="text-xs flex items-center gap-1 text-[#00ff9d] hover:underline"
                        >
                          Open in Chat <ArrowUpRight size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed overflow-x-auto">
                      <Markdown remarkPlugins={[remarkGfm]}>{agentOutput}</Markdown>
                    </div>
                  </div>
                )}

                {showAgentHistory && activeWorkspace.executions.length > 0 && (
                  <div className={`rounded-lg border p-4 space-y-2 ${subSurfaceClass}`}>
                    <div className="text-xs font-bold">Execution Audit History</div>
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {activeWorkspace.executions.map((rec) => (
                        <div
                          key={rec.id}
                          onClick={() => setAgentOutput(rec.output)}
                          className="p-2.5 rounded border border-neutral-800/40 text-xs cursor-pointer hover:border-[#00ff9d]/60 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-[#00ff9d] mr-2">{rec.executionId}</span>
                            <span className="font-semibold">{rec.agentName}</span>
                            <span className="opacity-60 ml-2 truncate">{rec.prompt.slice(0, 60)}</span>
                          </div>
                          <span className="tabular-nums opacity-60 shrink-0">
                            ~{rec.tokensEstimated} tok
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Human-in-the-Loop Approval Queue */}
              <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold">Human-in-the-Loop Approval Queue</h3>
                    <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                      Review agent deliverables before publishing or executing externally.
                    </p>
                  </div>
                  {activeWorkspace.executions.length > 0 && (
                    <button
                      onClick={() =>
                        updateActiveWorkspace((ws) => ({ ...ws, executions: [] }))
                      }
                      className="text-xs text-neutral-500 hover:text-red-500"
                    >
                      Clear Queue
                    </button>
                  )}
                </div>

                {activeWorkspace.executions.length === 0 ? (
                  <div
                    className={`text-center py-8 rounded-lg border text-xs ${subSurfaceClass} text-neutral-500`}
                  >
                    No queued deliverables yet. Run an agent task above to generate a draft for review.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeWorkspace.executions.slice(0, 6).map((item) => (
                      <div key={item.id} className={`rounded-lg border p-3.5 space-y-2 ${subSurfaceClass}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] opacity-60">{item.executionId}</span>
                            <span className="font-bold">{item.agentName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="opacity-70">{item.agentRole}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums opacity-60">
                              {new Date(item.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <span
                            className={`font-semibold ${
                              item.status === 'approved'
                                ? 'text-emerald-500'
                                : item.status === 'rejected'
                                ? 'text-red-500'
                                : 'text-amber-500'
                            }`}
                          >
                            {item.status === 'approved'
                              ? 'Approved'
                              : item.status === 'rejected'
                              ? 'Revision Needed'
                              : 'Pending Review'}
                          </span>
                        </div>
                        <p className="text-xs opacity-80 line-clamp-2">{item.prompt}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            onClick={() =>
                              updateActiveWorkspace((ws) => ({
                                ...ws,
                                executions: ws.executions.map((q) =>
                                  q.id === item.id ? { ...q, status: 'approved' } : q
                                ),
                              }))
                            }
                            className="px-2.5 py-1 rounded border border-emerald-600/40 text-emerald-500 text-xs font-medium hover:bg-emerald-500/10 flex items-center gap-1"
                          >
                            <Check size={12} /> Approve
                          </button>
                          <button
                            onClick={() =>
                              updateActiveWorkspace((ws) => ({
                                ...ws,
                                executions: ws.executions.map((q) =>
                                  q.id === item.id ? { ...q, status: 'rejected' } : q
                                ),
                              }))
                            }
                            className="px-2.5 py-1 rounded border border-neutral-600/40 text-xs font-medium opacity-80 hover:opacity-100"
                          >
                            Mark Revision
                          </button>
                          <button
                            onClick={() => copyToClipboard(item.output)}
                            className="px-2.5 py-1 rounded border border-neutral-600/40 text-xs font-medium opacity-80 hover:opacity-100"
                          >
                            Copy Output
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB: ONEMAIL & COURIERONE SCHEDULING */}
        {activeTab === 'onemail' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className={`lg:col-span-5 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
              <div>
                <h2 className="text-lg font-bold">OneMAIL &amp; CourierOne Inbox</h2>
                <p className={`text-xs mt-1 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                  Classify inbox intent, extract follow-up schedules, build briefings, and draft customer/vendor replies.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'briefing', label: 'Daily Briefing' },
                  { id: 'replies', label: 'Draft Replies' },
                  { id: 'actions', label: 'Action Checklist' },
                  { id: 'schedule', label: 'Schedule & Reminders' },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => setTriageFocus(mode.id as any)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                      triageFocus === mode.id
                        ? isDark
                          ? 'bg-white text-black border-white'
                          : 'bg-black text-white border-black'
                        : isDark
                        ? 'border-[#2c2c2c] text-neutral-400 hover:text-white'
                        : 'border-neutral-300 text-neutral-600'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <textarea
                value={rawInboxText}
                onChange={(e) => setRawInboxText(e.target.value)}
                placeholder="Paste 1 or multiple raw emails / messages here..."
                className={`w-full rounded-lg border p-3 text-sm min-h-[240px] outline-none ${inputClass}`}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                      isDark ? 'border-[#2c2c2c] text-neutral-300' : 'border-neutral-300 text-neutral-700'
                    }`}
                  >
                    <FileUp size={14} /> Import File
                    <input
                      type="file"
                      accept=".txt,.eml,.csv,.md"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setRawInboxText(await f.text());
                      }}
                      className="hidden"
                    />
                  </label>
                  <button
                    onClick={() =>
                      setRawInboxText(
                        `From: ali.khan@retailpk.com\nSubject: Bulk POS Quote Request\nHi Xer0byte team, we operate 4 cafes in Lahore and need a custom POS + Inventory tracker integrated. Budget around $2,500. Can we schedule a call Thursday?\n\n---\nFrom: billing@cloudhost.io\nSubject: Invoice #9921 Due in 3 Days\nYour monthly cluster renewal ($148.00) processes automatically on Nov 17.\n\n---\nFrom: sara.lin@aseanimports.sg\nSubject: Order #4412 Damaged Packaging\nOne thermal printer arrived with cracked housing. Please advise on replacement.`
                      )
                    }
                    className="text-xs underline opacity-70 hover:opacity-100"
                  >
                    Load Sample
                  </button>
                </div>

                <button
                  onClick={handleRunOneMail}
                  disabled={!rawInboxText.trim() || isTriaging}
                  className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold ${
                    isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white hover:bg-neutral-800'
                  } disabled:opacity-50`}
                >
                  {isTriaging ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                  {isTriaging ? 'Triaging...' : 'Run OneMAIL'}
                </button>
              </div>
            </div>

            <div className={`lg:col-span-7 rounded-xl border p-5 space-y-4 min-h-[380px] ${surfaceClass}`}>
              <div className="flex items-center justify-between border-b border-neutral-800/40 pb-3">
                <h3 className="text-sm font-bold">Executive Briefing &amp; Scheduled Follow-Ups</h3>
                {inboxOutput && (
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => copyToClipboard(inboxOutput)}
                      className="text-xs flex items-center gap-1 opacity-75 hover:opacity-100"
                    >
                      <Copy size={12} /> Copy All
                    </button>
                    <button
                      onClick={() => downloadTextFile('onemail_briefing.md', inboxOutput)}
                      className="text-xs flex items-center gap-1 opacity-75 hover:opacity-100"
                    >
                      <Download size={12} /> Export
                    </button>
                  </div>
                )}
              </div>
              {inboxOutput ? (
                <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed overflow-x-auto">
                  <Markdown remarkPlugins={[remarkGfm]}>{inboxOutput}</Markdown>
                </div>
              ) : (
                <div className="h-64 flex flex-col items-center justify-center text-center opacity-50 text-xs max-w-sm mx-auto">
                  <Mail size={32} className="mb-3" />
                  <p>
                    Paste incoming emails on the left and run OneMAIL to classify leads, schedule follow-ups, and draft replies.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: AI CLOUD & DATABASE MANAGER */}
        {activeTab === 'database' && (
          <DatabaseCloudPanel
            isDark={isDark}
            tables={activeWorkspace.tables}
            secretsMeta={activeWorkspace.secretsMeta}
            onUpdateTables={(nextTables) =>
              updateActiveWorkspace((ws) => ({ ...ws, tables: nextTables }))
            }
            onUpdateSecretsMeta={(nextSecrets) =>
              updateActiveWorkspace((ws) => ({ ...ws, secretsMeta: nextSecrets }))
            }
            onLogActivity={(cat, title, detail) => logActivity(cat, title, detail)}
          />
        )}

        {/* TAB: VISUAL WORKFLOW AUTOMATION ENGINE */}
        {activeTab === 'workflows' && (
          <WorkflowBuilderPanel
            isDark={isDark}
            brandMemory={brandMemory}
            agents={allAgents}
            workflows={activeWorkspace.workflows}
            logs={activeWorkspace.workflowLogs}
            onUpdateWorkflows={(next) =>
              updateActiveWorkspace((ws) => ({ ...ws, workflows: next }))
            }
            onAddLog={(log) =>
              updateActiveWorkspace((ws) => ({
                ...ws,
                workflowLogs: [log, ...ws.workflowLogs].slice(0, 40),
              }))
            }
            onLogActivity={(cat, title, detail) => logActivity(cat, title, detail)}
          />
        )}

        {/* TAB: STOREFRONT TEMPLATES, PRODUCT STUDIO & UNIT ECONOMICS */}
        {activeTab === 'commerce' && (
          <div className="space-y-8">
            <section className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">One-Click SME &amp; Storefront Apps</h2>
                  <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                    Launch live storefronts, POS terminals, CRM pipelines, or invoicing apps in Neural Sandbox IDE.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <button
                    onClick={() => setActiveTab('analytics')}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold border border-[#00ff9d]/50 text-[#00ff9d] hover:bg-[#00ff9d]/10`}
                  >
                    Manage Orders, SKUs &amp; Coupons
                  </button>
                  {['All', 'Commerce', 'Operations', 'Finance', 'Customer', 'Developer'].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setTemplateCategory(cat)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border ${
                        templateCategory === cat
                          ? isDark
                            ? 'bg-white text-black border-white font-semibold'
                            : 'bg-black text-white border-black font-semibold'
                          : isDark
                          ? 'border-[#262626] text-neutral-400 hover:text-white'
                          : 'border-neutral-200 text-neutral-600'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className={`rounded-lg border p-4 flex flex-col justify-between gap-4 ${subSurfaceClass}`}
                  >
                    <div>
                      <div className={`text-xs mb-1 ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
                        {tpl.category}
                      </div>
                      <h3 className="font-semibold text-sm">{tpl.title}</h3>
                      <p className={`text-xs mt-1.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                        {tpl.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-neutral-800/30">
                      <button
                        onClick={() => onLaunchTemplate(tpl)}
                        className={`flex-1 py-2 rounded-md text-xs font-bold transition-colors ${
                          isDark
                            ? 'bg-[#00ff9d] text-black hover:bg-white'
                            : 'bg-black text-white hover:bg-neutral-800'
                        }`}
                      >
                        Launch Live App
                      </button>
                      <button
                        onClick={() =>
                          onLaunchCustomSandbox(
                            `Build a customized ${tpl.title} tailored for ${brandMemory.brandName} (${brandMemory.niche}, currency ${brandMemory.currency}).`
                          )
                        }
                        className={`px-3 py-2 rounded-md border text-xs font-medium ${
                          isDark ? 'border-[#333] hover:border-white' : 'border-neutral-300 hover:border-black'
                        }`}
                        title="Generate bespoke AI version in Sandbox"
                      >
                        AI Custom
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Product Listing / Ad Copy Studio + Unit Economics Calculator */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className={`lg:col-span-7 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Sparkles size={16} className="text-[#00ff9d]" /> Product Listing, SEO/GEO &amp; Ad Studio
                  </h2>
                  <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                    Upload a product photo or enter specs to generate Shopify/Amazon copy, Schema JSON-LD, and Meta/TikTok ad scripts.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <input
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Product Name (e.g. Aluminum USB-C Dock)"
                    className={`rounded-lg border px-3 py-2.5 outline-none ${inputClass}`}
                  />
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as any)}
                    className={`rounded-lg border px-3 py-2.5 outline-none ${inputClass}`}
                  >
                    <option value="English">English</option>
                    <option value="English + Roman Urdu">English + Roman Urdu</option>
                    <option value="English + Chinese">English + Chinese (Cross-Border)</option>
                    <option value="Arabic">Arabic + English</option>
                  </select>
                </div>

                <textarea
                  value={productSpecs}
                  onChange={(e) => setProductSpecs(e.target.value)}
                  placeholder="Key specs, price point, materials, target customer, or pain points solved..."
                  className={`w-full rounded-lg border p-3 text-xs min-h-[90px] outline-none ${inputClass}`}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                      isDark ? 'border-[#2c2c2c]' : 'border-neutral-300'
                    }`}
                  >
                    <FileUp size={14} /> {productImage ? productImage.name : 'Upload Product Photo (Optional)'}
                    <input type="file" accept="image/*" onChange={handleProductImageUpload} className="hidden" />
                  </label>
                  <button
                    onClick={handleGenerateListing}
                    disabled={isGeneratingListing}
                    className={`px-5 py-2 rounded-lg text-xs font-bold ${
                      isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white hover:bg-neutral-800'
                    } disabled:opacity-50`}
                  >
                    {isGeneratingListing ? 'Generating Pack...' : 'Generate Launch Copy'}
                  </button>
                </div>

                {listingOutput && (
                  <div className={`rounded-lg border p-4 space-y-2 ${subSurfaceClass}`}>
                    <div className="flex justify-between items-center border-b border-neutral-800/40 pb-2 text-xs">
                      <span className="font-semibold">Conversion &amp; Schema Pack</span>
                      <button
                        onClick={() => copyToClipboard(listingOutput)}
                        className="flex items-center gap-1 opacity-75 hover:opacity-100"
                      >
                        <Copy size={12} /> Copy
                      </button>
                    </div>
                    <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed overflow-x-auto">
                      <Markdown remarkPlugins={[remarkGfm]}>{listingOutput}</Markdown>
                    </div>
                  </div>
                )}
              </div>

              <div className={`lg:col-span-5 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Calculator size={16} className="text-[#00ff9d]" /> Unit Economics &amp; ROAS Calculator
                  </h2>
                  <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                    Verify real net margin and break-even ad ROAS before launching campaigns.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block opacity-70 mb-1">Selling Price ({brandMemory.currency})</label>
                    <input
                      type="number"
                      value={calcPrice}
                      onChange={(e) => setCalcPrice(Number(e.target.value) || 0)}
                      className={`w-full rounded-lg border px-3 py-2 tabular-nums outline-none ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label className="block opacity-70 mb-1">Product COGS</label>
                    <input
                      type="number"
                      value={calcCogs}
                      onChange={(e) => setCalcCogs(Number(e.target.value) || 0)}
                      className={`w-full rounded-lg border px-3 py-2 tabular-nums outline-none ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label className="block opacity-70 mb-1">Shipping / Fulfillment</label>
                    <input
                      type="number"
                      value={calcShipping}
                      onChange={(e) => setCalcShipping(Number(e.target.value) || 0)}
                      className={`w-full rounded-lg border px-3 py-2 tabular-nums outline-none ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label className="block opacity-70 mb-1">Gateway / Platform Fee (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={calcFeePct}
                      onChange={(e) => setCalcFeePct(Number(e.target.value) || 0)}
                      className={`w-full rounded-lg border px-3 py-2 tabular-nums outline-none ${inputClass}`}
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block opacity-70 mb-1">Estimated Ad Cost per Order (CPA)</label>
                    <input
                      type="number"
                      value={calcCpa}
                      onChange={(e) => setCalcCpa(Number(e.target.value) || 0)}
                      className={`w-full rounded-lg border px-3 py-2 tabular-nums outline-none ${inputClass}`}
                    />
                  </div>
                </div>

                <div className={`rounded-lg border p-4 grid grid-cols-3 gap-3 text-center ${subSurfaceClass}`}>
                  <div>
                    <div className="text-[11px] opacity-60">Net Profit</div>
                    <div
                      className={`text-base font-bold tabular-nums mt-0.5 ${
                        netProfit >= 0 ? 'text-[#00ff9d]' : 'text-red-500'
                      }`}
                    >
                      {netProfit.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] opacity-60">Net Margin</div>
                    <div
                      className={`text-base font-bold tabular-nums mt-0.5 ${
                        netMarginPct >= 15
                          ? isDark
                            ? 'text-white'
                            : 'text-neutral-900'
                          : 'text-amber-500'
                      }`}
                    >
                      {netMarginPct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] opacity-60">Break-Even ROAS</div>
                    <div className="text-base font-bold tabular-nums mt-0.5">
                      {breakEvenRoas > 0 ? `${breakEvenRoas.toFixed(2)}x` : 'N/A'}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() =>
                    onSendToMainChat(
                      `Analyze these e-commerce unit economics for ${brandMemory.brandName} (${brandMemory.currency}): Selling Price ${calcPrice}, COGS ${calcCogs}, Shipping ${calcShipping}, Payment Fee ${calcFeePct}%, Ad CPA ${calcCpa}. Current Net Profit is ${netProfit.toFixed(2)} (${netMarginPct.toFixed(1)}% margin, Break-even ROAS ${breakEvenRoas.toFixed(2)}x). Suggest concrete bundle pricing, upsell offers, and CPA targets to improve profitability.`
                    )
                  }
                  className={`w-full py-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                    isDark
                      ? 'border-[#333] hover:border-[#00ff9d] text-[#00ff9d]'
                      : 'border-neutral-300 hover:border-black'
                  }`}
                >
                  Ask AI Strategy to Optimize Margin
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB: 2026 SEO & GEO + CONNECTORS/MCP + API/CLI */}
        {activeTab === 'seo' && (
          <IntegrationsSeoPanel
            isDark={isDark}
            brandMemory={brandMemory}
            connectors={activeWorkspace.connectors}
            onUpdateConnectors={(next) =>
              updateActiveWorkspace((ws) => ({ ...ws, connectors: next }))
            }
            onLogActivity={(cat, title, detail) => logActivity(cat, title, detail)}
          />
        )}

        {/* TAB: ANALYTICS, SOCIAL CALENDAR, COMMERCE OPS, DEPLOYMENTS & RBAC */}
        {activeTab === 'analytics' && (
          <CommerceAnalyticsPanel
            isDark={isDark}
            workspace={activeWorkspace}
            userPlan={user?.plan || 'Free'}
            onUpdateWorkspace={updateActiveWorkspace}
            onLogActivity={logActivity}
          />
        )}
      </div>

      {/* Create Custom Agent Modal */}
      {showNewAgentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={handleCreateCustomAgent}
            className={`w-full max-w-md rounded-xl border p-6 space-y-4 ${surfaceClass}`}
          >
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold">Create Custom Role Agent</h3>
              <button
                type="button"
                onClick={() => setShowNewAgentModal(false)}
                className="opacity-60 hover:opacity-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Agent Name</label>
                <input
                  required
                  value={newAgentForm.name}
                  onChange={(e) => setNewAgentForm({ ...newAgentForm, name: e.target.value })}
                  placeholder="e.g. Atlas"
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Role Title</label>
                <input
                  required
                  value={newAgentForm.role}
                  onChange={(e) => setNewAgentForm({ ...newAgentForm, role: e.target.value })}
                  placeholder="e.g. Supply Chain Coordinator"
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Short Description</label>
                <input
                  value={newAgentForm.description}
                  onChange={(e) => setNewAgentForm({ ...newAgentForm, description: e.target.value })}
                  placeholder="What workflows does this agent own?"
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div>
                <label className="block font-medium mb-1">System Instructions</label>
                <textarea
                  value={newAgentForm.systemPrompt}
                  onChange={(e) => setNewAgentForm({ ...newAgentForm, systemPrompt: e.target.value })}
                  placeholder="Rules, tone, and output structure..."
                  className={`w-full rounded-lg border p-3 min-h-[90px] outline-none ${inputClass}`}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewAgentModal(false)}
                className="px-4 py-2 rounded-lg border border-neutral-600/40 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-lg text-xs font-bold ${
                  isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'
                }`}
              >
                Save Agent
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Workspace Modal */}
      {showNewWorkspaceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={handleCreateWorkspace}
            className={`w-full max-w-sm rounded-xl border p-6 space-y-4 ${surfaceClass}`}
          >
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold">New Isolated Workspace</h3>
              <button
                type="button"
                onClick={() => setShowNewWorkspaceModal(false)}
                className="opacity-60 hover:opacity-100"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs opacity-70">
              Each workspace has separate brand memory, agents, database tables, workflows, orders, and RBAC team members.
            </p>
            <input
              required
              value={newWorkspaceName}
              onChange={(e) => setNewWorkspaceName(e.target.value)}
              placeholder="e.g. Acme Skincare Store"
              className={`w-full rounded-lg border px-3 py-2 text-xs outline-none ${inputClass}`}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowNewWorkspaceModal(false)}
                className="px-4 py-2 rounded-lg border border-neutral-600/40 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-lg text-xs font-bold ${
                  isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'
                }`}
              >
                Create Workspace
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
