export interface SandboxFile {
  name: string;
  content: string;
}

const WEB_LANGUAGES = new Set(['html', 'web', 'javascript-web']);

export function isWebSandboxLanguage(language: string): boolean {
  return WEB_LANGUAGES.has((language || '').toLowerCase());
}

export function normalizeSandboxFilePath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^[./\\]+/, '')
    .replace(/\\/g, '/');
}

function stripOuterCodeFence(rawContent: string, fileName?: string): string {
  let cleaned = rawContent.replace(/\[ALLOW_ZIP_DOWNLOAD\]/gi, '').trim();

  // Case 1: Content is strictly or predominantly wrapped in a fenced markdown block (possibly with leading/trailing notes)
  const embeddedFenceMatch = cleaned.match(/^[^\n`]{0,180}\r?\n?```[a-z0-9#+\-._]*[ \t]*\r?\n([\s\S]*?)\r?\n?```[\s\S]*$/i);
  if (embeddedFenceMatch && embeddedFenceMatch[1]?.trim()) {
    return embeddedFenceMatch[1].trim();
  }

  const singleFenceMatch = cleaned.match(/^```[a-z0-9#+\-._]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/i);
  if (singleFenceMatch) {
    return singleFenceMatch[1].trim();
  }

  // Case 2: Unfenced HTML block with trailing markdown notes after </html>
  if (fileName && /\.html?$/i.test(fileName)) {
    const htmlCloseIdx = cleaned.search(/<\/html>/i);
    if (htmlCloseIdx !== -1) {
      return cleaned.slice(0, htmlCloseIdx + 7).trim();
    }
  }

  // Case 3: Unfenced code block followed by Markdown horizontal rule or commentary heading
  const trailingCommentaryMatch = cleaned.match(/\r?\n---\s*\r?\n(?:###|\*\*|Here(?:'s| is)|Summary|Changes|Notes|What changed)/i);
  if (trailingCommentaryMatch && trailingCommentaryMatch.index !== undefined) {
    return cleaned.slice(0, trailingCommentaryMatch.index).trim();
  }

  return cleaned;
}

/**
 * Extracts multi-file blocks formatted with [FILE: path/to/file.ext] markers.
 * Handles both raw content after the header and markdown-fenced blocks inside each marker,
 * while discarding trailing prose commentary.
 */
export function parseSandboxFileBlocks(aiText: string): SandboxFile[] {
  if (!aiText) return [];

  const fileHeaderRegex = /^\[FILE:\s*([^\]]+?)\][ \t]*\r?$/gim;
  const matches: Array<{ name: string; headerEnd: number; headerStart: number }> = [];

  let match: RegExpExecArray | null;
  while ((match = fileHeaderRegex.exec(aiText)) !== null) {
    const normalized = normalizeSandboxFilePath(match[1]);
    if (normalized) {
      matches.push({
        name: normalized,
        headerStart: match.index,
        headerEnd: match.index + match[0].length,
      });
    }
  }

  if (matches.length === 0) return [];

  const fileMap = new Map<string, string>();
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].headerEnd;
    const end = i + 1 < matches.length ? matches[i + 1].headerStart : aiText.length;
    const rawSlice = aiText.slice(start, end);
    const cleaned = stripOuterCodeFence(rawSlice, matches[i].name);
    fileMap.set(matches[i].name, cleaned);
  }

  return Array.from(fileMap.entries()).map(([name, content]) => ({ name, content }));
}

export function extractPrimaryCodeBlock(aiText: string, languageHint?: string): string | null {
  if (!aiText) return null;

  const langPattern = languageHint
    ? `(?:${languageHint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|html|javascript|js|jsx|typescript|ts|tsx|css|python|py|java|cpp|c\\+\\+|csharp|c#|rust|go|sql|php|ruby|bash|sh)?`
    : `[a-z0-9#+\\-._]*`;

  const fenceRegex = new RegExp(`\`\`\`${langPattern}[ \\t]*\\r?\\n([\\s\\S]*?)\`\`\``, 'gi');
  const blocks: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(aiText)) !== null) {
    if (m[1] && m[1].trim()) {
      blocks.push(m[1].trim());
    }
  }

  if (blocks.length > 0) {
    // Prefer largest meaningful block or join? For single-file sandbox updates, return largest HTML/full block
    const htmlBlock = blocks.find((b) => /<!doctype\s+html|<html[\s>]/i.test(b));
    if (htmlBlock) return htmlBlock;
    return blocks.reduce((best, cur) => (cur.length > best.length ? cur : best), blocks[0]);
  }

  // Fallback: raw HTML response without markdown fences
  const htmlMatch = aiText.match(/(<!doctype\s+html[\s\S]*<\/html>|<html[\s\S]*<\/html>)/i);
  if (htmlMatch) return htmlMatch[1].trim();

  return null;
}

export function mergeSandboxFiles(
  existingFiles: SandboxFile[],
  incomingFiles: SandboxFile[],
  activeFile: string
): {
  files: SandboxFile[];
  nextActiveFile: string;
  nextContent: string;
} {
  if (incomingFiles.length === 0) {
    const current = existingFiles.find((f) => f.name === activeFile) || existingFiles[0];
    return {
      files: existingFiles,
      nextActiveFile: current?.name || 'index.html',
      nextContent: current?.content || '',
    };
  }

  const normalizedIncoming = incomingFiles.map((f) => ({
    name: normalizeSandboxFilePath(f.name),
    content: f.content,
  }));

  const hasExistingContent = existingFiles.some((f) => f.content.trim().length > 0);
  const incomingHasIndex = normalizedIncoming.some((f) => f.name.toLowerCase() === 'index.html');

  let merged: SandboxFile[];
  if (!hasExistingContent || (incomingHasIndex && normalizedIncoming.length >= 2)) {
    merged = normalizedIncoming;
  } else {
    const map = new Map<string, SandboxFile>();
    existingFiles.forEach((f) => {
      const norm = normalizeSandboxFilePath(f.name);
      if (norm) map.set(norm, { name: norm, content: f.content });
    });
    normalizedIncoming.forEach((f) => {
      if (f.name) map.set(f.name, f);
    });
    merged = Array.from(map.values());
  }

  const indexFile =
    merged.find((f) => f.name.toLowerCase() === 'index.html') ||
    merged.find((f) => f.name.toLowerCase().endsWith('.html'));

  const matchingActive = merged.find((f) => f.name === activeFile);
  const firstIncomingInMerged = merged.find((f) => f.name === normalizedIncoming[0]?.name);
  const incomingTouchedActive = normalizedIncoming.some((f) => f.name === activeFile);

  const chosen = incomingHasIndex
    ? (incomingTouchedActive && matchingActive ? matchingActive : indexFile || firstIncomingInMerged || merged[0])
    : (firstIncomingInMerged || matchingActive || indexFile || merged[0]);

  return {
    files: merged,
    nextActiveFile: chosen.name,
    nextContent: chosen.content,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripInjectedAssetReferences(html: string, injectedFileNames: string[]): string {
  let result = html;
  for (const fullPath of injectedFileNames) {
    const baseName = fullPath.split('/').pop() || fullPath;
    const candidates = Array.from(
      new Set([fullPath, `./${fullPath}`, `/${fullPath}`, baseName, `./${baseName}`, `/${baseName}`])
    );

    for (const candidate of candidates) {
      const escaped = escapeRegex(candidate);
      if (fullPath.toLowerCase().endsWith('.css')) {
        result = result.replace(
          new RegExp(`<link[^>]*href=["']${escaped}(?:\\?[^"']*)?["'][^>]*>\\s*`, 'gi'),
          ''
        );
      } else if (/\.(js|mjs|ts|tsx|jsx)$/i.test(fullPath)) {
        result = result.replace(
          new RegExp(`<script[^>]*src=["']${escaped}(?:\\?[^"']*)?["'][^>]*>\\s*<\\/script>\\s*`, 'gi'),
          ''
        );
      }
    }
  }
  return result;
}

function escapeScriptClose(code: string): string {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

function buildBridgeScript(): string {
  return `<script data-xer0-bridge="true">
(function() {
  if (window.__xer0ConsoleBridgeInstalled) return;
  window.__xer0ConsoleBridgeInstalled = true;

  var storageFallback = {};
  window.Xer0Storage = {
    get: function(key, fallback) {
      try {
        var raw = window.localStorage.getItem('xer0_sb_' + key);
        return raw !== null ? JSON.parse(raw) : fallback;
      } catch (e) {
        return Object.prototype.hasOwnProperty.call(storageFallback, key) ? storageFallback[key] : fallback;
      }
    },
    set: function(key, value) {
      storageFallback[key] = value;
      try { window.localStorage.setItem('xer0_sb_' + key, JSON.stringify(value)); } catch (e) {}
    },
    remove: function(key) {
      delete storageFallback[key];
      try { window.localStorage.removeItem('xer0_sb_' + key); } catch (e) {}
    }
  };

  function safeSerialize(arg) {
    if (arg === undefined) return 'undefined';
    if (arg === null) return 'null';
    if (typeof arg === 'string') return arg;
    if (typeof arg === 'number' || typeof arg === 'boolean') return String(arg);
    if (arg instanceof Error) return (arg.name ? arg.name + ': ' : '') + arg.message;
    try {
      return JSON.stringify(arg, null, 2);
    } catch (e) {
      return String(arg);
    }
  }

  function postToParent(level, args) {
    try {
      var text = Array.prototype.slice.call(args).map(safeSerialize).join(' ');
      window.parent.postMessage({ __xer0Sandbox: true, level: level, text: text }, '*');
    } catch (e) {}
  }

  ['log', 'info', 'warn', 'error'].forEach(function(method) {
    var orig = console[method];
    console[method] = function() {
      postToParent(method === 'error' ? 'error' : method === 'warn' ? 'warn' : 'log', arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });

  window.addEventListener('error', function(event) {
    var loc = event.lineno ? ' (line ' + event.lineno + ')' : '';
    postToParent('error', [(event.message || 'Runtime error') + loc]);
  });

  window.addEventListener('unhandledrejection', function(event) {
    postToParent('error', ['Unhandled Promise Rejection: ' + safeSerialize(event.reason)]);
  });

  window.addEventListener('message', function(event) {
    if (!event.data || event.data.type !== 'XER0_EVAL') return;
    try {
      var res = (0, eval)(String(event.data.code || ''));
      if (res !== undefined) postToParent('log', [res]);
    } catch (err) {
      postToParent('error', [err]);
    }
  });
})();
</script>`;
}

export function buildSandboxPreviewHtml(params: {
  ideFiles: SandboxFile[];
  activeContent: string;
  canvasLanguage: string;
  sessionAssets: Record<string, string>;
}): string {
  const { ideFiles, activeContent, canvasLanguage, sessionAssets } = params;
  const lang = (canvasLanguage || '').toLowerCase();

  const assetsScript = `<script>window.Xer0Assets = ${JSON.stringify(sessionAssets || {})};</script>`;
  const bridgeScript = buildBridgeScript();
  const headInjection = `${assetsScript}\n${bridgeScript}`;

  if (!isWebSandboxLanguage(lang) && !/<html|<!doctype/i.test(activeContent)) {
    return activeContent;
  }

  const htmlCandidate =
    ideFiles.find((f) => f.name.toLowerCase() === 'index.html') ||
    ideFiles.find((f) => f.name.toLowerCase().endsWith('.html'));

  let htmlContent = (htmlCandidate?.content || '').trim() ? htmlCandidate!.content : activeContent;

  if (!htmlContent.trim()) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8" />${headInjection}</head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#666;font-family:system-ui,sans-serif;">Workspace empty — write code or prompt the AI to generate an app.</body></html>`;
  }

  const extraFiles = ideFiles.filter((f) => {
    const n = f.name.toLowerCase();
    return n !== (htmlCandidate?.name || 'index.html').toLowerCase() && f.content.trim().length > 0;
  });

  const cssBlocks: string[] = [];
  const jsBlocks: string[] = [];
  const injectedNames: string[] = [];

  for (const file of extraFiles) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.css')) {
      injectedNames.push(file.name);
      cssBlocks.push(`<style data-xer0-file="${file.name}">\n${file.content}\n</style>`);
    } else if (/\.(js|mjs)$/i.test(lower)) {
      injectedNames.push(file.name);
      const isModule = /^\s*(import|export)\s/m.test(file.content);
      jsBlocks.push(
        `<script${isModule ? ' type="module"' : ''} data-xer0-file="${file.name}">\n${escapeScriptClose(file.content)}\n</script>`
      );
    }
  }

  if (injectedNames.length > 0) {
    htmlContent = stripInjectedAssetReferences(htmlContent, injectedNames);
  }

  const styleSection = cssBlocks.length > 0 ? `\n${cssBlocks.join('\n')}` : '';
  const scriptSection = jsBlocks.length > 0 ? `\n${jsBlocks.join('\n')}` : '';

  if (/<head[^>]*>/i.test(htmlContent)) {
    htmlContent = htmlContent.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}${styleSection}`);
  } else if (/<html[^>]*>/i.test(htmlContent)) {
    htmlContent = htmlContent.replace(/<html([^>]*)>/i, `<html$1>\n<head>${headInjection}${styleSection}</head>`);
  } else {
    htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8" />${headInjection}${styleSection}</head><body>${htmlContent}</body></html>`;
  }

  if (scriptSection) {
    if (/<\/body>/i.test(htmlContent)) {
      htmlContent = htmlContent.replace(/<\/body>/i, `${scriptSection}\n</body>`);
    } else {
      htmlContent += scriptSection;
    }
  }

  return htmlContent;
}
