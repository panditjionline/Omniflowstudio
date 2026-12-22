import {
  CheckCircle2,
  Download,
  Film,
  KeyRound,
  Mic,
  Plus,
  Radio,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  loadClonedVoices,
  loadFreeClonerConfig,
  saveClonedVoices,
  saveFreeClonerConfig,
} from '../../services/storage';
import {
  ELEVENLABS_MODELS,
  ElevenLabsQuotaResult,
  generateVoiceoverWithFallback,
} from '../../services/ttsService';
import {
  createElevenLabsVoiceClone,
  deleteVoiceSampleFromDb,
  encodeAudioBufferToWavBlob,
  FREE_CLONER_PRESETS,
  generateFreeOpenSourceClonedSpeech,
  loadVoiceSamplesFromDb,
  MAX_VOICE_SAMPLE_BYTES,
  measureAudioDurationSec,
  saveVoiceSampleToDb,
} from '../../services/voiceCloneService';
import {
  ClonedVoiceProfile,
  ElevenLabsKeyEntry,
  ElevenLabsModelId,
  FreeClonerConfig,
  FreeClonerPresetId,
  SavedVoiceSample,
} from '../../types/studio';

interface VoiceCloneStudioProps {
  scriptText: string;
  onChangeScript: (text: string) => void;
  elevenLabsKeys: ElevenLabsKeyEntry[];
  onUpdateElevenLabsQuota?: (keyId: string, quota: ElevenLabsQuotaResult) => void;
  onElevenLabsCloneCreated: (voiceId: string, voiceName: string) => void;
  onSendAudioToVideoStudio?: (blob: Blob, label: string) => void;
  onNavigateKeys?: () => void;
}

const READING_SCRIPTS = {
  hi: {
    label: 'Hindi Sample (20s)',
    text: 'नमस्ते! यह मेरी आवाज़ का क्लियर सैंपल है। मैं शांत माहौल में, सामान्य गति और साफ उच्चारण के साथ बोल रहा हूँ, ताकि AI मेरी आवाज़ के टोन, लय और भाव को बिल्कुल प्राकृतिक रूप से सीख सके। आज हम मोबाइल से ही शानदार क्रिएटिव वीडियो और कहानियाँ बनाएंगे।',
  },
  en: {
    label: 'English Sample (20s)',
    text: 'Hello! This is a clean twenty-second recording of my natural speaking voice. I am speaking clearly at a steady pace in a quiet room so the voice cloning engine can accurately capture my tone, warmth, and natural rhythm for future narrations and videos.',
  },
} as const;

const FREE_PRESET_ORDER: FreeClonerPresetId[] = [
  'xtts_v2',
  'f5_tts',
  'fish_speech',
  'custom_multipart',
];

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function VoiceCloneStudio({
  scriptText,
  onChangeScript,
  elevenLabsKeys,
  onUpdateElevenLabsQuota,
  onElevenLabsCloneCreated,
  onSendAudioToVideoStudio,
  onNavigateKeys,
}: VoiceCloneStudioProps) {
  // Step 1: Voice Samples (IndexedDB) & Live Waveform Recorder
  const [samples, setSamples] = useState<SavedVoiceSample[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState<string>('');
  const [samplePreviewUrls, setSamplePreviewUrls] = useState<Record<string, string>>({});
  const [readingLang, setReadingLang] = useState<'hi' | 'en'>('hi');

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const waveRafRef = useRef<number>(0);
  const timerIntervalRef = useRef<number>(0);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  // Step 2: Dual Engine Cloning State
  const [engineTab, setEngineTab] = useState<'elevenlabs' | 'free_oss'>(() =>
    elevenLabsKeys.some((k) => k.enabled && k.apiKey.trim()) ? 'elevenlabs' : 'free_oss',
  );
  const [cloneName, setCloneName] = useState('');
  const [existingVoiceIdInput, setExistingVoiceIdInput] = useState('');
  const [existingVoiceLabelInput, setExistingVoiceLabelInput] = useState('');
  const [isCloningEleven, setIsCloningEleven] = useState(false);
  const [planRestrictedHint, setPlanRestrictedHint] = useState(false);
  const [clonedVoices, setClonedVoices] = useState<ClonedVoiceProfile[]>(() => loadClonedVoices());
  const [activeClonedVoiceId, setActiveClonedVoiceId] = useState<string>(
    () => loadClonedVoices()[0]?.voiceId || '',
  );
  const [elevenModelId, setElevenModelId] = useState<ElevenLabsModelId>('eleven_multilingual_v2');

  const [freeConfig, setFreeConfig] = useState<FreeClonerConfig>(() => loadFreeClonerConfig());

  // Step 3: Generated Cloned Speech Output
  const [isGeneratingSpeech, setIsGeneratingSpeech] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [outputAudio, setOutputAudio] = useState<{
    url: string;
    blob: Blob;
    extension: 'mp3' | 'wav';
    label: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeElevenKeys = useMemo(
    () => elevenLabsKeys.filter((k) => k.enabled && k.apiKey.trim().length > 0),
    [elevenLabsKeys],
  );
  const selectedSample = samples.find((s) => s.id === selectedSampleId) || samples[0] || null;

  // Hydrate saved voice samples from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    void loadVoiceSamplesFromDb().then((loaded) => {
      if (cancelled) return;
      setSamples(loaded);
      if (loaded[0]) setSelectedSampleId(loaded[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Maintain Object URLs for saved sample audio players
  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    for (const s of samples) {
      nextUrls[s.id] = URL.createObjectURL(s.blob);
    }
    setSamplePreviewUrls(nextUrls);
    return () => {
      Object.values(nextUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [samples]);

  useEffect(() => {
    saveClonedVoices(clonedVoices);
  }, [clonedVoices]);

  useEffect(() => {
    saveFreeClonerConfig(freeConfig);
  }, [freeConfig]);

  useEffect(() => {
    return () => {
      if (waveRafRef.current) cancelAnimationFrame(waveRafRef.current);
      if (timerIntervalRef.current) window.clearInterval(timerIntervalRef.current);
      if (outputAudio?.url) URL.revokeObjectURL(outputAudio.url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw idle baseline on waveform canvas
  useEffect(() => {
    if (isRecording) return;
    const canvas = waveformCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height / 2);
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.stroke();
  }, [isRecording]);

  const stopRecordingInternal = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
    if (waveRafRef.current) cancelAnimationFrame(waveRafRef.current);
    if (timerIntervalRef.current) window.clearInterval(timerIntervalRef.current);
  };

  const handleToggleRecordSample = async () => {
    if (isRecording) {
      stopRecordingInternal();
      return;
    }

    setNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice({ ok: false, text: 'Microphone capture is unavailable in this browser.' });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
      });

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      // Live Waveform animation
      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      const drawWave = () => {
        const canvas = waveformCanvasRef.current;
        if (canvas) {
          const c = canvas.getContext('2d');
          if (c) {
            analyser.getByteTimeDomainData(dataArr);
            c.fillStyle = '#09090b';
            c.fillRect(0, 0, canvas.width, canvas.height);
            c.lineWidth = 2;
            c.strokeStyle = '#10b981';
            c.beginPath();
            const slice = canvas.width / dataArr.length;
            let x = 0;
            for (let i = 0; i < dataArr.length; i++) {
              const v = dataArr[i] / 128.0;
              const y = (v * canvas.height) / 2;
              if (i === 0) c.moveTo(x, y);
              else c.lineTo(x, y);
              x += slice;
            }
            c.lineTo(canvas.width, canvas.height / 2);
            c.stroke();
          }
        }
        waveRafRef.current = requestAnimationFrame(drawWave);
      };
      waveRafRef.current = requestAnimationFrame(drawWave);

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      const startMs = Date.now();
      setRecordSeconds(0);
      timerIntervalRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startMs) / 1000);
        setRecordSeconds(elapsed);
        if (elapsed >= 30) {
          stopRecordingInternal();
        }
      }, 250);

      recorder.onstop = async () => {
        if (waveRafRef.current) cancelAnimationFrame(waveRafRef.current);
        if (timerIntervalRef.current) window.clearInterval(timerIntervalRef.current);
        stream.getTracks().forEach((t) => t.stop());

        const rawBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const elapsedSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));

        let finalBlob = rawBlob;
        let finalMime = rawBlob.type || 'audio/webm';
        let finalDuration = elapsedSec;

        try {
          const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
          finalBlob = encodeAudioBufferToWavBlob(decoded);
          finalMime = 'audio/wav';
          finalDuration = Math.max(1, Math.round(decoded.duration));
        } catch {
          // Keep raw recorded blob if decode fails
        } finally {
          void ctx.close();
        }

        const sample: SavedVoiceSample = {
          id: `vsample_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: `My Voice Sample #${samples.length + 1}`,
          mimeType: finalMime,
          sizeBytes: finalBlob.size,
          durationSec: finalDuration,
          blob: finalBlob,
          createdAt: Date.now(),
        };

        await saveVoiceSampleToDb(sample);
        setSamples((prev) => [sample, ...prev]);
        setSelectedSampleId(sample.id);
        setNotice({
          ok: true,
          text: `Saved ${finalDuration}s voice sample (${formatBytes(finalBlob.size)}) to IndexedDB.`,
        });
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setNotice({ ok: false, text: 'Microphone permission was denied or blocked.' });
    }
  };

  const handleUploadSampleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > MAX_VOICE_SAMPLE_BYTES) {
      setNotice({
        ok: false,
        text: `Audio file too large (${formatBytes(file.size)}). Keep voice samples under 15 MB for mobile reliability.`,
      });
      return;
    }

    const durationSec = await measureAudioDurationSec(file);
    const sample: SavedVoiceSample = {
      id: `vsample_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 36) || `Uploaded Sample #${samples.length + 1}`,
      mimeType: file.type || 'audio/mpeg',
      sizeBytes: file.size,
      durationSec,
      blob: file,
      createdAt: Date.now(),
    };

    try {
      await saveVoiceSampleToDb(sample);
      setSamples((prev) => [sample, ...prev]);
      setSelectedSampleId(sample.id);
      setNotice({
        ok: true,
        text: `Saved "${sample.name}" (${durationSec ? `${durationSec}s · ` : ''}${formatBytes(file.size)}) to IndexedDB.`,
      });
    } catch {
      setNotice({ ok: false, text: 'Could not save audio sample in IndexedDB.' });
    }
  };

  const handleDeleteSample = async (id: string) => {
    await deleteVoiceSampleFromDb(id);
    setSamples((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSampleId === id) setSelectedSampleId(next[0]?.id || '');
      return next;
    });
  };

  // Engine A: Create real ElevenLabs Voice Clone (POST /v1/voices/add)
  const handleCreateElevenLabsClone = async () => {
    if (!selectedSample) {
      setNotice({ ok: false, text: 'Record or upload a voice sample in Step 1 first.' });
      return;
    }
    const primaryKey = activeElevenKeys[0];
    if (!primaryKey) {
      setNotice({
        ok: false,
        text: 'Add an ElevenLabs API key in the API Keys tab, or switch to Engine B (Free Open-Source Cloner).',
      });
      return;
    }
    const desiredName = cloneName.trim() || selectedSample.name;

    setIsCloningEleven(true);
    setPlanRestrictedHint(false);
    setNotice(null);
    setStatusText(`Uploading sample to ElevenLabs (${primaryKey.label})...`);

    try {
      const created = await createElevenLabsVoiceClone(
        primaryKey.apiKey,
        desiredName,
        selectedSample,
      );
      const profile: ClonedVoiceProfile = {
        id: `clone_${Date.now()}`,
        voiceId: created.voiceId,
        name: created.name,
        engine: 'elevenlabs',
        sampleName: selectedSample.name,
        createdAt: Date.now(),
      };
      setClonedVoices((prev) => [profile, ...prev]);
      setActiveClonedVoiceId(created.voiceId);
      setCloneName('');
      onElevenLabsCloneCreated(created.voiceId, created.name);
      setNotice({
        ok: true,
        text: `Cloned voice "${created.name}" created (ID: ${created.voiceId}) and selected for TTS!`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ElevenLabs cloning failed.';
      if (msg.startsWith('PLAN_LIMIT:')) {
        setPlanRestrictedHint(true);
        setNotice({ ok: false, text: msg.replace('PLAN_LIMIT:', '').trim() });
      } else {
        setNotice({ ok: false, text: msg });
      }
    } finally {
      setIsCloningEleven(false);
      setStatusText('');
    }
  };

  // Save an existing ElevenLabs Voice ID directly to localStorage without calling /v1/voices/add
  const handleSaveExistingVoiceId = () => {
    const cleanedId = existingVoiceIdInput.trim();
    if (!cleanedId) {
      setNotice({
        ok: false,
        text: 'Paste an existing ElevenLabs Voice ID (e.g. 2e2oP2KbseEFRufxb3LC) first.',
      });
      return;
    }

    const displayName =
      existingVoiceLabelInput.trim() ||
      cloneName.trim() ||
      `Saved Voice (${cleanedId.slice(0, 8)})`;

    const existing = clonedVoices.find((item) => item.voiceId === cleanedId);
    const nextProfile: ClonedVoiceProfile = existing
      ? { ...existing, name: existingVoiceLabelInput.trim() || existing.name }
      : {
          id: `voice_id_${Date.now()}`,
          voiceId: cleanedId,
          name: displayName,
          engine: 'elevenlabs',
          sampleName: 'Existing ElevenLabs Voice ID',
          createdAt: Date.now(),
        };

    setClonedVoices((prev) => [
      nextProfile,
      ...prev.filter((item) => item.voiceId !== cleanedId),
    ]);
    setActiveClonedVoiceId(cleanedId);
    setExistingVoiceIdInput('');
    setExistingVoiceLabelInput('');
    setPlanRestrictedHint(false);
    onElevenLabsCloneCreated(cleanedId, nextProfile.name);
    setNotice({
      ok: true,
      text: `Saved Voice ID "${cleanedId}" (${nextProfile.name}) to My Cloned Voices! Click "Speak Script in Selected ElevenLabs Clone" below.`,
    });
  };

  // Speak script using a cloned/saved ElevenLabs voice_id right here in Step 3
  const handleSpeakWithElevenLabsClone = async () => {
    const profile = clonedVoices.find((c) => c.voiceId === activeClonedVoiceId);
    if (!profile) {
      setNotice({ ok: false, text: 'Save an Existing Voice ID or create/select a cloned voice first.' });
      return;
    }
    if (!scriptText.trim()) {
      setNotice({ ok: false, text: 'Enter script text in Step 3 to synthesize.' });
      return;
    }
    setIsGeneratingSpeech(true);
    setNotice(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await generateVoiceoverWithFallback({
        text: scriptText,
        preferMode: 'elevenlabs',
        hasCustomVoiceId: true,
        elevenLabsKeys,
        elevenVoiceId: profile.voiceId,
        elevenVoiceName: profile.name,
        elevenModelId,
        freeVoiceId: 'nova',
        onQuotaUpdate: onUpdateElevenLabsQuota,
        onStatus: setStatusText,
        signal: controller.signal,
      });

      if (outputAudio?.url) URL.revokeObjectURL(outputAudio.url);
      setOutputAudio({
        url: URL.createObjectURL(res.blob),
        blob: res.blob,
        extension: res.extension,
        label: `${res.providerLabel} · ${profile.name}`,
      });
      setNotice({
        ok: true,
        text:
          res.fallbackNote ||
          (res.fromCache
            ? `Loaded cloned voice audio from IndexedDB cache (0 credits spent).`
            : `Synthesized speech in cloned voice "${profile.name}".`),
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not synthesize cloned voice.',
      });
    } finally {
      setIsGeneratingSpeech(false);
      setStatusText('');
      abortRef.current = null;
    }
  };

  // Engine B: Free Open-Source Voice Cloning (XTTS-v2 / F5-TTS / Fish-Speech / Custom CORS URL)
  const handleGenerateFreeClonedSpeech = async () => {
    if (!selectedSample) {
      setNotice({ ok: false, text: 'Record or upload a voice sample in Step 1 first.' });
      return;
    }
    if (!scriptText.trim()) {
      setNotice({ ok: false, text: 'Enter Hindi or English text to speak in your cloned voice.' });
      return;
    }

    setIsGeneratingSpeech(true);
    setNotice(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await generateFreeOpenSourceClonedSpeech(
        freeConfig,
        selectedSample,
        scriptText,
        setStatusText,
        controller.signal,
      );
      if (outputAudio?.url) URL.revokeObjectURL(outputAudio.url);
      setOutputAudio({
        url: URL.createObjectURL(res.blob),
        blob: res.blob,
        extension: res.extension,
        label: `${res.engineLabel} · ${selectedSample.name}`,
      });
      setNotice({
        ok: true,
        text: `Generated free cloned voice speech via ${res.engineLabel}! Ready to download or send to .mp4 Video Studio.`,
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Free open-source voice cloning failed.',
      });
    } finally {
      setIsGeneratingSpeech(false);
      setStatusText('');
      abortRef.current = null;
    }
  };

  return (
    <div className="space-y-5">
      {notice && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
            notice.ok
              ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-200'
              : 'border-rose-500/35 bg-rose-950/25 text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          {planRestrictedHint && (
            <button
              type="button"
              onClick={() => {
                setEngineTab('free_oss');
                setPlanRestrictedHint(false);
              }}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Switch to Free Open-Source Cloner
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* STEP 1: Capture or Upload Voice Sample (Saved in IndexedDB) */}
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-emerald-400" />
              <h2 className="text-xs font-semibold text-zinc-100">
                Step 1 · Record or Upload Voice Sample (15–30s)
              </h2>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {samples.length} saved
            </span>
          </div>

          {/* Sample Reading Script */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-400">
                Read aloud clearly for best clone quality:
              </span>
              <div className="flex gap-1 rounded-lg bg-zinc-900 p-0.5">
                {(['hi', 'en'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setReadingLang(lang)}
                    className={`min-h-[26px] rounded-md px-2 text-[11px] font-medium ${
                      readingLang === lang ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                    }`}
                  >
                    {lang === 'hi' ? 'Hindi' : 'English'}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-zinc-200">
              {READING_SCRIPTS[readingLang].text}
            </p>
          </div>

          {/* Live Waveform Canvas + Timer */}
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
            <div className="flex items-center justify-between font-mono text-xs tabular-nums">
              <span className={isRecording ? 'text-rose-400' : 'text-zinc-400'}>
                {isRecording
                  ? recordSeconds >= 15
                    ? 'Recording · Optimal length reached'
                    : 'Recording · Keep speaking (15s+ ideal)'
                  : 'Ready to record clean WAV sample'}
              </span>
              <span className="text-zinc-200">{formatTimer(recordSeconds)} / 00:30</span>
            </div>
            <canvas
              ref={waveformCanvasRef}
              width={480}
              height={64}
              className="h-16 w-full rounded-lg border border-zinc-800/80 bg-zinc-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void handleToggleRecordSample()}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                isRecording
                  ? 'bg-rose-500 text-zinc-950 hover:bg-rose-400'
                  : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              }`}
            >
              {isRecording ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
              <span>{isRecording ? 'Stop & Save Sample' : 'Record 15–30s Sample'}</span>
            </button>

            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={isRecording}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/50 disabled:opacity-45 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              <span>Upload MP3 / WAV / M4A</span>
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/*"
              onChange={(e) => void handleUploadSampleFile(e)}
              className="hidden"
            />
          </div>

          {/* Saved Voice Samples Library (IndexedDB) */}
          <div className="space-y-2 border-t border-zinc-800 pt-3">
            <div className="text-[11px] font-medium text-zinc-400">
              Saved Voice Samples (Stored in IndexedDB · Reusable Anytime)
            </div>
            {samples.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 px-3 py-5 text-center text-xs text-zinc-500">
                No voice samples yet. Record 15–30s above or upload an audio clip.
              </div>
            ) : (
              <div className="space-y-2">
                {samples.map((sample) => {
                  const selected = selectedSample?.id === sample.id;
                  return (
                    <div
                      key={sample.id}
                      className={`space-y-2 rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? 'border-emerald-500/50 bg-emerald-500/10'
                          : 'border-zinc-800 bg-zinc-950/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedSampleId(sample.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              selected ? 'text-emerald-400' : 'text-zinc-600'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-zinc-100">
                              {sample.name}
                            </div>
                            <div className="font-mono text-[10.5px] tabular-nums text-zinc-500">
                              {sample.durationSec ? `${sample.durationSec}s · ` : ''}
                              {formatBytes(sample.sizeBytes)}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSample(sample.id)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400"
                          aria-label="Delete sample"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {samplePreviewUrls[sample.id] && (
                        <audio
                          controls
                          src={samplePreviewUrls[sample.id]}
                          className="h-8 w-full"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* STEP 2 & STEP 3: Dual-Engine Voice Cloning + Speak & Send to .mp4 */}
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h2 className="text-xs font-semibold text-zinc-100">
                Step 2 &amp; 3 · Clone Voice &amp; Generate Speech
              </h2>
            </div>

            {/* Engine Switcher */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => setEngineTab('elevenlabs')}
                className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap ${
                  engineTab === 'elevenlabs' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                }`}
              >
                Engine A · ElevenLabs
              </button>
              <button
                type="button"
                onClick={() => setEngineTab('free_oss')}
                className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium whitespace-nowrap ${
                  engineTab === 'free_oss' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400'
                }`}
              >
                Engine B · Free Open-Source
              </button>
            </div>
          </div>

          {engineTab === 'elevenlabs' ? (
            <div className="space-y-3.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              {activeElevenKeys.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
                  <span>
                    Add an ElevenLabs API key in Keys tab to synthesize speech with your saved Voice ID.
                  </span>
                  {onNavigateKeys && (
                    <button
                      type="button"
                      onClick={onNavigateKeys}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-emerald-300"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Add ElevenLabs Key</span>
                    </button>
                  )}
                </div>
              )}

              {/* Direct Existing Voice ID Input (Works on Free Plan · No Re-Cloning Needed) */}
              <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-3">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-emerald-300">
                    Use Existing ElevenLabs Voice ID
                  </span>
                  <span className="text-[10.5px] text-zinc-400">
                    No re-cloning needed · Works on Free Plan
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={existingVoiceIdInput}
                    onChange={(e) => setExistingVoiceIdInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveExistingVoiceId();
                      }
                    }}
                    placeholder="Paste Voice ID (e.g. 2e2oP2KbseEFRufxb3LC)"
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={existingVoiceLabelInput}
                    onChange={(e) => setExistingVoiceLabelInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveExistingVoiceId();
                      }
                    }}
                    placeholder="Label (optional, e.g. My Hindi Voice)"
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveExistingVoiceId}
                  disabled={!existingVoiceIdInput.trim()}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Save Voice ID to List</span>
                </button>
              </div>

              {/* Optional Starter+ Instant Clone from Step 1 Sample */}
              {activeElevenKeys.length > 0 && (
                <div className="space-y-1.5 border-t border-zinc-800/80 pt-3">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Or Create New Clone from Step 1 Sample (Starter+ Plan)
                  </span>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={cloneName}
                      onChange={(e) => setCloneName(e.target.value)}
                      placeholder="Custom Voice Name (e.g. My Hindi Narrator)"
                      className="min-h-[42px] flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCreateElevenLabsClone()}
                      disabled={!selectedSample || isCloningEleven}
                      className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-zinc-900 px-4 text-xs font-semibold text-emerald-300 hover:bg-zinc-800 disabled:opacity-45 whitespace-nowrap"
                    >
                      <Wand2 className={`h-3.5 w-3.5 ${isCloningEleven ? 'animate-spin' : ''}`} />
                      <span>{isCloningEleven ? 'Cloning...' : 'Create ElevenLabs Clone'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* My Cloned Voices Saved List */}
              <div className="space-y-1.5 border-t border-zinc-800/80 pt-3">
                <span className="text-[11px] font-medium text-zinc-400">
                  My Cloned Voices ({clonedVoices.length})
                </span>
                {clonedVoices.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Paste an existing ElevenLabs Voice ID above and click &quot;+ Save Voice ID to
                    List&quot;, or clone a sample from Step 1.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {clonedVoices.map((cv) => {
                      const active = activeClonedVoiceId === cv.voiceId;
                      return (
                        <div
                          key={cv.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            active
                              ? 'border-emerald-500/45 bg-emerald-500/10'
                              : 'border-zinc-800 bg-zinc-900/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveClonedVoiceId(cv.voiceId);
                              onElevenLabsCloneCreated(cv.voiceId, cv.name);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate font-semibold text-zinc-100">{cv.name}</div>
                            <div className="truncate font-mono text-[10.5px] text-zinc-500">
                              ID: {cv.voiceId}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setClonedVoices((prev) => {
                                const next = prev.filter((item) => item.id !== cv.id);
                                if (activeClonedVoiceId === cv.voiceId) {
                                  setActiveClonedVoiceId(next[0]?.voiceId || '');
                                }
                                return next;
                              })
                            }
                            className="inline-flex h-8 w-8 items-center justify-center rounded text-zinc-400 hover:text-rose-400"
                            aria-label="Remove cloned voice"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {clonedVoices.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">ElevenLabs Synthesis Model</span>
                  <select
                    value={elevenModelId}
                    onChange={(e) => setElevenModelId(e.target.value as ElevenLabsModelId)}
                    className="min-h-[38px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100"
                  >
                    {ELEVENLABS_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          ) : (
            /* Engine B: Free Open-Source Voice Cloning (XTTS-v2 / F5-TTS / Fish-Speech / Custom CORS URL) */
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
              <div className="grid grid-cols-2 gap-1.5">
                {FREE_PRESET_ORDER.map((pid) => {
                  const p = FREE_CLONER_PRESETS[pid];
                  const active = freeConfig.presetId === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() =>
                        setFreeConfig((prev) => ({
                          ...prev,
                          presetId: pid,
                          endpointUrl: p.defaultUrl,
                        }))
                      }
                      className={`min-h-[36px] rounded-lg border px-2.5 text-left text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] leading-relaxed text-zinc-400">
                {FREE_CLONER_PRESETS[freeConfig.presetId].note}
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Space / Custom CORS URL</span>
                  <input
                    type="url"
                    value={freeConfig.endpointUrl}
                    onChange={(e) =>
                      setFreeConfig((prev) => ({ ...prev, endpointUrl: e.target.value }))
                    }
                    placeholder="https://your-running-space.hf.space"
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-[11.5px] text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">
                    Optional HF Token (avoids ZeroGPU limits)
                  </span>
                  <input
                    type="password"
                    value={freeConfig.hfToken}
                    onChange={(e) =>
                      setFreeConfig((prev) => ({ ...prev, hfToken: e.target.value }))
                    }
                    placeholder="hf_... (optional, local only)"
                    autoComplete="off"
                    className="min-h-[40px] w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-[11.5px] text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-400">Target Speech Language</span>
                <div className="flex gap-1 rounded-lg bg-zinc-900 p-0.5">
                  {(
                    [
                      { id: 'hi', label: 'Hindi (hi)' },
                      { id: 'en', label: 'English (en)' },
                    ] as const
                  ).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setFreeConfig((prev) => ({ ...prev, language: l.id }))}
                      className={`min-h-[30px] rounded-md px-2.5 text-xs font-medium ${
                        freeConfig.language === l.id
                          ? 'bg-zinc-800 text-emerald-300'
                          : 'text-zinc-400'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step 3: Text-to-Speak with Cloned Voice */}
          <div className="space-y-2.5">
            <label className="block space-y-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>Text to Speak in Your Cloned Voice</span>
              </span>
              <textarea
                rows={4}
                value={scriptText}
                onChange={(e) => onChangeScript(e.target.value)}
                placeholder="Type Hindi, Hinglish, or English text to speak in your cloned voice..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </label>

            {isGeneratingSpeech ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5">
                <span className="truncate font-mono text-xs text-emerald-300">
                  {statusText || 'Synthesizing cloned speech...'}
                </span>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-rose-500 px-3 text-xs font-semibold text-zinc-950"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>Cancel</span>
                </button>
              </div>
            ) : engineTab === 'elevenlabs' ? (
              <button
                type="button"
                onClick={() => void handleSpeakWithElevenLabsClone()}
                disabled={!activeClonedVoiceId || !scriptText.trim()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
              >
                <Sparkles className="h-4 w-4" />
                <span>Speak Script in Selected ElevenLabs Clone</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGenerateFreeClonedSpeech()}
                disabled={!selectedSample || !scriptText.trim()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-45"
              >
                <Sparkles className="h-4 w-4" />
                <span>Generate Free Cloned Voice Speech</span>
              </button>
            )}

            {/* Step 3 Output: Play, Download & 1-Tap Video (.mp4) Handoff */}
            {outputAudio && (
              <div className="space-y-2.5 rounded-xl border border-emerald-500/40 bg-zinc-950 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-emerald-400">
                    {outputAudio.label}
                  </span>
                  <div className="flex items-center gap-3">
                    {onSendAudioToVideoStudio && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendAudioToVideoStudio(outputAudio.blob, outputAudio.label)
                        }
                        className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:text-emerald-200"
                      >
                        <Film className="h-3.5 w-3.5" />
                        <span>Use in Video (.mp4)</span>
                      </button>
                    )}
                    <a
                      href={outputAudio.url}
                      download={`omniflow-cloned-voice-${Date.now()}.${outputAudio.extension}`}
                      className="inline-flex items-center gap-1 font-medium text-zinc-200 hover:text-emerald-300"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download .{outputAudio.extension.toUpperCase()}</span>
                    </a>
                  </div>
                </div>
                <audio controls src={outputAudio.url} className="h-9 w-full" />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
