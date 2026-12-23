import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignCaptionLinesToSrt,
  classifyAiDirectorHttpError,
  getAiDirectorStatus,
  mapAudioSegmentsToSrt,
  normalizeMotionPresetFromAi,
  OMNIFLOW_API_KEYS_STORAGE_KEY,
  parseAndValidateAiHooksJson,
  parseAndValidateAiReelPlanJson,
  readConnectedAiKeys,
  splitScriptIntoReelCaptionLines,
  supportsAudioTranscriptionProvider,
} from './aiDirectorBridge';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
  };
}

test('getAiDirectorStatus returns Zero-API Mode when no keys or only keyless/disabled entries exist', () => {
  const emptyStatus = getAiDirectorStatus(createMemoryStorage());
  assert.equal(emptyStatus.ready, false);
  assert.equal(emptyStatus.badgeLabel, 'Zero-API Mode (Manual / Auto-EDL Active)');
  assert.equal(emptyStatus.primaryKey, null);

  const keylessStorage = createMemoryStorage({
    [OMNIFLOW_API_KEYS_STORAGE_KEY]: JSON.stringify([
      { id: 'p1', provider: 'pollinations', apiKey: '', enabled: true, priority: 1 },
      { id: 'g1', provider: 'gemini', apiKey: 'AIzaDisabledKey1234', enabled: false, priority: 2 },
      { id: 'g2', provider: 'gemini', apiKey: 'AIzaBadKey123456', enabled: true, status: 'invalid', priority: 3 },
    ]),
  });

  const nonReadyStatus = getAiDirectorStatus(keylessStorage);
  assert.equal(nonReadyStatus.ready, false);
  assert.equal(nonReadyStatus.connectedKeys.length, 0);
});

test('readConnectedAiKeys sorts enabled keys by priority and marks AI Ready cleanly', () => {
  const storage = createMemoryStorage({
    [OMNIFLOW_API_KEYS_STORAGE_KEY]: JSON.stringify([
      { id: 'k2', label: 'Groq Backup', provider: 'groq', apiKey: 'gsk_test_12345678', model: 'llama-3.3-70b-versatile', priority: 2, enabled: true, status: 'healthy' },
      { id: 'k1', label: 'Main Gemini', provider: 'gemini', apiKey: 'AIzaSyTestKey123456', model: 'gemini-2.5-flash', priority: 1, enabled: true, status: 'healthy' },
    ]),
  });

  const keys = readConnectedAiKeys(storage);
  assert.equal(keys.length, 2);
  assert.equal(keys[0].id, 'k1');
  assert.equal(supportsAudioTranscriptionProvider('gemini'), true);
  assert.equal(supportsAudioTranscriptionProvider('groq'), true);
  assert.equal(supportsAudioTranscriptionProvider('openrouter'), false);

  const status = getAiDirectorStatus(storage);
  assert.equal(status.ready, true);
  assert.equal(status.badgeLabel, 'AI Ready (Connected Key)');
  assert.match(status.providerSummary, /Gemini · Main Gemini/);
});

test('parseAndValidateAiReelPlanJson validates fenced JSON and strictly rejects malformed payloads', () => {
  const validRaw = `\`\`\`json
  {
    "hookTitle": "Kya Aapki Kundli Mein Pitru Dosh Hai?",
    "captionLines": ["Ye 3 sanket bilkul ignore mat karein", "Pehla sanket ghar mein kalesh"],
    "clipPlans": [
      {"clipIndex": 0, "motionPreset": "Zoom In", "caption": "Hook"},
      {"clipIndex": 99, "motionPreset": "pan left", "caption": "Detail"}
    ],
    "outroCtaText": "Channel Subscribe Karein"
  }
  \`\`\``;

  const valid = parseAndValidateAiReelPlanJson(validRaw, 3);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.plan.hookTitle, 'Kya Aapki Kundli Mein Pitru Dosh Hai?');
    assert.equal(valid.plan.clipSuggestions[0].motionPreset, 'slow_zoom_in');
    assert.equal(valid.plan.clipSuggestions[1].clipIndex, 2);
    assert.equal(valid.plan.clipSuggestions[1].motionPreset, 'gentle_pan_left');
    assert.equal(valid.plan.outroCtaText, 'Channel Subscribe Karein');
  }

  assert.equal(normalizeMotionPresetFromAi('Zoom Out'), 'slow_zoom_out');
  assert.equal(normalizeMotionPresetFromAi('pan_right'), 'gentle_pan_right');

  const broken = parseAndValidateAiReelPlanJson('Sorry I cannot help with JSON today.', 3);
  assert.equal(broken.ok, false);
});

test('splitScriptIntoReelCaptionLines and alignCaptionLinesToSrt sync 4-7 word lines respecting VO delay', () => {
  const script =
    'Aaj hum baat karenge teen aise smart habits ke baare mein jo har creator ko roz follow karni chahiye.';
  const lines = splitScriptIntoReelCaptionLines(script);
  assert.ok(lines.length >= 3);
  for (const line of lines) {
    const wc = line.split(/\s+/).filter(Boolean).length;
    assert.ok(wc <= 7, `Expected <= 7 words, got "${line}"`);
  }

  const srt = alignCaptionLinesToSrt(lines, 10, 1.5);
  assert.match(srt, /^1\n00:00:01,500 --> /);
  assert.match(srt, /00:00:11,/);
});

test('mapAudioSegmentsToSrt shifts timestamps by Voiceover Start Delay and splits long segments', () => {
  const srt = mapAudioSegmentsToSrt(
    [
      { start: 0.2, end: 2.0, text: 'Namaste dosto aaj ek naya raaz jaante hain jo bahut khaas hai' },
    ],
    1.0,
  );
  assert.match(srt, /^1\n00:00:01,200 --> /);
  assert.match(srt, /\n\n2\n/);
});

test('parseAndValidateAiHooksJson normalizes 3 hooks, title, and up to 5 hashtags', () => {
  const parsed = parseAndValidateAiHooksJson(
    JSON.stringify({
      hooks: ['Ruko! Ye galti mat karna', 'Kya aapko pata hai?', 'Sirf 30 second mein samjho'],
      shortsTitle: '3 Morning Habits That Change Everything #Shorts',
      hashtags: ['Shorts', '#ReelsIndia', 'HindiMotivation', 'Productivity', 'CreatorTips', 'ExtraTag'],
    }),
  );

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.hooks.length, 3);
    assert.equal(parsed.data.hashtags.length, 5);
    assert.deepEqual(parsed.data.hashtags.slice(0, 2), ['#Shorts', '#ReelsIndia']);
  }
});

test('classifyAiDirectorHttpError returns friendly Hinglish fallback notices for 429, quota, auth, and network', () => {
  assert.match(classifyAiDirectorHttpError(429).hinglishMessage, /429/);
  assert.match(classifyAiDirectorHttpError(402, 'insufficient_quota').hinglishMessage, /quota/i);
  assert.match(classifyAiDirectorHttpError(403, 'PERMISSION_DENIED').hinglishMessage, /401\/403/);
  assert.match(classifyAiDirectorHttpError(0).hinglishMessage, /Zero-API/);
});
