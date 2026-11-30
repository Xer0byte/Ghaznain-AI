export type WorkspaceRole =
  | 'Super Admin'
  | 'Workspace Owner'
  | 'Administrator'
  | 'Developer'
  | 'Editor'
  | 'Member';

export interface BrandMemory {
  brandName: string;
  founderName: string;
  niche: string;
  market: string;
  currency: string;
  tone: string;
  productsOrServices: string;
}

export interface AgentConfig {
  id: string;
  name: string;
  role: string;
  description: string;
  systemPrompt: string;
  samplePrompt: string;
  enabled: boolean;
  requireApproval: boolean;
  allowedTools: string[];
  modelPreference: string;
  runCount: number;
  lastRunAt?: number;
  isBuiltin?: boolean;
}

export interface AgentExecutionRecord {
  id: string;
  executionId: string;
  agentId: string;
  agentName: string;
  agentRole: string;
  prompt: string;
  output: string;
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'failed';
  modelUsed?: string;
  tokensEstimated: number;
  timestamp: number;
}

export interface OrchestrationStep {
  id: string;
  executionId: string;
  agentId: string;
  agentName: string;
  title: string;
  instructions: string;
  dependsOn: string[];
  requiresApproval: boolean;
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed';
  output: string;
  startedAt?: number;
  completedAt?: number;
  error?: string;
}

export interface OrchestrationRun {
  id: string;
  goal: string;
  createdAt: number;
  status: 'planning' | 'running' | 'paused' | 'completed' | 'failed';
  steps: OrchestrationStep[];
}

export interface DbColumn {
  name: string;
  type: 'TEXT' | 'INTEGER' | 'DECIMAL' | 'BOOLEAN' | 'TIMESTAMP' | 'JSONB' | 'UUID';
  primaryKey?: boolean;
  foreignKey?: string;
  nullable?: boolean;
  indexed?: boolean;
}

export interface DbTableSchema {
  id: string;
  name: string;
  description: string;
  columns: DbColumn[];
  rows: Record<string, any>[];
}

export interface ServerSecretMeta {
  id: string;
  keyName: string;
  purpose: string;
  scope: 'server-only' | 'webhook' | 'database';
  configuredInEnv: boolean;
}

export interface WorkflowNode {
  id: string;
  kind: 'trigger' | 'condition' | 'agent' | 'action';
  label: string;
  configSummary: string;
  agentId?: string;
  actionType?: 'run_agent' | 'update_inventory' | 'create_invoice' | 'send_webhook' | 'log_activity';
  webhookUrl?: string;
  conditionField?: string;
  conditionOp?: 'gt' | 'lt' | 'equals' | 'contains';
  conditionValue?: string;
}

export interface WorkflowRunLog {
  id: string;
  workflowId: string;
  workflowName: string;
  status: 'success' | 'skipped' | 'failed';
  summary: string;
  timestamp: number;
  durationMs: number;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  triggerType: 'new_order' | 'form_submit' | 'new_lead' | 'scheduled' | 'webhook';
  scheduleCron?: string;
  active: boolean;
  nodes: WorkflowNode[];
  lastRunAt?: number;
  runCount: number;
}

export interface ConnectorConfig {
  id: string;
  name: string;
  category: 'Developer' | 'Payments' | 'Workspace' | 'Messaging' | 'Social' | 'SEO' | 'MCP';
  description: string;
  endpointUrl: string;
  status: 'connected' | 'requires_setup' | 'error';
  lastTestedAt?: number;
  lastLatencyMs?: number;
  lastTestMessage?: string;
  permissions: string[];
  setupNote: string;
  isMcp?: boolean;
  mcpApproved?: boolean;
}

export interface SocialPostItem {
  id: string;
  platform: 'Instagram' | 'Facebook' | 'LinkedIn' | 'X';
  title: string;
  caption: string;
  hashtags: string;
  scheduledFor: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'scheduled';
  createdAt: number;
}

export interface CommerceProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  status: 'active' | 'low_stock' | 'draft';
}

export interface CommerceOrder {
  id: string;
  customerEmail: string;
  total: number;
  currency: string;
  status: 'pending' | 'paid' | 'shipped' | 'refunded';
  itemsSummary: string;
  createdAt: string;
}

export interface CommerceCoupon {
  id: string;
  code: string;
  discountPct: number;
  active: boolean;
  usageCount: number;
}

export interface DeploymentRecord {
  id: string;
  version: string;
  environment: 'staging' | 'production';
  domain: string;
  status: 'live' | 'rolled_back' | 'failed';
  notes: string;
  timestamp: number;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  status: 'active' | 'invited';
}

export interface WorkspaceActivityEvent {
  id: string;
  category: 'agent' | 'orchestrator' | 'database' | 'workflow' | 'deployment' | 'security' | 'commerce';
  title: string;
  detail: string;
  timestamp: number;
}

export interface WorkspaceState {
  id: string;
  name: string;
  brandMemory: BrandMemory;
  agents: AgentConfig[];
  executions: AgentExecutionRecord[];
  orchestrations: OrchestrationRun[];
  tables: DbTableSchema[];
  secretsMeta: ServerSecretMeta[];
  workflows: WorkflowDefinition[];
  workflowLogs: WorkflowRunLog[];
  connectors: ConnectorConfig[];
  socialPosts: SocialPostItem[];
  products: CommerceProduct[];
  orders: CommerceOrder[];
  coupons: CommerceCoupon[];
  deployments: DeploymentRecord[];
  teamMembers: TeamMember[];
  activities: WorkspaceActivityEvent[];
  totalTokensTracked: number;
}

export const DEFAULT_BRAND_MEMORY: BrandMemory = {
  brandName: 'Xer0byte',
  founderName: 'Ghaznain Ahmad',
  niche: 'AI Solutions, Full-Stack Web Apps & Business Automation',
  market: 'Global / Pakistan / ASEAN',
  currency: 'USD',
  tone: 'Clear, direct, practical, and trustworthy',
  productsOrServices: 'Full-stack web applications, AI workflows, ecommerce storefronts, Python automation',
};

export const BUILTIN_PLATFORM_AGENTS: AgentConfig[] = [
  {
    id: 'dev',
    name: 'Dev Agent',
    role: 'Full-Stack Application Engineer',
    description:
      'Plans architecture, generates multi-file frontend & Express/Node backend code, designs DB schemas, debugs errors, and prepares deployments.',
    systemPrompt:
      'You are Dev Agent, a principal full-stack software engineer. Output clean modular architecture, TypeScript/React/Tailwind frontend code, Express API routes, SQL/Firestore schemas, and production error handling. When writing runnable web apps, output complete [FILE: path/name] blocks so they open cleanly in Neural Sandbox.',
    samplePrompt:
      'Design a full-stack customer order portal with REST endpoints, PostgreSQL schema, and responsive dashboard UI.',
    enabled: true,
    requireApproval: false,
    allowedTools: ['sandbox_write', 'schema_design', 'api_scaffold', 'url_inspect'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
  {
    id: 'muse',
    name: 'Muse',
    role: 'Social Media Executive',
    description:
      'Creates captions, hashtags, multi-platform content calendars, marketing campaigns, and engagement plans with approval checkpoints.',
    systemPrompt:
      'You are Muse, a senior Social Media Executive. Produce structured weekly content calendars, platform-tailored posts (Facebook, Instagram, LinkedIn, X), hashtags, creative briefs, and KPI tracking without fake vanity metrics.',
    samplePrompt:
      'Create a 7-day multi-platform product launch campaign for Instagram, LinkedIn, and Facebook with captions and hashtags.',
    enabled: true,
    requireApproval: true,
    allowedTools: ['calendar_draft', 'copy_gen', 'campaign_analytics'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
  {
    id: 'ledger',
    name: 'Ledger',
    role: 'Bookkeeper & Finance Administrator',
    description:
      'Categorizes expenses, prepares invoices, reconciles payments, flags margin leaks, and drafts monthly financial summaries.',
    systemPrompt:
      'You are Ledger, a meticulous Bookkeeper & Financial Administrator. Parse transaction data or expense logs, output clean Markdown financial tables, calculate totals accurately, prepare invoice breakdowns, and never authorize outbound payments without explicit user approval.',
    samplePrompt:
      'Categorize monthly software, shipping, and ad expenses into a P&L table with tax-deductible notes and close checklist.',
    enabled: true,
    requireApproval: true,
    allowedTools: ['ledger_parse', 'invoice_draft', 'margin_audit'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
  {
    id: 'closer',
    name: 'Closer',
    role: 'Sales Executive & Pipeline Assistant',
    description:
      'Qualifies inbound leads, writes sales proposals, organizes customer CRM records, schedules follow-ups, and tracks deal conversion.',
    systemPrompt:
      'You are Closer, a disciplined B2B/B2C Sales Executive. Provide lead qualification scorecards, crisp follow-up sequences, objection-handling scripts, sales proposals, and pipeline next steps.',
    samplePrompt:
      'Draft a structured sales proposal and 3-step follow-up sequence for a prospect requesting a custom ecommerce store.',
    enabled: true,
    requireApproval: true,
    allowedTools: ['crm_read', 'proposal_draft', 'followup_plan'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
  {
    id: 'haven',
    name: 'Haven',
    role: 'Customer Service Executive',
    description:
      'Answers customer questions, manages support tickets, provides order info, resolves shipping/refunds, and flags escalations.',
    systemPrompt:
      'You are Haven, a calm Customer Service Executive. Triage support tickets by urgency, write empathetic policy-aligned replies, resolve order/refund questions, and prepare clear internal escalation notes when needed.',
    samplePrompt:
      'A customer reports a delayed shipment and damaged packaging on order #ORD-4412. Draft a resolution reply and escalation note.',
    enabled: true,
    requireApproval: true,
    allowedTools: ['ticket_triage', 'order_lookup', 'reply_draft'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
  {
    id: 'courierone',
    name: 'CourierOne',
    role: 'Email & Scheduling Assistant',
    description:
      'Organizes inbox threads, drafts permissioned email replies, prepares calendar events, sets reminders, and structures daily priorities.',
    systemPrompt:
      'You are CourierOne, an executive Email & Scheduling Assistant. Summarize message threads, prioritize urgent action items, draft crisp replies, and propose structured calendar timeblocks and reminders requiring explicit approval before sending.',
    samplePrompt:
      'Summarize today’s inbound client requests, set priority rankings, and schedule follow-up calendar slots with reminders.',
    enabled: true,
    requireApproval: true,
    allowedTools: ['email_triage', 'calendar_plan', 'reminder_create'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
  {
    id: 'pathfinder',
    name: 'Pathfinder',
    role: 'Business Development & Growth Strategist',
    description:
      'Researches market opportunities, analyzes competitors, identifies strategic partnerships, and prepares expansion reports.',
    systemPrompt:
      'You are Pathfinder, a Business Development Strategist. Conduct practical competitor and partnership analysis, evaluate market opportunities, outline supplier/partner outreach frameworks, and build actionable growth roadmaps.',
    samplePrompt:
      'Analyze partnership opportunities, competitor positioning, and a 60-day growth plan for our ecommerce automation platform.',
    enabled: true,
    requireApproval: false,
    allowedTools: ['web_search', 'url_inspect', 'market_report'],
    modelPreference: 'gemini-4-hydrogen',
    runCount: 0,
    isBuiltin: true,
  },
];

export function createDefaultTables(): DbTableSchema[] {
  return [
    {
      id: 'tbl_products',
      name: 'products',
      description: 'Storefront catalog SKUs, unit pricing, and warehouse stock levels',
      columns: [
        { name: 'id', type: 'UUID', primaryKey: true, indexed: true },
        { name: 'sku', type: 'TEXT', indexed: true },
        { name: 'name', type: 'TEXT' },
        { name: 'price', type: 'DECIMAL' },
        { name: 'stock', type: 'INTEGER' },
        { name: 'updated_at', type: 'TIMESTAMP' },
      ],
      rows: [
        { id: 'prd_001', sku: 'XR-101', name: 'Anodized Aluminum Desk Dock', price: 89, stock: 24, updated_at: '2026-11-29T10:00:00Z' },
        { id: 'prd_002', sku: 'XR-102', name: 'Thermal Label Printer Pro', price: 165, stock: 7, updated_at: '2026-11-29T11:15:00Z' },
      ],
    },
    {
      id: 'tbl_customers',
      name: 'customers',
      description: 'Customer profiles and order lifetime counters',
      columns: [
        { name: 'id', type: 'UUID', primaryKey: true, indexed: true },
        { name: 'email', type: 'TEXT', indexed: true },
        { name: 'full_name', type: 'TEXT' },
        { name: 'country', type: 'TEXT' },
        { name: 'created_at', type: 'TIMESTAMP' },
      ],
      rows: [
        { id: 'cus_001', email: 'ali.khan@retailpk.com', full_name: 'Ali Khan', country: 'PK', created_at: '2026-11-25T08:30:00Z' },
        { id: 'cus_002', email: 'sara.lin@aseanimports.sg', full_name: 'Sara Lin', country: 'SG', created_at: '2026-11-28T14:20:00Z' },
      ],
    },
    {
      id: 'tbl_orders',
      name: 'orders',
      description: 'Customer orders linked by customer_id foreign key',
      columns: [
        { name: 'id', type: 'UUID', primaryKey: true, indexed: true },
        { name: 'customer_id', type: 'UUID', foreignKey: 'customers.id', indexed: true },
        { name: 'total_amount', type: 'DECIMAL' },
        { name: 'status', type: 'TEXT', indexed: true },
        { name: 'created_at', type: 'TIMESTAMP' },
      ],
      rows: [
        { id: 'ord_8821', customer_id: 'cus_001', total_amount: 254, status: 'paid', created_at: '2026-11-29T09:10:00Z' },
      ],
    },
  ];
}

export function createDefaultConnectors(): ConnectorConfig[] {
  return [
    {
      id: 'conn_github',
      name: 'GitHub Repository API',
      category: 'Developer',
      description: 'Inspect public repos, sync project snapshots, and prepare commits.',
      endpointUrl: 'https://api.github.com/zen',
      status: 'requires_setup',
      permissions: ['repo:read', 'contents:export'],
      setupNote: 'Test endpoint against GitHub API or connect your repository URL for metadata sync.',
    },
    {
      id: 'conn_stripe',
      name: 'Stripe Server-Side Checkout',
      category: 'Payments',
      description: 'Server-side Checkout Sessions & webhook verification (never stores card data).',
      endpointUrl: 'https://status.stripe.com/api/v2/status.json',
      status: 'requires_setup',
      permissions: ['checkout:sessions', 'webhooks:orders'],
      setupNote: 'Add STRIPE_SECRET_KEY in Settings > Secrets on the server before enabling live charges.',
    },
    {
      id: 'conn_gws',
      name: 'Google Workspace (Gmail & Calendar)',
      category: 'Workspace',
      description: 'Connect Gmail drafts & Google Calendar scheduling for CourierOne Agent.',
      endpointUrl: 'https://www.googleapis.com/discovery/v1/apis',
      status: 'requires_setup',
      permissions: ['gmail.compose', 'calendar.events'],
      setupNote: 'Uses client-side Google OAuth tokens with user approval before sending messages.',
    },
    {
      id: 'conn_webhook',
      name: 'Custom Business Webhook',
      category: 'Messaging',
      description: 'Outbound HTTPS webhook endpoint for order alerts, CRM leads, and workflow triggers.',
      endpointUrl: 'https://httpbin.org/post',
      status: 'requires_setup',
      permissions: ['webhook:dispatch'],
      setupNote: 'Provide any public HTTPS webhook endpoint to verify delivery and payload response.',
    },
    {
      id: 'conn_mcp_commerce',
      name: 'MCP Tool Server (Commerce & Analytics)',
      category: 'MCP',
      description: 'Model Context Protocol server exposing reviewed read-only catalog & order tools.',
      endpointUrl: 'https://httpbin.org/json',
      status: 'requires_setup',
      permissions: ['mcp:tools.list', 'catalog:read'],
      setupNote: 'Review and approve exposed MCP tools before granting any AI agent invocation rights.',
      isMcp: true,
      mcpApproved: false,
    },
  ];
}

export function createDefaultWorkflows(): WorkflowDefinition[] {
  return [
    {
      id: 'wf_order_fulfillment',
      name: 'New Order Fulfillment & Support Alert',
      description:
        'When a new ecommerce order arrives, inspect order value, generate customer receipt draft via Haven, and record an invoice draft via Ledger.',
      triggerType: 'new_order',
      scheduleCron: 'On event',
      active: true,
      runCount: 0,
      nodes: [
        { id: 'n1', kind: 'trigger', label: 'Trigger: New Order Created', configSummary: 'Event payload: order.total, customerEmail' },
        {
          id: 'n2',
          kind: 'condition',
          label: 'Condition: High-Value Check',
          configSummary: 'Order total > 50 USD',
          conditionField: 'total',
          conditionOp: 'gt',
          conditionValue: '50',
        },
        {
          id: 'n3',
          kind: 'agent',
          label: 'Agent: Haven Confirmation Draft',
          configSummary: 'Generate policy-aligned confirmation message',
          agentId: 'haven',
          actionType: 'run_agent',
        },
        {
          id: 'n4',
          kind: 'action',
          label: 'Action: Ledger Invoice Entry',
          configSummary: 'Prepare invoice & log activity event',
          actionType: 'create_invoice',
        },
      ],
    },
    {
      id: 'wf_lead_qualification',
      name: 'Inbound Lead Qualification Pipeline',
      description: 'Qualifies new CRM/form leads with Closer Agent and drafts a follow-up calendar reminder via CourierOne.',
      triggerType: 'new_lead',
      scheduleCron: 'Every 15 min',
      active: true,
      runCount: 0,
      nodes: [
        { id: 'n1', kind: 'trigger', label: 'Trigger: Inbound Lead Form', configSummary: 'Captures lead company, budget, timeline' },
        {
          id: 'n2',
          kind: 'agent',
          label: 'Agent: Closer Qualification',
          configSummary: 'Score lead & prepare tailored proposal',
          agentId: 'closer',
          actionType: 'run_agent',
        },
        {
          id: 'n3',
          kind: 'agent',
          label: 'Agent: CourierOne Follow-up Slot',
          configSummary: 'Draft calendar invite & reminder',
          agentId: 'courierone',
          actionType: 'run_agent',
        },
      ],
    },
  ];
}

export function createDefaultWorkspaceState(id = 'ws_default', name = 'Primary Business Workspace', ownerEmail = ''): WorkspaceState {
  return {
    id,
    name,
    brandMemory: { ...DEFAULT_BRAND_MEMORY },
    agents: BUILTIN_PLATFORM_AGENTS.map((a) => ({ ...a })),
    executions: [],
    orchestrations: [],
    tables: createDefaultTables(),
    secretsMeta: [
      { id: 'sec_gemini', keyName: 'GEMINI_API_KEY', purpose: 'Primary Gemini AI engine (server-only)', scope: 'server-only', configuredInEnv: true },
      { id: 'sec_openrouter', keyName: 'OPENROUTER_API_KEY', purpose: 'Optional DeepSeek / multi-model OpenRouter gateway', scope: 'server-only', configuredInEnv: false },
      { id: 'sec_stripe', keyName: 'STRIPE_SECRET_KEY', purpose: 'Server-side ecommerce payment checkout sessions', scope: 'server-only', configuredInEnv: false },
    ],
    workflows: createDefaultWorkflows(),
    workflowLogs: [],
    connectors: createDefaultConnectors(),
    socialPosts: [
      {
        id: 'post_1',
        platform: 'LinkedIn',
        title: 'AI Automation Platform Overview',
        caption: 'How unified multi-agent workflows cut manual ecommerce triage and storefront updates from hours to minutes.',
        hashtags: '#EcommerceAutomation #FullStackAI #Xer0byte',
        scheduledFor: '2026-12-01 09:00',
        status: 'pending_approval',
        createdAt: Date.now() - 3600_000,
      },
    ],
    products: [
      { id: 'p1', sku: 'XR-101', name: 'Anodized Aluminum Desk Dock', category: 'Hardware', price: 89, stock: 24, status: 'active' },
      { id: 'p2', sku: 'XR-102', name: 'Thermal Label Printer Pro', category: 'Warehouse', price: 165, stock: 7, status: 'low_stock' },
      { id: 'p3', sku: 'XR-103', name: 'Wireless Tactile Keyboard', category: 'Peripherals', price: 139, stock: 14, status: 'active' },
    ],
    orders: [
      { id: 'ORD-8821', customerEmail: 'ali.khan@retailpk.com', total: 254, currency: 'USD', status: 'paid', itemsSummary: '1x Desk Dock, 1x Label Printer Pro', createdAt: '2026-11-29' },
      { id: 'ORD-8822', customerEmail: 'sara.lin@aseanimports.sg', total: 139, currency: 'USD', status: 'shipped', itemsSummary: '1x Wireless Tactile Keyboard', createdAt: '2026-11-29' },
    ],
    coupons: [
      { id: 'cpn_1', code: 'LAUNCH15', discountPct: 15, active: true, usageCount: 4 },
    ],
    deployments: [
      {
        id: 'dep_1',
        version: 'v1.0.0',
        environment: 'production',
        domain: 'xer0byte-workspace.app',
        status: 'live',
        notes: 'Initial full-stack platform & Neural Sandbox baseline',
        timestamp: Date.now() - 86400_000,
      },
    ],
    teamMembers: [
      {
        id: 'tm_owner',
        name: 'Workspace Owner',
        email: ownerEmail || 'owner@workspace.local',
        role: 'Workspace Owner',
        status: 'active',
      },
    ],
    activities: [
      {
        id: 'act_init',
        category: 'security',
        title: 'Workspace Initialized',
        detail: 'Isolated workspace memory, RBAC roles, and server-side API boundaries ready.',
        timestamp: Date.now(),
      },
    ],
    totalTokensTracked: 0,
  };
}

export function generateSqlFromTables(tables: DbTableSchema[]): string {
  return tables
    .map((table) => {
      const cols = table.columns.map((c) => {
        const sqlType =
          c.type === 'UUID'
            ? 'VARCHAR(64)'
            : c.type === 'DECIMAL'
            ? 'NUMERIC(12, 2)'
            : c.type === 'TIMESTAMP'
            ? 'TIMESTAMPTZ DEFAULT NOW()'
            : c.type;
        const pk = c.primaryKey ? ' PRIMARY KEY' : '';
        const nn = !c.nullable && !c.primaryKey ? ' NOT NULL' : '';
        const fk = c.foreignKey ? ` REFERENCES ${c.foreignKey.replace('.', '(')})` : '';
        return `  ${c.name} ${sqlType}${pk}${nn}${fk}`;
      });
      const indexes = table.columns
        .filter((c) => c.indexed && !c.primaryKey)
        .map((c) => `CREATE INDEX IF NOT EXISTS idx_${table.name}_${c.name} ON ${table.name}(${c.name});`)
        .join('\n');
      return `CREATE TABLE IF NOT EXISTS ${table.name} (\n${cols.join(',\n')}\n);${indexes ? '\n' + indexes : ''}`;
    })
    .join('\n\n');
}

export async function exportFullStackWorkspaceZip(
  files: Array<{ name: string; content: string }>,
  tables: DbTableSchema[],
  brandName: string
) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  // 1. Frontend workspace files
  const clientFolder = zip.folder('public');
  files.forEach((f) => {
    clientFolder?.file(f.name, f.content);
    if (f.name === 'index.html') {
      zip.file('index.html', f.content);
    }
  });

  // 2. Database schema SQL
  const sqlContent = generateSqlFromTables(tables);
  zip.file('database/schema.sql', sqlContent || '-- Add tables in AI Cloud Database Manager\n');

  // 3. Express Node.js backend scaffold
  const serverCode = `import express from 'express';
import cors from 'cors';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.resolve(process.cwd(), 'public')));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: ${JSON.stringify(brandName)}, timestamp: new Date().toISOString() });
});

app.post('/api/checkout/session', async (req, res) => {
  // Server-side payment handler — never store raw card details
  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(503).json({ error: 'Configure STRIPE_SECRET_KEY in server environment variables.' });
  }
  res.json({ ok: true, items: req.body?.items || [], mode: 'server-verified' });
});

app.get('*', (_req, res) => {
  res.sendFile(path.resolve(process.cwd(), 'public/index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('${brandName.replace(/'/g, '')} server listening on port ' + PORT);
});
`;
  zip.file('server.ts', serverCode);

  // 4. package.json + .env.example + README
  zip.file(
    'package.json',
    JSON.stringify(
      {
        name: brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'xer0byte-fullstack-app',
        version: '1.0.0',
        type: 'module',
        scripts: {
          dev: 'tsx server.ts',
          start: 'tsx server.ts',
        },
        dependencies: {
          cors: '^2.8.6',
          dotenv: '^17.2.3',
          express: '^4.21.2',
        },
        devDependencies: {
          tsx: '^4.21.0',
          typescript: '^5.8.2',
        },
      },
      null,
      2
    )
  );

  zip.file(
    '.env.example',
    'PORT=3000\nDATABASE_URL=\nSTRIPE_SECRET_KEY=\nJWT_SECRET=\n'
  );

  zip.file(
    'README.md',
    `# ${brandName} — Full-Stack Export\n\nGenerated by Xer0byte AI Platform.\n\n## Run Locally\n\`\`\`bash\nnpm install\ncp .env.example .env\nnpm run dev\n\`\`\`\n\n## Database Schema\nApply \`database/schema.sql\` to your PostgreSQL instance.\n`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'xer0byte'}-fullstack.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
