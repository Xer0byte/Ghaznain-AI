import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  BarChart3,
  Rocket,
  Users,
  ShoppingBag,
  Share2,
  Plus,
  Check,
  RotateCcw,
  Bell,
  Copy,
  RefreshCw,
} from 'lucide-react';
import { generateContentWithRetry } from '../../lib/gemini';
import { copyToClipboard } from '../../lib/utils';
import {
  CommerceCoupon,
  CommerceOrder,
  CommerceProduct,
  DeploymentRecord,
  SocialPostItem,
  TeamMember,
  WorkspaceActivityEvent,
  WorkspaceRole,
  WorkspaceState,
} from '../../lib/platformTypes';

interface CommerceAnalyticsPanelProps {
  isDark: boolean;
  workspace: WorkspaceState;
  userPlan: string;
  onUpdateWorkspace: (updater: (prev: WorkspaceState) => WorkspaceState) => void;
  onLogActivity: (category: WorkspaceActivityEvent['category'], title: string, detail: string) => void;
}

const ROLES: WorkspaceRole[] = [
  'Super Admin',
  'Workspace Owner',
  'Administrator',
  'Developer',
  'Editor',
  'Member',
];

export const CommerceAnalyticsPanel: React.FC<CommerceAnalyticsPanelProps> = ({
  isDark,
  workspace,
  userPlan,
  onUpdateWorkspace,
  onLogActivity,
}) => {
  const [subTab, setSubTab] = useState<'analytics' | 'social' | 'orders' | 'deploy' | 'team'>('analytics');

  // Social Post Form
  const [socialTopic, setSocialTopic] = useState('');
  const [socialPlatform, setSocialPlatform] = useState<SocialPostItem['platform']>('Instagram');
  const [isGenPost, setIsGenPost] = useState(false);

  // Commerce Forms
  const [newSkuName, setNewSkuName] = useState('');
  const [newSkuPrice, setNewSkuPrice] = useState(49);
  const [newSkuStock, setNewSkuStock] = useState(20);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponPct, setNewCouponPct] = useState(10);

  // Deployment Form
  const [deployEnv, setDeployEnv] = useState<'staging' | 'production'>('production');
  const [deployDomain, setDeployDomain] = useState(`${workspace.brandMemory.brandName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'app'}.xer0byte.app`);
  const [deployNotes, setDeployNotes] = useState('');

  // Team Invite Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('Developer');

  const surfaceClass = isDark ? 'bg-[#0e0e0e] border-[#222] text-white' : 'bg-white border-neutral-200 text-neutral-900';
  const subSurfaceClass = isDark ? 'bg-[#141414] border-[#262626]' : 'bg-neutral-50 border-neutral-200';
  const inputClass = isDark
    ? 'bg-[#090909] border-[#282828] text-white placeholder-neutral-500 focus:border-[#00ff9d]'
    : 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400 focus:border-black';

  // Compute real chart metrics from workspace state
  const totalRevenue = workspace.orders
    .filter((o) => o.status !== 'refunded')
    .reduce((sum, o) => sum + o.total, 0);

  const agentChartData = workspace.agents.map((a) => ({
    name: a.name.replace(' Agent', ''),
    runs: a.runCount,
  }));

  const usageSeries = [
    { label: 'Agents', count: workspace.executions.length },
    { label: 'Workflows', count: workspace.workflowLogs.length },
    { label: 'Orders', count: workspace.orders.length },
    { label: 'Social', count: workspace.socialPosts.length },
    { label: 'Deploys', count: workspace.deployments.length },
  ];

  const [socialError, setSocialError] = useState('');

  const handleGenerateSocialPost = async () => {
    if (!socialTopic.trim() || isGenPost) return;
    setIsGenPost(true);
    setSocialError('');
    try {
      const res = await generateContentWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction: `You are Muse, Social Media Executive for ${workspace.brandMemory.brandName}. Return JSON: { "title": "...", "caption": "...", "hashtags": "#tag1 #tag2" }`,
        contents: [
          {
            role: 'user',
            parts: [{ text: `Create a ${socialPlatform} post for topic: ${socialTopic}` }],
          },
        ],
        responseMimeType: 'application/json',
      });
      const parsed = JSON.parse((res.text || '{}').replace(/```json|```/gi, '').trim());
      const post: SocialPostItem = {
        id: `post_${Date.now()}`,
        platform: socialPlatform,
        title: String(parsed.title || socialTopic),
        caption: String(parsed.caption || socialTopic),
        hashtags: String(parsed.hashtags || '#Xer0byte'),
        scheduledFor: new Date(Date.now() + 86400_000).toISOString().slice(0, 16).replace('T', ' '),
        status: 'pending_approval',
        createdAt: Date.now(),
      };
      onUpdateWorkspace((prev) => ({ ...prev, socialPosts: [post, ...prev.socialPosts] }));
      onLogActivity('agent', 'Drafted Social Post', `${socialPlatform}: ${post.title}`);
      setSocialTopic('');
    } catch (err: any) {
      setSocialError(err?.message || 'Unable to generate social post. Please try again.');
    } finally {
      setIsGenPost(false);
    }
  };

  const stripeCheckoutSnippet = `// Server-side Stripe Checkout route (Node / Express)
// Secret key stays in process.env.STRIPE_SECRET_KEY — never store raw card numbers
app.post('/api/checkout/create-session', async (req, res) => {
  const { items, couponCode } = req.body;
  // Validate SKU prices from DB, apply coupon server-side, return session URL
  res.json({ ok: true, currency: '${workspace.brandMemory.currency}', itemsCount: items?.length || 0 });
});`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Analytics, Social, Commerce, Deployments & Team</h2>
          <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
            Active Workspace: {workspace.name} · Plan: {userPlan.toUpperCase()} · Tracked Tokens: {workspace.totalTokensTracked.toLocaleString()}
          </p>
        </div>

        <div className={`flex flex-wrap items-center p-1 rounded-lg border text-xs ${subSurfaceClass}`}>
          {[
            { id: 'analytics', label: 'Analytics & Activity', icon: BarChart3 },
            { id: 'social', label: 'Social Calendar', icon: Share2 },
            { id: 'orders', label: 'Orders & Coupons', icon: ShoppingBag },
            { id: 'deploy', label: 'Deployments', icon: Rocket },
            { id: 'team', label: 'Team & RBAC', icon: Users },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id ? (isDark ? 'bg-white text-black' : 'bg-black text-white') : 'opacity-65 hover:opacity-100'
              }`}
            >
              <t.icon size={13} /> {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: ANALYTICS & ACTIVITY FEED */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`rounded-xl border p-4 ${surfaceClass}`}>
              <div className="text-xs opacity-60">Orders Revenue</div>
              <div className="text-2xl font-bold tabular-nums mt-1 text-[#00ff9d]">
                {workspace.brandMemory.currency} {totalRevenue.toLocaleString()}
              </div>
            </div>
            <div className={`rounded-xl border p-4 ${surfaceClass}`}>
              <div className="text-xs opacity-60">Agent Executions</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{workspace.executions.length}</div>
            </div>
            <div className={`rounded-xl border p-4 ${surfaceClass}`}>
              <div className="text-xs opacity-60">Workflow Runs</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{workspace.workflowLogs.length}</div>
            </div>
            <div className={`rounded-xl border p-4 ${surfaceClass}`}>
              <div className="text-xs opacity-60">DB Tables / Deployments</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                {workspace.tables.length} / {workspace.deployments.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
              <h3 className="text-sm font-bold">Agent Execution Distribution</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={agentChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#222' : '#e5e5e5'} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: isDark ? '#999' : '#555' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#999' : '#555' }} />
                    <Tooltip />
                    <Bar dataKey="runs" fill="#00ff9d" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
              <h3 className="text-sm font-bold">Workspace Operations Volume</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={usageSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#222' : '#e5e5e5'} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#999' : '#555' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: isDark ? '#999' : '#555' }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="count" stroke="#00ff9d" fill="#00ff9d" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Bell size={15} className="text-[#00ff9d]" /> Notifications & Activity Audit Log
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {workspace.activities.slice(0, 20).map((act) => (
                <div key={act.id} className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${subSurfaceClass}`}>
                  <div>
                    <span className="font-semibold">{act.title}</span>
                    <span className="opacity-65 ml-2">{act.detail}</span>
                  </div>
                  <span className="tabular-nums opacity-55">
                    {act.category} · {new Date(act.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SOCIAL MEDIA MARKETING & APPROVAL CALENDAR */}
      {subTab === 'social' && (
        <div className="space-y-5">
          <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
            <h3 className="text-sm font-bold">AI Social Media Post & Approval Queue</h3>
            <div className="flex flex-col sm:flex-row gap-2 text-xs">
              <select
                value={socialPlatform}
                onChange={(e) => setSocialPlatform(e.target.value as any)}
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              >
                <option value="Instagram">Instagram</option>
                <option value="Facebook">Facebook</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="X">X</option>
              </select>
              <input
                value={socialTopic}
                onChange={(e) => setSocialTopic(e.target.value)}
                placeholder="Campaign topic or product announcement..."
                className={`flex-1 rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              />
              <button
                onClick={handleGenerateSocialPost}
                disabled={!socialTopic.trim() || isGenPost}
                className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-bold ${
                  isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'
                } disabled:opacity-40`}
              >
                {isGenPost ? <RefreshCw size={13} className="animate-spin" /> : <Plus size={13} />}
                Draft with Muse
              </button>
            </div>
            {socialError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {socialError}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workspace.socialPosts.map((post) => (
              <div key={post.id} className={`rounded-xl border p-4 space-y-2.5 ${surfaceClass}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">{post.platform} · {post.title}</span>
                  <span className={post.status === 'approved' || post.status === 'scheduled' ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                    {post.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs opacity-85">{post.caption}</p>
                <div className="text-xs text-[#00ff9d] font-mono">{post.hashtags}</div>
                <div className="flex items-center justify-between pt-2 border-t border-neutral-800/30 text-xs">
                  <span className="opacity-55 tabular-nums">{post.scheduledFor}</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() =>
                        onUpdateWorkspace((prev) => ({
                          ...prev,
                          socialPosts: prev.socialPosts.map((p) =>
                            p.id === post.id ? { ...p, status: 'approved' } : p
                          ),
                        }))
                      }
                      className="px-2.5 py-1 rounded border border-emerald-500/40 text-emerald-400 font-semibold flex items-center gap-1"
                    >
                      <Check size={11} /> Approve
                    </button>
                    <button
                      onClick={() => copyToClipboard(`${post.caption}\n\n${post.hashtags}`)}
                      className="px-2.5 py-1 rounded border border-neutral-600/40"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ORDERS, INVENTORY & SERVER-SIDE CHECKOUT */}
      {subTab === 'orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`lg:col-span-7 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <h3 className="text-sm font-bold">Orders & Refund Pipeline</h3>
            <div className={`rounded-lg border overflow-x-auto ${subSurfaceClass}`}>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-800/40">
                  <tr>
                    <th className="p-3">Order</th>
                    <th className="p-3">Customer</th>
                    <th className="p-3 text-right">Total</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/30">
                  {workspace.orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="p-3 font-mono font-bold">{ord.id}</td>
                      <td className="p-3">{ord.customerEmail}</td>
                      <td className="p-3 text-right tabular-nums font-bold">{ord.currency} {ord.total}</td>
                      <td className="p-3 capitalize font-semibold">{ord.status}</td>
                      <td className="p-3 text-right">
                        <select
                          value={ord.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as CommerceOrder['status'];
                            onUpdateWorkspace((prev) => ({
                              ...prev,
                              orders: prev.orders.map((o) => (o.id === ord.id ? { ...o, status: nextStatus } : o)),
                            }));
                            onLogActivity('commerce', `Order ${ord.id}`, `Status updated to ${nextStatus}`);
                          }}
                          className={`rounded border px-2 py-1 text-xs outline-none ${inputClass}`}
                        >
                          <option value="pending">pending</option>
                          <option value="paid">paid</option>
                          <option value="shipped">shipped</option>
                          <option value="refunded">refunded</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">Inventory Catalog & Low-Stock Monitor</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <input
                  value={newSkuName}
                  onChange={(e) => setNewSkuName(e.target.value)}
                  placeholder="Product name..."
                  className={`flex-1 rounded border px-3 py-1.5 outline-none ${inputClass}`}
                />
                <input
                  type="number"
                  value={newSkuPrice}
                  onChange={(e) => setNewSkuPrice(Number(e.target.value) || 0)}
                  className={`w-20 rounded border px-2 py-1.5 tabular-nums outline-none ${inputClass}`}
                />
                <input
                  type="number"
                  value={newSkuStock}
                  onChange={(e) => setNewSkuStock(Number(e.target.value) || 0)}
                  className={`w-20 rounded border px-2 py-1.5 tabular-nums outline-none ${inputClass}`}
                />
                <button
                  onClick={() => {
                    if (!newSkuName.trim()) return;
                    const item: CommerceProduct = {
                      id: `prd_${Date.now()}`,
                      sku: `XR-${Math.floor(100 + Math.random() * 899)}`,
                      name: newSkuName.trim(),
                      category: 'General',
                      price: newSkuPrice,
                      stock: newSkuStock,
                      status: newSkuStock <= 10 ? 'low_stock' : 'active',
                    };
                    onUpdateWorkspace((prev) => ({ ...prev, products: [item, ...prev.products] }));
                    setNewSkuName('');
                  }}
                  className={`px-3 py-1.5 rounded font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
                >
                  Add SKU
                </button>
              </div>

              <div className="space-y-1.5">
                {workspace.products.map((p) => (
                  <div key={p.id} className={`rounded-lg border px-3 py-2 flex items-center justify-between text-xs ${subSurfaceClass}`}>
                    <span><strong className="font-mono">{p.sku}</strong> · {p.name}</span>
                    <span className={`tabular-nums font-semibold ${p.stock <= 10 ? 'text-amber-400' : ''}`}>
                      {workspace.brandMemory.currency} {p.price} · {p.stock} in stock
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={`lg:col-span-5 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <h3 className="text-sm font-bold">Discount Coupons & Server Checkout</h3>
            <div className="flex gap-2 text-xs">
              <input
                value={newCouponCode}
                onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                placeholder="CODE (e.g. SAVE20)"
                className={`flex-1 rounded border px-3 py-1.5 font-mono outline-none ${inputClass}`}
              />
              <input
                type="number"
                value={newCouponPct}
                onChange={(e) => setNewCouponPct(Number(e.target.value) || 0)}
                className={`w-16 rounded border px-2 py-1.5 tabular-nums outline-none ${inputClass}`}
              />
              <button
                onClick={() => {
                  if (!newCouponCode.trim()) return;
                  const cpn: CommerceCoupon = {
                    id: `cpn_${Date.now()}`,
                    code: newCouponCode.trim(),
                    discountPct: Math.min(90, Math.max(1, newCouponPct)),
                    active: true,
                    usageCount: 0,
                  };
                  onUpdateWorkspace((prev) => ({ ...prev, coupons: [cpn, ...prev.coupons] }));
                  setNewCouponCode('');
                }}
                className={`px-3 py-1.5 rounded font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
              >
                Add
              </button>
            </div>

            <div className="space-y-1.5">
              {workspace.coupons.map((c) => (
                <div key={c.id} className={`rounded-lg border px-3 py-2 flex items-center justify-between text-xs ${subSurfaceClass}`}>
                  <span className="font-mono font-bold">{c.code} ({c.discountPct}% OFF)</span>
                  <button
                    onClick={() =>
                      onUpdateWorkspace((prev) => ({
                        ...prev,
                        coupons: prev.coupons.map((cp) => (cp.id === c.id ? { ...cp, active: !cp.active } : cp)),
                      }))
                    }
                    className={c.active ? 'text-emerald-400 font-semibold' : 'opacity-50'}
                  >
                    {c.active ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="font-semibold">Stripe Server-Side Checkout Handler</span>
                <button onClick={() => copyToClipboard(stripeCheckoutSnippet)} className="flex items-center gap-1 opacity-75 hover:opacity-100">
                  <Copy size={11} /> Copy
                </button>
              </div>
              <pre className={`rounded-lg border p-3 text-[11px] font-mono overflow-x-auto ${subSurfaceClass}`}>
                {stripeCheckoutSnippet}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: HOSTING & DEPLOYMENT SYSTEM */}
      {subTab === 'deploy' && (
        <div className="space-y-5">
          <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <h3 className="text-sm font-bold">Staging & Production Deployment Release Log</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <select
                value={deployEnv}
                onChange={(e) => setDeployEnv(e.target.value as any)}
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              >
                <option value="staging">Staging Environment</option>
                <option value="production">Production Environment</option>
              </select>
              <input
                value={deployDomain}
                onChange={(e) => setDeployDomain(e.target.value)}
                placeholder="Custom domain or subdomain"
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              />
              <input
                value={deployNotes}
                onChange={(e) => setDeployNotes(e.target.value)}
                placeholder="Release notes..."
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              />
              <button
                onClick={() => {
                  const nextVer = `v1.${workspace.deployments.length}.0`;
                  const rec: DeploymentRecord = {
                    id: `dep_${Date.now()}`,
                    version: nextVer,
                    environment: deployEnv,
                    domain: deployDomain.trim() || 'xer0byte.app',
                    status: 'live',
                    notes: deployNotes.trim() || 'Workspace build snapshot recorded',
                    timestamp: Date.now(),
                  };
                  onUpdateWorkspace((prev) => ({ ...prev, deployments: [rec, ...prev.deployments] }));
                  onLogActivity('deployment', `Recorded ${deployEnv} release ${nextVer}`, rec.domain);
                  setDeployNotes('');
                }}
                className={`rounded-lg font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
              >
                Record Release Snapshot
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {workspace.deployments.map((dep) => (
              <div key={dep.id} className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-xs ${surfaceClass}`}>
                <div>
                  <div className="font-bold">
                    {dep.version} · {dep.environment.toUpperCase()} · {dep.domain}
                  </div>
                  <div className="opacity-70 mt-0.5">{dep.notes} · {new Date(dep.timestamp).toLocaleString()}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={dep.status === 'live' ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
                    {dep.status.replace('_', ' ')}
                  </span>
                  {dep.status === 'live' && (
                    <button
                      onClick={() => {
                        onUpdateWorkspace((prev) => ({
                          ...prev,
                          deployments: prev.deployments.map((d) =>
                            d.id === dep.id ? { ...d, status: 'rolled_back' } : d
                          ),
                        }));
                        onLogActivity('deployment', `Rolled back ${dep.version}`, dep.domain);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded border border-neutral-600/40 hover:border-amber-400"
                    >
                      <RotateCcw size={11} /> Mark Rolled Back
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: TEAM & RBAC */}
      {subTab === 'team' && (
        <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
          <div>
            <h3 className="text-sm font-bold">Workspace Team & Role-Based Access Control (RBAC)</h3>
            <p className="text-xs opacity-70 mt-0.5">
              Assign roles across Super Admin, Workspace Owner, Administrator, Developer, Editor, and Member.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              className={`flex-1 rounded-lg border px-3 py-2 outline-none ${inputClass}`}
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
              className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <button
              onClick={() => {
                if (!inviteEmail.trim()) return;
                const member: TeamMember = {
                  id: `tm_${Date.now()}`,
                  name: inviteEmail.split('@')[0],
                  email: inviteEmail.trim(),
                  role: inviteRole,
                  status: 'invited',
                };
                onUpdateWorkspace((prev) => ({ ...prev, teamMembers: [...prev.teamMembers, member] }));
                onLogActivity('security', 'Invited Team Member', `${member.email} as ${member.role}`);
                setInviteEmail('');
              }}
              className={`px-4 py-2 rounded-lg font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
            >
              Invite Member
            </button>
          </div>

          <div className="space-y-2">
            {workspace.teamMembers.map((m) => (
              <div key={m.id} className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${subSurfaceClass}`}>
                <div>
                  <span className="font-bold">{m.name}</span>
                  <span className="opacity-65 ml-2">{m.email}</span>
                  <span className="opacity-50 ml-2">({m.status})</span>
                </div>
                <select
                  value={m.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as WorkspaceRole;
                    onUpdateWorkspace((prev) => ({
                      ...prev,
                      teamMembers: prev.teamMembers.map((tm) => (tm.id === m.id ? { ...tm, role: nextRole } : tm)),
                    }));
                  }}
                  className={`rounded border px-2.5 py-1 text-xs outline-none ${inputClass}`}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
