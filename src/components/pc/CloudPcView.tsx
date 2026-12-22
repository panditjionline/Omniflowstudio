import {
  Activity,
  ArrowLeft,
  BookOpen,
  Check,
  Cloud,
  Columns2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Maximize2,
  Monitor,
  Plug,
  Plus,
  Save,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import {
  CloudHealthStatus,
  CloudPcProfile,
  DEFAULT_OMNI_BRIDGE_URL,
  DEFAULT_STANDARD_NOVNC_URL,
  probeCloudPcEndpoint,
  RemoteEndpointPreset,
  WindowsProfileData,
} from '../../services/windowsProfileStore';
import {
  CloudSessionWindowState,
  normalizeEndpointInput,
  RESOLUTION_PRESETS,
} from './CloudSessionWindow';

interface CloudPcViewProps {
  profile: WindowsProfileData;
  onUpdateProfile: (updater: (prev: WindowsProfileData) => WindowsProfileData) => void;
  openSessions: CloudSessionWindowState[];
  onLaunchServerWindow: (server: CloudPcProfile) => void;
  onFocusServerWindow: (windowId: string) => void;
  onCloseServerWindow: (windowId: string) => void;
  onTileCloudWindows: () => void;
  onSwitchToInstantMode: () => void;
}

const SERVER_PRESETS: Array<{
  label: string;
  providerTag: string;
  placeholderUrl: string;
  prefillUrl?: string;
  endpointPreset: RemoteEndpointPreset;
}> = [
  {
    label: 'Omni Bridge (omni.html)',
    providerTag: 'Omni Bridge (omni.html)',
    placeholderUrl: DEFAULT_OMNI_BRIDGE_URL,
    prefillUrl: DEFAULT_OMNI_BRIDGE_URL,
    endpointPreset: 'omni_bridge',
  },
  {
    label: 'Standard noVNC (vnc.html)',
    providerTag: 'Standard noVNC (vnc.html)',
    placeholderUrl: DEFAULT_STANDARD_NOVNC_URL,
    prefillUrl: DEFAULT_STANDARD_NOVNC_URL,
    endpointPreset: 'standard_novnc',
  },
  {
    label: 'Google Cloud Shell',
    providerTag: 'Google Cloud Shell',
    placeholderUrl: 'https://6080-cs-xxxx.cs-asia-southeast1.cloudshell.dev/vnc.html',
    endpointPreset: 'standard_novnc',
  },
  {
    label: 'GitHub Codespaces',
    providerTag: 'GitHub Codespaces',
    placeholderUrl: 'https://<codespace>-6080.app.github.dev/vnc.html',
    endpointPreset: 'standard_novnc',
  },
  {
    label: 'Hugging Face PC',
    providerTag: 'Hugging Face PC',
    placeholderUrl: 'https://<user>-<space>.hf.space/vnc.html',
    endpointPreset: 'standard_novnc',
  },
  {
    label: 'Colab VM',
    providerTag: 'Colab VM',
    placeholderUrl: 'https://<tunnel>.trycloudflare.com/vnc.html',
    endpointPreset: 'standard_novnc',
  },
  {
    label: 'dockurr Windows 11',
    providerTag: 'Docker / noVNC',
    placeholderUrl: 'https://<your-server>:8006',
    endpointPreset: 'standard_novnc',
  },
];

const DOCKURR_WINDOWS_CMD = `docker run -it -d --name omniflow-windows \\
  -p 8006:8006 \\
  -e VERSION="win11" \\
  -e RAM_SIZE="4G" \\
  -e CPU_CORES="2" \\
  --device=/dev/kvm \\
  --cap-add NET_ADMIN \\
  --stop-timeout 120 \\
  dockurr/windows`;

const CODESPACES_DOCKER_CMD = `docker run -d --name omniflow-desktop \\
  -p 6080:80 \\
  -e RESOLUTION=1280x720 \\
  -e VNC_PASSWORD=omniflow \\
  --shm-size=1g \\
  dorowu/ubuntu-desktop-lxde-vnc:focal && \\
docker exec omniflow-desktop bash -c "apt-get update && apt-get install -y xfce4 wine64"`;

export function CloudPcView({
  profile,
  onUpdateProfile,
  openSessions,
  onLaunchServerWindow,
  onFocusServerWindow,
  onCloseServerWindow,
  onTileCloudWindows,
  onSwitchToInstantMode,
}: CloudPcViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [serverName, setServerName] = useState('');
  const [providerTag, setProviderTag] = useState('Omni Bridge (omni.html)');
  const [endpointPreset, setEndpointPreset] = useState<RemoteEndpointPreset>('omni_bridge');
  const [urlInput, setUrlInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resWidth, setResWidth] = useState(1280);
  const [resHeight, setResHeight] = useState(720);
  const [autoScale, setAutoScale] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<'dockurr' | 'codespaces' | null>(null);

  // Per-server health probe cache
  const [healthMap, setHealthMap] = useState<
    Record<string, { status: CloudHealthStatus; latencyMs?: number }>
  >({});

  const savedServers = profile.cloudProfiles.filter((cp) => cp.name.trim() || cp.url.trim());

  const resetForm = () => {
    setEditingId(null);
    setServerName('');
    setProviderTag('Omni Bridge (omni.html)');
    setEndpointPreset('omni_bridge');
    setUrlInput('');
    setPasswordInput('');
    setShowPassword(false);
    setResWidth(1280);
    setResHeight(720);
    setAutoScale(true);
    setErrorMsg(null);
  };

  const applyPreset = (preset: (typeof SERVER_PRESETS)[number]) => {
    if (!editingId) {
      setServerName(preset.label);
      if (preset.prefillUrl) {
        setUrlInput(preset.prefillUrl);
      }
    }
    setProviderTag(preset.providerTag);
    setEndpointPreset(preset.endpointPreset);
    setErrorMsg(null);
  };

  const startEditing = (server: CloudPcProfile) => {
    setEditingId(server.id);
    setServerName(server.name);
    setProviderTag(server.providerTag || 'Custom noVNC');
    setEndpointPreset(
      server.endpointPreset || (/\/omni\.html/i.test(server.url) ? 'omni_bridge' : 'standard_novnc'),
    );
    setUrlInput(server.url);
    setPasswordInput(server.password || '');
    setResWidth(server.resolutionWidth || 1280);
    setResHeight(server.resolutionHeight || 720);
    setAutoScale(server.autoScale);
    setErrorMsg(null);
  };

  const validateAndBuildServer = (): CloudPcProfile | null => {
    const cleanName = serverName.trim();
    const cleanUrl = normalizeEndpointInput(urlInput);
    if (!cleanName) {
      setErrorMsg('Enter a PC name (e.g., Local PC, Google Cloud Shell, GitHub Codespaces).');
      return null;
    }
    if (!cleanUrl) {
      setErrorMsg('Enter a valid https:// or http:// noVNC / Omni Bridge link.');
      return null;
    }
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setErrorMsg('URL must start with https:// or http://.');
        return null;
      }
    } catch {
      setErrorMsg('Invalid URL format. Example: http://127.0.0.1:6080/omni.html');
      return null;
    }

    const resolvedPreset: RemoteEndpointPreset = /\/omni\.html/i.test(cleanUrl)
      ? 'omni_bridge'
      : endpointPreset;

    if (editingId) {
      const existing = profile.cloudProfiles.find((p) => p.id === editingId);
      return {
        id: editingId,
        name: cleanName,
        url: cleanUrl,
        password: passwordInput,
        endpointPreset: resolvedPreset,
        resolutionWidth: resWidth,
        resolutionHeight: resHeight,
        autoScale,
        providerTag: providerTag.trim() || 'Custom noVNC',
        createdAt: existing?.createdAt || Date.now(),
      };
    }

    return {
      id: `cloud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      url: cleanUrl,
      password: passwordInput,
      endpointPreset: resolvedPreset,
      resolutionWidth: resWidth,
      resolutionHeight: resHeight,
      autoScale,
      providerTag: providerTag.trim() || 'Custom noVNC',
      createdAt: Date.now(),
    };
  };

  const persistServer = (server: CloudPcProfile) => {
    onUpdateProfile((prev) => {
      const exists = prev.cloudProfiles.some((p) => p.id === server.id);
      const nextList = exists
        ? prev.cloudProfiles.map((p) => (p.id === server.id ? server : p))
        : [server, ...prev.cloudProfiles.filter((p) => p.url.trim() !== '')];
      return {
        ...prev,
        cloudProfiles: nextList,
        activeCloudProfileId: server.id,
      };
    });
  };

  const handleSaveOnly = (e: FormEvent) => {
    e.preventDefault();
    const built = validateAndBuildServer();
    if (!built) return;
    persistServer(built);
    resetForm();
  };

  const handleSaveAndConnect = () => {
    const built = validateAndBuildServer();
    if (!built) return;
    persistServer(built);
    resetForm();
    onLaunchServerWindow(built);
  };

  const handleDeleteServer = (serverId: string) => {
    const openWin = openSessions.find((s) => s.serverId === serverId);
    if (openWin) {
      onCloseServerWindow(openWin.windowId);
    }
    if (editingId === serverId) {
      resetForm();
    }
    onUpdateProfile((prev) => {
      const remaining = prev.cloudProfiles.filter((p) => p.id !== serverId);
      return {
        ...prev,
        cloudProfiles: remaining,
        activeCloudProfileId:
          prev.activeCloudProfileId === serverId
            ? remaining[0]?.id || null
            : prev.activeCloudProfileId,
      };
    });
  };

  const handlePingServer = (server: CloudPcProfile) => {
    if (!server.url.trim()) return;
    setHealthMap((prev) => ({ ...prev, [server.id]: { status: 'checking' } }));
    void probeCloudPcEndpoint(server.url).then((res) => {
      setHealthMap((prev) => ({ ...prev, [server.id]: res }));
    });
  };

  const handleCopyCommand = async (kind: 'dockurr' | 'codespaces') => {
    const text = kind === 'dockurr' ? DOCKURR_WINDOWS_CMD : CODESPACES_DOCKER_CMD;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors
    }
    setCopiedId(kind);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#090f1c] text-zinc-100">
      {/* Manager Header */}
      <div className="shrink-0 border-b border-white/10 bg-[#0d1526]/95 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <Server className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white sm:text-base">
                Multi-Server Cloud PC Manager
              </h2>
              <p className="text-[11px] text-zinc-400">
                Save unlimited remote PCs in localStorage and open multiple live Cloud PCs side-by-side in movable desktop windows.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {openSessions.length >= 2 && (
              <button
                type="button"
                onClick={onTileCloudWindows}
                className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Tile {openSessions.length} PCs</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Setup Guide</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToInstantMode}
              className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 text-xs font-medium text-zinc-100 hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Desktop{openSessions.length > 0 ? ` (${openSessions.length} Live)` : ''}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="mx-auto max-w-4xl space-y-5">
          {/* Currently Running Multi-PC Desktop Windows */}
          {openSessions.length > 0 && (
            <section className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  <span>Active Multi-PC Desktop Windows ({openSessions.length} Running)</span>
                </div>
                {openSessions.length >= 2 && (
                  <button
                    type="button"
                    onClick={onTileCloudWindows}
                    className="inline-flex min-h-[28px] touch-manipulation items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
                  >
                    <Columns2 className="h-3 w-3" />
                    <span>Tile Side-by-Side on Desktop</span>
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {openSessions.map((sess) => (
                  <div
                    key={sess.windowId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-[#0c1524] px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-xs font-semibold text-white">
                        <Monitor className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate">{sess.name}</span>
                      </div>
                      <div className="truncate font-mono text-[10px] text-zinc-400">
                        {sess.minimized ? 'Minimized' : 'Visible Window'} · {sess.url}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onFocusServerWindow(sess.windowId)}
                        className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400"
                      >
                        Focus
                      </button>
                      <button
                        type="button"
                        onClick={() => onCloseServerWindow(sess.windowId)}
                        title="Disconnect & close window"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Add / Edit Named Cloud PC Form */}
          <section className="rounded-2xl border border-white/12 bg-[#101829]/95 p-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Plus className="h-4 w-4 text-sky-400" />
                <span>{editingId ? 'Edit Cloud PC Link' : 'Add New Cloud PC Server'}</span>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-medium text-zinc-400 hover:text-white"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {/* Quick Named Presets */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-zinc-400">Quick Presets:</span>
              {SERVER_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`inline-flex min-h-[26px] touch-manipulation items-center rounded-lg border px-2 text-[10.5px] font-medium transition-colors ${
                    providerTag === preset.providerTag && serverName === preset.label
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-sky-400/40 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSaveOnly} className="mt-3 space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[10.5px] font-medium text-zinc-400">
                    PC / Server Name
                  </label>
                  <input
                    type="text"
                    value={serverName}
                    onChange={(e) => {
                      setServerName(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="e.g. My Linux PC, Cloud Shell"
                    className="min-h-[38px] w-full rounded-xl border border-white/12 bg-zinc-950 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[10.5px] font-medium text-zinc-400">
                    Host / Port / noVNC URL
                  </label>
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder={
                      SERVER_PRESETS.find((p) => p.providerTag === providerTag)?.placeholderUrl ||
                      DEFAULT_OMNI_BRIDGE_URL
                    }
                    className="min-h-[38px] w-full rounded-xl border border-white/12 bg-zinc-950 px-3 font-mono text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-[10.5px] font-medium text-zinc-400">
                    Password (Optional · Local)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Optional VNC password"
                      autoComplete="off"
                      className="min-h-[38px] w-full rounded-xl border border-white/12 bg-zinc-950 pr-8 pl-3 text-xs text-white placeholder:text-zinc-500 focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoScale((v) => !v)}
                    className={`inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${
                      autoScale
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/10 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    <span>Auto-Scale: {autoScale ? 'ON' : 'OFF'}</span>
                  </button>

                  <label className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-950 px-2.5 text-xs text-zinc-300">
                    <span className="text-zinc-400">Resolution:</span>
                    <select
                      value={`${resWidth}x${resHeight}`}
                      onChange={(e) => {
                        const [w, h] = e.target.value.split('x').map(Number);
                        if (w && h) {
                          setResWidth(w);
                          setResHeight(h);
                        }
                      }}
                      className="bg-transparent font-mono text-xs text-sky-300 focus:outline-none"
                    >
                      {RESOLUTION_PRESETS.map((rp) => (
                        <option key={rp.label} value={`${rp.w}x${rp.h}`} className="bg-zinc-950">
                          {rp.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    className="inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 text-xs font-semibold text-white hover:bg-white/12"
                  >
                    <Save className="h-3.5 w-3.5 text-sky-400" />
                    <span>{editingId ? 'Save Changes' : 'Save Server'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAndConnect}
                    className="inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    <span>{editingId ? 'Save & Connect Window' : 'Save & 1-Click Connect'}</span>
                  </button>
                </div>
              </div>
            </form>
          </section>

          {/* Saved Multi-Server Directory */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Saved Cloud PCs ({savedServers.filter((s) => s.url.trim()).length})
              </h3>
              <span className="text-[11px] text-zinc-500">
                Connect multiple servers at once — each opens in its own movable desktop window
              </span>
            </div>

            {savedServers.filter((s) => s.url.trim()).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#101829]/50 p-8 text-center">
                <Cloud className="mx-auto h-8 w-8 text-sky-400/75" />
                <div className="mt-2.5 text-sm font-semibold text-white">
                  No Cloud PC links saved yet
                </div>
                <p className="mx-auto mt-1 max-w-md text-xs text-zinc-400">
                  Pick a quick preset above (Google Cloud Shell, GitHub Codespaces, Hugging Face PC,
                  or Colab VM), paste your noVNC URL, and save it for 1-click multi-window access.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {savedServers
                  .filter((s) => s.url.trim())
                  .map((server) => {
                    const liveWindow = openSessions.find((s) => s.serverId === server.id);
                    const health = healthMap[server.id];
                    return (
                      <div
                        key={server.id}
                        className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
                          liveWindow
                            ? 'border-emerald-500/45 bg-[#10202a]/90'
                            : 'border-white/10 bg-[#101829]/90 hover:border-sky-400/40'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-bold text-white">
                                  {server.name}
                                </span>
                                {server.providerTag && (
                                  <span className="rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                                    {server.providerTag}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 truncate font-mono text-[10.5px] text-zinc-400">
                                {server.url}
                              </div>
                            </div>

                            {liveWindow && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                <span>Live</span>
                              </span>
                            )}
                          </div>

                          {/* Status / Health Line */}
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px]">
                            <span className="text-zinc-500">
                              Res:{' '}
                              <strong className="font-mono text-zinc-300">
                                {server.resolutionWidth || 1280}×{server.resolutionHeight || 720}
                              </strong>
                            </span>
                            <span className="text-zinc-500">
                              · Scale: <strong className="text-zinc-300">{server.autoScale ? 'ON' : 'OFF'}</strong>
                            </span>
                            {Boolean(server.password?.trim()) && (
                              <span className="inline-flex items-center gap-0.5 text-amber-300">
                                <KeyRound className="h-2.5 w-2.5" />
                                <span>Password saved</span>
                              </span>
                            )}
                            {health && (
                              <span
                                className={`font-mono ${
                                  health.status === 'online'
                                    ? 'text-emerald-300'
                                    : health.status === 'checking'
                                      ? 'text-sky-300'
                                      : 'text-amber-300'
                                }`}
                              >
                                ·{' '}
                                {health.status === 'online'
                                  ? `Online (${health.latencyMs ?? 1}ms)`
                                  : health.status === 'checking'
                                    ? 'Pinging...'
                                    : 'Unreachable / Sleeping'}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Card Action Buttons */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/8 pt-2.5">
                          <button
                            type="button"
                            onClick={() => onLaunchServerWindow(server)}
                            className="inline-flex min-h-[34px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                          >
                            <Plug className="h-3.5 w-3.5" />
                            <span>{liveWindow ? 'Focus Window' : '1-Click Connect'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePingServer(server)}
                            title="Ping Server"
                            className="inline-flex h-[34px] w-[34px] touch-manipulation items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-emerald-400/50 hover:text-emerald-300"
                          >
                            <Activity className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => window.open(server.url, '_blank', 'noopener')}
                            title="Open in External Browser Tab"
                            className="inline-flex h-[34px] w-[34px] touch-manipulation items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-sky-400/50 hover:text-sky-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => startEditing(server)}
                            title="Edit Cloud PC"
                            className="inline-flex h-[34px] w-[34px] touch-manipulation items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-amber-400/50 hover:text-amber-300"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteServer(server.id)}
                            title="Delete Cloud PC"
                            className="inline-flex h-[34px] w-[34px] touch-manipulation items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-400 hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* 1-Click Cloud Setup Guide Modal */}
      {guideOpen && (
        <div
          onClick={() => setGuideOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                1-Click Cloud Windows / Linux noVNC Setup Guide
              </h3>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400 hover:text-zinc-100"
                aria-label="Close guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs leading-relaxed text-zinc-300">
              <div>
                <div className="font-semibold text-emerald-400">
                  Option A: Full Windows 11 in Docker (dockurr/windows — Port 8006)
                </div>
                <p className="mt-1 text-zinc-400">
                  Run on any Linux VPS or KVM-enabled cloud host, then save{' '}
                  <code className="text-zinc-200">https://your-host:8006</code> above:
                </p>
                <div className="mt-2 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
                  <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5">
                    <span className="font-mono text-[11px] text-zinc-400">dockurr/windows</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCommand('dockurr')}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      {copiedId === 'dockurr' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedId === 'dockurr' ? 'Copied!' : 'Copy Command'}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-5 text-emerald-200">
                    {DOCKURR_WINDOWS_CMD}
                  </pre>
                </div>
              </div>

              <div>
                <div className="font-semibold text-sky-400">
                  Option B: Free GitHub Codespaces / Google Cloud Shell (Ubuntu XFCE + Wine — Port 6080)
                </div>
                <div className="mt-2 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
                  <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-1.5">
                    <span className="font-mono text-[11px] text-zinc-400">
                      Ubuntu XFCE + Wine (noVNC)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCommand('codespaces')}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25"
                    >
                      {copiedId === 'codespaces' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedId === 'codespaces' ? 'Copied!' : 'Copy Command'}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-5 text-sky-200">
                    {CODESPACES_DOCKER_CMD}
                  </pre>
                </div>
                <p className="mt-2 text-zinc-400">
                  Make port <strong>6080</strong> public (or expose via Web Preview / Cloudflare
                  Tunnel), then save the URL with{' '}
                  <code className="text-emerald-300">/vnc.html?autoconnect=true&amp;resize=scale</code>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
