import {
  Database,
  Download,
  Film,
  KeyRound,
  Mic,
  Music,
  Pause,
  Play,
  RefreshCw,
  ScrollText,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { globalMediaManager } from '../../services/globalMediaManager';
import { getActiveGeminiKeys } from '../../services/imageService';
import {
  loadClonedVoices,
  loadMediaEnginePrefs,
  saveMediaEnginePrefs,
} from '../../services/storage';
import {
  checkElevenLabsQuota,
  clearTtsAudioCache,
  ELEVENLABS_MODELS,
  ElevenLabsQuotaResult,
  fetchElevenLabsVoices,
  GEMINI_TTS_VOICES,
  generateVoiceoverWithFallback,
  POLLINATIONS_FREE_VOICES,
  PollinationsVoiceId,
  sanitizeScriptForTts,
} from '../../services/ttsService';
import {
  ApiKeyEntry,
  ElevenLabsKeyEntry,
  ElevenLabsModelId,
  ElevenLabsVoice,
  GeminiVoiceName,
  KeyHealthStatus,
  TtsGenerationResult,
  VoiceEngineMode,
} from '../../types/studio';
import { VoiceCloneStudio } from './VoiceCloneStudio';

interface VoiceAudioStudioProps {
  scriptText: string;
  onChangeScript: (text: string) => void;
  apiKeys?: ApiKeyEntry[];
  elevenLabsKeys: ElevenLabsKeyEntry[];
  onUpdateElevenLabsQuota?: (keyId: string, quota: ElevenLabsQuotaResult) => void;
  onKeyHealthUpdate?: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
  onSendAudioToVideoStudio?: (blob: Blob, label: string) => void;
  onNavigateKeys?: () => void;
}

type StudioPresetId = 'broadcast' | 'podcast_warm' | 'radio_crisp' | 'hall_reverb' | 'cinematic';

interface StudioPreset {
  id: StudioPresetId;
  label: string;
  lowGain: number;
  midGain: number;
  highGain: number;
  reverbWet: number;
  reverbDecay: number;
}

const STUDIO_PRESETS: StudioPreset[] = [
  { id: 'broadcast', label: 'Dry Broadcast', lowGain: 2, midGain: 1, highGain: 2, reverbWet: 0, reverbDecay: 0.4 },
  { id: 'podcast_warm', label: 'Podcast Warm', lowGain: 5, midGain: -1, highGain: 1.5, reverbWet: 0.08, reverbDecay: 0.6 },
  { id: 'radio_crisp', label: 'Radio Crisp', lowGain: -3, midGain: 4.5, highGain: 5, reverbWet: 0.05, reverbDecay: 0.4 },
  { id: 'hall_reverb', label: 'Hall Reverb', lowGain: 1, midGain: 0, highGain: 2, reverbWet: 0.36, reverbDecay: 2.1 },
  { id: 'cinematic', label: 'Cinematic Echo', lowGain: 4, midGain: -1.5, highGain: 3, reverbWet: 0.48, reverbDecay: 3.0 },
];

const SAMPLE_SCRIPTS = [
  {
    label: 'English Tech Intro',
    text: 'Welcome to OmniFlow Mobile Studio. Build full web apps, design crisp thumbnails, and generate clean studio voiceovers directly from your smartphone browser.',
  },
  {
    label: 'Hindi / Hinglish Reel',
    text: 'नमस्ते क्रिएटर्स! अब अपने मोबाइल ब्राउज़र से ही बिना किसी पेड सर्वर के AI वीडियो, थंबनेल और स्टूडियो वॉयसओवर बनाइए।',
  },
];

function createSyntheticImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.4);
      channelData[i] = (Math.random() * 2 - 1) * decay;
    }
  }
  return impulse;
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

interface IndexedVoice {
  id: string;
  voice: SpeechSynthesisVoice;
}

export function VoiceAudioStudio({
  scriptText,
  onChangeScript,
  apiKeys = [],
  elevenLabsKeys,
  onUpdateElevenLabsQuota,
  onKeyHealthUpdate,
  onSendAudioToVideoStudio,
  onNavigateKeys,
}: VoiceAudioStudioProps) {
  const [studioMode, setStudioMode] = useState<'voiceover' | 'cloning'>('voiceover');

  // Multi-Tier AI Voiceover Generator state (ElevenLabs + Gemini Voice + Pollinations Free)
  const [preferMode, setPreferMode] = useState<VoiceEngineMode>(
    () => loadMediaEnginePrefs().voiceMode,
  );
  const [geminiVoice, setGeminiVoice] = useState<GeminiVoiceName>(
    () => loadMediaEnginePrefs().geminiVoice,
  );
  const [geminiStylePrompt, setGeminiStylePrompt] = useState<string>('');
  const [elVoices, setElVoices] = useState<ElevenLabsVoice[]>(() =>
    loadClonedVoices().map((cv) => ({
      voice_id: cv.voiceId,
      name: cv.name,
      category: 'cloned',
    })),
  );
  const [selectedElKeyId, setSelectedElKeyId] = useState<string>('');
  const [selectedElVoiceId, setSelectedElVoiceId] = useState<string>(
    () => loadClonedVoices()[0]?.voiceId || '',
  );
  const [customElVoiceId, setCustomElVoiceId] = useState<string>(() => {
    try {
      return window.localStorage.getItem('omniflow_custom_el_voice_id') || '';
    } catch {
      return '';
    }
  });
  const [elStability, setElStability] = useState<number>(0.5);
  const [elSimilarityBoost, setElSimilarityBoost] = useState<number>(0.78);
  const [elModelId, setElModelId] = useState<ElevenLabsModelId>('eleven_multilingual_v2');
  const [loadingElVoices, setLoadingElVoices] = useState(false);

  const [freeVoiceId, setFreeVoiceId] = useState<PollinationsVoiceId>('nova');
  const [isGeneratingTts, setIsGeneratingTts] = useState(false);
  const [ttsStatus, setTtsStatus] = useState('');
  const [ttsResult, setTtsResult] = useState<TtsGenerationResult | null>(null);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  // Quick Browser Speech Preview state
  const [voices, setVoices] = useState<IndexedVoice[]>([]);
  const [langFilter, setLangFilter] = useState<'all' | 'en' | 'hi'>('all');
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [speakingState, setSpeakingState] = useState<'idle' | 'speaking' | 'paused'>('idle');
  const [spokenCharIndex, setSpokenCharIndex] = useState(0);

  // Tier 3 Offline Teleprompter + Web Audio Studio Enhancer state
  const [presetId, setPresetId] = useState<StudioPresetId>('podcast_warm');
  const [noiseGateEnabled, setNoiseGateEnabled] = useState(true);
  const [duckMusicDuringMic, setDuckMusicDuringMic] = useState(true);
  const [bedPlaying, setBedPlaying] = useState(false);

  const [teleprompterOpen, setTeleprompterOpen] = useState(false);
  const [prompterScrolling, setPrompterScrolling] = useState(false);
  const [prompterWpm, setPrompterWpm] = useState(135);
  const prompterBoxRef = useRef<HTMLDivElement>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const bedNodesRef = useRef<{ stop: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const gateRafRef = useRef<number>(0);

  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const activeElevenKeys = useMemo(
    () => elevenLabsKeys.filter((k) => k.enabled && k.apiKey.trim().length > 0),
    [elevenLabsKeys],
  );
  const activeGeminiKeys = useMemo(() => getActiveGeminiKeys(apiKeys), [apiKeys]);

  const totalRemainingElCredits = useMemo(() => {
    let sum = 0;
    let known = false;
    for (const k of activeElevenKeys) {
      if (typeof k.characterLimit === 'number' && k.characterLimit > 0) {
        known = true;
        sum += Math.max(0, k.characterLimit - (k.characterCount || 0));
      }
    }
    return known ? sum : null;
  }, [activeElevenKeys]);

  const selectedElevenKey = useMemo(
    () =>
      activeElevenKeys.find((k) => k.id === selectedElKeyId) || activeElevenKeys[0] || null,
    [activeElevenKeys, selectedElKeyId],
  );

  useEffect(() => {
    if (activeElevenKeys.length > 0 && !activeElevenKeys.some((k) => k.id === selectedElKeyId)) {
      setSelectedElKeyId(activeElevenKeys[0].id);
    }
  }, [activeElevenKeys, selectedElKeyId]);

  // Load ElevenLabs voices + merge saved local cloned Voice IDs + refresh character quota
  const handleRefreshElevenVoices = async (overrideKey?: ElevenLabsKeyEntry | null) => {
    const targetKey = overrideKey || selectedElevenKey;
    const savedLocalVoices: ElevenLabsVoice[] = loadClonedVoices().map((cv) => ({
      voice_id: cv.voiceId,
      name: cv.name,
      category: 'cloned',
    }));
    if (!targetKey) {
      setElVoices(savedLocalVoices);
      return;
    }
    setLoadingElVoices(true);
    try {
      const [list, quota] = await Promise.all([
        fetchElevenLabsVoices(targetKey.apiKey),
        checkElevenLabsQuota(targetKey.apiKey),
      ]);
      onUpdateElevenLabsQuota?.(targetKey.id, quota);
      const merged: ElevenLabsVoice[] = [...savedLocalVoices];
      for (const remote of list) {
        if (!merged.some((v) => v.voice_id === remote.voice_id)) {
          merged.push(remote);
        }
      }
      setElVoices(merged);
      if (merged.length > 0 && !merged.some((v) => v.voice_id === selectedElVoiceId)) {
        setSelectedElVoiceId(merged[0].voice_id);
      }
    } catch (err) {
      setElVoices((prev) => (prev.length > 0 ? prev : savedLocalVoices));
      setAudioNotice(
        err instanceof Error ? err.message : 'Could not load ElevenLabs voices.',
      );
    } finally {
      setLoadingElVoices(false);
    }
  };

  useEffect(() => {
    if (selectedElevenKey) {
      void handleRefreshElevenVoices(selectedElevenKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedElevenKey?.id]);

  useEffect(() => {
    if (studioMode !== 'voiceover') return;
    const savedLocal = loadClonedVoices().map((cv) => ({
      voice_id: cv.voiceId,
      name: cv.name,
      category: 'cloned',
    }));
    if (savedLocal.length === 0) return;
    setElVoices((prev) => {
      const merged = [...savedLocal];
      for (const existing of prev) {
        if (!merged.some((v) => v.voice_id === existing.voice_id)) {
          merged.push(existing);
        }
      }
      return merged;
    });
  }, [studioMode]);

  useEffect(() => {
    if (!speechSupported) return;
    const syncVoices = () => {
      const loaded = window.speechSynthesis.getVoices().map((voice, idx) => ({
        id: `${idx}::${voice.voiceURI}::${voice.lang}::${voice.name}`,
        voice,
      }));
      setVoices(loaded);
      setSelectedVoiceId((current) => {
        if (current && loaded.some((item) => item.id === current)) return current;
        const preferred =
          loaded.find((item) => /en-US|en-GB|en-IN/i.test(item.voice.lang)) || loaded[0];
        return preferred ? preferred.id : '';
      });
    };
    syncVoices();
    window.speechSynthesis.onvoiceschanged = syncVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [speechSupported]);

  // Teleprompter smooth auto-scroll loop
  useEffect(() => {
    if (!prompterScrolling || !teleprompterOpen) return;
    let rafId = 0;
    let lastTs = performance.now();
    const step = (now: number) => {
      const el = prompterBoxRef.current;
      if (el) {
        const dt = Math.min(0.1, (now - lastTs) / 1000);
        lastTs = now;
        const pxPerSec = (prompterWpm / 60) * 14;
        el.scrollTop += pxPerSec * dt;
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) {
          setPrompterScrolling(false);
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [prompterScrolling, teleprompterOpen, prompterWpm]);

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
      bedNodesRef.current?.stop();
      if (gateRafRef.current) cancelAnimationFrame(gateRafRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
      if (ttsAudioUrl) URL.revokeObjectURL(ttsAudioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speechSupported]);

  const filteredVoices = useMemo(() => {
    if (langFilter === 'all') return voices;
    if (langFilter === 'hi') {
      return voices.filter(({ voice }) =>
        /hi|en-IN|indian/i.test(`${voice.lang} ${voice.name}`),
      );
    }
    return voices.filter(({ voice }) => voice.lang.toLowerCase().startsWith('en'));
  }, [voices, langFilter]);

  const activePreset =
    STUDIO_PRESETS.find((p) => p.id === presetId) || STUDIO_PRESETS[0];

  const handleGenerateAiVoiceover = async () => {
    if (!scriptText.trim() || isGeneratingTts) return;
    setIsGeneratingTts(true);
    setAudioNotice(null);
    setTtsStatus('Checking IndexedDB audio cache...');

    const controller = new AbortController();
    ttsAbortRef.current = controller;

    try {
      const trimmedCustomId = customElVoiceId.trim();
      const effectiveVoiceId = trimmedCustomId || selectedElVoiceId || elVoices[0]?.voice_id || '';
      const selectedVoiceObj = elVoices.find((v) => v.voice_id === effectiveVoiceId);
      const useCustomElevenOverride =
        trimmedCustomId.length > 0 && (preferMode === 'elevenlabs' || preferMode === 'auto');
      const effectivePreferMode: VoiceEngineMode = useCustomElevenOverride
        ? 'elevenlabs'
        : preferMode;
      const effectiveElModel: ElevenLabsModelId =
        effectivePreferMode === 'elevenlabs' || useCustomElevenOverride
          ? 'eleven_multilingual_v2'
          : elModelId;

      const res = await generateVoiceoverWithFallback({
        text: scriptText,
        preferMode: effectivePreferMode,
        hasCustomVoiceId: useCustomElevenOverride,
        apiKeys,
        geminiVoice,
        geminiStylePrompt,
        elevenLabsKeys,
        preferredElevenKeyId: selectedElevenKey?.id,
        elevenVoiceId: effectiveVoiceId,
        elevenVoiceName:
          selectedVoiceObj?.name ||
          (trimmedCustomId ? `Cloned Voice (${trimmedCustomId.slice(0, 8)}…)` : 'ElevenLabs Voice'),
        elevenModelId: effectiveElModel,
        elevenStability: elStability,
        elevenSimilarityBoost: elSimilarityBoost,
        freeVoiceId,
        onQuotaUpdate: onUpdateElevenLabsQuota,
        onKeyHealthUpdate,
        onStatus: setTtsStatus,
        signal: controller.signal,
      });

      if (ttsAudioUrl) URL.revokeObjectURL(ttsAudioUrl);
      const nextUrl = URL.createObjectURL(res.blob);
      setTtsAudioUrl(nextUrl);
      setTtsResult(res);
      setAudioNotice(
        res.fallbackNote ||
          (res.fromCache
            ? `Loaded instantly from IndexedDB Cache (0 credits spent) · ${res.providerLabel}`
            : `Voiceover generated via ${res.providerLabel} (${res.voiceLabel}).`),
      );
    } catch (err) {
      setAudioNotice(err instanceof Error ? err.message : 'Voiceover generation failed.');
    } finally {
      setIsGeneratingTts(false);
      setTtsStatus('');
      ttsAbortRef.current = null;
    }
  };

  const handleClearAudioCache = async () => {
    await clearTtsAudioCache();
    setAudioNotice('Cleared IndexedDB TTS audio cache.');
  };

  const handleSpeak = () => {
    if (!speechSupported) {
      setAudioNotice('Web Speech API is not supported in this browser.');
      return;
    }
    const cleanScript = sanitizeScriptForTts(scriptText, { preserveSsmlBreaks: false });
    if (!cleanScript) return;

    if (speakingState === 'paused') {
      globalMediaManager.notifyPlay('speech');
      window.speechSynthesis.resume();
      setSpeakingState('speaking');
      return;
    }

    globalMediaManager.notifyPlay('speech');
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanScript);
    const matched = voices.find((item) => item.id === selectedVoiceId);
    if (matched) utterance.voice = matched.voice;
    utterance.rate = rate;
    utterance.pitch = pitch;

    utterance.onstart = () => {
      setSpeakingState('speaking');
      setSpokenCharIndex(0);
    };
    utterance.onboundary = (ev) => {
      if (typeof ev.charIndex === 'number') setSpokenCharIndex(ev.charIndex);
    };
    utterance.onend = () => {
      setSpeakingState('idle');
      setSpokenCharIndex(0);
    };
    utterance.onerror = () => {
      setSpeakingState('idle');
    };

    window.speechSynthesis.speak(utterance);
  };

  const handlePauseSpeech = () => {
    if (!speechSupported) return;
    if (speakingState === 'speaking') {
      window.speechSynthesis.pause();
      setSpeakingState('paused');
    }
  };

  const handleStopSpeech = () => {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    setSpeakingState('idle');
    setSpokenCharIndex(0);
  };

  // Upgraded Web Audio Studio Chain: High-pass (90Hz) -> 3-Band EQ -> Broadcast Compressor -> Convolver Reverb
  const buildStudioChain = (ctx: AudioContext, preset: StudioPreset) => {
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 90;

    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 180;
    low.gain.value = preset.lowGain;

    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1800;
    mid.Q.value = 1.1;
    mid.gain.value = preset.midGain;

    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 6500;
    high.gain.value = preset.highGain;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -22;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.14;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 1 - preset.reverbWet * 0.5;

    const wetGain = ctx.createGain();
    wetGain.gain.value = preset.reverbWet;

    const convolver = ctx.createConvolver();
    convolver.buffer = createSyntheticImpulse(ctx, preset.reverbDecay);

    const master = ctx.createGain();
    master.gain.value = 0.9;

    highpass.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(compressor);

    compressor.connect(dryGain);
    dryGain.connect(master);

    compressor.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(master);

    return { input: highpass, output: master };
  };

  const handleToggleBackingBed = () => {
    if (bedPlaying) {
      bedNodesRef.current?.stop();
      bedNodesRef.current = null;
      setBedPlaying(false);
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx =
        audioCtxRef.current && audioCtxRef.current.state !== 'closed'
          ? audioCtxRef.current
          : new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();

      const chain = buildStudioChain(ctx, activePreset);
      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.001, ctx.currentTime);
      padGain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 1.2);

      const freqs = [130.81, 196.0, 246.94, 329.63];
      const oscs = freqs.map((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        osc.connect(padGain);
        osc.start();
        return osc;
      });

      padGain.connect(chain.input);
      chain.output.connect(ctx.destination);

      bedNodesRef.current = {
        stop: () => {
          try {
            padGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
            window.setTimeout(() => {
              oscs.forEach((o) => {
                try {
                  o.stop();
                } catch {
                  // ignore
                }
              });
            }, 300);
          } catch {
            // ignore
          }
        },
      };
      setBedPlaying(true);
      setAudioNotice(`Ambient backing bed active through "${activePreset.label}" chain.`);
    } catch {
      setAudioNotice('Unable to initialize Web Audio synthesizer in this browser.');
    }
  };

  // Tier 3 Offline Studio Recorder: Noise-Gate + Studio EQ/Compressor + Auto Music Ducking -> WAV
  const handleToggleMicRecord = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      setPrompterScrolling(false);
      if (gateRafRef.current) cancelAnimationFrame(gateRafRef.current);
      return;
    }

    setAudioNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setAudioNotice('Microphone recording is unavailable in this browser context.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);

      // Real-time Noise-Gate + Speech Detector Analyser
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      const gateGain = ctx.createGain();
      gateGain.gain.value = 1;

      const chain = buildStudioChain(ctx, activePreset);
      const dest = ctx.createMediaStreamDestination();

      source.connect(analyser);
      source.connect(gateGain);
      gateGain.connect(chain.input);
      chain.output.connect(dest);

      // Optional Auto-Ducked Soft Ambient Bed mixed into recording
      let bedOscs: OscillatorNode[] = [];
      let bedGain: GainNode | null = null;
      if (duckMusicDuringMic) {
        bedGain = ctx.createGain();
        bedGain.gain.value = 0.045;
        const freqs = [130.81, 196.0, 246.94, 329.63];
        bedOscs = freqs.map((f) => {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = f;
          osc.connect(bedGain!);
          osc.start();
          return osc;
        });
        bedGain.connect(dest);
      }

      const samples = new Float32Array(analyser.fftSize);
      const monitorGate = () => {
        analyser.getFloatTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i];
        const rms = Math.sqrt(sumSq / samples.length);
        const isSpeaking = rms > 0.015;

        if (noiseGateEnabled) {
          gateGain.gain.setTargetAtTime(isSpeaking ? 1.0 : 0.06, ctx.currentTime, 0.03);
        } else {
          gateGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.03);
        }

        if (bedGain) {
          // Smoothly duck background pad while speaking, rise gently during pauses
          bedGain.gain.setTargetAtTime(isSpeaking ? 0.012 : 0.045, ctx.currentTime, 0.12);
        }

        gateRafRef.current = requestAnimationFrame(monitorGate);
      };
      gateRafRef.current = requestAnimationFrame(monitorGate);

      const recorder = new MediaRecorder(dest.stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        if (gateRafRef.current) cancelAnimationFrame(gateRafRef.current);
        bedOscs.forEach((o) => {
          try {
            o.stop();
          } catch {
            // ignore
          }
        });
        stream.getTracks().forEach((t) => t.stop());
        const rawBlob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        try {
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          const wavBlob = encodeAudioBufferToWav(decoded);
          if (recordedUrl) URL.revokeObjectURL(recordedUrl);
          setRecordedBlob(wavBlob);
          setRecordedUrl(URL.createObjectURL(wavBlob));
          setAudioNotice(
            `Recorded & mastered (${activePreset.label}${noiseGateEnabled ? ' · Noise-Gate' : ''}${duckMusicDuringMic ? ' · Ducked Bed' : ''}) — WAV ready.`,
          );
        } catch {
          if (recordedUrl) URL.revokeObjectURL(recordedUrl);
          setRecordedBlob(rawBlob);
          setRecordedUrl(URL.createObjectURL(rawBlob));
          setAudioNotice(`Recorded with "${activePreset.label}" preset.`);
        } finally {
          void ctx.close();
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      if (teleprompterOpen) setPrompterScrolling(true);
    } catch {
      setAudioNotice('Microphone permission was declined or blocked.');
    }
  };

  const progressPct =
    scriptText.length > 0 && speakingState !== 'idle'
      ? Math.min(100, Math.round((spokenCharIndex / scriptText.length) * 100))
      : 0;

  const estimatedElChars =
    elModelId === 'eleven_flash_v2_5'
      ? Math.ceil(scriptText.trim().length * 0.5)
      : scriptText.trim().length;

  const handleElevenLabsCloneCreated = (voiceId: string, voiceName: string) => {
    setElVoices((prev) => {
      const filtered = prev.filter((v) => v.voice_id !== voiceId);
      return [{ voice_id: voiceId, name: voiceName, category: 'cloned' }, ...filtered];
    });
    setSelectedElVoiceId(voiceId);
    setPreferMode('elevenlabs');
    saveMediaEnginePrefs({ voiceMode: 'elevenlabs' });
    setElModelId('eleven_multilingual_v2');
    if (selectedElevenKey) {
      void handleRefreshElevenVoices(selectedElevenKey);
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher: AI Voiceover & Mic vs Instant Voice Cloning */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-2">
        <div className="grid w-full grid-cols-2 gap-1.5 sm:w-auto" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'voiceover'}
            onClick={() => setStudioMode('voiceover')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              studioMode === 'voiceover'
                ? 'bg-zinc-800 text-emerald-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>3-Tier AI Voiceover &amp; Mic</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'cloning'}
            onClick={() => setStudioMode('cloning')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
              studioMode === 'cloning'
                ? 'bg-zinc-800 text-emerald-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Instant Voice Cloning</span>
          </button>
        </div>

        <span className="hidden px-2 text-[11px] text-zinc-500 sm:inline">
          {studioMode === 'cloning'
            ? 'Record/Upload Sample -> Clone -> Speak -> Send to .mp4'
            : 'ElevenLabs / Gemini Voice -> Free Keyless MP3 -> Offline Teleprompter Mic'}
        </span>
      </div>

      {studioMode === 'cloning' ? (
        <VoiceCloneStudio
          scriptText={scriptText}
          onChangeScript={onChangeScript}
          elevenLabsKeys={elevenLabsKeys}
          onUpdateElevenLabsQuota={onUpdateElevenLabsQuota}
          onElevenLabsCloneCreated={handleElevenLabsCloneCreated}
          onSendAudioToVideoStudio={onSendAudioToVideoStudio}
          onNavigateKeys={onNavigateKeys}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Script + 3-Tier AI Voiceover Generator + Quick Web Speech */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Volume2 className="h-4 w-4 text-emerald-400" />
            <span className="font-semibold text-zinc-200">Voiceover Script</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-zinc-500">
              {scriptText.trim().split(/\s+/).filter(Boolean).length} words · {scriptText.trim().length} chars
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_SCRIPTS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => onChangeScript(s.text)}
                className="min-h-[34px] rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-300 hover:bg-zinc-800 whitespace-nowrap"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={6}
          value={scriptText}
          onChange={(e) => onChangeScript(e.target.value)}
          placeholder="Paste or generate a Hindi/Hinglish/English voiceover script in Chat -> Script Writer..."
          className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
        />

        {/* Tier 1 (ElevenLabs Multi-Key) + Tier 2 (Pollinations Keyless Free) AI Voiceover Generator */}
        <section className="space-y-3.5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-semibold text-zinc-100">
                AI Voiceover Generator (3-Tier Fallback + Cache)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setPreferMode('auto');
                  saveMediaEnginePrefs({ voiceMode: 'auto' });
                }}
                className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap ${
                  preferMode === 'auto' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                }`}
              >
                Auto 3-Tier
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreferMode('elevenlabs');
                  setElModelId('eleven_multilingual_v2');
                  saveMediaEnginePrefs({ voiceMode: 'elevenlabs' });
                }}
                className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap ${
                  preferMode === 'elevenlabs' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                }`}
              >
                ElevenLabs
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreferMode('gemini');
                  saveMediaEnginePrefs({ voiceMode: 'gemini' });
                }}
                className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap ${
                  preferMode === 'gemini' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                }`}
              >
                Gemini Voice
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreferMode('free_only');
                  saveMediaEnginePrefs({ voiceMode: 'free_only' });
                }}
                className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap ${
                  preferMode === 'free_only' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                }`}
              >
                Free Only
              </button>
            </div>
          </div>

          {/* STRICT CONDITIONAL PANEL PER ACTIVE MODE TAB */}
          {preferMode === 'auto' && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-400">
                  Auto 3-Tier Fallback Pipeline
                </span>
                {activeElevenKeys.length === 0 && activeGeminiKeys.length === 0 && onNavigateKeys && (
                  <button
                    type="button"
                    onClick={onNavigateKeys}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-emerald-300 hover:bg-zinc-800 whitespace-nowrap"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>Add API Keys</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-[11px]">
                  <div className="font-semibold text-zinc-200">1. ElevenLabs</div>
                  <div className="truncate text-zinc-400">
                    {activeElevenKeys.length > 0
                      ? customElVoiceId.trim()
                        ? `Custom ID (${customElVoiceId.trim().slice(0, 8)}…)`
                        : elVoices.find((v) => v.voice_id === selectedElVoiceId)?.name ||
                          selectedElevenKey?.label ||
                          'Ready'
                      : 'Not configured · Skipped'}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-[11px]">
                  <div className="font-semibold text-zinc-200">2. Gemini TTS</div>
                  <div className="truncate text-zinc-400">
                    {activeGeminiKeys.length > 0
                      ? `${geminiVoice} · ${activeGeminiKeys[0].label}`
                      : 'Not configured · Skipped'}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-[11px]">
                  <div className="font-semibold text-zinc-200">3. Free MP3</div>
                  <div className="truncate text-zinc-400">
                    {POLLINATIONS_FREE_VOICES.find((v) => v.id === freeVoiceId)?.id || freeVoiceId}{' '}
                    · Keyless Backup
                  </div>
                </div>
              </div>

              {isGeneratingTts ? (
                <button
                  type="button"
                  onClick={() => ttsAbortRef.current?.abort()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-rose-400"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Cancel</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleGenerateAiVoiceover()}
                  disabled={!scriptText.trim()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Generate Auto Voiceover</span>
                </button>
              )}
            </div>
          )}

          {preferMode === 'elevenlabs' && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              {activeElevenKeys.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-zinc-400">
                    No active ElevenLabs key found. Add your ElevenLabs xi-api-key in the Keys tab to
                    generate voiceovers.
                  </span>
                  {onNavigateKeys && (
                    <button
                      type="button"
                      onClick={onNavigateKeys}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-medium text-emerald-300 hover:bg-zinc-800 whitespace-nowrap"
                    >
                      <KeyRound className="h-3 w-3" />
                      <span>Add ElevenLabs Key</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-emerald-400">
                      ElevenLabs Studio · {selectedElevenKey?.label || activeElevenKeys[0].label}
                    </span>
                    <div className="flex items-center gap-2">
                      {(() => {
                        const limit = selectedElevenKey?.characterLimit;
                        const count = selectedElevenKey?.characterCount ?? 0;
                        const keyRem =
                          typeof limit === 'number' && limit > 0
                            ? Math.max(0, limit - count)
                            : totalRemainingElCredits;
                        return keyRem !== null ? (
                          <span className="font-mono text-[11px] tabular-nums text-emerald-300">
                            {keyRem.toLocaleString()}
                            {typeof limit === 'number' && limit > 0
                              ? ` / ${limit.toLocaleString()}`
                              : ''}{' '}
                            chars left (~{estimatedElChars} est.)
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-zinc-400">
                            Tap refresh for quota
                          </span>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => void handleRefreshElevenVoices(selectedElevenKey)}
                        disabled={loadingElVoices}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-emerald-300"
                        title="Refresh ElevenLabs Voices & Quota"
                        aria-label="Refresh ElevenLabs voices and quota"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loadingElVoices ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Character Quota Progress Bar */}
                  {selectedElevenKey &&
                    typeof selectedElevenKey.characterLimit === 'number' &&
                    selectedElevenKey.characterLimit > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full bg-emerald-500 transition-all"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(
                                  0,
                                  Math.round(
                                    ((selectedElevenKey.characterLimit -
                                      (selectedElevenKey.characterCount || 0)) /
                                      selectedElevenKey.characterLimit) *
                                      100,
                                  ),
                                ),
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Connected ElevenLabs Key</span>
                      <select
                        value={selectedElevenKey?.id || ''}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedElKeyId(nextId);
                          const nextKey = activeElevenKeys.find((k) => k.id === nextId) || null;
                          if (nextKey) void handleRefreshElevenVoices(nextKey);
                        }}
                        className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      >
                        {activeElevenKeys.map((k) => {
                          const rem =
                            typeof k.characterLimit === 'number' && k.characterLimit > 0
                              ? ` · ${Math.max(0, k.characterLimit - (k.characterCount || 0)).toLocaleString()} left`
                              : '';
                          return (
                            <option key={k.id} value={k.id}>
                              {k.label}
                              {rem}
                            </option>
                          );
                        })}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Model</span>
                      <select
                        value={elModelId}
                        onChange={(e) => setElModelId(e.target.value as ElevenLabsModelId)}
                        className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      >
                        {ELEVENLABS_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Saved / Cloned Voice</span>
                      <select
                        value={selectedElVoiceId}
                        onChange={(e) => {
                          setSelectedElVoiceId(e.target.value);
                          if (customElVoiceId) {
                            setCustomElVoiceId('');
                            try {
                              window.localStorage.removeItem('omniflow_custom_el_voice_id');
                            } catch {
                              // ignore
                            }
                          }
                        }}
                        className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      >
                        {elVoices.length === 0 ? (
                          <option value="">
                            {loadingElVoices ? 'Loading voices...' : 'Click refresh to load voices'}
                          </option>
                        ) : (
                          elVoices.map((v) => (
                            <option key={v.voice_id} value={v.voice_id}>
                              {v.category === 'cloned' ? '[Cloned] ' : ''}
                              {v.name} ({v.category})
                            </option>
                          ))
                        )}
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[11px] text-zinc-400">
                        Custom Voice ID (Direct ElevenLabs Bypass)
                      </span>
                      <input
                        type="text"
                        value={customElVoiceId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomElVoiceId(val);
                          if (val.trim()) {
                            setElModelId('eleven_multilingual_v2');
                          }
                          try {
                            window.localStorage.setItem('omniflow_custom_el_voice_id', val.trim());
                          } catch {
                            // ignore
                          }
                        }}
                        placeholder="Optional Voice ID (e.g. 2e2oP2KbseEFRufxb3LC)"
                        className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                      />
                      {customElVoiceId.trim() && (
                        <span className="block text-[10.5px] text-emerald-400">
                          Direct Voice ID active · eleven_multilingual_v2
                        </span>
                      )}
                    </label>
                  </div>

                  {/* Stability & Similarity Boost Sliders */}
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <label className="space-y-1">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>Stability</span>
                        <span className="font-mono tabular-nums text-zinc-200">
                          {Math.round(elStability * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={elStability}
                        onChange={(e) => setElStability(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>Similarity Boost</span>
                        <span className="font-mono tabular-nums text-zinc-200">
                          {Math.round(elSimilarityBoost * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={elSimilarityBoost}
                        onChange={(e) => setElSimilarityBoost(Number(e.target.value))}
                        className="w-full accent-emerald-500"
                      />
                    </label>
                  </div>

                  {isGeneratingTts ? (
                    <button
                      type="button"
                      onClick={() => ttsAbortRef.current?.abort()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-rose-400"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Cancel</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleGenerateAiVoiceover()}
                      disabled={!scriptText.trim()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Generate ElevenLabs Voiceover</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {preferMode === 'gemini' && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-emerald-400">
                  {activeGeminiKeys.length > 0
                    ? `Gemini TTS Ready · Using ${activeGeminiKeys[0].label}`
                    : 'Gemini TTS selected · No Gemini key saved yet'}
                </span>
                {activeGeminiKeys.length === 0 && onNavigateKeys && (
                  <button
                    type="button"
                    onClick={onNavigateKeys}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-emerald-300 hover:bg-zinc-800 whitespace-nowrap"
                  >
                    <KeyRound className="h-3 w-3" />
                    <span>Add Gemini Key</span>
                  </button>
                )}
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Gemini Prebuilt Voice</span>
                <select
                  value={geminiVoice}
                  onChange={(e) => {
                    const next = e.target.value as GeminiVoiceName;
                    setGeminiVoice(next);
                    saveMediaEnginePrefs({ geminiVoice: next });
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  {GEMINI_TTS_VOICES.map((gv) => (
                    <option key={gv.id} value={gv.id}>
                      {gv.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">
                    Speaking Style &amp; Pace Prompt (Optional)
                  </span>
                  <input
                    type="text"
                    value={geminiStylePrompt}
                    onChange={(e) => setGeminiStylePrompt(e.target.value)}
                    placeholder="e.g. Speak warmly at a steady documentary pace with crisp Hindi/English pronunciation"
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Natural & clear at medium pace',
                    'Energetic fast-paced Reel hook',
                    'Warm calm devotional storytelling',
                    'Authoritative news anchor tone',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGeminiStylePrompt(preset)}
                      className={`rounded-md border px-2 py-1 text-[10.5px] transition-colors ${
                        geminiStylePrompt === preset
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {isGeneratingTts ? (
                <button
                  type="button"
                  onClick={() => ttsAbortRef.current?.abort()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-rose-400"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Cancel</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleGenerateAiVoiceover()}
                  disabled={!scriptText.trim()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Generate Gemini Voiceover</span>
                </button>
              )}
            </div>
          )}

          {preferMode === 'free_only' && (
            <div className="space-y-3.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-emerald-400">
                  Zero-Cost Free Voice (0 API Keys · 0 Quota Used)
                </span>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <label className="flex-1 space-y-1">
                  <span className="text-[11px] text-zinc-400">Free Keyless MP3 Voice</span>
                  <select
                    value={freeVoiceId}
                    onChange={(e) => setFreeVoiceId(e.target.value as PollinationsVoiceId)}
                    className="min-h-[42px] w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {POLLINATIONS_FREE_VOICES.map((fv) => (
                      <option key={fv.id} value={fv.id}>
                        {fv.label}
                      </option>
                    ))}
                  </select>
                </label>

                {isGeneratingTts ? (
                  <button
                    type="button"
                    onClick={() => ttsAbortRef.current?.abort()}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-rose-400 whitespace-nowrap"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleGenerateAiVoiceover()}
                    disabled={!scriptText.trim()}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45 whitespace-nowrap"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Generate Free Voiceover</span>
                  </button>
                )}
              </div>

              {/* Offline Browser Speech Controls (Scoped strictly inside Free Only tab) */}
              <div className="space-y-3 border-t border-zinc-800/80 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    Offline Browser Speech Controls (Instant · Zero Data)
                  </span>
                  <div className="flex gap-1 rounded-lg bg-zinc-900 p-1">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'en', label: 'English' },
                        { id: 'hi', label: 'Hindi / IN' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setLangFilter(f.id)}
                        className={`min-h-[28px] rounded-md px-2 text-xs ${
                          langFilter === f.id ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-500'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="System speech voice"
                    value={selectedVoiceId}
                    onChange={(e) => setSelectedVoiceId(e.target.value)}
                    className="min-h-[40px] flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {filteredVoices.length === 0 ? (
                      <option value="">Default browser voice</option>
                    ) : (
                      filteredVoices.map(({ id, voice }) => (
                        <option key={id} value={id}>
                          {voice.name} ({voice.lang})
                        </option>
                      ))
                    )}
                  </select>

                  <button
                    type="button"
                    onClick={handleSpeak}
                    disabled={!scriptText.trim() || !speechSupported}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-medium text-zinc-100 hover:border-emerald-500/50 disabled:opacity-45"
                  >
                    <Play className="h-3.5 w-3.5 fill-current text-emerald-400" />
                    <span>{speakingState === 'paused' ? 'Resume' : 'Speak'}</span>
                  </button>

                  {speakingState === 'speaking' && (
                    <button
                      type="button"
                      onClick={handlePauseSpeech}
                      className="inline-flex min-h-[40px] items-center rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-200"
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {speakingState !== 'idle' && (
                    <button
                      type="button"
                      onClick={handleStopSpeech}
                      className="inline-flex min-h-[40px] items-center rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-300"
                    >
                      <Square className="h-3 w-3 fill-current" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Rate</span>
                      <span className="font-mono tabular-nums">{rate.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.7}
                      step={0.05}
                      value={rate}
                      onChange={(e) => setRate(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] text-zinc-400">
                      <span>Pitch</span>
                      <span className="font-mono tabular-nums">
                        {pitch.toFixed(2)} {speakingState !== 'idle' ? `· ${progressPct}%` : ''}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.05}
                      value={pitch}
                      onChange={(e) => setPitch(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {ttsStatus && (
            <p className="font-mono text-[11.5px] text-emerald-300">{ttsStatus}</p>
          )}

          {/* Generated AI Audio Output + Direct Download Audio (.mp3) + 1-Tap Reel Handoff */}
          {ttsAudioUrl && ttsResult && (
            <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-zinc-950 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-emerald-400">{ttsResult.providerLabel}</span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="text-zinc-300">{ttsResult.voiceLabel}</span>
                  {ttsResult.fromCache && (
                    <>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300">
                        <Database className="h-3 w-3" />
                        <span>Cached (0 credits)</span>
                      </span>
                    </>
                  )}
                </div>

                {onSendAudioToVideoStudio && (
                  <button
                    type="button"
                    onClick={() =>
                      onSendAudioToVideoStudio(
                        ttsResult.blob,
                        `${ttsResult.providerLabel} (${ttsResult.voiceLabel})`,
                      )
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 whitespace-nowrap"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Send to Reel Timeline</span>
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <audio controls src={ttsAudioUrl} className="h-10 min-w-0 flex-1" />
                <a
                  href={ttsAudioUrl}
                  download={`omniflow-voiceover-${Date.now()}.${ttsResult.extension}`}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    Download Audio (.{ttsResult.extension === 'mp3' ? 'mp3' : ttsResult.extension})
                  </span>
                </a>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2 text-[11px] text-zinc-500">
            <span>IndexedDB Audio Cache active (replays spend 0 credits)</span>
            <button
              type="button"
              onClick={() => void handleClearAudioCache()}
              className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear Cache</span>
            </button>
          </div>
        </section>
      </div>

      {/* Right Column: Tier 3 Offline Teleprompter Mic + Web Audio Studio Enhancer */}
      <div className="space-y-4 lg:col-span-5">
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Sliders className="h-4 w-4 text-emerald-400" />
              <span>Tier 3 · Offline Teleprompter &amp; Mic Studio</span>
            </div>
            <button
              type="button"
              onClick={() => setTeleprompterOpen((v) => !v)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium ${
                teleprompterOpen
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <ScrollText className="h-3.5 w-3.5" />
              <span>Teleprompter</span>
            </button>
          </div>

          {/* Built-in Auto-Scrolling Teleprompter */}
          {teleprompterOpen && (
            <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-zinc-950 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPrompterScrolling((v) => !v)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-zinc-800 px-2.5 text-xs font-medium text-emerald-300"
                >
                  {prompterScrolling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{prompterScrolling ? 'Pause Scroll' : 'Auto-Scroll'}</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                    {prompterWpm} WPM
                  </span>
                  <input
                    type="range"
                    min={80}
                    max={220}
                    step={5}
                    value={prompterWpm}
                    onChange={(e) => setPrompterWpm(Number(e.target.value))}
                    className="w-20 accent-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (prompterBoxRef.current) prompterBoxRef.current.scrollTop = 0;
                    }}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200"
                  >
                    Top
                  </button>
                </div>
              </div>
              <div
                ref={prompterBoxRef}
                className="h-36 overflow-y-auto rounded-lg bg-black/70 p-3.5 text-base leading-relaxed font-medium text-zinc-100"
              >
                {scriptText.trim() || 'Add your script on the left to read on the teleprompter...'}
                <div className="h-24" />
              </div>
            </div>
          )}

          {/* Studio EQ / Reverb Presets */}
          <div className="grid grid-cols-1 gap-1.5">
            {STUDIO_PRESETS.map((preset) => {
              const active = preset.id === presetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setPresetId(preset.id)}
                  className={`flex min-h-[40px] items-center justify-between rounded-xl border px-3.5 text-xs transition-colors ${
                    active
                      ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className="font-medium">{preset.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                    EQ {preset.lowGain >= 0 ? `+${preset.lowGain}` : preset.lowGain}/
                    {preset.midGain >= 0 ? `+${preset.midGain}` : preset.midGain}/
                    {preset.highGain >= 0 ? `+${preset.highGain}` : preset.highGain} · Rev{' '}
                    {Math.round(preset.reverbWet * 100)}%
                  </span>
                </button>
              );
            })}
          </div>

          {/* Studio Enhancer Switches: Noise-Gate & Auto Music Ducking */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-300">
              <span>Noise-Gate (90Hz HPF)</span>
              <input
                type="checkbox"
                checked={noiseGateEnabled}
                onChange={(e) => setNoiseGateEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
            <label className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-300">
              <span>Auto Music Ducking</span>
              <input
                type="checkbox"
                checked={duckMusicDuringMic}
                onChange={(e) => setDuckMusicDuringMic(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>

          <div className="space-y-2.5 border-t border-zinc-800 pt-3.5">
            <button
              type="button"
              onClick={handleToggleBackingBed}
              className={`flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                bedPlaying
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Music className="h-4 w-4" />
              <span>
                {bedPlaying ? 'Stop Preview Ambient Bed' : 'Preview Ambient Backing Bed'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleMicRecord()}
              className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                isRecording
                  ? 'bg-rose-500 text-zinc-950 hover:bg-rose-400'
                  : 'border border-zinc-700 bg-zinc-950 text-zinc-100 hover:border-emerald-500/50'
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>
                {isRecording
                  ? 'Stop Recording Mic Take'
                  : `Record Mic Take (${activePreset.label})`}
              </span>
            </button>
          </div>

          {recordedUrl && (
            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-emerald-400">Mastered Mic Take (WAV)</span>
                <div className="flex items-center gap-3">
                  {recordedBlob && onSendAudioToVideoStudio && (
                    <button
                      type="button"
                      onClick={() =>
                        onSendAudioToVideoStudio(
                          recordedBlob,
                          `Mic Take (${activePreset.label})`,
                        )
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 whitespace-nowrap"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>Send to Reel Timeline</span>
                    </button>
                  )}
                  <a
                    href={recordedUrl}
                    download={`omniflow-voiceover-${presetId}.wav`}
                    className="inline-flex items-center gap-1 font-medium text-zinc-200 hover:text-emerald-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download WAV</span>
                  </a>
                </div>
              </div>
              <audio controls src={recordedUrl} className="h-9 w-full" />
            </div>
          )}

          {audioNotice && <p className="text-xs leading-relaxed text-zinc-400">{audioNotice}</p>}
        </section>
      </div>
    </div>
      )}
    </div>
  );
}
