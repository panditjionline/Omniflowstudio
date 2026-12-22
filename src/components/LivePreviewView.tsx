import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Monitor,
  RefreshCw,
  Smartphone,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  bundleWorkspaceToHtml,
  detectPreviewMode,
  isNoisyThirdPartyConsoleMessage,
} from '../services/previewBundler';
import { ConsoleEntry, VirtualFile } from '../types/studio';
import { QuickHelpButton } from './QuickHelpButton';

interface LivePreviewViewProps {
  files: VirtualFile[];
  consoleEntries: ConsoleEntry[];
  onAppendConsole: (entry: ConsoleEntry) => void;
  onClearConsole: () => void;
  onFixErrorsWithAi: () => void;
  isFixing: boolean;
  revision: number;
}

export function LivePreviewView({
  files,
  consoleEntries,
  onAppendConsole,
  onClearConsole,
  onFixErrorsWithAi,
  isFixing,
  revision,
}: LivePreviewViewProps) {
  const [viewport, setViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [consoleOpen, setConsoleOpen] = useState(true);

  const activeNonce = useMemo(
    () => `of_${revision}_${reloadNonce}_${Math.random().toString(36).slice(2, 8)}`,
    [revision, reloadNonce],
  );

  const previewMode = useMemo(() => detectPreviewMode(files), [files]);

  const srcDoc = useMemo(
    () => bundleWorkspaceToHtml(files, { includeConsoleBridge: true, nonce: activeNonce }),
    [files, activeNonce],
  );

  // Listen strictly to messages matching our per-render nonce & filter third-party CDN noise
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            __omniflowPreview?: boolean;
            nonce?: string;
            level?: ConsoleEntry['level'];
            message?: string;
            line?: number;
            timestamp?: number;
          }
        | null;

      if (!data || !data.__omniflowPreview || data.nonce !== activeNonce) return;

      const level: ConsoleEntry['level'] = data.level || 'log';
      const message = typeof data.message === 'string' ? data.message : String(data.message);
      if (isNoisyThirdPartyConsoleMessage(message, level)) return;

      onAppendConsole({
        id: `con_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        level,
        message,
        line: data.line,
        timestamp: data.timestamp || Date.now(),
      });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [activeNonce, onAppendConsole]);

  const errorCount = consoleEntries.filter((e) => e.level === 'error').length;

  const handleReload = () => {
    onClearConsole();
    setReloadNonce((n) => n + 1);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950">
      {/* Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950 px-3.5 py-2">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              viewport === 'mobile'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Mobile 390px</span>
          </button>
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              viewport === 'desktop'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>Desktop</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {errorCount > 0 && (
            <button
              type="button"
              onClick={onFixErrorsWithAi}
              disabled={isFixing}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-500 px-3 text-xs font-semibold text-zinc-950 transition-colors hover:bg-rose-400 disabled:opacity-50 whitespace-nowrap"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>{isFixing ? 'Fixing...' : 'Fix Error with AI'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleReload}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
            title="Reload preview sandbox"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reload</span>
          </button>
          <QuickHelpButton topic="preview" size="sm" />
        </div>
      </div>

      {/* Sandboxed Preview Stage */}
      <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto bg-zinc-900/35 p-3 sm:p-4">
        <div
          className={`flex h-full flex-col overflow-hidden rounded-xl border border-zinc-800 bg-white transition-all ${
            viewport === 'mobile' ? 'w-full max-w-[390px]' : 'w-full'
          }`}
        >
          {/* Strictly isolated sandbox (no allow-same-origin) so preview code cannot access API keys in localStorage */}
          <iframe
            key={activeNonce}
            title="OmniFlow Live Preview Sandbox"
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-modals allow-forms"
            className="h-full w-full flex-1 border-0 bg-white"
          />
        </div>
      </div>

      {/* Built-in Console Log Viewer */}
      <section className="shrink-0 border-t border-zinc-800 bg-zinc-950">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <button
            type="button"
            onClick={() => setConsoleOpen((o) => !o)}
            className="flex min-h-[36px] items-center gap-2 text-xs font-medium text-zinc-300 hover:text-zinc-100"
          >
            <Terminal className="h-3.5 w-3.5 text-zinc-400" />
            <span>Console</span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className="font-mono tabular-nums text-zinc-500">
              {consoleEntries.length} logs
            </span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            {errorCount > 0 ? (
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-rose-400">
                <AlertCircle className="h-3.5 w-3.5" />
                {errorCount} {errorCount === 1 ? 'error' : 'errors'}
              </span>
            ) : (
              <span className="font-mono tabular-nums text-emerald-400">0 errors</span>
            )}
            <span aria-hidden="true" className="hidden text-zinc-600 sm:inline">
              ·
            </span>
            <span className="hidden font-mono text-[11px] text-zinc-400 sm:inline">
              {previewMode === 'esm_ts' ? 'ESM/TS Bundler' : 'Native Static HTML/JS'}
            </span>
            {consoleOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-zinc-500" />
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {errorCount > 0 && (
              <button
                type="button"
                onClick={onFixErrorsWithAi}
                disabled={isFixing}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-emerald-500 px-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
              >
                <Wrench className="h-3 w-3" />
                <span>Fix Error with AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearConsole}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-900 hover:text-zinc-200"
              title="Clear console"
              aria-label="Clear console"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {consoleOpen && (
          <div className="max-h-40 overflow-y-auto border-t border-zinc-800/80 bg-zinc-950 px-3.5 py-2 font-mono text-xs">
            {consoleEntries.length === 0 ? (
              <p className="py-2 text-zinc-500">No console output yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {consoleEntries.map((entry) => {
                  const time = new Date(entry.timestamp).toLocaleTimeString([], {
                    hour12: false,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  const levelStyle =
                    entry.level === 'error'
                      ? 'text-rose-400'
                      : entry.level === 'warn'
                        ? 'text-amber-300'
                        : 'text-zinc-300';
                  return (
                    <li
                      key={entry.id}
                      className="flex items-start gap-2.5 border-b border-zinc-900 pb-1 last:border-b-0"
                    >
                      <span className="shrink-0 tabular-nums text-zinc-600">{time}</span>
                      <span
                        className={`shrink-0 uppercase ${
                          entry.level === 'error'
                            ? 'text-rose-400'
                            : entry.level === 'warn'
                              ? 'text-amber-400'
                              : 'text-zinc-500'
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className={`min-w-0 flex-1 break-words ${levelStyle}`}>
                        {entry.message}
                        {typeof entry.line === 'number' && (
                          <span className="ml-2 text-zinc-500">(line {entry.line})</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
