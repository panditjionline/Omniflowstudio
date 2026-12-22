import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Coins,
  Cpu,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Layers,
  Mic,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Video,
  WifiOff,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { PROVIDER_PRESETS } from '../data/starterWorkspace';
import {
  isCloudflareConfigured,
  testCloudflareWorkersConnection,
} from '../services/imageService';
import { getKeyPoolHealthSnapshot, testApiKey } from '../services/llmClient';
import {
  computeGrandTotalQuotaSummary,
  formatUsd,
  getKeyUsageToday,
  syncKeyModelsAndQuota,
} from '../services/modelDiscoveryService';
import { optimizeApiKeysRouting, SelectableModelOption } from '../services/modelRouter';
import {
  buildKeysExportJson,
  DEFAULT_CLOUDFLARE_CONFIG,
  DEFAULT_CLOUDFLARE_MODELS,
  KEY_POOL_STATE_EVENT,
  loadMediaEnginePrefs,
  parseImportedKeysJson,
  resetAllKeyPoolCooldowns,
  saveApiKeys,
  saveCloudflareConfig,
  saveElevenLabsKeys,
  saveMediaEnginePrefs,
  saveVideoApiKeys,
  triggerFileDownload,
  updateStickyModelLock,
} from '../services/storage';
import { checkElevenLabsQuota } from '../services/ttsService';
import { VIDEO_PROVIDER_PRESETS } from '../services/videoApiClient';
import {
  ApiKeyEntry,
  CloudflareConfig,
  ElevenLabsKeyEntry,
  KeyHealthStatus,
  ProviderId,
  StickyLockCategory,
  StickyModelLocksState,
  VideoApiKeyEntry,
  VideoProviderId,
} from '../types/studio';
import { QuickHelpButton } from './QuickHelpButton';
import { StickyModelLockBar } from './StickyModelLockBar';

interface ApiKeysViewProps {
  keys: ApiKeyEntry[];
  onChangeKeys: (next: ApiKeyEntry[]) => void;
  videoKeys: VideoApiKeyEntry[];
  onChangeVideoKeys: (next: VideoApiKeyEntry[]) => void;
  elevenLabsKeys: ElevenLabsKeyEntry[];
  onChangeElevenLabsKeys: (next: ElevenLabsKeyEntry[]) => void;
  cloudflareConfig: CloudflareConfig;
  onChangeCloudflareConfig: (next: CloudflareConfig) => void;
  stickyLocks: StickyModelLocksState;
  onLockModel: (category: StickyLockCategory, option: SelectableModelOption) => void;
  onUnlockModel: (category: StickyLockCategory) => void;
}

const PROVIDER_ORDER: ProviderId[] = [
  'gemini',
  'groq',
  'nvidia',
  'openrouter',
  'pollinations',
  'huggingface',
  'custom',
];
const VIDEO_PROVIDER_ORDER: VideoProviderId[] = ['veo', 'fal', 'huggingface', 'custom_video'];

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

function StatusLabel({ status, latencyMs }: { status: KeyHealthStatus; latencyMs?: number }) {
  switch (status) {
    case 'healthy':
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-emerald-400 tabular-nums">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Healthy</span>
          {typeof latencyMs === 'number' && (
            <>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span>{latencyMs}ms</span>
            </>
          )}
        </span>
      );
    case 'cors_blocked':
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-amber-400 tabular-nums">
          <WifiOff className="h-3.5 w-3.5" />
          <span>CORS Blocked</span>
          {typeof latencyMs === 'number' && <span>· {latencyMs}ms</span>}
        </span>
      );
    case 'invalid':
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-rose-400 tabular-nums">
          <AlertCircle className="h-3.5 w-3.5" />
          <span>Invalid</span>
          {typeof latencyMs === 'number' && <span>· {latencyMs}ms</span>}
        </span>
      );
    case 'rate_limited':
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-amber-300 tabular-nums">
          <AlertCircle className="h-3.5 w-3.5" />
          <span>Rate Limited (429)</span>
        </span>
      );
    case 'testing':
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-300">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          <span>Testing...</span>
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-rose-400">
          <AlertCircle className="h-3.5 w-3.5" />
          <span>Error</span>
        </span>
      );
    default:
      return <span className="font-mono text-xs text-zinc-500">Not tested</span>;
  }
}

export function ApiKeysView({
  keys,
  onChangeKeys,
  videoKeys,
  onChangeVideoKeys,
  elevenLabsKeys,
  onChangeElevenLabsKeys,
  cloudflareConfig,
  onChangeCloudflareConfig,
  stickyLocks,
  onLockModel,
  onUnlockModel,
}: ApiKeysViewProps) {
  const [provider, setProvider] = useState<ProviderId>('gemini');
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(PROVIDER_PRESETS.gemini.defaultModel);
  const [customEndpoint, setCustomEndpoint] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [optimizeFeedback, setOptimizeFeedback] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [syncingKeyIds, setSyncingKeyIds] = useState<Record<string, boolean>>({});
  const [refreshingAllQuotas, setRefreshingAllQuotas] = useState(false);
  const [expandedModelsIds, setExpandedModelsIds] = useState<Record<string, boolean>>({});
  const [cfModelsExpanded, setCfModelsExpanded] = useState(false);

  const keysRef = useRef<ApiKeyEntry[]>(keys);
  keysRef.current = keys;
  const elKeysRef = useRef<ElevenLabsKeyEntry[]>(elevenLabsKeys);
  elKeysRef.current = elevenLabsKeys;

  // Cloudflare Workers AI form state
  const [cfProxyUrl, setCfProxyUrl] = useState(cloudflareConfig.workerProxyUrl);
  const [cfAccountId, setCfAccountId] = useState(cloudflareConfig.accountId);
  const [cfApiToken, setCfApiToken] = useState(cloudflareConfig.apiToken);
  const [cfModelId, setCfModelId] = useState(cloudflareConfig.modelId);
  const [showCfToken, setShowCfToken] = useState(false);
  const [testingCf, setTestingCf] = useState(false);
  const [cfNotice, setCfNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setCfProxyUrl(cloudflareConfig.workerProxyUrl);
    setCfAccountId(cloudflareConfig.accountId);
    setCfApiToken(cloudflareConfig.apiToken);
    setCfModelId(cloudflareConfig.modelId);
  }, [cloudflareConfig]);

  const [poolRevision, setPoolRevision] = useState(0);
  useEffect(() => {
    const onPoolUpdate = () => setPoolRevision((r) => r + 1);
    window.addEventListener(KEY_POOL_STATE_EVENT, onPoolUpdate);
    return () => window.removeEventListener(KEY_POOL_STATE_EVENT, onPoolUpdate);
  }, []);

  const poolHealth = useMemo(() => {
    void poolRevision;
    return getKeyPoolHealthSnapshot(keys);
  }, [keys, poolRevision]);

  const grandTotal = useMemo(
    () => computeGrandTotalQuotaSummary(keys, elevenLabsKeys, cloudflareConfig),
    [keys, elevenLabsKeys, cloudflareConfig],
  );

  // Optional BYOK Video Provider Key Form state
  const [videoProvider, setVideoProvider] = useState<VideoProviderId>('veo');
  const [videoLabel, setVideoLabel] = useState('');
  const [videoKeyInput, setVideoKeyInput] = useState('');
  const [videoModel, setVideoModel] = useState(VIDEO_PROVIDER_PRESETS.veo.defaultModel);
  const [videoCustomUrl, setVideoCustomUrl] = useState('');

  // Optional Smart Multi-Key ElevenLabs Form state
  const [elLabel, setElLabel] = useState('');
  const [elKeyInput, setElKeyInput] = useState('');
  const [checkingElId, setCheckingElId] = useState<string | null>(null);

  // Inline Edit state for Chat AI / Priority Pool keys
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [editKeyDraft, setEditKeyDraft] = useState({
    apiKey: '',
    label: '',
    model: '',
    customEndpoint: '',
    showKey: false,
  });

  // Inline Edit & Reveal state for BYOK Video keys
  const [revealedVideoIds, setRevealedVideoIds] = useState<Record<string, boolean>>({});
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [editVideoDraft, setEditVideoDraft] = useState({
    apiKey: '',
    label: '',
    model: '',
    customEndpoint: '',
    showKey: false,
  });

  // Inline Edit & Reveal state for ElevenLabs keys
  const [revealedElIds, setRevealedElIds] = useState<Record<string, boolean>>({});
  const [editingElId, setEditingElId] = useState<string | null>(null);
  const [editElDraft, setEditElDraft] = useState({
    apiKey: '',
    label: '',
    showKey: false,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const preset = PROVIDER_PRESETS[provider];
  const videoPreset = VIDEO_PROVIDER_PRESETS[videoProvider];

  const handleAddElevenLabsKey = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = elKeyInput.trim();
    if (!cleaned) return;
    const newId = `elkey_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry: ElevenLabsKeyEntry = {
      id: newId,
      label: elLabel.trim() || `ElevenLabs #${elevenLabsKeys.length + 1}`,
      apiKey: cleaned,
      enabled: true,
      priority: elevenLabsKeys.length,
    };
    const nextList = [...elevenLabsKeys, entry];
    onChangeElevenLabsKeys(nextList);
    setElLabel('');
    setElKeyInput('');

    // Auto-check live character quota on add
    setCheckingElId(newId);
    const quota = await checkElevenLabsQuota(cleaned);
    onChangeElevenLabsKeys(
      nextList.map((k) =>
        k.id === newId
          ? {
              ...k,
              characterCount: quota.characterCount,
              characterLimit: quota.characterLimit,
              tier: quota.tier,
              lastCheckedAt: Date.now(),
              lastError: quota.ok ? undefined : quota.error,
            }
          : k,
      ),
    );
    setCheckingElId(null);
  };

  const handleCheckElevenLabsQuota = async (target: ElevenLabsKeyEntry) => {
    setCheckingElId(target.id);
    const quota = await checkElevenLabsQuota(target.apiKey);
    onChangeElevenLabsKeys(
      elevenLabsKeys.map((k) =>
        k.id === target.id
          ? {
              ...k,
              characterCount: quota.characterCount,
              characterLimit: quota.characterLimit,
              tier: quota.tier,
              lastCheckedAt: Date.now(),
              lastError: quota.ok ? undefined : quota.error,
            }
          : k,
      ),
    );
    setCheckingElId(null);
  };

  const handleMoveElevenLabsKey = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= elevenLabsKeys.length) return;
    const copy = [...elevenLabsKeys];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChangeElevenLabsKeys(copy.map((item, i) => ({ ...item, priority: i })));
  };

  const handleVideoProviderSelect = (next: VideoProviderId) => {
    setVideoProvider(next);
    setVideoModel(VIDEO_PROVIDER_PRESETS[next].defaultModel);
    if (next !== 'custom_video') setVideoCustomUrl('');
  };

  const handleAddVideoKey = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = videoKeyInput.trim();
    if (!cleaned) return;
    if (videoProvider === 'custom_video' && !videoCustomUrl.trim()) return;
    const entry: VideoApiKeyEntry = {
      id: `vkey_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: videoLabel.trim() || `${videoPreset.shortName} #${videoKeys.length + 1}`,
      provider: videoProvider,
      apiKey: cleaned,
      model: videoModel.trim() || videoPreset.defaultModel,
      customEndpoint: videoProvider === 'custom_video' ? videoCustomUrl.trim() : undefined,
    };
    onChangeVideoKeys([...videoKeys, entry]);
    setVideoLabel('');
    setVideoKeyInput('');
  };

  const handleProviderSelect = (nextProvider: ProviderId) => {
    setProvider(nextProvider);
    setModel(PROVIDER_PRESETS[nextProvider].defaultModel);
    if (nextProvider !== 'custom') setCustomEndpoint('');
  };

  const applyKeyPatch = (targetId: string, updater: (k: ApiKeyEntry) => ApiKeyEntry) => {
    const next = keysRef.current.map((k) => (k.id === targetId ? updater(k) : k));
    keysRef.current = next;
    saveApiKeys(next);
    onChangeKeys(next);
  };

  const handleSyncSingleKey = async (targetKey: ApiKeyEntry) => {
    setSyncingKeyIds((prev) => ({ ...prev, [targetKey.id]: true }));
    applyKeyPatch(targetKey.id, (k) => ({ ...k, status: 'testing', lastError: undefined }));

    try {
      const syncResult = await syncKeyModelsAndQuota(targetKey);
      applyKeyPatch(targetKey.id, (k) => ({
        ...k,
        status: syncResult.status,
        latencyMs: syncResult.latencyMs || k.latencyMs,
        lastError: syncResult.status === 'healthy' ? undefined : syncResult.detail,
        lastTestedAt: Date.now(),
        supportedModels:
          syncResult.supportedModels.length > 0 ? syncResult.supportedModels : k.supportedModels,
        quota: syncResult.quota,
      }));
    } finally {
      setSyncingKeyIds((prev) => ({ ...prev, [targetKey.id]: false }));
    }
  };

  const handleRefreshAllQuotas = async () => {
    if (refreshingAllQuotas) return;
    setRefreshingAllQuotas(true);

    try {
      const currentKeys = [...keysRef.current];
      for (const k of currentKeys) {
        await handleSyncSingleKey(k);
      }

      const currentEl = [...elKeysRef.current];
      for (const ek of currentEl) {
        setCheckingElId(ek.id);
        const quota = await checkElevenLabsQuota(ek.apiKey);
        const nextEl = elKeysRef.current.map((item) =>
          item.id === ek.id
            ? {
                ...item,
                characterCount: quota.characterCount,
                characterLimit: quota.characterLimit,
                tier: quota.tier,
                lastCheckedAt: Date.now(),
                lastError: quota.ok ? undefined : quota.error,
              }
            : item,
        );
        elKeysRef.current = nextEl;
        saveElevenLabsKeys(nextEl);
        onChangeElevenLabsKeys(nextEl);
        setCheckingElId(null);
      }

      if (isCloudflareConfigured(cloudflareConfig)) {
        const mergedCfModels = Array.from(
          new Set([
            ...DEFAULT_CLOUDFLARE_MODELS,
            ...(cloudflareConfig.supportedModels || []),
            cloudflareConfig.modelId,
          ]),
        );
        const savedCf = saveCloudflareConfig({
          ...cloudflareConfig,
          supportedModels: mergedCfModels,
          lastSyncedAt: Date.now(),
        });
        onChangeCloudflareConfig(savedCf);
      }
    } finally {
      setRefreshingAllQuotas(false);
    }
  };

  const handleQuickSwitchKeyModel = (targetId: string, nextModel: string) => {
    const cleaned = nextModel.trim();
    if (!cleaned) return;
    applyKeyPatch(targetId, (k) => ({ ...k, model: cleaned }));
  };

  const handleAddKey = (e: FormEvent) => {
    e.preventDefault();
    const cleanedKey = apiKey.trim();
    const cleanedModel = model.trim() || preset.defaultModel;
    if (!cleanedKey) return;
    if (provider === 'custom' && !customEndpoint.trim()) return;

    const sameProviderCount = keys.filter((k) => k.provider === provider).length;
    const entry: ApiKeyEntry = {
      id: `key_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      label: label.trim() || `${preset.shortName} #${sameProviderCount + 1}`,
      provider,
      apiKey: cleanedKey,
      model: cleanedModel,
      customEndpoint: provider === 'custom' ? customEndpoint.trim() : undefined,
      priority: keys.length,
      enabled: true,
      status: 'untested',
      supportedModels: [...preset.models],
    };

    const nextKeys = [...keysRef.current, entry];
    keysRef.current = nextKeys;
    saveApiKeys(nextKeys);
    onChangeKeys(nextKeys);
    setLabel('');
    setApiKey('');
    setImportFeedback(null);

    // Auto-discover supported models & live quota right after adding
    void handleSyncSingleKey(entry);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= keys.length) return;
    const copy = [...keys];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChangeKeys(copy.map((item, idx) => ({ ...item, priority: idx })));
  };

  const handleToggleEnabled = (id: string) => {
    onChangeKeys(keys.map((k) => (k.id === id ? { ...k, enabled: !k.enabled } : k)));
  };

  const handleDelete = (id: string) => {
    if (editingKeyId === id) setEditingKeyId(null);
    onChangeKeys(
      keys
        .filter((k) => k.id !== id)
        .map((item, idx) => ({ ...item, priority: idx })),
    );
  };

  // ── Inline Edit Handlers (preserve exact priority order & existing usage/credit stats) ──
  const handleStartEditKey = (entry: ApiKeyEntry) => {
    setEditingKeyId(entry.id);
    setEditKeyDraft({
      apiKey: entry.apiKey,
      label: entry.label,
      model: entry.model,
      customEndpoint: entry.customEndpoint || '',
      showKey: false,
    });
  };

  const handleSaveEditKey = (e: FormEvent, targetId: string) => {
    e.preventDefault();
    const cleanedKey = editKeyDraft.apiKey.trim();
    if (!cleanedKey) return;
    const next = keys.map((item) => {
      if (item.id !== targetId) return item;
      const provPreset = PROVIDER_PRESETS[item.provider];
      const cleanedEndpoint = editKeyDraft.customEndpoint.trim();
      return {
        ...item,
        apiKey: cleanedKey,
        label: editKeyDraft.label.trim() || item.label || provPreset.shortName,
        model: editKeyDraft.model.trim() || provPreset.defaultModel,
        customEndpoint: cleanedEndpoint || undefined,
      };
    });
    saveApiKeys(next);
    onChangeKeys(next);
    setEditingKeyId(null);
  };

  const handleStartEditVideoKey = (vk: VideoApiKeyEntry) => {
    setEditingVideoId(vk.id);
    setEditVideoDraft({
      apiKey: vk.apiKey,
      label: vk.label,
      model: vk.model,
      customEndpoint: vk.customEndpoint || '',
      showKey: false,
    });
  };

  const handleSaveEditVideoKey = (e: FormEvent, targetId: string) => {
    e.preventDefault();
    const cleanedKey = editVideoDraft.apiKey.trim();
    if (!cleanedKey) return;
    const next = videoKeys.map((item) => {
      if (item.id !== targetId) return item;
      const vp = VIDEO_PROVIDER_PRESETS[item.provider];
      const cleanedEndpoint = editVideoDraft.customEndpoint.trim();
      return {
        ...item,
        apiKey: cleanedKey,
        label: editVideoDraft.label.trim() || item.label || vp.shortName,
        model: editVideoDraft.model.trim() || vp.defaultModel,
        customEndpoint: cleanedEndpoint || undefined,
      };
    });
    saveVideoApiKeys(next);
    onChangeVideoKeys(next);
    setEditingVideoId(null);
  };

  const handleStartEditElKey = (ek: ElevenLabsKeyEntry) => {
    setEditingElId(ek.id);
    setEditElDraft({
      apiKey: ek.apiKey,
      label: ek.label,
      showKey: false,
    });
  };

  const handleSaveEditElKey = (e: FormEvent, targetId: string) => {
    e.preventDefault();
    const cleanedKey = editElDraft.apiKey.trim();
    if (!cleanedKey) return;
    const next = elevenLabsKeys.map((item) => {
      if (item.id !== targetId) return item;
      return {
        ...item,
        apiKey: cleanedKey,
        label: editElDraft.label.trim() || item.label,
      };
    });
    saveElevenLabsKeys(next);
    onChangeElevenLabsKeys(next);
    setEditingElId(null);
  };

  const handleTestSingle = async (targetKey: ApiKeyEntry) => {
    applyKeyPatch(targetKey.id, (k) => ({ ...k, status: 'testing', lastError: undefined }));
    const [result, syncRes] = await Promise.all([
      testApiKey(targetKey),
      syncKeyModelsAndQuota(targetKey),
    ]);
    applyKeyPatch(targetKey.id, (k) => ({
      ...k,
      status: result.status,
      latencyMs: result.latencyMs,
      lastError: result.status === 'healthy' ? undefined : result.detail,
      lastTestedAt: Date.now(),
      supportedModels:
        syncRes.supportedModels.length > 0 ? syncRes.supportedModels : k.supportedModels,
      quota: syncRes.quota,
    }));
  };

  const handleTestAll = async () => {
    if (keys.length === 0 || testingAll) return;
    setTestingAll(true);
    let working = keys.map((k) => ({ ...k, status: 'testing' as KeyHealthStatus }));
    onChangeKeys(working);

    for (const k of keys) {
      const result = await testApiKey(k);
      working = working.map((item) =>
        item.id === k.id
          ? {
              ...item,
              status: result.status,
              latencyMs: result.latencyMs,
              lastError: result.status === 'healthy' ? undefined : result.detail,
              lastTestedAt: Date.now(),
            }
          : item,
      );
      onChangeKeys(working);
    }
    setTestingAll(false);
  };

  const handleResetAndAutoOptimize = () => {
    // 1. Clear all manual & auto Sticky Model Locks across Chat/Coding and Image/Video
    updateStickyModelLock('text', null);
    updateStickyModelLock('image', null);
    onUnlockModel('text');
    onUnlockModel('image');

    // 2. Keep every saved API key intact while resetting failed health counters, removing dead/paid models, and setting optimal routing priority
    const result = optimizeApiKeysRouting(keysRef.current);
    keysRef.current = result.optimizedKeys;
    saveApiKeys(result.optimizedKeys);
    onChangeKeys(result.optimizedKeys);

    // 3. Reset media engine prefs to Auto so 402 HF keys are skipped straight to CORS-safe Pollinations Image (720x1280 / 1280x720)
    saveMediaEnginePrefs({
      imageEngine: 'auto',
      videoImageEngine: 'auto',
    });

    setOptimizeFeedback(result.summary);
  };

  const handleSaveCloudflare = (e: FormEvent) => {
    e.preventDefault();
    const nextModel = cfModelId.trim() || DEFAULT_CLOUDFLARE_CONFIG.modelId;
    const mergedCfModels = Array.from(
      new Set([
        ...DEFAULT_CLOUDFLARE_MODELS,
        ...(cloudflareConfig.supportedModels || []),
        nextModel,
      ]),
    );
    const saved = saveCloudflareConfig({
      ...cloudflareConfig,
      workerProxyUrl: cfProxyUrl.trim(),
      accountId: cfAccountId.trim(),
      apiToken: cfApiToken.trim(),
      modelId: nextModel,
      supportedModels: mergedCfModels,
      lastSyncedAt: Date.now(),
    });
    onChangeCloudflareConfig(saved);
    setCfNotice({
      ok: true,
      text: isCloudflareConfigured(saved)
        ? `Cloudflare Workers AI saved! ${mergedCfModels.length} @cf models ready (10,000 Neurons/day free tier).`
        : 'Cloudflare settings saved. Add your Worker Proxy URL and API Token to activate Tier 1 image generation.',
    });
  };

  const handleTestCloudflare = async () => {
    if (testingCf) return;
    const candidate: CloudflareConfig = {
      ...cloudflareConfig,
      workerProxyUrl: cfProxyUrl.trim(),
      accountId: cfAccountId.trim(),
      apiToken: cfApiToken.trim(),
      modelId: cfModelId.trim() || DEFAULT_CLOUDFLARE_CONFIG.modelId,
    };
    const saved = saveCloudflareConfig(candidate);
    onChangeCloudflareConfig(saved);

    setTestingCf(true);
    setCfNotice({ ok: true, text: 'Sending GET health check to Worker Proxy URL...' });
    try {
      const res = await testCloudflareWorkersConnection(saved);
      setCfNotice({ ok: res.ok, text: res.detail });
    } catch (err) {
      setCfNotice({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingCf(false);
    }
  };

  const handleResetCloudflareDefaults = () => {
    const resetCfg: CloudflareConfig = {
      workerProxyUrl: '',
      accountId: '',
      apiToken: '',
      modelId: DEFAULT_CLOUDFLARE_CONFIG.modelId,
      supportedModels: [...DEFAULT_CLOUDFLARE_MODELS],
    };
    const saved = saveCloudflareConfig(resetCfg);
    onChangeCloudflareConfig(saved);
    setCfProxyUrl('');
    setCfAccountId('');
    setCfApiToken('');
    setCfModelId(DEFAULT_CLOUDFLARE_CONFIG.modelId);
    setCfNotice({
      ok: true,
      text: 'Cleared Cloudflare Worker URL, Account ID, and API Token. Model reset to @cf/black-forest-labs/flux-1-schnell.',
    });
  };

  const handleExportJson = () => {
    const json = buildKeysExportJson(
      keys,
      videoKeys,
      elevenLabsKeys,
      loadMediaEnginePrefs(),
      cloudflareConfig,
    );
    const stamp = new Date().toISOString().split('T')[0];
    triggerFileDownload(`omniflow-keys-${stamp}.json`, json, 'application/json;charset=utf-8');
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedKeysJson(text, keys, videoKeys, elevenLabsKeys);
      if (parsed.error) {
        setImportFeedback({ ok: false, text: parsed.error });
      } else {
        if (parsed.hasKeysSection && parsed.addedCount > 0) {
          saveApiKeys(parsed.imported);
          onChangeKeys(parsed.imported);
        }
        if (parsed.hasVideoKeysSection && parsed.addedVideoCount > 0) {
          saveVideoApiKeys(parsed.importedVideoKeys);
          onChangeVideoKeys(parsed.importedVideoKeys);
        }
        if (parsed.hasElevenLabsKeysSection && parsed.addedElevenLabsCount > 0) {
          saveElevenLabsKeys(parsed.importedElevenLabsKeys);
          onChangeElevenLabsKeys(parsed.importedElevenLabsKeys);
        }
        if (parsed.importedCloudflareConfig) {
          const savedCf = saveCloudflareConfig(parsed.importedCloudflareConfig);
          onChangeCloudflareConfig(savedCf);
        }
        if (parsed.importedEnginePrefs) {
          saveMediaEnginePrefs(parsed.importedEnginePrefs);
        }

        const parts: string[] = [];
        if (parsed.addedCount > 0) {
          parts.push(`${parsed.addedCount} Chat AI key${parsed.addedCount === 1 ? '' : 's'}`);
        }
        if (parsed.addedVideoCount > 0) {
          parts.push(`${parsed.addedVideoCount} Video key${parsed.addedVideoCount === 1 ? '' : 's'}`);
        }
        if (parsed.addedElevenLabsCount > 0) {
          parts.push(
            `${parsed.addedElevenLabsCount} ElevenLabs key${parsed.addedElevenLabsCount === 1 ? '' : 's'}`,
          );
        }
        if (parsed.importedCloudflareConfig) parts.push('Cloudflare Workers AI config');
        if (parsed.importedEnginePrefs) parts.push('media engine settings');

        setImportFeedback({
          ok: true,
          text:
            parts.length > 0
              ? `Restored ${parts.join(', ')} into localStorage.`
              : 'All keys in this backup were already present.',
        });
      }
    } catch {
      setImportFeedback({ ok: false, text: 'Could not read the selected file.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const cfReady = isCloudflareConfigured(cloudflareConfig);
  const hasAnyKeysToExport =
    keys.length > 0 ||
    videoKeys.length > 0 ||
    elevenLabsKeys.length > 0 ||
    cfReady ||
    Boolean(cloudflareConfig.workerProxyUrl.trim());

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6 pb-8">
        {/* Privacy Isolation Header */}
        <div className="flex flex-col gap-4 border-b border-zinc-800 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-400">
              <ShieldCheck className="h-4.5 w-4.5 shrink-0" />
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
                Local API Key Pool & Auto-Fallback
              </h1>
            </div>
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
              Keys stay strictly in this browser&apos;s{' '}
              <span className="font-mono text-zinc-300">localStorage</span>. A single saved{' '}
              <span className="font-medium text-emerald-300">Gemini</span> key automatically powers
              Chat/Coding, Image Studio, Voiceover, and Video Storyboards with automatic 429
              failover to backup &amp; free providers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportJson}
              disabled={!hasAnyKeysToExport}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Keys (JSON)</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import Keys (JSON)</span>
            </button>
            <QuickHelpButton topic="keys" size="md" />
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>

        {importFeedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              importFeedback.ok
                ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-300'
                : 'border-rose-500/35 bg-rose-950/25 text-rose-300'
            }`}
          >
            {importFeedback.text}
          </div>
        )}

        {/* Multi-Key Rotation Pool Strip */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-100">
              <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
              <span>Multi-Key Rotation Pool</span>
            </span>
            <span className="text-zinc-300 tabular-nums">
              Healthy: <strong className="text-emerald-400">{poolHealth.healthyReadyCount}</strong>/{poolHealth.totalConfigured}
            </span>
            <span className="text-zinc-400 tabular-nums">
              Gemini: {poolHealth.geminiCount} · OpenRouter: {poolHealth.openRouterCount}
            </span>
            <span className="text-sky-300 tabular-nums">
              Vision-Ready: {poolHealth.visionReadyCount}
            </span>
            {poolHealth.coolingDownCount > 0 && (
              <span className="text-amber-300 tabular-nums">
                429 Cooldown: {poolHealth.coolingDownCount}
              </span>
            )}
            {poolHealth.invalidCount > 0 && (
              <span className="text-rose-300 tabular-nums">
                Invalid: {poolHealth.invalidCount}
              </span>
            )}
          </div>
          {(poolHealth.coolingDownCount > 0 || poolHealth.invalidCount > 0) && (
            <button
              type="button"
              onClick={() => {
                resetAllKeyPoolCooldowns();
                setPoolRevision((r) => r + 1);
              }}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Cooldowns</span>
            </button>
          )}
        </section>

        {/* Add Key Form */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-100">Add Provider Key</h2>
            {preset.keyUrl && (
              <a
                href={preset.keyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
              >
                <span>Get {preset.shortName} key</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {/* Provider Segmented Selector */}
          <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-950 p-1 sm:grid-cols-3 lg:grid-cols-6">
            {PROVIDER_ORDER.map((pid) => {
              const p = PROVIDER_PRESETS[pid];
              const active = provider === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => handleProviderSelect(pid)}
                  className={`min-h-[42px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-zinc-800 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {p.shortName}
                </button>
              );
            })}
          </div>

          <p className="mb-4 text-xs text-zinc-400">{preset.freeTierNote}</p>

          <form onSubmit={handleAddKey} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">API Key</span>
                <input
                  type="password"
                  required
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={preset.keyPrefixHint}
                  autoComplete="off"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Nickname (optional)</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={`e.g. ${preset.shortName} Personal`}
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Model ID</span>
                <input
                  type="text"
                  list={`models-${provider}`}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                />
                <datalist id={`models-${provider}`}>
                  {preset.models.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>

              {provider === 'custom' ? (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">
                    CORS-Enabled Chat Completions URL
                  </span>
                  <input
                    type="url"
                    required
                    value={customEndpoint}
                    onChange={(e) => setCustomEndpoint(e.target.value)}
                    placeholder={preset.endpointHint}
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              ) : (
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">Endpoint</span>
                  <div className="flex min-h-[44px] items-center overflow-x-auto rounded-lg border border-zinc-800/70 bg-zinc-950/60 px-3 font-mono text-[11.5px] text-zinc-500">
                    {preset.endpointHint}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Add to Priority Pool</span>
              </button>
            </div>
          </form>
        </section>

        {/* Smart Quality-Ranked Auto-Router & Sticky Model Locks */}
        <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/55 p-4 sm:p-5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <span>Smart Quality-Ranked Auto-Router &amp; Sticky Model Lock</span>
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Automatically tries the #1 highest-quality model first, steps down on 429/402/410/network
              errors, and locks onto the working model in{' '}
              <span className="font-mono text-zinc-300">localStorage</span> for zero-delay reuse.
            </p>
          </div>
          <div className="space-y-2.5">
            <StickyModelLockBar
              category="text"
              labelPrefix="Chat & Storyboard"
              lock={stickyLocks.lockedTextModel}
              apiKeys={keys}
              onLockModel={(opt) => onLockModel('text', opt)}
              onUnlockModel={() => onUnlockModel('text')}
            />
            <StickyModelLockBar
              category="image"
              labelPrefix="Image & Video Visuals"
              lock={stickyLocks.lockedImageModel}
              apiKeys={keys}
              cloudflareConfig={cloudflareConfig}
              videoApiKeys={videoKeys}
              onLockModel={(opt) => onLockModel('image', opt)}
              onUnlockModel={() => onUnlockModel('image')}
            />
          </div>
        </section>

        {/* Grand Total Quota & Credits Summary Dashboard */}
        <section className="rounded-2xl border border-emerald-500/25 bg-zinc-900/60 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Coins className="h-4 w-4 text-emerald-400" />
                <span>Total Available Quota &amp; Credits Across All Keys</span>
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Live combined credits, voice characters, discovered models, and free-tier pools
                across every saved provider key.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshAllQuotas()}
              disabled={refreshingAllQuotas || grandTotal.totalSavedKeys === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-45 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingAllQuotas ? 'animate-spin' : ''}`} />
              <span>{refreshingAllQuotas ? 'Syncing Quotas...' : 'Refresh All Quotas'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Active Keys & Discovered Models */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Active Keys &amp; Models</span>
                <Layers className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold tabular-nums text-zinc-100">
                  {grandTotal.totalActiveKeys}
                </span>
                <span className="text-xs text-zinc-400">active keys</span>
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-emerald-400 tabular-nums">
                <span>{grandTotal.totalDiscoveredModels} discovered models</span>
                <span className="text-zinc-500">{grandTotal.totalRequestsToday} req today</span>
              </div>
            </div>

            {/* Combined Monetary Credits ($) */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Combined Monetary Credits</span>
                <Coins className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold tabular-nums text-emerald-300">
                  {formatUsd(grandTotal.combinedUsdRemaining)}
                </span>
                <span className="text-xs text-zinc-400">remaining</span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {grandTotal.usdProviderCount > 0
                  ? `Synced across ${grandTotal.usdProviderCount} balance-enabled key${grandTotal.usdProviderCount === 1 ? '' : 's'}`
                  : 'Sync OpenRouter / Pollinations key to fetch $ balance'}
              </p>
            </div>

            {/* Combined Voice / Character Quota */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Voice / Character Quota</span>
                <Mic className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold tabular-nums text-zinc-100">
                  {grandTotal.combinedVoiceCharsRemaining.toLocaleString()}
                </span>
                <span className="text-xs text-zinc-400">chars left</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                {grandTotal.elevenLabsKeyCount > 0
                  ? `${grandTotal.elevenLabsKeyCount} ElevenLabs key${grandTotal.elevenLabsKeyCount === 1 ? '' : 's'} · ${grandTotal.combinedVoiceCharsLimit.toLocaleString()} max`
                  : 'Add ElevenLabs key for character pool'}
              </p>
            </div>

            {/* Free Tier / Rate-Limit Pools Summary */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span>Free Tier &amp; Daily Pools</span>
                <Cpu className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-1.5 space-y-1 font-mono text-[11px] text-zinc-300 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Gemini / Groq Free</span>
                  <span className="text-emerald-300">
                    {grandTotal.geminiFreeKeyCount}G · {grandTotal.groqFreeKeyCount}Q
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">HF Monthly Quota</span>
                  <span className="text-zinc-200">{grandTotal.hfKeyCount} key{grandTotal.hfKeyCount === 1 ? '' : 's'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Cloudflare Daily</span>
                  <span className={grandTotal.cloudflareActive ? 'text-emerald-300' : 'text-zinc-500'}>
                    {grandTotal.cloudflareActive ? '10,000 Neurons/d' : 'Inactive'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Priority Key Pool List */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-sm">
              <h2 className="font-semibold text-zinc-100">Priority Failover Order</h2>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-zinc-400">
                {keys.filter((k) => k.enabled).length} / {keys.length} enabled
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetAndAutoOptimize}
                disabled={testingAll}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Reset &amp; Auto-Optimize Routing</span>
              </button>

              {keys.length > 0 && (
                <button
                  type="button"
                  onClick={handleTestAll}
                  disabled={testingAll}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{testingAll ? 'Testing All...' : 'Test All Keys'}</span>
                </button>
              )}
            </div>
          </div>

          {optimizeFeedback && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-3 text-xs text-emerald-200 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-emerald-300">
                  Auto-Routing Optimized (All Saved Keys Preserved)
                </span>
                <button
                  type="button"
                  onClick={() => setOptimizeFeedback(null)}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-emerald-300/80 hover:bg-emerald-900/50 hover:text-emerald-100"
                  aria-label="Dismiss optimization notice"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-emerald-100/90">{optimizeFeedback}</p>
              <div className="grid grid-cols-1 gap-1 pt-1 font-mono text-[11px] text-emerald-300/85 sm:grid-cols-3">
                <span>Chat: Gemini 3 → OpenRouter :free → Pollinations</span>
                <span>Search/News: Gemini → Google News RSS / Jina</span>
                <span>Images: Auto-skip 402 HF → Pollinations HD</span>
              </div>
            </div>
          )}

          {keys.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/20 px-5 py-10 text-center">
              <p className="text-sm font-medium text-zinc-300">No API keys added yet</p>
              <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500">
                Add one or more free keys above (e.g., Gemini Flash + Groq Llama 3.3 + OpenRouter
                Free) to enable instant client-side chat, tool calling, and automatic 429 failover.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/90 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              {keys.map((entry, idx) => {
                const isRevealed = Boolean(revealedIds[entry.id]);
                const isEditing = editingKeyId === entry.id;
                const provInfo = PROVIDER_PRESETS[entry.provider];

                if (isEditing) {
                  return (
                    <form
                      key={entry.id}
                      onSubmit={(e) => handleSaveEditKey(e, entry.id)}
                      className="space-y-3 bg-zinc-950/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-zinc-500">#{idx + 1}</span>
                          <span className="font-semibold text-emerald-300">
                            Editing {provInfo.shortName} Key
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingKeyId(null)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          aria-label="Cancel edit"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            API Key / Token
                          </span>
                          <div className="relative flex items-center">
                            <input
                              type={editKeyDraft.showKey ? 'text' : 'password'}
                              required
                              value={editKeyDraft.apiKey}
                              onChange={(e) =>
                                setEditKeyDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                              }
                              autoComplete="off"
                              className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 pr-10 pl-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditKeyDraft((prev) => ({ ...prev, showKey: !prev.showKey }))
                              }
                              className="absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                              aria-label={editKeyDraft.showKey ? 'Hide API key' : 'Show API key'}
                            >
                              {editKeyDraft.showKey ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            Label / Nickname
                          </span>
                          <input
                            type="text"
                            value={editKeyDraft.label}
                            onChange={(e) =>
                              setEditKeyDraft((prev) => ({ ...prev, label: e.target.value }))
                            }
                            placeholder={provInfo.shortName}
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">Model ID</span>
                          <input
                            type="text"
                            list={`edit-models-${entry.provider}`}
                            value={editKeyDraft.model}
                            onChange={(e) =>
                              setEditKeyDraft((prev) => ({ ...prev, model: e.target.value }))
                            }
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                          />
                          <datalist id={`edit-models-${entry.provider}`}>
                            {provInfo.models.map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            Endpoint URL {entry.provider === 'custom' ? '(Required)' : '(Optional Override)'}
                          </span>
                          <input
                            type="text"
                            required={entry.provider === 'custom'}
                            value={editKeyDraft.customEndpoint}
                            onChange={(e) =>
                              setEditKeyDraft((prev) => ({
                                ...prev,
                                customEndpoint: e.target.value,
                              }))
                            }
                            placeholder={provInfo.endpointHint}
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingKeyId(null)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="submit"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </form>
                  );
                }

                const discoveredModels =
                  entry.supportedModels && entry.supportedModels.length > 0
                    ? entry.supportedModels
                    : provInfo.models;
                const isSyncing = Boolean(syncingKeyIds[entry.id]);
                const isModelsOpen = Boolean(expandedModelsIds[entry.id]);
                const usageToday = getKeyUsageToday(entry);
                const quotaPillText =
                  typeof entry.quota?.remainingUsd === 'number'
                    ? `${formatUsd(entry.quota.remainingUsd)} left`
                    : entry.quota?.quotaLabel ||
                      (entry.provider === 'gemini'
                        ? `Free Tier Active — ${discoveredModels.length} Models`
                        : entry.provider === 'groq'
                          ? `Groq Free RPM/RPD — ${discoveredModels.length} Models`
                          : entry.provider === 'nvidia'
                            ? `NVIDIA NIM Credits — ${discoveredModels.length} Models`
                            : entry.provider === 'huggingface'
                              ? 'HF Monthly Inference Quota'
                              : `${discoveredModels.length} Models Ready`);

                return (
                  <div
                    key={entry.id}
                    className={`flex flex-col gap-3 p-4 transition-opacity ${
                      entry.enabled ? 'opacity-100' : 'opacity-55'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono text-xs font-semibold tabular-nums text-zinc-500">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-semibold text-zinc-100">{entry.label}</span>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span className="text-xs text-zinc-400">{provInfo.shortName}</span>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span className="truncate font-mono text-xs text-zinc-300">
                            {entry.model}
                          </span>
                        </div>

                        {/* Live Per-Key Quota Pill + Usage Today + Expandable Models Badge */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono font-medium tabular-nums ${
                              typeof entry.quota?.remainingUsd === 'number'
                                ? entry.quota.remainingUsd > 0
                                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                  : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                                : 'border-zinc-700/80 bg-zinc-950 text-zinc-300'
                            }`}
                          >
                            <Sparkles className="h-3 w-3 text-emerald-400" />
                            <span>{quotaPillText}</span>
                          </span>

                          <span className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-950/90 px-2 py-0.5 font-mono text-zinc-400 tabular-nums">
                            {usageToday} req today
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedModelsIds((prev) => ({
                                ...prev,
                                [entry.id]: !prev[entry.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-zinc-950 px-2 py-0.5 font-mono text-emerald-300 transition-colors hover:bg-emerald-500/10"
                          >
                            <span>{discoveredModels.length} Models Discovered</span>
                            {isModelsOpen ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>
                        </div>

                        {/* One-Tap Discovered Model Switcher Dropdown */}
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-sm">
                            <span className="shrink-0 text-[11px] text-zinc-500">Active Model:</span>
                            <select
                              aria-label={`Select active model for ${entry.label}`}
                              value={entry.model}
                              onChange={(e) => handleQuickSwitchKeyModel(entry.id, e.target.value)}
                              className="min-h-[34px] min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-zinc-950 px-2 font-mono text-[11.5px] text-zinc-200 focus:border-emerald-500 focus:outline-none"
                            >
                              {!discoveredModels.includes(entry.model) && (
                                <option value={entry.model}>{entry.model}</option>
                              )}
                              {discoveredModels.map((m) => (
                                <option key={m} value={m}>
                                  {m.endsWith(':free') ? `★ FREE · ${m}` : m}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                            }
                            className="inline-flex max-w-full items-center gap-1.5 font-mono text-zinc-400 hover:text-zinc-200"
                            title={isRevealed ? 'Hide API key' : 'Show API key'}
                          >
                            <span className="truncate">
                              {isRevealed ? entry.apiKey : maskApiKey(entry.apiKey)}
                            </span>
                            {isRevealed ? (
                              <EyeOff className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                            )}
                          </button>

                          <span aria-hidden="true" className="text-zinc-700">
                            |
                          </span>
                          <StatusLabel status={entry.status} latencyMs={entry.latencyMs} />
                        </div>

                        {entry.customEndpoint && (
                          <div className="truncate font-mono text-[11px] text-zinc-500">
                            {entry.customEndpoint}
                          </div>
                        )}

                        {entry.quota?.scopes && entry.quota.scopes.length > 0 && (
                          <div className="truncate font-mono text-[11px] text-zinc-500">
                            Scopes: {entry.quota.scopes.slice(0, 4).join(', ')}
                          </div>
                        )}

                        {entry.lastError && (
                          <p className="text-xs text-rose-300/90">{entry.lastError}</p>
                        )}
                      </div>

                      {/* Controls */}
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleSyncSingleKey(entry)}
                          disabled={isSyncing}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
                          title="Discover supported models & fetch live quota/balance"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                          <span>{isSyncing ? 'Syncing...' : 'Sync Models & Quota'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleTestSingle(entry)}
                          disabled={entry.status === 'testing'}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Activity className="h-3.5 w-3.5" />
                          <span>Test</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartEditKey(entry)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/50 hover:text-emerald-300 whitespace-nowrap"
                          title="Edit key"
                          aria-label={`Edit ${entry.label}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(entry.id)}
                          className={`min-h-[40px] rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            entry.enabled
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                          }`}
                        >
                          {entry.enabled ? 'Enabled' : 'Paused'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMove(idx, -1)}
                          disabled={idx === 0}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                          title="Move higher priority"
                          aria-label="Move higher priority"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMove(idx, 1)}
                          disabled={idx === keys.length - 1}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                          title="Move lower priority"
                          aria-label="Move lower priority"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(entry.id)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition-colors hover:bg-rose-950/60 hover:text-rose-400"
                          title="Remove key"
                          aria-label="Remove key"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Expandable Discovered Models Quick-Pick Drawer */}
                    {isModelsOpen && (
                      <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/80 p-3">
                        <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-400">
                          <span>
                            Tap any model to switch active model for{' '}
                            <span className="font-medium text-zinc-200">{entry.label}</span>
                          </span>
                          <span className="font-mono text-zinc-500">
                            {discoveredModels.length} total
                          </span>
                        </div>
                        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pr-1">
                          {discoveredModels.map((m) => {
                            const selected = m === entry.model;
                            const isFree = m.endsWith(':free');
                            return (
                              <button
                                key={m}
                                type="button"
                                onClick={() => handleQuickSwitchKeyModel(entry.id, m)}
                                className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                                  selected
                                    ? 'border-emerald-500 bg-emerald-500/20 font-semibold text-emerald-200'
                                    : isFree
                                      ? 'border-emerald-500/30 bg-emerald-950/25 text-emerald-300 hover:border-emerald-400'
                                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                                }`}
                              >
                                {isFree ? `FREE · ${m}` : m}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Optional BYOK AI Video API Keys (Veo, Fal.ai, Hugging Face, Custom) */}
        <section className="space-y-4 border-t border-zinc-800 pt-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-400">
              <Video className="h-4.5 w-4.5 shrink-0" />
              <h2 className="text-base font-semibold tracking-tight text-zinc-100">
                BYOK AI Video API Keys (Optional)
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              Used strictly in Media Studio → Video (.mp4) to generate real AI video clips via
              CORS-compatible endpoints. Stored locally in your browser&apos;s{' '}
              <span className="font-mono text-zinc-300">localStorage</span>.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-5">
            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-950 p-1 sm:grid-cols-4">
              {VIDEO_PROVIDER_ORDER.map((vid) => {
                const vp = VIDEO_PROVIDER_PRESETS[vid];
                const active = videoProvider === vid;
                return (
                  <button
                    key={vid}
                    type="button"
                    onClick={() => handleVideoProviderSelect(vid)}
                    className={`min-h-[40px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-zinc-800 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {vp.shortName}
                  </button>
                );
              })}
            </div>

            <p className="mb-3.5 text-xs text-zinc-400">{videoPreset.note}</p>

            <form onSubmit={handleAddVideoKey} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">Video Provider API Key</span>
                  <input
                    type="password"
                    required
                    value={videoKeyInput}
                    onChange={(e) => setVideoKeyInput(e.target.value)}
                    placeholder="Paste your BYOK video API key"
                    autoComplete="off"
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">Label (optional)</span>
                  <input
                    type="text"
                    value={videoLabel}
                    onChange={(e) => setVideoLabel(e.target.value)}
                    placeholder={`e.g. ${videoPreset.shortName} Key`}
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400">Video Model ID</span>
                  <input
                    type="text"
                    list={`video-models-${videoProvider}`}
                    value={videoModel}
                    onChange={(e) => setVideoModel(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  />
                  <datalist id={`video-models-${videoProvider}`}>
                    {videoPreset.models.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </label>

                {videoProvider === 'custom_video' ? (
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-zinc-400">
                      CORS Video Endpoint URL
                    </span>
                    <input
                      type="url"
                      required
                      value={videoCustomUrl}
                      onChange={(e) => setVideoCustomUrl(e.target.value)}
                      placeholder={videoPreset.endpointHint}
                      className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </label>
                ) : (
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-zinc-400">Endpoint</span>
                    <div className="flex min-h-[44px] items-center overflow-x-auto rounded-lg border border-zinc-800/70 bg-zinc-950/60 px-3 font-mono text-[11.5px] text-zinc-500">
                      {videoPreset.endpointHint}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>Save Video API Key</span>
                </button>
              </div>
            </form>
          </div>

          {videoKeys.length > 0 && (
            <div className="divide-y divide-zinc-800/90 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              {videoKeys.map((vk) => {
                const vp = VIDEO_PROVIDER_PRESETS[vk.provider];
                const isRevealed = Boolean(revealedVideoIds[vk.id]);
                const isEditing = editingVideoId === vk.id;

                if (isEditing) {
                  return (
                    <form
                      key={vk.id}
                      onSubmit={(e) => handleSaveEditVideoKey(e, vk.id)}
                      className="space-y-3 bg-zinc-950/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-300">
                          Editing {vp.shortName} Video Key
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditingVideoId(null)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          aria-label="Cancel video key edit"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            API Key / Token
                          </span>
                          <div className="relative flex items-center">
                            <input
                              type={editVideoDraft.showKey ? 'text' : 'password'}
                              required
                              value={editVideoDraft.apiKey}
                              onChange={(e) =>
                                setEditVideoDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                              }
                              autoComplete="off"
                              className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 pr-10 pl-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditVideoDraft((prev) => ({
                                  ...prev,
                                  showKey: !prev.showKey,
                                }))
                              }
                              className="absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                              aria-label={
                                editVideoDraft.showKey ? 'Hide video API key' : 'Show video API key'
                              }
                            >
                              {editVideoDraft.showKey ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            Label / Nickname
                          </span>
                          <input
                            type="text"
                            value={editVideoDraft.label}
                            onChange={(e) =>
                              setEditVideoDraft((prev) => ({ ...prev, label: e.target.value }))
                            }
                            placeholder={vp.shortName}
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">Model ID</span>
                          <input
                            type="text"
                            list={`edit-video-models-${vk.provider}`}
                            value={editVideoDraft.model}
                            onChange={(e) =>
                              setEditVideoDraft((prev) => ({ ...prev, model: e.target.value }))
                            }
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                          />
                          <datalist id={`edit-video-models-${vk.provider}`}>
                            {vp.models.map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            Endpoint URL {vk.provider === 'custom_video' ? '(Required)' : '(Optional Override)'}
                          </span>
                          <input
                            type="text"
                            required={vk.provider === 'custom_video'}
                            value={editVideoDraft.customEndpoint}
                            onChange={(e) =>
                              setEditVideoDraft((prev) => ({
                                ...prev,
                                customEndpoint: e.target.value,
                              }))
                            }
                            placeholder={vp.endpointHint}
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingVideoId(null)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="submit"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={vk.id}
                    className="flex flex-col gap-3 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-semibold text-zinc-100">{vk.label}</span>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className="text-zinc-400">{vp.shortName}</span>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className="font-mono text-zinc-300">{vk.model}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setRevealedVideoIds((prev) => ({ ...prev, [vk.id]: !prev[vk.id] }))
                        }
                        className="inline-flex max-w-full items-center gap-1.5 font-mono text-[11px] text-zinc-400 hover:text-zinc-200"
                        title={isRevealed ? 'Hide key' : 'Show key'}
                      >
                        <span className="truncate">
                          {isRevealed ? vk.apiKey : maskApiKey(vk.apiKey)}
                        </span>
                        {isRevealed ? (
                          <EyeOff className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                        )}
                      </button>

                      {vk.customEndpoint && (
                        <div className="truncate font-mono text-[11px] text-zinc-500">
                          {vk.customEndpoint}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEditVideoKey(vk)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300"
                        title="Edit video key"
                        aria-label={`Edit ${vk.label}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (editingVideoId === vk.id) setEditingVideoId(null);
                          onChangeVideoKeys(videoKeys.filter((item) => item.id !== vk.id));
                        }}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400"
                        aria-label="Remove video key"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Optional Smart Multi-Key ElevenLabs Voice Cloning Keys */}
        <section className="space-y-4 border-t border-zinc-800 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-400">
                <Mic className="h-4.5 w-4.5 shrink-0" />
                <h2 className="text-base font-semibold tracking-tight text-zinc-100">
                  ElevenLabs Voice Keys (Optional · Multi-Key Failover)
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-zinc-400">
                Add one or more ElevenLabs keys for cloned &amp; Hindi/English studio voices with
                live credit tracking. When credits run out—or with 0 keys—Voice Studio automatically
                falls back to Free Keyless AI Voice &amp; Offline Teleprompter Mic.
              </p>
            </div>
            <a
              href="https://elevenlabs.io/app/settings/api-keys"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
            >
              <span>Get ElevenLabs Key</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <form
            onSubmit={(e) => void handleAddElevenLabsKey(e)}
            className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-5"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">ElevenLabs API Key</span>
                <input
                  type="password"
                  required
                  value={elKeyInput}
                  onChange={(e) => setElKeyInput(e.target.value)}
                  placeholder="sk_..."
                  autoComplete="off"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Nickname (optional)</span>
                <input
                  type="text"
                  value={elLabel}
                  onChange={(e) => setElLabel(e.target.value)}
                  placeholder="e.g. ElevenLabs Personal #1"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-4 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Add &amp; Check Credits</span>
              </button>
            </div>
          </form>

          {elevenLabsKeys.length > 0 && (
            <div className="divide-y divide-zinc-800/90 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/40">
              {elevenLabsKeys.map((ek, idx) => {
                const isRevealed = Boolean(revealedElIds[ek.id]);
                const isEditing = editingElId === ek.id;
                const hasQuota =
                  typeof ek.characterLimit === 'number' && ek.characterLimit > 0;
                const remaining = hasQuota
                  ? Math.max(0, (ek.characterLimit || 0) - (ek.characterCount || 0))
                  : null;
                const pctLeft =
                  hasQuota && ek.characterLimit
                    ? Math.min(100, Math.round(((remaining || 0) / ek.characterLimit) * 100))
                    : 0;

                if (isEditing) {
                  return (
                    <form
                      key={ek.id}
                      onSubmit={(e) => handleSaveEditElKey(e, ek.id)}
                      className="space-y-3 bg-zinc-950/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-zinc-500">#{idx + 1}</span>
                          <span className="font-semibold text-emerald-300">
                            Editing ElevenLabs Key
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingElId(null)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          aria-label="Cancel ElevenLabs edit"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            ElevenLabs API Key
                          </span>
                          <div className="relative flex items-center">
                            <input
                              type={editElDraft.showKey ? 'text' : 'password'}
                              required
                              value={editElDraft.apiKey}
                              onChange={(e) =>
                                setEditElDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                              }
                              autoComplete="off"
                              className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 pr-10 pl-3 font-mono text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditElDraft((prev) => ({ ...prev, showKey: !prev.showKey }))
                              }
                              className="absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                              aria-label={
                                editElDraft.showKey
                                  ? 'Hide ElevenLabs key'
                                  : 'Show ElevenLabs key'
                              }
                            >
                              {editElDraft.showKey ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[11px] font-medium text-zinc-400">
                            Label / Nickname
                          </span>
                          <input
                            type="text"
                            value={editElDraft.label}
                            onChange={(e) =>
                              setEditElDraft((prev) => ({ ...prev, label: e.target.value }))
                            }
                            placeholder="ElevenLabs Personal"
                            className="min-h-[42px] w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingElId(null)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                        <button
                          type="submit"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={ek.id}
                    className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                      ek.enabled ? 'opacity-100' : 'opacity-55'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-zinc-500">#{idx + 1}</span>
                        <span className="text-sm font-semibold text-zinc-100">{ek.label}</span>
                        {ek.tier && (
                          <span className="font-mono text-[11px] uppercase text-emerald-400">
                            {ek.tier}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setRevealedElIds((prev) => ({ ...prev, [ek.id]: !prev[ek.id] }))
                        }
                        className="inline-flex max-w-full items-center gap-1.5 font-mono text-[11px] text-zinc-400 hover:text-zinc-200"
                        title={isRevealed ? 'Hide ElevenLabs key' : 'Show ElevenLabs key'}
                      >
                        <span className="truncate">
                          {isRevealed ? ek.apiKey : maskApiKey(ek.apiKey)}
                        </span>
                        {isRevealed ? (
                          <EyeOff className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Eye className="h-3.5 w-3.5 shrink-0" />
                        )}
                      </button>

                      {hasQuota && remaining !== null && (
                        <div className="max-w-xs space-y-1 pt-0.5">
                          <div className="flex justify-between font-mono text-[11px] tabular-nums">
                            <span className={remaining < 500 ? 'text-amber-300' : 'text-emerald-400'}>
                              {remaining.toLocaleString()} chars left
                            </span>
                            <span className="text-zinc-500">
                              of {ek.characterLimit?.toLocaleString()}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className={`h-full ${remaining < 500 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                              style={{ width: `${pctLeft}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {ek.lastError && <p className="text-xs text-rose-300/90">{ek.lastError}</p>}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCheckElevenLabsQuota(ek)}
                        disabled={checkingElId === ek.id}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
                      >
                        <Activity className="h-3.5 w-3.5" />
                        <span>{checkingElId === ek.id ? 'Checking...' : 'Check Credits'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEditElKey(ek)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300"
                        title="Edit ElevenLabs key"
                        aria-label={`Edit ${ek.label}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onChangeElevenLabsKeys(
                            elevenLabsKeys.map((item) =>
                              item.id === ek.id ? { ...item, enabled: !item.enabled } : item,
                            ),
                          )
                        }
                        className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-medium ${
                          ek.enabled
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                        }`}
                      >
                        {ek.enabled ? 'On' : 'Paused'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMoveElevenLabsKey(idx, -1)}
                        disabled={idx === 0}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        aria-label="Move ElevenLabs key up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveElevenLabsKey(idx, 1)}
                        disabled={idx === elevenLabsKeys.length - 1}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                        aria-label="Move ElevenLabs key down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingElId === ek.id) setEditingElId(null);
                          onChangeElevenLabsKeys(
                            elevenLabsKeys
                              .filter((item) => item.id !== ek.id)
                              .map((item, i) => ({ ...item, priority: i })),
                          );
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400"
                        aria-label="Remove ElevenLabs key"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Cloudflare Workers AI (Tier 1 Free Daily Image & Video Visual Engine) */}
        <section className="space-y-4 border-t border-zinc-800 pt-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Cloud className="h-4 w-4 text-emerald-400" />
                <span>Cloudflare Workers AI (Tier 1 Image &amp; Video Visuals)</span>
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Generates free daily images via your CORS proxy Worker (
                <span className="font-mono text-zinc-300">@cf/black-forest-labs/flux-1-schnell</span>
                ) for both <span className="text-zinc-200">Media &gt; Image</span> and{' '}
                <span className="text-zinc-200">Media &gt; Video (.mp4)</span> slides, with
                automatic fallback to Hugging Face, Gemini Image, and Pollinations.
              </p>
            </div>
            <span
              className={`font-mono text-[11px] font-medium ${
                cfReady ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {cfReady ? 'Tier 1 Active' : 'Token Needed'}
            </span>
          </div>

          <form
            onSubmit={handleSaveCloudflare}
            className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">
                  Worker Proxy URL (https://... or same-origin /api/cf)
                </span>
                <input
                  type="text"
                  value={cfProxyUrl}
                  onChange={(e) => setCfProxyUrl(e.target.value)}
                  placeholder="https://your-worker.your-subdomain.workers.dev or /api/cf"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">
                  Cloudflare Account ID (Optional if configured in Worker)
                </span>
                <input
                  type="text"
                  value={cfAccountId}
                  onChange={(e) => setCfAccountId(e.target.value)}
                  placeholder="Your Cloudflare Account ID"
                  autoComplete="off"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">
                  Cloudflare API Token (Saved locally in browser)
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showCfToken ? 'text' : 'password'}
                    value={cfApiToken}
                    onChange={(e) => setCfApiToken(e.target.value)}
                    placeholder="Your Cloudflare API Token"
                    autoComplete="off"
                    className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 pr-11 pl-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCfToken((v) => !v)}
                    className="absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    aria-label={showCfToken ? 'Hide Cloudflare token' : 'Show Cloudflare token'}
                  >
                    {showCfToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-400">Image / Text Model ID</span>
                <input
                  type="text"
                  required
                  list="cloudflare-supported-models"
                  value={cfModelId}
                  onChange={(e) => setCfModelId(e.target.value)}
                  placeholder="@cf/black-forest-labs/flux-1-schnell"
                  className="min-h-[44px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                />
                <datalist id="cloudflare-supported-models">
                  {(cloudflareConfig.supportedModels || DEFAULT_CLOUDFLARE_MODELS).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>
            </div>

            {/* Cloudflare Quota Pill + Discovered @cf Models */}
            <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300">
                    <Sparkles className="h-3 w-3" />
                    <span>10,000 Neurons/day Free Tier</span>
                  </span>
                  <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-zinc-400 tabular-nums">
                    {getKeyUsageToday(cloudflareConfig)} req today
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCfModelsExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-zinc-900 px-2 py-0.5 font-mono text-emerald-300 hover:bg-emerald-500/10"
                >
                  <span>
                    {(cloudflareConfig.supportedModels || DEFAULT_CLOUDFLARE_MODELS).length} Models
                    Discovered
                  </span>
                  {cfModelsExpanded ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </div>
              {cfModelsExpanded && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(cloudflareConfig.supportedModels || DEFAULT_CLOUDFLARE_MODELS).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setCfModelId(m);
                        const saved = saveCloudflareConfig({ ...cloudflareConfig, modelId: m });
                        onChangeCloudflareConfig(saved);
                      }}
                      className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                        cfModelId === m
                          ? 'border-emerald-500 bg-emerald-500/20 font-semibold text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {cfNotice && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs break-words ${
                  cfNotice.ok
                    ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
                    : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
                }`}
              >
                {cfNotice.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleResetCloudflareDefaults}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Defaults</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTestCloudflare()}
                  disabled={testingCf || !cfProxyUrl.trim()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-45 whitespace-nowrap"
                >
                  <Activity className="h-3.5 w-3.5" />
                  <span>{testingCf ? 'Testing Worker...' : 'Test Connection'}</span>
                </button>

                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Cloudflare Config</span>
                </button>
              </div>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
