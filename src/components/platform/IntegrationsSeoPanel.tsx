import React, { useState, useEffect } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Globe,
  Plug,
  Terminal,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Plus,
  Copy,
  Download,
  Sparkles,
  Play,
} from 'lucide-react';
import { generateContentStreamWithRetry } from '../../lib/gemini';
import { copyToClipboard, downloadTextFile } from '../../lib/utils';
import { BrandMemory, ConnectorConfig } from '../../lib/platformTypes';

interface IntegrationsSeoPanelProps {
  isDark: boolean;
  brandMemory: BrandMemory;
  connectors: ConnectorConfig[];
  onUpdateConnectors: (next: ConnectorConfig[]) => void;
  onLogActivity: (category: 'security' | 'agent', title: string, detail: string) => void;
}

export const IntegrationsSeoPanel: React.FC<IntegrationsSeoPanelProps> = ({
  isDark,
  brandMemory,
  connectors,
  onUpdateConnectors,
  onLogActivity,
}) => {
  const [subTab, setSubTab] = useState<'seo' | 'connectors' | 'api'>('seo');

  // SEO & GEO Inspector State
  const [seoUrl, setSeoUrl] = useState('https://example.com');
  const [seoTargetBrand, setSeoTargetBrand] = useState(brandMemory.brandName);
  const [seoResult, setSeoResult] = useState<any>(null);
  const [seoLoading, setSeoLoading] = useState(false);
  const [seoError, setSeoError] = useState('');
  const [seoAiPlan, setSeoAiPlan] = useState('');
  const [seoAiRunning, setSeoAiRunning] = useState(false);

  // Connectors & MCP State
  const [testingConnId, setTestingConnId] = useState<string | null>(null);
  const [showAddConn, setShowAddConn] = useState(false);
  const [newConn, setNewConn] = useState({ name: '', url: '', category: 'MCP' as ConnectorConfig['category'], note: '' });

  // Provider & API Tester State
  const [providerStatus, setProviderStatus] = useState<any>(null);
  const [apiTestResult, setApiTestResult] = useState('');
  const [apiTesting, setApiTesting] = useState(false);

  useEffect(() => {
    fetch('/api/ai/providers')
      .then((r) => r.json())
      .then((d) => setProviderStatus(d))
      .catch(() => {});
  }, []);

  const surfaceClass = isDark ? 'bg-[#0e0e0e] border-[#222] text-white' : 'bg-white border-neutral-200 text-neutral-900';
  const subSurfaceClass = isDark ? 'bg-[#141414] border-[#262626]' : 'bg-neutral-50 border-neutral-200';
  const inputClass = isDark
    ? 'bg-[#090909] border-[#282828] text-white placeholder-neutral-500 focus:border-[#00ff9d]'
    : 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400 focus:border-black';

  const handleInspectSeo = async () => {
    if (!seoUrl.trim() || seoLoading) return;
    setSeoLoading(true);
    setSeoError('');
    setSeoResult(null);

    try {
      const res = await fetch('/api/v1/seo-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: seoUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || 'SEO inspection failed');
      setSeoResult(data);
    } catch (err: any) {
      setSeoError(err?.message || 'Unable to inspect URL');
    } finally {
      setSeoLoading(false);
    }
  };

  const handleGenerateSeoPlan = async () => {
    if (seoAiRunning) return;
    setSeoAiRunning(true);
    setSeoAiPlan('');

    try {
      const auditSnapshot = seoResult
        ? `LIVE TECHNICAL AUDIT DATA FOR ${seoResult.url}:
- Title (${seoResult.titleLength} chars): ${seoResult.title || 'MISSING'}
- Meta Description (${seoResult.descriptionLength} chars): ${seoResult.description || 'MISSING'}
- Canonical: ${seoResult.canonical || 'MISSING'}
- H1 Count: ${seoResult.h1Count} | Headings sample: ${seoResult.headings?.slice(0, 8).join(' | ')}
- JSON-LD Blocks: ${seoResult.jsonLdCount}
- robots.txt present: ${seoResult.robotsTxtPresent} | AI Crawlers: ${JSON.stringify(seoResult.aiCrawlerAccess)}
- sitemap.xml present: ${seoResult.sitemapPresent}
- Page Text Excerpt: ${seoResult.readableExcerpt?.slice(0, 2000)}`
        : `Target Website: ${seoUrl}\nBrand: ${seoTargetBrand}\nIndustry: ${brandMemory.niche}\nMarkets: ${brandMemory.market}`;

      const stream = await generateContentStreamWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction:
          'You are a 2026 SEO & Generative Engine Optimization (GEO/AEO) Specialist. Deliver practical, ready-to-implement fixes (Title tags, Answer-First content structure, E-E-A-T trust checklist, AI crawler robots.txt config for Googlebot/Google-Extended/GPTBot/PerplexityBot/Claude-SearchBot, and valid Organization/Product/FAQPage JSON-LD schema). Never guarantee search rankings.',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Perform a complete 2026 SEO + GEO audit and actionable fix pack for brand "${seoTargetBrand}":\n\n${auditSnapshot}`,
              },
            ],
          },
        ],
      });

      let acc = '';
      for await (const chunk of stream) {
        if (chunk.text) {
          acc += chunk.text;
          setSeoAiPlan(acc);
        }
      }
    } catch (err: any) {
      setSeoAiPlan(`Error generating SEO/GEO plan: ${err?.message || 'Failed'}`);
    } finally {
      setSeoAiRunning(false);
    }
  };

  const handleTestConnector = async (conn: ConnectorConfig) => {
    if (testingConnId) return;
    setTestingConnId(conn.id);
    try {
      const res = await fetch('/api/connectors/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: conn.endpointUrl,
          method: conn.endpointUrl.includes('/post') ? 'POST' : 'GET',
        }),
      });
      const data = await res.json();
      const updated = connectors.map((c) =>
        c.id === conn.id
          ? {
              ...c,
              status: data.ok ? ('connected' as const) : ('error' as const),
              lastTestedAt: Date.now(),
              lastLatencyMs: data.latencyMs,
              lastTestMessage: data.ok
                ? `HTTP ${data.status} in ${data.latencyMs}ms`
                : data.error || `HTTP ${data.status}`,
            }
          : c
      );
      onUpdateConnectors(updated);
      onLogActivity('security', `Tested Connector: ${conn.name}`, data.ok ? `Connected (${data.latencyMs}ms)` : `Failed: ${data.error || data.status}`);
    } catch (err: any) {
      onUpdateConnectors(
        connectors.map((c) =>
          c.id === conn.id
            ? { ...c, status: 'error', lastTestedAt: Date.now(), lastTestMessage: err?.message || 'Test failed' }
            : c
        )
      );
    } finally {
      setTestingConnId(null);
    }
  };

  const handleRunApiSmoke = async (endpoint: string) => {
    setApiTesting(true);
    setApiTestResult('');
    try {
      const res = await fetch(endpoint);
      const data = await res.json();
      setApiTestResult(JSON.stringify(data, null, 2));
    } catch (err: any) {
      setApiTestResult(`Error: ${err?.message || 'Request failed'}`);
    } finally {
      setApiTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">SEO / GEO Studio, Connectors & Developer API</h2>
          <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
            Live website SEO/AI-crawler auditing, verified external connectors & MCP permissions, and AI provider routing.
          </p>
        </div>

        <div className={`flex items-center p-1 rounded-lg border text-xs ${subSurfaceClass}`}>
          {[
            { id: 'seo', label: 'SEO & GEO Audit', icon: Globe },
            { id: 'connectors', label: 'Connectors & MCP', icon: Plug },
            { id: 'api', label: 'Developer API & CLI', icon: Terminal },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as any)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                subTab === tab.id ? (isDark ? 'bg-white text-black' : 'bg-black text-white') : 'opacity-65 hover:opacity-100'
              }`}
            >
              <tab.icon size={13} /> {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: LIVE SEO & GEO AUDIT */}
      {subTab === 'seo' && (
        <div className="space-y-6">
          <div className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
              <div className="md:col-span-6">
                <label className="block opacity-70 mb-1">Website URL to Audit</label>
                <input
                  value={seoUrl}
                  onChange={(e) => setSeoUrl(e.target.value)}
                  placeholder="https://yourdomain.com"
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div className="md:col-span-3">
                <label className="block opacity-70 mb-1">Target Brand Name</label>
                <input
                  value={seoTargetBrand}
                  onChange={(e) => setSeoTargetBrand(e.target.value)}
                  placeholder="Brand name"
                  className={`w-full rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
              </div>
              <div className="md:col-span-3 flex items-end gap-2">
                <button
                  onClick={handleInspectSeo}
                  disabled={seoLoading}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border font-semibold ${
                    isDark ? 'border-[#333] hover:border-white' : 'border-neutral-300 hover:border-black'
                  }`}
                >
                  {seoLoading ? <RefreshCw size={13} className="animate-spin" /> : <Globe size={13} />}
                  Inspect Live
                </button>
                <button
                  onClick={handleGenerateSeoPlan}
                  disabled={seoAiRunning}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg font-bold ${
                    isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white'
                  }`}
                >
                  {seoAiRunning ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  AI Fix Pack
                </button>
              </div>
            </div>

            {seoError && <p className="text-xs text-red-400">{seoError}</p>}

            {seoResult && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                <div className={`rounded-lg border p-3 text-xs ${subSurfaceClass}`}>
                  <div className="opacity-60">Title Tag ({seoResult.titleLength} chars)</div>
                  <div className="font-semibold mt-1 line-clamp-2">{seoResult.title || 'Missing <title>'}</div>
                </div>
                <div className={`rounded-lg border p-3 text-xs ${subSurfaceClass}`}>
                  <div className="opacity-60">Meta Description ({seoResult.descriptionLength} chars)</div>
                  <div className="font-semibold mt-1 line-clamp-2">{seoResult.description || 'Missing meta description'}</div>
                </div>
                <div className={`rounded-lg border p-3 text-xs ${subSurfaceClass}`}>
                  <div className="opacity-60">Structure & Schema</div>
                  <div className="font-semibold mt-1 tabular-nums">
                    H1: {seoResult.h1Count} · JSON-LD: {seoResult.jsonLdCount} · Sitemap: {seoResult.sitemapPresent ? 'Found' : 'Missing'}
                  </div>
                </div>
                <div className={`rounded-lg border p-3 text-xs ${subSurfaceClass}`}>
                  <div className="opacity-60">2026 AI Crawler Access</div>
                  <div className="mt-1 space-y-0.5 font-mono text-[11px]">
                    {Object.entries(seoResult.aiCrawlerAccess || {}).map(([bot, access]) => (
                      <div key={bot} className="flex justify-between">
                        <span>{bot}</span>
                        <span className={String(access) === 'blocked' ? 'text-red-400' : 'text-emerald-400'}>
                          {String(access)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {seoAiPlan && (
            <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
              <div className="flex items-center justify-between border-b border-neutral-800/30 pb-2 text-xs">
                <span className="font-bold">2026 SEO & GEO Actionable Audit</span>
                <div className="flex items-center gap-3">
                  <button onClick={() => copyToClipboard(seoAiPlan)} className="flex items-center gap-1 opacity-75 hover:opacity-100">
                    <Copy size={12} /> Copy
                  </button>
                  <button onClick={() => downloadTextFile('seo-geo-audit.md', seoAiPlan)} className="flex items-center gap-1 opacity-75 hover:opacity-100">
                    <Download size={12} /> Export
                  </button>
                </div>
              </div>
              <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed overflow-x-auto">
                <Markdown remarkPlugins={[remarkGfm]}>{seoAiPlan}</Markdown>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CONNECTORS & MCP */}
      {subTab === 'connectors' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-xs opacity-75">
              All outbound checks run server-side with strict URL validation. MCP tools require manual permission approval before agent invocation.
            </p>
            <button
              onClick={() => setShowAddConn(!showAddConn)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${isDark ? 'border-[#333] text-[#00ff9d]' : 'border-neutral-300'}`}
            >
              <Plus size={12} /> Add Connector / MCP
            </button>
          </div>

          {showAddConn && (
            <div className={`rounded-xl border p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs ${surfaceClass}`}>
              <input
                value={newConn.name}
                onChange={(e) => setNewConn({ ...newConn, name: e.target.value })}
                placeholder="Connector Name"
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              />
              <input
                value={newConn.url}
                onChange={(e) => setNewConn({ ...newConn, url: e.target.value })}
                placeholder="https://api.service.com/health"
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              />
              <select
                value={newConn.category}
                onChange={(e) => setNewConn({ ...newConn, category: e.target.value as any })}
                className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
              >
                <option value="MCP">MCP Server</option>
                <option value="Developer">Developer</option>
                <option value="Payments">Payments</option>
                <option value="Workspace">Workspace</option>
                <option value="Messaging">Webhook / Messaging</option>
              </select>
              <button
                onClick={() => {
                  if (!newConn.name.trim() || !newConn.url.trim()) return;
                  onUpdateConnectors([
                    {
                      id: `conn_${Date.now()}`,
                      name: newConn.name.trim(),
                      category: newConn.category,
                      description: newConn.note || 'Custom external integration endpoint',
                      endpointUrl: newConn.url.trim(),
                      status: 'requires_setup',
                      permissions: ['endpoint:read'],
                      setupNote: 'Test live connection to verify server reachability.',
                      isMcp: newConn.category === 'MCP',
                      mcpApproved: false,
                    },
                    ...connectors,
                  ]);
                  setNewConn({ name: '', url: '', category: 'MCP', note: '' });
                  setShowAddConn(false);
                }}
                className={`rounded-lg font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
              >
                Save Connector
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {connectors.map((conn) => (
              <div key={conn.id} className={`rounded-xl border p-4 space-y-3 ${surfaceClass}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] opacity-60">{conn.category}</div>
                    <h3 className="text-sm font-bold">{conn.name}</h3>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      conn.status === 'connected'
                        ? 'text-emerald-400'
                        : conn.status === 'error'
                        ? 'text-red-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {conn.status === 'connected' ? 'Verified' : conn.status === 'error' ? 'Failed' : 'Ready to Test'}
                  </span>
                </div>

                <p className="text-xs opacity-75">{conn.description}</p>

                <input
                  value={conn.endpointUrl}
                  onChange={(e) =>
                    onUpdateConnectors(
                      connectors.map((c) => (c.id === conn.id ? { ...c, endpointUrl: e.target.value } : c))
                    )
                  }
                  className={`w-full rounded-lg border px-3 py-1.5 font-mono text-xs outline-none ${inputClass}`}
                />

                <div className="text-[11px] opacity-65">
                  Permissions: {conn.permissions.join(' · ')}
                  {conn.lastTestMessage && ` · Last check: ${conn.lastTestMessage}`}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-800/30">
                  {conn.isMcp ? (
                    <button
                      onClick={() =>
                        onUpdateConnectors(
                          connectors.map((c) => (c.id === conn.id ? { ...c, mcpApproved: !c.mcpApproved } : c))
                        )
                      }
                      className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded border ${
                        conn.mcpApproved ? 'border-emerald-500/40 text-emerald-400' : 'border-amber-500/40 text-amber-400'
                      }`}
                    >
                      <ShieldCheck size={12} /> {conn.mcpApproved ? 'MCP Tools Approved' : 'Approve MCP Tools'}
                    </button>
                  ) : (
                    <span className="text-[11px] opacity-55 truncate max-w-[220px]">{conn.setupNote}</span>
                  )}

                  <button
                    onClick={() => handleTestConnector(conn)}
                    disabled={testingConnId === conn.id}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold ${
                      isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white'
                    }`}
                  >
                    {testingConnId === conn.id ? <RefreshCw size={12} className="animate-spin" /> : <Play size={12} />}
                    Test Connection
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: DEVELOPER API, PROVIDERS & CLI */}
      {subTab === 'api' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`lg:col-span-6 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <h3 className="text-base font-bold">Configured AI Providers & Routing</h3>
            <div className="space-y-3 text-xs">
              <div className={`rounded-lg border p-3.5 space-y-1 ${subSurfaceClass}`}>
                <div className="flex justify-between font-bold">
                  <span>Google Gemini Server Gateway</span>
                  <span className={providerStatus?.providers?.gemini?.configured ? 'text-emerald-400' : 'text-amber-400'}>
                    {providerStatus?.providers?.gemini?.configured ? 'Active' : 'Check Settings > Secrets'}
                  </span>
                </div>
                <div className="opacity-70 font-mono text-[11px]">
                  {(providerStatus?.providers?.gemini?.models || ['gemini-4-hydrogen', 'gemini-4-argon', 'gemini-4-carbon']).join(', ')}
                </div>
              </div>

              <div className={`rounded-lg border p-3.5 space-y-1 ${subSurfaceClass}`}>
                <div className="flex justify-between font-bold">
                  <span>OpenRouter / DeepSeek Gateway</span>
                  <span className={providerStatus?.providers?.openrouter?.configured ? 'text-emerald-400' : 'text-neutral-400'}>
                    {providerStatus?.providers?.openrouter?.configured ? 'Configured' : 'Optional (OPENROUTER_API_KEY)'}
                  </span>
                </div>
                <div className="opacity-70 text-[11px]">
                  Add <code className="font-mono">OPENROUTER_API_KEY</code> in AI Studio Settings &gt; Secrets to unlock <code className="font-mono">/api/openrouter/generate</code>.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleRunApiSmoke('/api/health')}
                disabled={apiTesting}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}
              >
                GET /api/health
              </button>
              <button
                onClick={() => handleRunApiSmoke('/api/ai/providers')}
                disabled={apiTesting}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}
              >
                GET /api/ai/providers
              </button>
            </div>

            {apiTestResult && (
              <pre className={`rounded-lg border p-3 text-[11px] font-mono overflow-x-auto ${subSurfaceClass}`}>
                {apiTestResult}
              </pre>
            )}
          </div>

          <div className={`lg:col-span-6 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
            <h3 className="text-base font-bold">Platform API & CLI Snippets</h3>
            <p className="text-xs opacity-75">
              Interact programmatically with live workspace SEO audits, URL reading, connector testing, and AI orchestration routes.
            </p>
            <pre className={`rounded-lg border p-4 text-[11px] font-mono overflow-x-auto ${subSurfaceClass}`}>
{`# 1. Inspect SEO + 2026 AI Crawler access
curl -X POST http://localhost:3000/api/v1/seo-inspect \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://example.com"}'

# 2. Verify Webhook / Connector safely (SSRF-guarded)
curl -X POST http://localhost:3000/api/connectors/test \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://api.github.com/zen","method":"GET"}'

# 3. Generate AI completion via Gemini Server Proxy
curl -X POST http://localhost:3000/api/gemini/generate \\
  -H "Content-Type: application/json" \\
  -d '{"contents":"Summarize weekly store metrics"}'`}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
