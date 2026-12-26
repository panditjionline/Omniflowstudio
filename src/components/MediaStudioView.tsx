import { Clapperboard, Film, Image, Mic, Scissors, Video } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { SelectableModelOption } from '../services/modelRouter';
import { ElevenLabsQuotaResult } from '../services/ttsService';
import {
  ApiKeyEntry,
  CloudflareConfig,
  ElevenLabsKeyEntry,
  KeyHealthStatus,
  StickyModelLock,
  VideoApiKeyEntry,
} from '../types/studio';
import { CanvasImageEditor } from './media/CanvasImageEditor';
import { CreatorRenderStudio, IncomingMp4StudioDraft } from './media/CreatorRenderStudio';
import { MotionAnimationBuilder } from './media/MotionAnimationBuilder';
import { IncomingReelImage, VideoStudioMp4 } from './media/VideoStudioMp4';
import { VoiceAudioStudio } from './media/VoiceAudioStudio';
import { QuickHelpButton } from './QuickHelpButton';

const QuickReelStudioView = lazy(() =>
  import('./QuickReelStudio/QuickReelStudioView').then((mod) => ({
    default: mod.QuickReelStudioView,
  })),
);

const RigStudioView = lazy(() =>
  import('./media/RigStudioView').then((mod) => ({
    default: mod.RigStudioView,
  })),
);

export type MediaSubTab = 'image' | 'animation' | 'voice' | 'video' | 'bridge' | 'rig';

interface MediaStudioViewProps {
  activeSubTab: MediaSubTab;
  onSelectSubTab: (sub: MediaSubTab) => void;
  apiKeys: ApiKeyEntry[];
  videoApiKeys: VideoApiKeyEntry[];
  elevenLabsKeys: ElevenLabsKeyEntry[];
  cloudflareConfig: CloudflareConfig;
  lockedImageModel: StickyModelLock | null;
  onLockImageModel: (option: SelectableModelOption) => void;
  onUnlockImageModel: () => void;
  onSwitchKeyModel?: (keyId: string, model: string) => void;
  onChangeCloudflareModel?: (model: string) => void;
  onRecordCloudflareUsage?: () => void;
  onUpdateElevenLabsQuota: (keyId: string, quota: ElevenLabsQuotaResult) => void;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onSaveToWorkspace: (filename: string, content: string) => void;
  voiceScript: string;
  onChangeVoiceScript: (text: string) => void;
  sharedAudioBlob: Blob | null;
  sharedAudioLabel: string | null;
  onSendAudioToVideoStudio: (blob: Blob, label: string) => void;
  onClearSharedAudio: () => void;
  incomingStudioDraft?: IncomingMp4StudioDraft | null;
  onConsumeIncomingStudioDraft?: () => void;
  onSendRigDraftToMp4Studio?: (draft: IncomingMp4StudioDraft) => void;
  onNavigateKeys: () => void;
}

const SUB_TABS: Array<{ id: MediaSubTab; label: string; icon: typeof Image }> = [
  { id: 'image', label: 'Image', icon: Image },
  { id: 'voice', label: 'Voice & Audio', icon: Mic },
  { id: 'video', label: 'Reel & Video', icon: Video },
  { id: 'bridge', label: 'MP4 Studio', icon: Film },
  { id: 'rig', label: 'Rig Studio', icon: Scissors },
  { id: 'animation', label: 'Motion CSS', icon: Clapperboard },
];

export function MediaStudioView({
  activeSubTab,
  onSelectSubTab,
  apiKeys,
  videoApiKeys,
  elevenLabsKeys,
  cloudflareConfig,
  lockedImageModel,
  onLockImageModel,
  onUnlockImageModel,
  onSwitchKeyModel,
  onChangeCloudflareModel,
  onRecordCloudflareUsage,
  onUpdateElevenLabsQuota,
  onKeyHealthUpdate,
  onSaveToWorkspace,
  voiceScript,
  onChangeVoiceScript,
  sharedAudioBlob,
  sharedAudioLabel,
  onSendAudioToVideoStudio,
  onClearSharedAudio,
  incomingStudioDraft,
  onConsumeIncomingStudioDraft,
  onSendRigDraftToMp4Studio,
  onNavigateKeys,
}: MediaStudioViewProps) {
  const [incomingReelImages, setIncomingReelImages] = useState<IncomingReelImage[]>([]);
  const [reelMode, setReelMode] = useState<'quick' | 'ai60fps'>('quick');
  const tabButtonRefs = useRef<Partial<Record<MediaSubTab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const scrollActive = (behavior: ScrollBehavior) => {
      const btn = tabButtonRefs.current[activeSubTab];
      if (btn && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ behavior, inline: 'center', block: 'nearest' });
      }
    };
    scrollActive('smooth');
    const onResize = () => scrollActive('auto');
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeSubTab]);

  const handleSendImageToVideoStudio = (imageUrl: string, title: string, prompt: string) => {
    setIncomingReelImages((prev) => [
      ...prev,
      {
        id: `reel_img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        imageUrl,
        title,
        prompt,
      },
    ]);
    setReelMode('ai60fps');
    onSelectSubTab('video');
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950">
      {/* Sub-Studio Segmented Switcher */}
      <div className="border-b border-zinc-800/90 bg-zinc-950 px-3.5 py-2.5 sm:px-4">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <div
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto rounded-xl bg-zinc-900 p-1 sm:grid sm:grid-cols-6"
            role="tablist"
            aria-label="Media Studio Tools"
          >
            {SUB_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabButtonRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectSubTab(tab.id)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-zinc-800 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
          <QuickHelpButton topic="media" size="sm" />
        </div>
      </div>

      {/* Active Media Tool Viewport */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-5xl pb-6">
          {activeSubTab === 'image' && (
            <CanvasImageEditor
              apiKeys={apiKeys}
              videoApiKeys={videoApiKeys}
              cloudflareConfig={cloudflareConfig}
              lockedImageModel={lockedImageModel}
              onLockImageModel={onLockImageModel}
              onUnlockImageModel={onUnlockImageModel}
              onSwitchKeyModel={onSwitchKeyModel}
              onChangeCloudflareModel={onChangeCloudflareModel}
              onRecordCloudflareUsage={onRecordCloudflareUsage}
              onKeyHealthUpdate={onKeyHealthUpdate}
              onSendImageToVideoStudio={handleSendImageToVideoStudio}
              onNavigateKeys={onNavigateKeys}
            />
          )}
          {activeSubTab === 'animation' && (
            <MotionAnimationBuilder
              apiKeys={apiKeys}
              onKeyHealthUpdate={onKeyHealthUpdate}
              onSaveToWorkspace={onSaveToWorkspace}
              sharedAudioBlob={sharedAudioBlob}
              sharedAudioLabel={sharedAudioLabel}
            />
          )}
          {activeSubTab === 'voice' && (
            <VoiceAudioStudio
              scriptText={voiceScript}
              onChangeScript={onChangeVoiceScript}
              apiKeys={apiKeys}
              elevenLabsKeys={elevenLabsKeys}
              onUpdateElevenLabsQuota={onUpdateElevenLabsQuota}
              onKeyHealthUpdate={onKeyHealthUpdate}
              onSendAudioToVideoStudio={onSendAudioToVideoStudio}
              onNavigateKeys={onNavigateKeys}
            />
          )}
          {activeSubTab === 'video' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/75 p-1.5">
                <div
                  role="tablist"
                  aria-label="Reel and Video Mode"
                  className="grid w-full grid-cols-2 gap-1.5 sm:inline-flex sm:w-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reelMode === 'quick'}
                    onClick={() => setReelMode('quick')}
                    className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap touch-manipulation ${
                      reelMode === 'quick'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                    }`}
                  >
                    Quick Reel (Zero API)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reelMode === 'ai60fps'}
                    onClick={() => setReelMode('ai60fps')}
                    className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap touch-manipulation ${
                      reelMode === 'ai60fps'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                    }`}
                  >
                    60fps AI Studio
                  </button>
                </div>
              </div>

              {reelMode === 'quick' ? (
                <Suspense
                  fallback={
                    <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-900/40 text-sm text-zinc-400">
                      Loading Quick Reel Studio...
                    </div>
                  }
                >
                  <QuickReelStudioView />
                </Suspense>
              ) : (
                <VideoStudioMp4
                  apiKeys={apiKeys}
                  videoApiKeys={videoApiKeys}
                  cloudflareConfig={cloudflareConfig}
                  lockedImageModel={lockedImageModel}
                  onLockImageModel={onLockImageModel}
                  onUnlockImageModel={onUnlockImageModel}
                  onSwitchKeyModel={onSwitchKeyModel}
                  onChangeCloudflareModel={onChangeCloudflareModel}
                  onRecordCloudflareUsage={onRecordCloudflareUsage}
                  onKeyHealthUpdate={onKeyHealthUpdate}
                  sharedAudioBlob={sharedAudioBlob}
                  sharedAudioLabel={sharedAudioLabel}
                  onClearSharedAudio={onClearSharedAudio}
                  incomingReelImages={incomingReelImages}
                  onConsumeIncomingReelImages={() => setIncomingReelImages([])}
                  onNavigateKeys={onNavigateKeys}
                />
              )}
            </div>
          )}
          {activeSubTab === 'bridge' && (
            <CreatorRenderStudio
              apiKeys={apiKeys}
              elevenLabsKeys={elevenLabsKeys}
              onKeyHealthUpdate={onKeyHealthUpdate}
              sharedAudioBlob={sharedAudioBlob}
              sharedAudioLabel={sharedAudioLabel}
              incomingDraft={incomingStudioDraft}
              onConsumeIncomingDraft={onConsumeIncomingStudioDraft}
              onSwitchToBrowserReel={() => onSelectSubTab('video')}
              onNavigateKeys={onNavigateKeys}
            />
          )}
          {activeSubTab === 'rig' && (
            <Suspense
              fallback={
                <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-zinc-800/80 bg-zinc-900/40 text-sm text-zinc-400">
                  Loading Rig Studio...
                </div>
              }
            >
              <RigStudioView
                onSendToMp4Studio={(draft) => {
                  if (onSendRigDraftToMp4Studio) {
                    onSendRigDraftToMp4Studio(draft);
                  } else {
                    onSelectSubTab('bridge');
                  }
                }}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
}
