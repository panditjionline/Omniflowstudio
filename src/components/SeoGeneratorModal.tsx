import { AlertCircle, CheckCircle2, FileCode2, Globe, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { generateAndValidateSeo } from '../services/toolEngine';
import { SchemaEntityType, SeoFormState } from '../types/studio';
import { CodeBlock } from './CodeBlock';

interface SeoGeneratorModalProps {
  open: boolean;
  form: SeoFormState;
  onChange: (next: SeoFormState) => void;
  onClose: () => void;
  onApplyToWorkspace: (bundle: {
    jsonLd: string;
    metaTags: string;
    sitemapXml: string;
    robotsTxt: string;
    injectIntoIndexHtml: boolean;
  }) => void;
}

type OutputView = 'meta' | 'jsonld' | 'sitemap' | 'robots';

const SCHEMA_TYPES: SchemaEntityType[] = [
  'WebApplication',
  'SoftwareApplication',
  'Article',
  'Product',
  'Organization',
  'FAQPage',
];

export function SeoGeneratorModal({
  open,
  form,
  onChange,
  onClose,
  onApplyToWorkspace,
}: SeoGeneratorModalProps) {
  const [outputTab, setOutputTab] = useState<OutputView>('meta');
  const [injectIntoIndex, setInjectIntoIndex] = useState(true);
  const [appliedBanner, setAppliedBanner] = useState(false);

  const result = useMemo(() => generateAndValidateSeo(form), [form]);

  if (!open) return null;

  const updateField = <K extends keyof SeoFormState>(key: K, value: SeoFormState[K]) => {
    onChange({ ...form, [key]: value });
  };

  const handleApply = () => {
    onApplyToWorkspace({
      jsonLd: result.jsonLd,
      metaTags: result.metaTags,
      sitemapXml: result.sitemapXml,
      robotsTxt: result.robotsTxt,
      injectIntoIndexHtml: injectIntoIndex,
    });
    setAppliedBanner(true);
    window.setTimeout(() => setAppliedBanner(false), 2400);
  };

  const activeSnippet =
    outputTab === 'meta'
      ? { code: result.metaTags, lang: 'html', file: 'seo-head-tags.html' }
      : outputTab === 'jsonld'
        ? { code: result.jsonLd, lang: 'json', file: 'schema.json' }
        : outputTab === 'sitemap'
          ? { code: result.sitemapXml, lang: 'xml', file: 'sitemap.xml' }
          : { code: result.robotsTxt, lang: 'text', file: 'robots.txt' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seo-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-zinc-800 bg-zinc-950 sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-zinc-800 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Globe className="h-4.5 w-4.5 shrink-0 text-emerald-400" />
            <h2 id="seo-modal-title" className="truncate text-base font-semibold text-zinc-100">
              SEO & Structured Data Generator
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
            aria-label="Close SEO Generator"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-5 lg:grid-cols-2">
          {/* Left: Form */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Site / App Name</span>
                <input
                  type="text"
                  value={form.siteName}
                  onChange={(e) => updateField('siteName', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  placeholder="My Web App"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Schema.org Type</span>
                <select
                  value={form.schemaType}
                  onChange={(e) => updateField('schemaType', e.target.value as SchemaEntityType)}
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {SCHEMA_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-400">Page Title</span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {form.pageTitle.trim().length} / 60 chars
                </span>
              </div>
              <input
                type="text"
                value={form.pageTitle}
                onChange={(e) => updateField('pageTitle', e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-400">Meta Description</span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {form.description.trim().length} / 160 chars
                </span>
              </div>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Canonical URL</span>
                <input
                  type="url"
                  value={form.canonicalUrl}
                  onChange={(e) => updateField('canonicalUrl', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  placeholder="https://example.com/"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">OG Image URL</span>
                <input
                  type="url"
                  value={form.ogImageUrl}
                  onChange={(e) => updateField('ogImageUrl', e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  placeholder="https://example.com/og.png"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Sitemap Routes (one per line)</span>
                <textarea
                  rows={3}
                  value={form.sitemapPaths}
                  onChange={(e) => updateField('sitemapPaths', e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Robots Disallow Paths</span>
                <textarea
                  rows={3}
                  value={form.disallowPaths}
                  onChange={(e) => updateField('disallowPaths', e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 p-2.5 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-1 text-sm text-zinc-300">
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.allowAllRobots}
                  onChange={(e) => updateField('allowAllRobots', e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-emerald-500"
                />
                <span>Allow search indexing</span>
              </label>
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={injectIntoIndex}
                  onChange={(e) => setInjectIntoIndex(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-emerald-500"
                />
                <span>Inject meta & JSON-LD into index.html</span>
              </label>
            </div>
          </div>

          {/* Right: Validation & Output */}
          <div className="flex flex-col space-y-4">
            {/* Validation status */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  {result.valid ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span className="text-emerald-400">Valid Schema & SEO Markup</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-4 w-4 text-rose-400" />
                      <span className="text-rose-400">Validation Issues Found</span>
                    </>
                  )}
                </div>
                <span className="font-mono text-xs tabular-nums text-zinc-500">
                  {result.errors.length} err · {result.warnings.length} warn
                </span>
              </div>

              {(result.errors.length > 0 || result.warnings.length > 0) && (
                <ul className="mt-2.5 space-y-1 text-xs">
                  {result.errors.map((err, i) => (
                    <li key={`e-${i}`} className="text-rose-300">
                      Error: {err}
                    </li>
                  ))}
                  {result.warnings.map((warn, i) => (
                    <li key={`w-${i}`} className="text-amber-300">
                      Advisory: {warn}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Segmented output selector */}
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-zinc-900 p-1">
              {(
                [
                  { id: 'meta', label: 'Meta Tags' },
                  { id: 'jsonld', label: 'JSON-LD' },
                  { id: 'sitemap', label: 'Sitemap' },
                  { id: 'robots', label: 'Robots' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOutputTab(tab.id)}
                  className={`min-h-[38px] rounded-md px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    outputTab === tab.id
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1">
              <CodeBlock
                code={activeSnippet.code}
                language={activeSnippet.lang}
                filename={activeSnippet.file}
              />
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-zinc-900/50 px-5 py-3.5">
          <div className="text-xs text-zinc-400">
            {appliedBanner ? (
              <span className="font-medium text-emerald-400">
                Saved schema.json, sitemap.xml, robots.txt{injectIntoIndex ? ' & updated index.html' : ''}.
              </span>
            ) : (
              <span>Writes schema.json, sitemap.xml, and robots.txt directly to your workspace.</span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-lg border border-zinc-800 px-4 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-900 whitespace-nowrap"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!result.valid}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <FileCode2 className="h-4 w-4" />
              <span>Save to Workspace</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
