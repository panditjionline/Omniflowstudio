/**
 * OmniFlow 4.0 — 4-Tier Universal AI Provider Manager & Device Capability Detector
 *
 * Cleanly detects browser/hardware capabilities (RAM, CPU cores, WebGL2/GPU vs Software GL,
 * WebGPU, WebCodecs H.264/AAC/Opus) and resolves active AI Provider Tier (Tier 1 User Keys
 * through Tier 4 100% Offline Native 3D Procedural Engine).
 */

import { ApiKeyEntry } from '../types/studio';

export type ProviderTierNumber = 1 | 2 | 3 | 4;

export interface ProviderTierStatus {
  activeTier: ProviderTierNumber;
  tierLabel: string;
  shortBadge: string;
  detail: string;
  hasUserLlmKey: boolean;
  hasUserVoiceKey: boolean;
  canRunOffline: true;
  tierRows: Array<{
    tier: ProviderTierNumber;
    name: string;
    active: boolean;
    detail: string;
  }>;
}

export interface DeviceCapabilityReport {
  tier: 'high' | 'balanced' | 'mobile_safe';
  ramGb: number | null;
  cpuCores: number;
  hasWebGl2: boolean;
  isSoftwareWebGl: boolean;
  gpuRenderer: string;
  hasWebGpu: boolean;
  hasWebCodecsVideo: boolean;
  hasWebCodecsAudio: boolean;
  recommendedResolution: '1080p' | '720p';
  recommendedFps: 60 | 30;
  max3dShortEdgePx: number;
  summaryBadge: string;
}

let cachedDeviceReport: DeviceCapabilityReport | null = null;

/**
 * Inspects device RAM, CPU cores, GPU/WebGL2, WebGPU, and WebCodecs support once
 * and caches a mobile-safe capability profile.
 */
export function detectDeviceCapabilities(): DeviceCapabilityReport {
  if (cachedDeviceReport) return cachedDeviceReport;

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ramGb =
    typeof (nav as unknown as { deviceMemory?: number } | undefined)?.deviceMemory === 'number'
      ? (nav as unknown as { deviceMemory: number }).deviceMemory
      : null;
  const cpuCores = typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const hasWebGpu = Boolean(nav && 'gpu' in nav);
  const hasWebCodecsVideo =
    typeof window !== 'undefined' && typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder === 'function';
  const hasWebCodecsAudio =
    typeof window !== 'undefined' && typeof (window as unknown as { AudioEncoder?: unknown }).AudioEncoder === 'function';

  let hasWebGl2 = false;
  let isSoftwareWebGl = false;
  let gpuRenderer = 'Canvas 2D Fallback';

  if (typeof document !== 'undefined') {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (gl) {
        hasWebGl2 = gl instanceof WebGL2RenderingContext;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        gpuRenderer = String(gl.getParameter(param) || 'WebGL GPU');
        isSoftwareWebGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      hasWebGl2 = false;
      isSoftwareWebGl = true;
    }
  }

  const isLowRam = ramGb !== null && ramGb <= 4;
  const isMobileSafe = isLowRam || isSoftwareWebGl || !hasWebGl2 || cpuCores <= 4;
  const isHigh = !isMobileSafe && (ramGb === null || ramGb >= 8) && cpuCores >= 8 && hasWebGl2;

  const tier: DeviceCapabilityReport['tier'] = isHigh
    ? 'high'
    : isMobileSafe
      ? 'mobile_safe'
      : 'balanced';

  const recommendedResolution: '1080p' | '720p' = isLowRam || isSoftwareWebGl ? '720p' : '1080p';
  const recommendedFps: 60 | 30 = isSoftwareWebGl ? 30 : 60;
  const max3dShortEdgePx = isSoftwareWebGl ? 480 : isLowRam ? 540 : 720;

  const ramLabel = ramGb ? `${ramGb}GB` : 'Auto RAM';
  const gpuShort = isSoftwareWebGl
    ? 'Soft-GL'
    : hasWebGl2
      ? 'WebGL2 GPU'
      : '2D Safe';

  cachedDeviceReport = {
    tier,
    ramGb,
    cpuCores,
    hasWebGl2,
    isSoftwareWebGl,
    gpuRenderer,
    hasWebGpu,
    hasWebCodecsVideo,
    hasWebCodecsAudio,
    recommendedResolution,
    recommendedFps,
    max3dShortEdgePx,
    summaryBadge: `${gpuShort} • ${ramLabel} • ${recommendedResolution}`,
  };

  return cachedDeviceReport;
}

/**
 * Resolves the active OmniFlow 4-Tier Provider Chain from the user's configured keys.
 */
export function resolveActiveProviderTier(
  apiKeys: ApiKeyEntry[],
  elevenLabsKey?: string,
): ProviderTierStatus {
  const activeKeys = (apiKeys || []).filter(
    (k) => k && k.apiKey && k.apiKey.trim().length > 6 && k.enabled !== false,
  );
  const hasGemini = activeKeys.some((k) => k.provider === 'gemini');
  const hasOtherLlm = activeKeys.some((k) => k.provider !== 'gemini');
  const hasUserLlmKey = hasGemini || hasOtherLlm;
  const hasUserVoiceKey = Boolean((elevenLabsKey && elevenLabsKey.trim().length > 8) || hasGemini);

  const activeTier: ProviderTierNumber = hasUserLlmKey ? 1 : 4;
  const tierLabel = hasUserLlmKey
    ? 'Tier 1: User AI Keys + Native 3D Engine'
    : 'Tier 4: 100% Native 3D Procedural (Zero-Key Ready)';
  const shortBadge = hasUserLlmKey ? 'Tier 1 • Keys + Pure 3D' : 'Tier 4 • Pure 3D Offline';
  const detail = hasUserLlmKey
    ? 'Using your configured API keys for script/voice, paired with instant 0-cost Native 3D visuals.'
    : 'Zero API keys required: Offline Procedural Storyboard + Web Audio BGM + 60fps 3D Digital Human ready.';

  return {
    activeTier,
    tierLabel,
    shortBadge,
    detail,
    hasUserLlmKey,
    hasUserVoiceKey,
    canRunOffline: true,
    tierRows: [
      {
        tier: 1,
        name: 'Tier 1 — User API Keys (Gemini / ElevenLabs / OpenRouter)',
        active: hasUserLlmKey || hasUserVoiceKey,
        detail: hasUserLlmKey ? 'Connected for script & voiceover' : 'Optional (not required)',
      },
      {
        tier: 2,
        name: 'Tier 2 — External AI Image APIs (Disabled)',
        active: false,
        detail: '100% OFF — zero external AI images or quota errors in videos',
      },
      {
        tier: 3,
        name: 'Tier 3 — Browser Synthesis (Web Audio BGM/SFX + Lip-Sync)',
        active: true,
        detail: 'Active locally at 0ms network cost',
      },
      {
        tier: 4,
        name: 'Tier 4 — 100% Native 3D Procedural Engine',
        active: true,
        detail: 'Always active — works offline with 0 API keys',
      },
    ],
  };
}
