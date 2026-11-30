import React, { useState } from 'react';
import {
  Database,
  Plus,
  Trash2,
  Download,
  Sparkles,
  RefreshCw,
  Key,
  Play,
  Table as TableIcon,
  ShieldCheck,
  Copy,
} from 'lucide-react';
import { generateContentWithRetry } from '../../lib/gemini';
import { copyToClipboard, downloadTextFile } from '../../lib/utils';
import {
  DbColumn,
  DbTableSchema,
  ServerSecretMeta,
  generateSqlFromTables,
} from '../../lib/platformTypes';

interface DatabaseCloudPanelProps {
  isDark: boolean;
  tables: DbTableSchema[];
  secretsMeta: ServerSecretMeta[];
  onUpdateTables: (next: DbTableSchema[]) => void;
  onUpdateSecretsMeta: (next: ServerSecretMeta[]) => void;
  onLogActivity: (category: 'database' | 'security', title: string, detail: string) => void;
}

export const DatabaseCloudPanel: React.FC<DatabaseCloudPanelProps> = ({
  isDark,
  tables,
  secretsMeta,
  onUpdateTables,
  onUpdateSecretsMeta,
  onLogActivity,
}) => {
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id || '');
  const [subView, setSubView] = useState<'records' | 'schema' | 'sql' | 'secrets'>('records');
  const [rowSearch, setRowSearch] = useState('');

  // AI Schema Generator
  const [schemaPrompt, setSchemaPrompt] = useState('');
  const [isGeneratingSchema, setIsGeneratingSchema] = useState(false);
  const [schemaError, setSchemaError] = useState('');

  // Query runner
  const [queryCol, setQueryCol] = useState('');
  const [queryVal, setQueryVal] = useState('');

  // Modals / Inline forms
  const [showNewTable, setShowNewTable] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableDesc, setNewTableDesc] = useState('');
  const [confirmDeleteTableId, setConfirmDeleteTableId] = useState<string | null>(null);

  const [newRowJson, setNewRowJson] = useState<Record<string, string>>({});
  const [showAddRow, setShowAddRow] = useState(false);

  const [newColName, setNewColName] = useState('');
  const [newColType, setNewColType] = useState<DbColumn['type']>('TEXT');

  const [newSecretName, setNewSecretName] = useState('');
  const [newSecretPurpose, setNewSecretPurpose] = useState('');

  const activeTable = tables.find((t) => t.id === selectedTableId) || tables[0] || null;

  const surfaceClass = isDark ? 'bg-[#0e0e0e] border-[#222] text-white' : 'bg-white border-neutral-200 text-neutral-900';
  const subSurfaceClass = isDark ? 'bg-[#141414] border-[#262626]' : 'bg-neutral-50 border-neutral-200';
  const inputClass = isDark
    ? 'bg-[#090909] border-[#282828] text-white placeholder-neutral-500 focus:border-[#00ff9d]'
    : 'bg-white border-neutral-300 text-neutral-900 placeholder-neutral-400 focus:border-black';

  const handleGenerateAiSchema = async () => {
    const prompt = schemaPrompt.trim();
    if (!prompt || isGeneratingSchema) return;
    setIsGeneratingSchema(true);
    setSchemaError('');

    try {
      const res = await generateContentWithRetry({
        model: 'gemini-4-hydrogen',
        systemInstruction:
          'You are a Database Architect. Generate normalized relational table schemas as strict JSON: { "tables": [ { "name": "snake_case", "description": "...", "columns": [ { "name": "id", "type": "UUID|TEXT|INTEGER|DECIMAL|BOOLEAN|TIMESTAMP|JSONB", "primaryKey": true/false, "foreignKey": "other_table.id (optional)", "indexed": true/false } ], "rows": [ { ...sample realistic row matching columns... } ] } ] }. Keep 2-4 tables and 1-2 sample rows each.',
        contents: [{ role: 'user', parts: [{ text: `Create database tables for: ${prompt}` }] }],
        responseMimeType: 'application/json',
      });

      const cleaned = (res.text || '{}').replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      const generated: any[] = Array.isArray(parsed?.tables) ? parsed.tables : [];
      if (generated.length === 0) throw new Error('No tables returned by AI.');

      const formatted: DbTableSchema[] = generated.map((t, idx) => ({
        id: `tbl_${Date.now()}_${idx}`,
        name: String(t.name || `table_${idx + 1}`).toLowerCase().replace(/[^a-z0-9_]/g, '_'),
        description: String(t.description || 'AI-generated relational table'),
        columns: Array.isArray(t.columns)
          ? t.columns.map((c: any) => ({
              name: String(c.name || 'col').toLowerCase().replace(/[^a-z0-9_]/g, '_'),
              type: (['TEXT', 'INTEGER', 'DECIMAL', 'BOOLEAN', 'TIMESTAMP', 'JSONB', 'UUID'].includes(String(c.type).toUpperCase())
                ? String(c.type).toUpperCase()
                : 'TEXT') as DbColumn['type'],
              primaryKey: Boolean(c.primaryKey),
              foreignKey: c.foreignKey ? String(c.foreignKey) : undefined,
              indexed: Boolean(c.indexed),
            }))
          : [{ name: 'id', type: 'UUID', primaryKey: true, indexed: true }],
        rows: Array.isArray(t.rows) ? t.rows.slice(0, 10) : [],
      }));

      const merged = [...tables];
      formatted.forEach((nt) => {
        if (!merged.some((existing) => existing.name === nt.name)) {
          merged.push(nt);
        }
      });

      onUpdateTables(merged);
      setSelectedTableId(formatted[0].id);
      setSchemaPrompt('');
      onLogActivity('database', 'AI Schema Provisioned', `Added ${formatted.map((f) => f.name).join(', ')}`);
    } catch (err: any) {
      setSchemaError(err?.message || 'Could not generate schema.');
    } finally {
      setIsGeneratingSchema(false);
    }
  };

  const handleCreateTable = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = newTableName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!safeName || tables.some((t) => t.name === safeName)) return;
    const created: DbTableSchema = {
      id: `tbl_${Date.now()}`,
      name: safeName,
      description: newTableDesc.trim() || 'Custom workspace table',
      columns: [
        { name: 'id', type: 'UUID', primaryKey: true, indexed: true },
        { name: 'created_at', type: 'TIMESTAMP' },
      ],
      rows: [],
    };
    onUpdateTables([...tables, created]);
    setSelectedTableId(created.id);
    setNewTableName('');
    setNewTableDesc('');
    setShowNewTable(false);
    onLogActivity('database', 'Created DB Table', safeName);
  };

  const handleDeleteTable = (tableId: string) => {
    const target = tables.find((t) => t.id === tableId);
    const next = tables.filter((t) => t.id !== tableId);
    onUpdateTables(next);
    if (selectedTableId === tableId) {
      setSelectedTableId(next[0]?.id || '');
    }
    setConfirmDeleteTableId(null);
    if (target) onLogActivity('database', 'Deleted DB Table', target.name);
  };

  const handleAddColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable || !newColName.trim()) return;
    const colName = newColName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (activeTable.columns.some((c) => c.name === colName)) return;

    const updated = tables.map((t) =>
      t.id === activeTable.id
        ? { ...t, columns: [...t.columns, { name: colName, type: newColType }] }
        : t
    );
    onUpdateTables(updated);
    setNewColName('');
  };

  const handleInsertRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable) return;
    const row: Record<string, any> = {};
    activeTable.columns.forEach((col) => {
      const raw = (newRowJson[col.name] || '').trim();
      if (col.primaryKey && !raw) {
        row[col.name] = `rec_${Math.random().toString(36).slice(2, 8)}`;
      } else if (col.type === 'TIMESTAMP' && !raw) {
        row[col.name] = new Date().toISOString();
      } else if (col.type === 'INTEGER' || col.type === 'DECIMAL') {
        row[col.name] = raw ? Number(raw) || 0 : 0;
      } else if (col.type === 'BOOLEAN') {
        row[col.name] = raw.toLowerCase() === 'true';
      } else {
        row[col.name] = raw;
      }
    });

    onUpdateTables(
      tables.map((t) => (t.id === activeTable.id ? { ...t, rows: [row, ...t.rows] } : t))
    );
    setNewRowJson({});
    setShowAddRow(false);
    onLogActivity('database', 'Inserted Record', `Added row to ${activeTable.name}`);
  };

  const handleDeleteRow = (rowIdx: number) => {
    if (!activeTable) return;
    onUpdateTables(
      tables.map((t) =>
        t.id === activeTable.id
          ? { ...t, rows: t.rows.filter((_, idx) => idx !== rowIdx) }
          : t
      )
    );
  };

  const handleExportCsv = () => {
    if (!activeTable) return;
    const headers = activeTable.columns.map((c) => c.name);
    const lines = [
      headers.join(','),
      ...activeTable.rows.map((r) =>
        headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')
      ),
    ];
    downloadTextFile(`${activeTable.name}.csv`, lines.join('\n'));
  };

  const filteredRows = activeTable
    ? activeTable.rows.filter((row) => {
        const matchesSearch =
          !rowSearch.trim() ||
          JSON.stringify(row).toLowerCase().includes(rowSearch.trim().toLowerCase());
        const matchesQuery =
          !queryCol ||
          !queryVal.trim() ||
          String(row[queryCol] ?? '')
            .toLowerCase()
            .includes(queryVal.trim().toLowerCase());
        return matchesSearch && matchesQuery;
      })
    : [];

  const fullSql = generateSqlFromTables(tables);

  return (
    <div className="space-y-6">
      {/* AI Schema Generator Bar */}
      <div className={`rounded-xl border p-5 space-y-3 ${surfaceClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Database size={18} className="text-[#00ff9d]" /> AI Cloud & Database Management
            </h2>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
              Design relational schemas with primary/foreign keys, inspect live records, export PostgreSQL DDL, and manage server-side secrets metadata.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => downloadTextFile('schema.sql', fullSql)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${isDark ? 'border-[#333] hover:border-white' : 'border-neutral-300 hover:border-black'}`}
            >
              <Download size={13} /> Export SQL
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={schemaPrompt}
            onChange={(e) => setSchemaPrompt(e.target.value)}
            placeholder="Describe tables to generate (e.g. Subscriptions, Invoices, and Webhook Events with foreign keys)..."
            className={`flex-1 rounded-lg border px-3.5 py-2 text-xs outline-none ${inputClass}`}
          />
          <button
            onClick={handleGenerateAiSchema}
            disabled={!schemaPrompt.trim() || isGeneratingSchema}
            className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${
              isDark ? 'bg-[#00ff9d] text-black hover:bg-white' : 'bg-black text-white'
            } disabled:opacity-40`}
          >
            {isGeneratingSchema ? <RefreshCw size={13} className="animate-spin" /> : <Sparkles size={13} />}
            {isGeneratingSchema ? 'Generating Schema...' : 'AI Generate Tables'}
          </button>
        </div>
        {schemaError && <p className="text-xs text-red-400">{schemaError}</p>}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tables List */}
        <aside className={`lg:col-span-3 rounded-xl border p-4 space-y-3 ${surfaceClass}`}>
          <div className="flex items-center justify-between border-b border-neutral-800/30 pb-2">
            <span className="text-xs font-bold">Database Tables ({tables.length})</span>
            <button
              onClick={() => setShowNewTable(!showNewTable)}
              className={`flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded border ${isDark ? 'border-[#333] text-[#00ff9d]' : 'border-neutral-300'}`}
            >
              <Plus size={12} /> Table
            </button>
          </div>

          {showNewTable && (
            <form onSubmit={handleCreateTable} className={`p-3 rounded-lg border space-y-2 ${subSurfaceClass}`}>
              <input
                required
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                placeholder="table_name"
                className={`w-full rounded border px-2.5 py-1.5 text-xs outline-none ${inputClass}`}
              />
              <input
                value={newTableDesc}
                onChange={(e) => setNewTableDesc(e.target.value)}
                placeholder="Description..."
                className={`w-full rounded border px-2.5 py-1.5 text-xs outline-none ${inputClass}`}
              />
              <div className="flex justify-end gap-1.5">
                <button type="button" onClick={() => setShowNewTable(false)} className="text-xs px-2 py-1 opacity-70">Cancel</button>
                <button type="submit" className="text-xs px-2.5 py-1 rounded bg-[#00ff9d] text-black font-bold">Create</button>
              </div>
            </form>
          )}

          <div className="space-y-1.5">
            {tables.map((t) => {
              const selected = activeTable?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setSelectedTableId(t.id)}
                  className={`p-2.5 rounded-lg border cursor-pointer flex items-center justify-between text-xs transition-colors ${
                    selected
                      ? isDark ? 'bg-[#1a1a1a] border-[#00ff9d]/70' : 'bg-neutral-100 border-black'
                      : isDark ? 'bg-[#0b0b0b] border-[#222] hover:border-[#3a3a3a]' : 'bg-white border-neutral-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold truncate flex items-center gap-1.5">
                      <TableIcon size={12} className="opacity-60 shrink-0" />
                      {t.name}
                    </div>
                    <div className="text-[11px] opacity-55 tabular-nums mt-0.5">
                      {t.columns.length} cols · {t.rows.length} rows
                    </div>
                  </div>
                  {tables.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteTableId(t.id);
                      }}
                      className="opacity-45 hover:text-red-500 hover:opacity-100 p-1"
                      title="Delete table"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {confirmDeleteTableId && (
            <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-xs space-y-2">
              <p className="font-semibold text-red-400">
                Confirm destructive action: drop table & all its records?
              </p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setConfirmDeleteTableId(null)} className="px-2 py-1 rounded border border-neutral-600 text-xs">Cancel</button>
                <button onClick={() => handleDeleteTable(confirmDeleteTableId)} className="px-2.5 py-1 rounded bg-red-600 text-white font-bold text-xs">Drop Table</button>
              </div>
            </div>
          )}
        </aside>

        {/* Table & Secrets Workspace */}
        <section className={`lg:col-span-9 rounded-xl border p-5 space-y-4 ${surfaceClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/30 pb-3">
            <div>
              <h3 className="text-base font-bold font-mono">{activeTable ? activeTable.name : 'Workspace Cloud'}</h3>
              <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
                {activeTable?.description || 'Select a table or manage server secrets.'}
              </p>
            </div>
            <div className={`flex items-center p-1 rounded-lg border text-xs ${subSurfaceClass}`}>
              {[
                { id: 'records', label: 'Records' },
                { id: 'schema', label: 'Schema & Keys' },
                { id: 'sql', label: 'SQL DDL' },
                { id: 'secrets', label: 'Secrets Vault' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setSubView(tab.id as any)}
                  className={`px-3 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    subView === tab.id
                      ? isDark ? 'bg-white text-black' : 'bg-black text-white'
                      : 'opacity-65 hover:opacity-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {subView === 'records' && activeTable && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    value={rowSearch}
                    onChange={(e) => setRowSearch(e.target.value)}
                    placeholder="Filter records..."
                    className={`rounded-lg border px-3 py-1.5 outline-none ${inputClass}`}
                  />
                  <select
                    value={queryCol}
                    onChange={(e) => setQueryCol(e.target.value)}
                    className={`rounded-lg border px-2.5 py-1.5 outline-none ${inputClass}`}
                  >
                    <option value="">All columns</option>
                    {activeTable.columns.map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                  {queryCol && (
                    <input
                      value={queryVal}
                      onChange={(e) => setQueryVal(e.target.value)}
                      placeholder={`WHERE ${queryCol} contains...`}
                      className={`rounded-lg border px-2.5 py-1.5 outline-none ${inputClass}`}
                    />
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportCsv}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}
                  >
                    Export CSV
                  </button>
                  <button
                    onClick={() => setShowAddRow(!showAddRow)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
                  >
                    <Plus size={12} /> Insert Row
                  </button>
                </div>
              </div>

              {showAddRow && (
                <form onSubmit={handleInsertRow} className={`rounded-lg border p-4 space-y-3 ${subSurfaceClass}`}>
                  <div className="text-xs font-bold">New Record in {activeTable.name}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
                    {activeTable.columns.map((col) => (
                      <div key={col.name}>
                        <label className="block opacity-70 mb-1 font-mono">{col.name} ({col.type})</label>
                        <input
                          value={newRowJson[col.name] || ''}
                          onChange={(e) => setNewRowJson({ ...newRowJson, [col.name]: e.target.value })}
                          placeholder={col.primaryKey || col.type === 'TIMESTAMP' ? 'Auto-generated if blank' : `Enter ${col.name}`}
                          className={`w-full rounded border px-2.5 py-1.5 outline-none ${inputClass}`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowAddRow(false)} className="px-3 py-1.5 text-xs opacity-70">Cancel</button>
                    <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#00ff9d] text-black text-xs font-bold">Save Record</button>
                  </div>
                </form>
              )}

              <div className={`rounded-lg border overflow-x-auto ${subSurfaceClass}`}>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-800/40 font-mono">
                    <tr>
                      {activeTable.columns.map((col) => (
                        <th key={col.name} className="p-3 whitespace-nowrap">
                          {col.name}
                          {col.primaryKey ? ' (PK)' : col.foreignKey ? ' (FK)' : ''}
                        </th>
                      ))}
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/30">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={activeTable.columns.length + 1} className="p-6 text-center opacity-60">
                          No matching records in {activeTable.name}.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-white/5">
                          {activeTable.columns.map((col) => (
                            <td key={col.name} className="p-3 font-mono tabular-nums max-w-[220px] truncate">
                              {String(row[col.name] ?? '')}
                            </td>
                          ))}
                          <td className="p-3 text-right">
                            <button
                              onClick={() => handleDeleteRow(idx)}
                              className="text-neutral-500 hover:text-red-500"
                              title="Delete row"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {subView === 'schema' && activeTable && (
            <div className="space-y-4">
              <div className={`rounded-lg border overflow-x-auto ${subSurfaceClass}`}>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-800/40">
                    <tr>
                      <th className="p-3">Column</th>
                      <th className="p-3">Data Type</th>
                      <th className="p-3">Constraints & Relations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/30 font-mono">
                    {activeTable.columns.map((col) => (
                      <tr key={col.name}>
                        <td className="p-3 font-semibold">{col.name}</td>
                        <td className="p-3 opacity-80">{col.type}</td>
                        <td className="p-3 opacity-75">
                          {[
                            col.primaryKey ? 'PRIMARY KEY' : '',
                            col.foreignKey ? `REFERENCES ${col.foreignKey}` : '',
                            col.indexed ? 'INDEXED' : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Standard'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form onSubmit={handleAddColumn} className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="new_column_name"
                  className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
                <select
                  value={newColType}
                  onChange={(e) => setNewColType(e.target.value as any)}
                  className={`rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                >
                  {['TEXT', 'INTEGER', 'DECIMAL', 'BOOLEAN', 'TIMESTAMP', 'JSONB', 'UUID'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <button type="submit" className={`px-4 py-2 rounded-lg font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}>
                  Add Column
                </button>
              </form>
            </div>
          )}

          {subView === 'sql' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="opacity-70">PostgreSQL DDL for all workspace tables</span>
                <button onClick={() => copyToClipboard(fullSql)} className="flex items-center gap-1 hover:text-[#00ff9d]">
                  <Copy size={12} /> Copy SQL
                </button>
              </div>
              <pre className={`rounded-lg border p-4 text-xs font-mono overflow-x-auto max-h-96 ${subSurfaceClass}`}>
                {fullSql}
              </pre>
            </div>
          )}

          {subView === 'secrets' && (
            <div className="space-y-4">
              <div className={`rounded-lg border p-4 text-xs flex items-start gap-3 ${subSurfaceClass}`}>
                <ShieldCheck size={18} className="text-[#00ff9d] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Server-Side Secrets Policy</div>
                  <p className="opacity-75 mt-1">
                    Secret keys live exclusively in server environment variables (`Settings &gt; Secrets`). This registry documents required keys for exports and `.env.example` generation without storing or exposing secret values in browser code.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {secretsMeta.map((sec) => (
                  <div key={sec.id} className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${subSurfaceClass}`}>
                    <div>
                      <div className="font-mono font-bold flex items-center gap-1.5">
                        <Key size={12} className="text-[#00ff9d]" /> {sec.keyName}
                      </div>
                      <div className="opacity-70 mt-0.5">{sec.purpose} · {sec.scope}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          onUpdateSecretsMeta(
                            secretsMeta.map((s) => (s.id === sec.id ? { ...s, configuredInEnv: !s.configuredInEnv } : s))
                          )
                        }
                        className={`px-2.5 py-1 rounded border text-xs font-semibold ${
                          sec.configuredInEnv ? 'border-emerald-500/40 text-emerald-400' : 'border-amber-500/40 text-amber-400'
                        }`}
                      >
                        {sec.configuredInEnv ? 'Marked Ready' : 'Pending Setup'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <input
                  value={newSecretName}
                  onChange={(e) => setNewSecretName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'))}
                  placeholder="KEY_NAME (e.g. SENDGRID_API_KEY)"
                  className={`rounded-lg border px-3 py-2 font-mono outline-none ${inputClass}`}
                />
                <input
                  value={newSecretPurpose}
                  onChange={(e) => setNewSecretPurpose(e.target.value)}
                  placeholder="Server-side purpose..."
                  className={`flex-1 rounded-lg border px-3 py-2 outline-none ${inputClass}`}
                />
                <button
                  onClick={() => {
                    if (!newSecretName.trim()) return;
                    onUpdateSecretsMeta([
                      ...secretsMeta,
                      {
                        id: `sec_${Date.now()}`,
                        keyName: newSecretName.trim(),
                        purpose: newSecretPurpose.trim() || 'Server-side integration credential',
                        scope: 'server-only',
                        configuredInEnv: false,
                      },
                    ]);
                    setNewSecretName('');
                    setNewSecretPurpose('');
                  }}
                  className={`px-4 py-2 rounded-lg font-bold ${isDark ? 'bg-[#00ff9d] text-black' : 'bg-black text-white'}`}
                >
                  Register Key
                </button>
                <button
                  onClick={() =>
                    downloadTextFile(
                      '.env.example',
                      secretsMeta.map((s) => `# ${s.purpose}\n${s.keyName}=`).join('\n\n')
                    )
                  }
                  className={`px-3 py-2 rounded-lg border font-medium ${isDark ? 'border-[#333]' : 'border-neutral-300'}`}
                >
                  <Play size={11} className="inline mr-1" /> Download .env.example
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
