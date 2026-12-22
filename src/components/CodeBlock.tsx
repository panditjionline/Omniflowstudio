import { Check, Copy, Download, FilePlus2 } from 'lucide-react';
import { useState } from 'react';
import { triggerFileDownload } from '../services/storage';

interface CodeBlockProps {
  code: string;
  language?: string;
  filename?: string;
  onSaveToWorkspace?: (filename: string, code: string) => void;
}

function guessExtension(language?: string): string {
  switch ((language || '').toLowerCase()) {
    case 'html':
      return 'html';
    case 'css':
      return 'css';
    case 'js':
    case 'javascript':
      return 'js';
    case 'ts':
    case 'typescript':
      return 'ts';
    case 'json':
    case 'jsonld':
      return 'json';
    case 'xml':
      return 'xml';
    case 'svg':
      return 'svg';
    case 'md':
    case 'markdown':
      return 'md';
    default:
      return 'txt';
  }
}

export function CodeBlock({
  code,
  language = 'text',
  filename,
  onSaveToWorkspace,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const lineCount = code.split('\n').length;
  const resolvedName = filename || `snippet.${guessExtension(language)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    triggerFileDownload(resolvedName, code);
  };

  const handleSave = () => {
    if (!onSaveToWorkspace) return;
    onSaveToWorkspace(resolvedName, code);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-900/70 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
          <span className="truncate font-mono font-medium text-zinc-300">
            {filename || language}
          </span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0 font-mono tabular-nums text-zinc-500">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {onSaveToWorkspace && (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 whitespace-nowrap"
              title="Save snippet into workspace"
            >
              {saved ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Saved</span>
                </>
              ) : (
                <>
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Save</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 whitespace-nowrap"
            title="Copy code"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 whitespace-nowrap"
            title={`Download ${resolvedName}`}
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Download</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <pre className="p-3.5 font-mono text-[12.5px] leading-relaxed text-zinc-200">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
