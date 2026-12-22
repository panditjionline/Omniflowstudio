import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  Globe,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { InstalledDesktopApp, WindowsProfileData } from '../../services/windowsProfileStore';

export interface CuratedStoreApp {
  id: string;
  name: string;
  icon: string;
  url: string;
  category: 'Dev & Design' | 'AI & Knowledge' | 'Productivity' | 'x86 VM Tools';
  description: string;
  launchTarget: 'browser' | 'x86_vm';
  accentClass: string;
}

export const CURATED_STORE_CATALOG: CuratedStoreApp[] = [
  {
    id: 'store_vscode_web',
    name: 'VS Code Web',
    icon: '💻',
    url: 'https://vscode.dev',
    category: 'Dev & Design',
    description: 'Full desktop-grade Visual Studio Code editor directly in your browser.',
    launchTarget: 'browser',
    accentClass: 'from-sky-500/20 to-blue-600/20 border-sky-500/35 text-sky-300',
  },
  {
    id: 'store_photopea',
    name: 'Photopea Image Editor',
    icon: '🎨',
    url: 'https://www.photopea.com',
    category: 'Dev & Design',
    description: 'Advanced Photoshop-class editor supporting PSD, AI, Sketch, PNG & RAW.',
    launchTarget: 'browser',
    accentClass: 'from-emerald-500/20 to-teal-600/20 border-emerald-500/35 text-emerald-300',
  },
  {
    id: 'store_excalidraw',
    name: 'Excalidraw',
    icon: '📐',
    url: 'https://excalidraw.com',
    category: 'Dev & Design',
    description: 'Virtual hand-drawn whiteboard for architecture diagrams and wireframes.',
    launchTarget: 'browser',
    accentClass: 'from-indigo-500/20 to-violet-600/20 border-indigo-500/35 text-indigo-300',
  },
  {
    id: 'store_pollinations',
    name: 'Pollinations AI Studio',
    icon: '✨',
    url: 'https://pollinations.ai',
    category: 'AI & Knowledge',
    description: 'Open creative AI studio for instant image and media generation.',
    launchTarget: 'browser',
    accentClass: 'from-fuchsia-500/20 to-purple-600/20 border-fuchsia-500/35 text-fuchsia-300',
  },
  {
    id: 'store_wikipedia',
    name: 'Wikipedia',
    icon: '📚',
    url: 'https://en.wikipedia.org/wiki/Main_Page',
    category: 'AI & Knowledge',
    description: 'The free global encyclopedia with millions of reference articles.',
    launchTarget: 'browser',
    accentClass: 'from-zinc-500/20 to-slate-600/20 border-zinc-500/35 text-zinc-200',
  },
  {
    id: 'store_pdf_tools',
    name: 'PDF Tools',
    icon: '📄',
    url: 'https://www.ilovepdf.com',
    category: 'Productivity',
    description: 'Merge, split, compress, sign, and convert PDF documents effortlessly.',
    launchTarget: 'browser',
    accentClass: 'from-rose-500/20 to-red-600/20 border-rose-500/35 text-rose-300',
  },
  {
    id: 'store_x86_vm_runner',
    name: 'x86 Linux / DOS VM',
    icon: '🖥️',
    url: 'vm://x86',
    category: 'x86 VM Tools',
    description: 'Boot a genuine browser-native x86 virtual machine inside OmniFlow PC.',
    launchTarget: 'x86_vm',
    accentClass: 'from-amber-500/20 to-orange-600/20 border-amber-500/35 text-amber-300',
  },
];

const QUICK_ICON_PRESETS = ['🌐', '💻', '🎨', '🚀', '📱', '📝', '📄', '🎵', '🎬', '📊', '🛒', '⚡'];

type StoreFilterTab = 'all' | 'installed' | 'Dev & Design' | 'AI & Knowledge' | 'Productivity' | 'x86 VM Tools';

interface AppStoreAppProps {
  profile: WindowsProfileData;
  onInstallApp: (app: InstalledDesktopApp) => void;
  onUninstallApp: (appId: string) => void;
  onLaunchInstalledApp: (app: InstalledDesktopApp) => void;
}

function getHostnameLabel(rawUrl: string, launchTarget: 'browser' | 'x86_vm'): string {
  if (launchTarget === 'x86_vm' || rawUrl.startsWith('vm://')) return 'Built-in x86 VM';
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function AppStoreApp({
  profile,
  onInstallApp,
  onUninstallApp,
  onLaunchInstalledApp,
}: AppStoreAppProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<StoreFilterTab>('all');
  const [customFormOpen, setCustomFormOpen] = useState(false);

  // Custom App / URL Form state
  const [customName, setCustomName] = useState('');
  const [customIcon, setCustomIcon] = useState('🌐');
  const [customUrl, setCustomUrl] = useState('');
  const [customTarget, setCustomTarget] = useState<'browser' | 'x86_vm'>('browser');
  const [formError, setFormError] = useState<string | null>(null);
  const [storeToast, setStoreToast] = useState<string | null>(null);

  const installedApps = profile.installedDesktopApps || [];
  const installedIds = useMemo(() => new Set(installedApps.map((a) => a.id)), [installedApps]);
  const installedUrls = useMemo(
    () => new Set(installedApps.map((a) => a.url.toLowerCase())),
    [installedApps],
  );

  const flashToast = (msg: string) => {
    setStoreToast(msg);
    window.setTimeout(() => {
      setStoreToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const handleInstallCurated = (item: CuratedStoreApp) => {
    if (installedIds.has(item.id)) return;
    onInstallApp({
      id: item.id,
      name: item.name,
      icon: item.icon,
      url: item.url,
      category: item.category,
      description: item.description,
      launchTarget: item.launchTarget,
      installedAt: Date.now(),
    });
    flashToast(`Installed "${item.name}" onto Desktop`);
  };

  const handleInstallCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = customName.trim();
    const trimmedUrl = customUrl.trim();
    const chosenIcon = customIcon.trim() || '🌐';

    if (!trimmedName) {
      setFormError('Please enter an App Name.');
      return;
    }

    let finalUrl = 'vm://x86';
    if (customTarget === 'browser') {
      if (!trimmedUrl) {
        setFormError('Please enter a Website URL (e.g. https://panditjionline.online).');
        return;
      }
      const normalized = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
      try {
        const parsed = new URL(normalized);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setFormError('Only http:// or https:// website URLs are supported.');
          return;
        }
        finalUrl = parsed.href;
      } catch {
        setFormError('Please enter a valid website URL.');
        return;
      }
    }

    const newApp: InstalledDesktopApp = {
      id: `custom_app_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: trimmedName.slice(0, 28),
      icon: chosenIcon.slice(0, 4),
      url: finalUrl,
      category: customTarget === 'x86_vm' ? 'x86 VM Tools' : 'Custom Web App',
      description:
        customTarget === 'x86_vm'
          ? 'Custom desktop launcher for built-in x86 VM.'
          : `Custom desktop shortcut to ${getHostnameLabel(finalUrl, 'browser')}.`,
      launchTarget: customTarget,
      installedAt: Date.now(),
    };

    onInstallApp(newApp);
    setCustomName('');
    setCustomUrl('');
    setCustomIcon('🌐');
    setCustomTarget('browser');
    setCustomFormOpen(false);
    flashToast(`Added "${newApp.name}" icon to Desktop!`);
  };

  const filteredCurated = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CURATED_STORE_CATALOG.filter((item) => {
      if (activeFilter === 'installed' && !installedIds.has(item.id)) return false;
      if (
        activeFilter !== 'all' &&
        activeFilter !== 'installed' &&
        item.category !== activeFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeFilter, installedIds]);

  const customInstalledApps = useMemo(() => {
    const curatedSet = new Set(CURATED_STORE_CATALOG.map((c) => c.id));
    const q = searchQuery.trim().toLowerCase();
    return installedApps.filter((a) => {
      if (curatedSet.has(a.id)) return false;
      if (activeFilter !== 'all' && activeFilter !== 'installed') return false;
      if (!q) return true;
      return a.name.toLowerCase().includes(q) || a.url.toLowerCase().includes(q);
    });
  }, [installedApps, searchQuery, activeFilter]);

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
      {/* Software Center Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-gradient-to-r from-[#0e1b30] via-[#101827] to-zinc-950 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <span>App Store · Software Center</span>
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                {installedApps.length} Installed
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              1-click install desktop web software &amp; custom shortcuts (saved in localStorage)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setCustomFormOpen((v) => !v);
            setFormError(null);
          }}
          className={`inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
            customFormOpen
              ? 'border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              : 'bg-[#0078d4] text-white shadow-lg shadow-sky-900/30 hover:bg-[#1988dd]'
          }`}
        >
          {customFormOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{customFormOpen ? 'Close Form' : '+ Install Custom App / URL'}</span>
        </button>
      </div>

      {/* Search + Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 bg-zinc-900/50 px-4 py-2.5">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search VS Code, Photopea, Excalidraw, PDF Tools..."
            className="min-h-[34px] w-full rounded-lg border border-zinc-800 bg-zinc-950 pr-3 pl-8.5 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All Apps' },
              { id: 'installed', label: `Installed (${installedApps.length})` },
              { id: 'Dev & Design', label: 'Dev & Design' },
              { id: 'AI & Knowledge', label: 'AI & Web' },
              { id: 'Productivity', label: 'Tools' },
              { id: 'x86 VM Tools', label: 'x86 VM' },
            ] as Array<{ id: StoreFilterTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`min-h-[30px] shrink-0 touch-manipulation rounded-lg px-2.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                activeFilter === tab.id
                  ? 'bg-[#0078d4] text-white'
                  : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Toast Feedback */}
      {storeToast && (
        <div className="pointer-events-none absolute right-3 bottom-3 z-30 rounded-lg border border-emerald-400/40 bg-[#0d1f1d]/95 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 shadow-xl backdrop-blur-md">
          {storeToast}
        </div>
      )}

      {/* Main Scrollable Catalog + Custom Installer */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-4xl space-y-5">
          {/* + INSTALL CUSTOM APP / URL FORM */}
          {customFormOpen && (
            <form
              onSubmit={handleInstallCustomSubmit}
              className="space-y-3 rounded-2xl border border-sky-400/35 bg-gradient-to-b from-[#0e1b30]/90 to-zinc-900/90 p-4 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                  <Sparkles className="h-4 w-4 text-sky-400" />
                  <span>Install Custom App / Website Shortcut onto Desktop</span>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-[96px_1fr_1.4fr]">
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-zinc-400">
                    Icon (Emoji)
                  </label>
                  <input
                    type="text"
                    value={customIcon}
                    onChange={(e) => setCustomIcon(e.target.value)}
                    placeholder="🌐"
                    className="min-h-[38px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 text-center text-base text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-zinc-400">
                    App Name
                  </label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. PanditJiOnline, Figma"
                    className="min-h-[38px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-medium text-zinc-400">
                    Website URL
                  </label>
                  <input
                    type="text"
                    disabled={customTarget === 'x86_vm'}
                    value={customTarget === 'x86_vm' ? 'vm://x86 (Built-in VM)' : customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://www.panditjionline.online"
                    className="min-h-[38px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Quick Emoji Icon Picker + Launch Target */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-[10.5px] text-zinc-400">Quick Icons:</span>
                  {QUICK_ICON_PRESETS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setCustomIcon(em)}
                      className={`inline-flex h-7 w-7 touch-manipulation items-center justify-center rounded-lg border text-sm transition-colors ${
                        customIcon === em
                          ? 'border-sky-400 bg-sky-500/20'
                          : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCustomTarget('browser')}
                    className={`inline-flex min-h-[30px] touch-manipulation items-center gap-1 rounded-lg border px-2.5 font-medium ${
                      customTarget === 'browser'
                        ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    <Globe className="h-3 w-3" />
                    <span>Real Browser Tab</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomTarget('x86_vm')}
                    className={`inline-flex min-h-[30px] touch-manipulation items-center gap-1 rounded-lg border px-2.5 font-medium ${
                      customTarget === 'x86_vm'
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    <Cpu className="h-3 w-3" />
                    <span>x86 VM Tool</span>
                  </button>
                </div>
              </div>

              {formError && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCustomFormOpen(false)}
                  className="min-h-[36px] touch-manipulation rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Install onto Desktop</span>
                </button>
              </div>
            </form>
          )}

          {/* Custom Installed Apps Section */}
          {customInstalledApps.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Your Custom Installed Apps
                </h3>
                <span className="text-[10.5px] text-zinc-500">
                  Right-click or long-press any desktop icon to uninstall
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {customInstalledApps.map((app) => (
                  <div
                    key={app.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-zinc-900/75 p-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-xl">
                        {app.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-white">{app.name}</div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-emerald-300/90">
                          {getHostnameLabel(app.url, app.launchTarget)}
                        </div>
                        {app.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-zinc-400">
                            {app.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onLaunchInstalledApp(app)}
                        className="inline-flex min-h-[32px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-[#0078d4] px-3 text-[11px] font-semibold text-white hover:bg-[#1988dd]"
                      >
                        <span>{app.launchTarget === 'x86_vm' ? 'Launch VM' : 'Open App'}</span>
                        {app.launchTarget === 'x86_vm' ? (
                          <Cpu className="h-3 w-3" />
                        ) : (
                          <ExternalLink className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUninstallApp(app.id);
                          flashToast(`Uninstalled "${app.name}" from Desktop`);
                        }}
                        title="Uninstall from Desktop"
                        className="inline-flex min-h-[32px] touch-manipulation items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Curated Desktop-Grade Software Catalog */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                Curated Desktop Web Software
              </h3>
              <span className="text-[10.5px] text-zinc-500">
                Opens cleanly in native browser tab or x86 VM
              </span>
            </div>

            {filteredCurated.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-8 text-center text-xs text-zinc-400">
                {activeFilter === 'installed'
                  ? 'No curated apps installed yet. Switch to "All Apps" to install software onto your desktop!'
                  : 'No apps match your search. Tap "+ Install Custom App / URL" above to add any website!'}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredCurated.map((item) => {
                  const isInstalled =
                    installedIds.has(item.id) || installedUrls.has(item.url.toLowerCase());
                  const installedEntry = installedApps.find(
                    (a) => a.id === item.id || a.url.toLowerCase() === item.url.toLowerCase(),
                  );
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 transition-colors ${
                        isInstalled
                          ? 'border-emerald-500/35 bg-zinc-900/80'
                          : 'border-zinc-800 bg-zinc-900/60 hover:border-sky-400/45'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br text-xl ${item.accentClass}`}
                        >
                          {item.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-bold text-white">
                              {item.name}
                            </span>
                            {isInstalled && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-300">
                                <Check className="h-2.5 w-2.5" />
                                <span>On Desktop</span>
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                            {getHostnameLabel(item.url, item.launchTarget)}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-zinc-400">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isInstalled && installedEntry ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onLaunchInstalledApp(installedEntry)}
                              className="inline-flex min-h-[32px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-[#0078d4] px-3 text-[11px] font-semibold text-white hover:bg-[#1988dd]"
                            >
                              <span>
                                {installedEntry.launchTarget === 'x86_vm' ? 'Boot VM' : 'Open'}
                              </span>
                              {installedEntry.launchTarget === 'x86_vm' ? (
                                <Cpu className="h-3 w-3" />
                              ) : (
                                <ExternalLink className="h-3 w-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUninstallApp(installedEntry.id);
                                flashToast(`Uninstalled "${installedEntry.name}"`);
                              }}
                              title="Uninstall from Desktop"
                              className="inline-flex min-h-[32px] touch-manipulation items-center justify-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Uninstall</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleInstallCurated(item)}
                            className="inline-flex min-h-[34px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Install</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
