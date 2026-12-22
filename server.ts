import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import WebSocket from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_TTS_LANGS = new Set(['hi', 'en', 'mr', 'gu', 'bn']);
const MAX_TTS_CHARS = 4500;
const MAX_TTS_CHUNKS = 35;
const CHUNK_CHAR_LIMIT = 170;
const EDGE_CHUNK_CHAR_LIMIT = 650;
const UPSTREAM_TIMEOUT_MS = 12_000;

const EDGE_TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_CHROMIUM_FULL_VERSION = '143.0.3650.75';
const EDGE_CHROMIUM_MAJOR_VERSION = '143';
const EDGE_SEC_MS_GEC_VERSION = `2-${EDGE_CHROMIUM_FULL_VERSION}`;
const EDGE_WSS_BASE =
  'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';

const ALLOWED_EDGE_VOICES = new Set([
  'hi-IN-MadhurNeural',
  'hi-IN-SwaraNeural',
  'hi-IN-AaravNeural',
  'hi-IN-AnanyaNeural',
  'hi-IN-RehaanNeural',
  'hi-IN-KavyaNeural',
  'en-IN-PrabhatNeural',
  'en-IN-NeerjaNeural',
  'en-IN-AaravNeural',
  'en-IN-AnanyaNeural',
  'mr-IN-ManoharNeural',
  'mr-IN-AarohiNeural',
  'gu-IN-NiranjanNeural',
  'gu-IN-DhwaniNeural',
  'bn-IN-BashkarNeural',
  'bn-IN-TanishaaNeural',
]);

const MALE_EDGE_VOICES = new Set([
  'hi-IN-MadhurNeural',
  'hi-IN-AaravNeural',
  'hi-IN-RehaanNeural',
  'en-IN-PrabhatNeural',
  'en-IN-AaravNeural',
  'mr-IN-ManoharNeural',
  'gu-IN-NiranjanNeural',
  'bn-IN-BashkarNeural',
]);

const FEMALE_SWARA_SYSTEM_INSTRUCTION =
  'Speak in warm, expressive, natural Indian Hindi storytelling delivery';

const serverTtsAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

/**
 * Strictly strips ALL SSML / Break / Speaker / Stage / XML / Bracket / Markdown tags
 * before ANY TTS synthesis so tag names ("SSML break zero/one/two", "Visual", "SFX", "pause")
 * are NEVER spoken aloud.
 */
function strictSanitizeServerTtsText(rawText: string): string {
  if (!rawText) return '';
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<break\b[^>]*\/?>/gi, ' ')
    .replace(/<\/?(?:speak|prosody|emphasis|say-as|sub|phoneme|audio|voice|mstts:[\w-]+|p|s)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[?\s*_{0,2}\s*ssml[\s_-]*break(?:[\s_-]*\d+)?\s*_{0,2}\s*\]?/gi, ' ')
    .replace(/\bssml[\s_-]*break[\s_-]*\d*\b/gi, ' ')
    .replace(
      /\[\s*(?:pause|hook|thoughtful|serious|warm|emphasis|male|female|slow|fast|calm|dramatic|whisper|beat|visual[^]]*|sfx[^]]*|bgm[^]]*|music[^]]*)\s*\]/gi,
      ' ',
    )
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/^\s*\*{0,2}(?:visuals?|sfx|bgm|music|camera|lighting|sound\s*effects?|audio\s*cue|note|tip)\s*:\*{0,2}.*$/gim, ' ')
    .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
    .replace(/[*_`~#>]/g, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}(?::\d{2})?)?\b/g, ' ')
    .replace(/([।.!?—–-])\s*,+/g, '$1 ')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function escapeXmlForEdgeSsml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Microsoft Edge Read-Aloud v2 Sec-MS-GEC DRM token generator (<16-hex CS64>-<64-hex SHA256>)
const EDGE_WIN_EPOCH = 11644473600;
let edgeClockSkewSeconds = 0;

const EDGE_SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const EDGE_SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
  0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];
const EDGE_SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba, 0xa622ee8c, 0xd1dd9491, 0xc0dd25a0,
  0xf9e70ab6, 0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33, 0xd258b060, 0x72766564,
];
const EDGE_SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const EDGE_SHA256_ADJUSTMENT = 0xc9dc06a7;
const EDGE_SHA256_BLOCK_K = [
  ...EDGE_SHA256_K.slice(0, 14),
  EDGE_SHA256_ADJUSTMENT,
  ...EDGE_SHA256_K.slice(15),
];
const EDGE_SHA256_SIGMA0_ADJ = 0x059c0b80;
const EDGE_SHA256_SIGMA1_ADJ = 0x000b92c0;
const EDGE_CS64_COEFFS: ReadonlyArray<readonly [number, number]> = [
  [0xe82e91b1, 0xb32700d0], [0x44de24c6, 0x88dff51d], [0x3beb65bc, 0x29514038], [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5], [0x314ef5d5, 0x26e55f3c], [0xe92491b1, 0x607801c6], [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da], [0xda79fa60, 0x207cc464], [0xbed20560, 0x3c3c74f3], [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1], [0xcb49e3c6, 0xc5626167],
];
const EDGE_CS64_FACTOR = 0x82893933;
const EDGE_CS64_ADJ0 = 0xf2f90b1a;
const EDGE_CS64_ADJ1 = 0x0b1a0000;

const edgeU32 = (n: number) => n >>> 0;
const edgeMul32 = (a: number, b: number) => Math.imul(a, b) >>> 0;
const edgeRotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
const edgeRol16 = (x: number) => ((x << 16) | (x >>> 16)) >>> 0;
const edgeSigma0 = (x: number) => (edgeRotr(x, 7) ^ edgeRotr(x, 18) ^ (x >>> 3)) >>> 0;
const edgeSigma1 = (x: number) => (edgeRotr(x, 17) ^ edgeRotr(x, 19) ^ (x >>> 10)) >>> 0;

function edgeSha256Rounds(state: number[], words: number[], firstRound = 0): number[] {
  let [a, b, c, d, e, f, g, h] = state;
  const K = firstRound === 14 ? EDGE_SHA256_BLOCK_K : EDGE_SHA256_K;
  for (let i = firstRound; i < 64; i++) {
    const S1 = (edgeRotr(e, 6) ^ edgeRotr(e, 11) ^ edgeRotr(e, 25)) >>> 0;
    const ch = (g ^ (e & (f ^ g))) >>> 0;
    const t1 = edgeU32(h + S1 + ch + K[i] + words[i]);
    const S0 = (edgeRotr(a, 2) ^ edgeRotr(a, 13) ^ edgeRotr(a, 22)) >>> 0;
    const maj = ((a & b) | (c & (a | b))) >>> 0;
    const t2 = edgeU32(S0 + maj);
    h = g;
    g = f;
    f = e;
    e = edgeU32(d + t1);
    d = c;
    c = b;
    b = a;
    a = edgeU32(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h];
}

function edgeExpandSha256Schedule(words: number[], firstWord = 16): void {
  for (let i = firstWord; i < 64; i++) {
    words[i] = edgeU32(
      edgeSigma1(words[i - 2]) + words[i - 7] + edgeSigma0(words[i - 15]) + words[i - 16],
    );
  }
}

function edgeSha256Init(data: Buffer): number[] {
  const words = new Array<number>(64).fill(0);
  words[14] = ((data[0] << 16) | (data[1] << 8) | data[2]) >>> 0;
  words[15] = data.readUInt32BE(3);
  for (let i = 16; i < 30; i++) {
    let val = EDGE_SHA256_SCHEDULE[i - 16];
    if (i - 2 >= 14) {
      val = edgeU32(
        val +
          (i === 16
            ? (edgeSigma1(words[i - 2]) ^ EDGE_SHA256_SIGMA1_ADJ) >>> 0
            : edgeSigma1(words[i - 2])),
      );
    }
    if (i - 7 >= 14) val = edgeU32(val + words[i - 7]);
    if (i - 15 >= 14) {
      val = edgeU32(
        val +
          (i === 29
            ? (edgeSigma0(words[i - 15]) ^ EDGE_SHA256_SIGMA0_ADJ) >>> 0
            : edgeSigma0(words[i - 15])),
      );
    }
    words[i] = val;
  }
  words[30] = edgeU32(
    edgeSigma1(words[28]) +
      words[23] +
      edgeSigma0(words[15]) +
      words[14] +
      EDGE_SHA256_ADJUSTMENT -
      EDGE_SHA256_K[14],
  );
  edgeExpandSha256Schedule(words, 31);
  const working = edgeSha256Rounds(EDGE_SHA256_STATE, words, 14);
  return EDGE_SHA256_INITIAL.map((x, idx) => edgeU32(x + working[idx]));
}

function edgeSha256Digest(data: Buffer): Buffer {
  const totalLen = 57 + data.length;
  const rest = data.subarray(7);
  const padZeroLen = (55 - (totalLen % 64) + 64) % 64;
  const padded = Buffer.alloc(rest.length + 1 + padZeroLen + 8);
  rest.copy(padded, 0);
  padded[rest.length] = 0x80;
  padded.writeBigUInt64BE(BigInt(totalLen) * 8n, padded.length - 8);
  let state = edgeSha256Init(data.subarray(0, 7));
  for (let off = 0; off < padded.length; off += 64) {
    const words = new Array<number>(64).fill(0);
    for (let j = 0; j < 16; j++) words[j] = padded.readUInt32BE(off + j * 4);
    edgeExpandSha256Schedule(words, 16);
    const working = edgeSha256Rounds(state, words, 0);
    state = state.map((x, idx) => edgeU32(x + working[idx]));
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) out.writeUInt32BE(state[i], i * 4);
  return out;
}

function edgeCs64Digest(data: Buffer, digest: Buffer): [number, number] {
  const keyA = (digest.readUInt32LE(0) | 1) >>> 0;
  const keyB = (digest.readUInt32LE(4) | 1) >>> 0;
  const factors = [edgeMul32(keyA, EDGE_CS64_FACTOR), edgeMul32(keyB, EDGE_CS64_FACTOR)];
  const terms: number[] = EDGE_CS64_COEFFS.map(([c], i) => edgeMul32(c, factors[i % 2]));
  const offsets: number[] = EDGE_CS64_COEFFS.map(([, o]) => o);

  const prefixed = Buffer.concat([Buffer.from([0]), data]);
  const pad4 = (4 - (prefixed.length % 4)) % 4;
  const buf = pad4 ? Buffer.concat([prefixed, Buffer.alloc(pad4)]) : prefixed;
  const words: number[] = [];
  for (let i = 0; i < buf.length; i += 4) words.push(buf.readUInt32LE(i));
  if (words.length % 2 === 1) words.push(0);

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    let term = edgeMul32(w, i % 2 === 0 ? keyA : keyB);
    let offset = edgeMul32(edgeRol16(w), i % 2 === 0 ? 0xef0569fb : 0xc31713db);
    if (i === 0) {
      term = edgeU32(term + edgeMul32(EDGE_CS64_ADJ0, factors[0]));
      offset = edgeU32(offset + EDGE_CS64_ADJ1);
    }
    terms.push(term);
    offsets.push(offset);
  }

  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i];
    const y = terms[i + 1];
    let t = edgeRol16(edgeU32(offsets[i] + x));
    let q = edgeMul32(t, 0x76f50f34);
    swapAcc = edgeU32(swapAcc + edgeU32(edgeMul32(edgeRol16(q), 0xc3efea97) + q));
    t = edgeRol16(edgeU32(offsets[i + 1] + y));
    q = edgeMul32(t, 0x1881ce3c);
    swapLast = edgeU32(edgeMul32(edgeRol16(q), 0x35bd1ec9) + q);
    swapAcc = edgeU32(swapAcc + swapLast);
    state = edgeU32(edgeMul32(state, keyA) + x);
    state = edgeMul32(edgeRol16(state), 0xcf98b111);
    state = edgeMul32(edgeRol16(state), 0x87085b9f);
    state = edgeMul32(edgeRol16(state), 0x12ceb96d);
    state = edgeMul32(edgeRol16(state), 0x257e1d83);
    acc = edgeU32(acc + state);
    t = edgeU32(edgeMul32(state, keyB) + y);
    t = edgeMul32(edgeRol16(t), 0xa27416f5);
    t = edgeMul32(edgeRol16(t), 0xd38396ff);
    state = edgeMul32(edgeRol16(edgeMul32(edgeRol16(t), 0x7c932b89)), 0xbfa49f69);
    acc = edgeU32(acc + state);
  }
  return [(swapLast ^ state) >>> 0, (swapAcc ^ acc) >>> 0];
}

function generateEdgeSecMsGec(): string {
  let ticks = Math.floor(Date.now() / 1000 + edgeClockSkewSeconds) + EDGE_WIN_EPOCH;
  ticks -= ticks % 300;
  const ticks100ns = BigInt(ticks) * 10_000_000n;
  const data = Buffer.from(`${ticks100ns.toString()}${EDGE_TRUSTED_CLIENT_TOKEN}`, 'ascii');
  const digest = edgeSha256Digest(data);
  const [c0, c1] = edgeCs64Digest(data, digest);
  const csBuf = Buffer.alloc(8);
  csBuf.writeUInt32LE(c0, 0);
  csBuf.writeUInt32LE(c1, 4);
  return `${csBuf.toString('hex').toUpperCase()}-${digest.toString('hex').toUpperCase()}`;
}

function splitTextForTtsChunks(input: string, maxLen = CHUNK_CHAR_LIMIT): string[] {
  const cleaned = input.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const sentences = cleaned
    .split(/(?<=[।?!.])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushOversizedSentence = (sentence: string) => {
    const clauses = sentence
      .split(/(?<=[,;:\-–—])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const clause of clauses) {
      if (clause.length <= maxLen) {
        if (!current) {
          current = clause;
        } else if (current.length + 1 + clause.length <= maxLen) {
          current = `${current} ${clause}`;
        } else {
          chunks.push(current);
          current = clause;
        }
        continue;
      }

      const words = clause.split(/\s+/).filter(Boolean);
      for (const word of words) {
        if (word.length > maxLen) {
          if (current) {
            chunks.push(current);
            current = '';
          }
          for (let i = 0; i < word.length; i += maxLen) {
            chunks.push(word.slice(i, i + maxLen));
          }
          continue;
        }
        if (!current) {
          current = word;
        } else if (current.length + 1 + word.length <= maxLen) {
          current = `${current} ${word}`;
        } else {
          chunks.push(current);
          current = word;
        }
      }
    }
  };

  for (const sentence of sentences) {
    if (sentence.length <= maxLen) {
      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxLen) {
        current = `${current} ${sentence}`;
      } else {
        chunks.push(current);
        current = sentence;
      }
    } else {
      pushOversizedSentence(sentence);
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.slice(0, MAX_TTS_CHUNKS);
}

/**
 * Synthesizes a single clean text chunk via Microsoft Edge Neural TTS
 * (genuine hi-IN-MadhurNeural male / hi-IN-SwaraNeural female voices, 24kHz MP3).
 */
async function fetchEdgeNeuralChunkMp3(
  chunkText: string,
  voiceName: string,
  ratePercent = 0,
  pitchHz = 0,
): Promise<Buffer> {
  const safeRate = Math.max(-25, Math.min(25, Math.round(ratePercent)));
  const rateStr = `${safeRate >= 0 ? '+' : ''}${safeRate}%`;
  const safePitch = Math.max(-10, Math.min(10, Math.round(pitchHz)));
  const pitchStr = `${safePitch >= 0 ? '+' : ''}${safePitch}Hz`;
  const langCode = voiceName.split('-').slice(0, 2).join('-') || 'hi-IN';
  const connId = crypto.randomBytes(16).toString('hex');
  const reqId = crypto.randomBytes(16).toString('hex');
  const muid = crypto.randomBytes(16).toString('hex').toUpperCase();
  const secMsGec = generateEdgeSecMsGec();
  const wsUrl = `${EDGE_WSS_BASE}?TrustedClientToken=${EDGE_TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${EDGE_SEC_MS_GEC_VERSION}&ConnectionId=${connId}`;

  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    const audioParts: Buffer[] = [];

    const ws = new WebSocket(wsUrl, {
      headers: {
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'Accept-Encoding': 'gzip, deflate, br, zstd',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: `muid=${muid};`,
        'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${EDGE_CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${EDGE_CHROMIUM_MAJOR_VERSION}.0.0.0`,
      },
      handshakeTimeout: UPSTREAM_TIMEOUT_MS,
    });

    ws.on('unexpected-response', (_req, res) => {
      if (res.statusCode === 403 && res.headers.date) {
        const serverMs = Date.parse(res.headers.date);
        if (Number.isFinite(serverMs)) {
          edgeClockSkewSeconds = Math.round((serverMs - Date.now()) / 1000);
        }
      }
      finish(new Error(`Unexpected server response: ${res.statusCode}`));
    });

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {
        // ignore close errors
      }
      if (err) {
        reject(err);
      } else {
        const combined = Buffer.concat(audioParts);
        if (combined.byteLength < 128) {
          reject(new Error(`Microsoft Neural TTS (${voiceName}) returned empty audio.`));
        } else {
          resolve(combined);
        }
      }
    };

    const timer = setTimeout(() => {
      finish(new Error(`Microsoft Neural TTS (${voiceName}) timed out.`));
    }, UPSTREAM_TIMEOUT_MS);

    ws.on('open', () => {
      const timestamp = new Date().toUTCString();
      const configMsg =
        `X-Timestamp:${timestamp}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: 'false',
                  wordBoundaryEnabled: 'false',
                },
                outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
              },
            },
          },
        });
      ws.send(configMsg);

      const escaped = escapeXmlForEdgeSsml(chunkText);
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${langCode}'>` +
        `<voice name='${voiceName}'>` +
        `<prosody pitch='${pitchStr}' rate='${rateStr}' volume='+0%'>${escaped}</prosody>` +
        `</voice></speak>`;

      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${timestamp}\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;
      ws.send(ssmlMsg);
    });

    ws.on('message', (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.byteLength < 2) return;
        const headerLen = buf.readUInt16BE(0);
        const audioOffset = 2 + headerLen;
        if (audioOffset < buf.byteLength) {
          const headerText = buf.subarray(2, audioOffset).toString('utf8');
          if (headerText.includes('Path:audio')) {
            audioParts.push(buf.subarray(audioOffset));
          }
        }
      } else {
        const textMsg = data.toString('utf8');
        if (textMsg.includes('Path:turn.end')) {
          finish();
        }
      }
    });

    ws.on('error', (err) => {
      finish(err instanceof Error ? err : new Error('Microsoft Neural TTS socket error.'));
    });

    ws.on('close', () => {
      if (!settled) {
        if (audioParts.length > 0) {
          finish();
        } else {
          finish(new Error(`Microsoft Neural TTS (${voiceName}) closed before audio completed.`));
        }
      }
    });
  });
}

async function synthesizeEdgeNeuralFullText(
  cleanText: string,
  voiceName: string,
  ratePercent = 0,
  pitchHz = 0,
): Promise<Buffer> {
  const chunks = splitTextForTtsChunks(cleanText, EDGE_CHUNK_CHAR_LIMIT);
  if (chunks.length === 0) {
    throw new Error('No speakable text found after markup cleanup.');
  }
  const buffers: Buffer[] = [];
  for (const chunk of chunks) {
    const mp3 = await fetchEdgeNeuralChunkMp3(chunk, voiceName, ratePercent, pitchHz);
    buffers.push(mp3);
  }
  return Buffer.concat(buffers);
}

const MALE_MADHUR_SYSTEM_INSTRUCTION =
  'Speak in warm, natural, expressive Indian Hindi storytelling delivery';

/**
 * Server-side Gemini Native Audio TTS helper (Charon/Orus for Male, Aoede/Kore for Female).
 * Uses `process.env.GEMINI_API_KEY` via `@google/genai` with `apiVersion: "v1beta"`.
 */
async function synthesizeServerGeminiTts(
  cleanText: string,
  voiceName: 'Charon' | 'Orus' | 'Puck' | 'Aoede' | 'Kore' | 'Fenrir' | 'Zephyr',
  stylePrompt?: string,
): Promise<{ buffer: Buffer; mimeType: string; modelUsed: string }> {
  if (!serverTtsAi) {
    throw new Error('Server GEMINI_API_KEY not configured.');
  }

  const modelsToTry = ['gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
  let lastErr = 'Gemini server TTS unavailable.';

  const cleanStylePrompt = stylePrompt?.trim() || '';

  for (const modelName of modelsToTry) {
    const attemptGenerate = async (includeSystemInstruction: boolean) => {
      return serverTtsAi.models.generateContent({
        model: modelName,
        contents: [
          {
            role: 'user',
            parts: [{ text: cleanText }],
          },
        ],
        config: {
          ...(includeSystemInstruction && cleanStylePrompt
            ? { systemInstruction: cleanStylePrompt }
            : {}),
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });
    };

    try {
      let response;
      try {
        response = await attemptGenerate(Boolean(cleanStylePrompt));
      } catch (firstErr) {
        if (cleanStylePrompt) {
          // Retry strictly with verbatim cleanText and no systemInstruction if TTS model rejects systemInstruction
          response = await attemptGenerate(false);
        } else {
          throw firstErr;
        }
      }

      const parts = response.candidates?.[0]?.content?.parts || [];
      const audioBuffers: Buffer[] = [];
      let detectedMime = 'audio/wav';
      for (const p of parts) {
        const inline = p.inlineData;
        if (inline?.data) {
          audioBuffers.push(Buffer.from(inline.data, 'base64'));
          if (inline.mimeType) detectedMime = inline.mimeType;
        }
      }
      if (audioBuffers.length > 0) {
        const hasRiffHeader = (buf: Buffer): boolean =>
          buf.byteLength >= 12 &&
          buf[0] === 0x52 &&
          buf[1] === 0x49 &&
          buf[2] === 0x46 &&
          buf[3] === 0x46 &&
          buf[8] === 0x57 &&
          buf[9] === 0x41 &&
          buf[10] === 0x56 &&
          buf[11] === 0x45;

        const mimeLower = detectedMime.toLowerCase();
        // If single complete WAV (gemini-3.8-flash-lite-tts unary default) or MP3, return verbatim
        if (
          audioBuffers.length === 1 &&
          (hasRiffHeader(audioBuffers[0]) || mimeLower.includes('mpeg') || mimeLower.includes('mp3'))
        ) {
          return {
            buffer: audioBuffers[0],
            mimeType: hasRiffHeader(audioBuffers[0]) ? 'audio/wav' : detectedMime,
            modelUsed: modelName,
          };
        }

        // Otherwise merge raw 16-bit LE PCM (stripping any per-chunk WAV headers) and wrap with one valid RIFF/WAVE header
        const rateMatch = mimeLower.match(/rate=(\d+)/);
        const chanMatch = mimeLower.match(/channels=(\d+)/);
        const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
        const channels = chanMatch ? Math.max(1, Math.min(2, Number(chanMatch[1]) || 1)) : 1;
        const pcmOnly = Buffer.concat(
          audioBuffers.map((b) => (hasRiffHeader(b) && b.byteLength > 44 ? b.subarray(44) : b)),
        );
        const wavHeader = Buffer.alloc(44);
        const byteRate = sampleRate * channels * 2;
        const blockAlign = channels * 2;
        wavHeader.write('RIFF', 0, 'ascii');
        wavHeader.writeUInt32LE(36 + pcmOnly.byteLength, 4);
        wavHeader.write('WAVE', 8, 'ascii');
        wavHeader.write('fmt ', 12, 'ascii');
        wavHeader.writeUInt32LE(16, 16);
        wavHeader.writeUInt16LE(1, 20);
        wavHeader.writeUInt16LE(channels, 22);
        wavHeader.writeUInt32LE(sampleRate, 24);
        wavHeader.writeUInt32LE(byteRate, 28);
        wavHeader.writeUInt16LE(blockAlign, 32);
        wavHeader.writeUInt16LE(16, 34);
        wavHeader.write('data', 36, 'ascii');
        wavHeader.writeUInt32LE(pcmOnly.byteLength, 40);
        return {
          buffer: Buffer.concat([wavHeader, pcmOnly]),
          mimeType: 'audio/wav',
          modelUsed: modelName,
        };
      }
      lastErr = `${modelName} returned no audio parts.`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(lastErr);
}

async function fetchGoogleTranslateFemaleChunkMp3(chunkText: string, lang: string): Promise<Buffer> {
  const clients = ['tw-ob', 'gtx'] as const;
  let lastError = 'Free Female Neural TTS upstream unavailable';

  for (const clientId of clients) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const qs = new URLSearchParams({
        ie: 'UTF-8',
        client: clientId,
        tl: lang,
        ttsspeed: '1',
        q: chunkText,
      });
      const url = `https://translate.google.com/translate_tts?${qs.toString()}`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'audio/mpeg, audio/*;q=0.9',
          Referer: 'https://translate.google.com/',
        },
        signal: controller.signal,
      });

      if (!resp.ok) {
        lastError = `HTTP ${resp.status}`;
        continue;
      }
      const arrayBuf = await resp.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      if (buf.byteLength < 128) {
        lastError = 'Upstream returned empty audio';
        continue;
      }
      return buf;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error';
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

function resolveVoiceForFreeNeuralRequest(
  requestedVoice: unknown,
  lang: string,
  requestedGender: unknown,
): { edgeVoice: string; isMale: boolean; geminiFallbackVoice: 'Charon' | 'Aoede' } {
  const v = typeof requestedVoice === 'string' ? requestedVoice.trim() : '';
  if (ALLOWED_EDGE_VOICES.has(v)) {
    const isMale = MALE_EDGE_VOICES.has(v);
    return {
      edgeVoice: v,
      isMale,
      geminiFallbackVoice: isMale ? 'Charon' : 'Aoede',
    };
  }

  const wantsMale =
    requestedGender === 'male' ||
    /madhur|male|prabhat|manohar|niranjan|bashkar|acharya|vikram/i.test(v);

  if (wantsMale) {
    const maleByLang: Record<string, string> = {
      hi: 'hi-IN-MadhurNeural',
      en: 'en-IN-PrabhatNeural',
      mr: 'mr-IN-ManoharNeural',
      gu: 'gu-IN-NiranjanNeural',
      bn: 'bn-IN-BashkarNeural',
    };
    return {
      edgeVoice: maleByLang[lang] || 'hi-IN-MadhurNeural',
      isMale: true,
      geminiFallbackVoice: 'Charon',
    };
  }

  const femaleByLang: Record<string, string> = {
    hi: 'hi-IN-SwaraNeural',
    en: 'en-IN-NeerjaNeural',
    mr: 'mr-IN-AarohiNeural',
    gu: 'gu-IN-DhwaniNeural',
    bn: 'bn-IN-TanishaaNeural',
  };
  return {
    edgeVoice: femaleByLang[lang] || 'hi-IN-SwaraNeural',
    isMale: false,
    geminiFallbackVoice: 'Aoede',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Dedicated Microsoft Edge Neural TTS proxy (genuine hi-IN-MadhurNeural Male & hi-IN-SwaraNeural Female)
  app.post('/api/tts/edge-neural', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        text?: unknown;
        voice?: unknown;
        lang?: unknown;
        gender?: unknown;
        ratePercent?: unknown;
        pitchHz?: unknown;
      };
      if (typeof body.text !== 'string') {
        res.status(400).json({ error: 'Missing required "text" string.' });
        return;
      }
      const trimmed = strictSanitizeServerTtsText(body.text);
      if (!trimmed) {
        res.status(400).json({ error: 'No speakable text left after stripping markup.' });
        return;
      }
      if (trimmed.length > MAX_TTS_CHARS) {
        res.status(400).json({ error: `Text exceeds maximum length of ${MAX_TTS_CHARS} characters.` });
        return;
      }

      const rawLang = typeof body.lang === 'string' ? body.lang.trim().toLowerCase() : 'hi';
      const lang = ALLOWED_TTS_LANGS.has(rawLang) ? rawLang : 'hi';
      const { edgeVoice, isMale } = resolveVoiceForFreeNeuralRequest(body.voice, lang, body.gender);

      // Clamped natural human cadence bounds (`ratePercent` & `pitchHz`)
      const ratePercent =
        typeof body.ratePercent === 'number' && Number.isFinite(body.ratePercent)
          ? Math.max(-8, Math.min(8, Math.round(body.ratePercent)))
          : 0;
      const pitchHz =
        typeof body.pitchHz === 'number' && Number.isFinite(body.pitchHz)
          ? Math.max(-6, Math.min(6, Math.round(body.pitchHz)))
          : 0;

      let activeEdgeVoice = edgeVoice;
      let mp3Buf: Buffer | null = null;
      try {
        mp3Buf = await synthesizeEdgeNeuralFullText(trimmed, activeEdgeVoice, ratePercent, pitchHz);
      } catch (primaryErr) {
        const fallbackByLang: Record<string, { male: string; female: string }> = {
          hi: { male: 'hi-IN-MadhurNeural', female: 'hi-IN-SwaraNeural' },
          en: { male: 'en-IN-PrabhatNeural', female: 'en-IN-NeerjaNeural' },
          mr: { male: 'mr-IN-ManoharNeural', female: 'mr-IN-AarohiNeural' },
          gu: { male: 'gu-IN-NiranjanNeural', female: 'gu-IN-DhwaniNeural' },
          bn: { male: 'bn-IN-BashkarNeural', female: 'bn-IN-TanishaaNeural' },
        };
        const langPair = fallbackByLang[lang] || fallbackByLang.hi;
        const fallbackVoice = isMale ? langPair.male : langPair.female;
        if (fallbackVoice !== activeEdgeVoice) {
          activeEdgeVoice = fallbackVoice;
          mp3Buf = await synthesizeEdgeNeuralFullText(trimmed, activeEdgeVoice, ratePercent, pitchHz);
        } else {
          throw primaryErr;
        }
      }
      if (!mp3Buf || mp3Buf.byteLength <= 1024) {
        throw new Error('Microsoft Edge Neural TTS returned an empty or truncated audio stream.');
      }

      res.status(200);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(mp3Buf.byteLength));
      res.setHeader('X-TTS-Provider', 'microsoft-edge-neural');
      res.setHeader('X-TTS-Voice', activeEdgeVoice);
      res.setHeader('Cache-Control', 'no-store');
      res.send(mp3Buf);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Microsoft Neural TTS unavailable.';
      res.status(502).json({ error: msg });
    }
  });

  // Server-side Gemini Native Audio TTS proxy (true Male Charon/Puck & Female Aoede/Kore)
  app.post('/api/tts/gemini', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        text?: unknown;
        voiceName?: unknown;
        stylePrompt?: unknown;
      };
      if (typeof body.text !== 'string') {
        res.status(400).json({ error: 'Missing required "text" string.' });
        return;
      }
      const trimmed = strictSanitizeServerTtsText(body.text);
      if (!trimmed) {
        res.status(400).json({ error: 'No speakable text left after stripping markup.' });
        return;
      }
      if (trimmed.length > MAX_TTS_CHARS) {
        res.status(400).json({ error: `Text exceeds maximum length of ${MAX_TTS_CHARS} characters.` });
        return;
      }

      const validVoices = new Set(['Charon', 'Orus', 'Puck', 'Aoede', 'Kore', 'Fenrir', 'Zephyr']);
      const voiceName = (
        typeof body.voiceName === 'string' && validVoices.has(body.voiceName)
          ? body.voiceName
          : 'Charon'
      ) as 'Charon' | 'Orus' | 'Puck' | 'Aoede' | 'Kore' | 'Fenrir' | 'Zephyr';
      const stylePrompt = typeof body.stylePrompt === 'string' ? body.stylePrompt : undefined;

      const result = await synthesizeServerGeminiTts(trimmed, voiceName, stylePrompt);
      if (!result.buffer || result.buffer.byteLength <= 1024) {
        throw new Error('Gemini Native Audio returned an empty or truncated audio buffer.');
      }
      res.status(200);
      res.setHeader('Content-Type', result.mimeType || 'audio/wav');
      res.setHeader('Content-Length', String(result.buffer.byteLength));
      res.setHeader('X-TTS-Provider', `gemini-server-${result.modelUsed}`);
      res.setHeader('X-TTS-Voice', voiceName);
      res.setHeader('Cache-Control', 'no-store');
      res.send(result.buffer);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Gemini Native Audio server TTS failed.';
      res.status(502).json({ error: msg });
    }
  });

  // Unified Free Neural TTS proxy:
  // - For Male voices (Madhur):
  //     1) Server Gemini Native Audio (Charon / Orus) with warm natural Indian Hindi storytelling delivery
  //     2) Microsoft Edge Neural hi-IN-MadhurNeural at natural cadence (rate: 0%, pitch: 0Hz)
  //     3) Natural Indian Hindi TTS (tl=hi) at 1.0x speed (NEVER artificial pitch-shifting)
  // - For Female voices (Swara):
  //     1) Server Gemini Native Audio (Aoede / Kore) with warm expressive Indian Hindi storytelling delivery
  //     2) Microsoft Edge Neural hi-IN-SwaraNeural at natural cadence (rate: 0%, pitch: 0Hz)
  //     3) Natural Indian Hindi TTS (tl=hi) at 1.0x speed (NEVER synthetic pitch modulation)
  app.post('/api/tts/free-neural', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        text?: unknown;
        lang?: unknown;
        voice?: unknown;
        gender?: unknown;
        ratePercent?: unknown;
        pitchHz?: unknown;
        skipGoogleTranslate?: unknown;
        directGoogleFallback?: unknown;
      };
      if (typeof body.text !== 'string') {
        res.status(400).json({ error: 'Missing required "text" string.' });
        return;
      }
      const trimmed = strictSanitizeServerTtsText(body.text);
      if (!trimmed) {
        res.status(400).json({ error: 'Text cannot be empty.' });
        return;
      }
      if (trimmed.length > MAX_TTS_CHARS) {
        res.status(400).json({ error: `Text exceeds maximum length of ${MAX_TTS_CHARS} characters.` });
        return;
      }

      const rawLang = typeof body.lang === 'string' ? body.lang.trim().toLowerCase() : 'hi';
      const lang = ALLOWED_TTS_LANGS.has(rawLang) ? rawLang : 'hi';
      const { edgeVoice, isMale } = resolveVoiceForFreeNeuralRequest(
        body.voice,
        lang,
        body.gender,
      );
      const ratePercent =
        typeof body.ratePercent === 'number' && Number.isFinite(body.ratePercent)
          ? body.ratePercent
          : 0;
      const pitchHz =
        typeof body.pitchHz === 'number' && Number.isFinite(body.pitchHz)
          ? body.pitchHz
          : 0;
      const skipGoogleTranslate = body.skipGoogleTranslate === true;
      const directGoogleFallback = body.directGoogleFallback === true;

      // PRIORITY 1 (Female): Server Gemini Native Audio (Aoede -> Kore) with warm storytelling delivery
      if (!isMale && !directGoogleFallback && serverTtsAi) {
        for (const femVoice of ['Aoede', 'Kore'] as const) {
          try {
            const gem = await synthesizeServerGeminiTts(
              trimmed,
              femVoice,
              FEMALE_SWARA_SYSTEM_INSTRUCTION,
            );
            if (gem.buffer && gem.buffer.byteLength > 1024) {
              res.status(200);
              res.setHeader('Content-Type', gem.mimeType || 'audio/wav');
              res.setHeader('Content-Length', String(gem.buffer.byteLength));
              res.setHeader('X-TTS-Provider', `gemini-server-${gem.modelUsed}`);
              res.setHeader('X-TTS-Voice', femVoice);
              res.setHeader('Cache-Control', 'no-store');
              res.send(gem.buffer);
              return;
            }
          } catch {
            // Try next female Gemini voice or fall through to SwaraNeural
          }
        }
      }

      // PRIORITY 1 (Male): Server Gemini Native Audio (Charon -> Orus) with warm storytelling delivery
      if (isMale && !directGoogleFallback && serverTtsAi) {
        for (const maleVoice of ['Charon', 'Orus'] as const) {
          try {
            const gem = await synthesizeServerGeminiTts(
              trimmed,
              maleVoice,
              MALE_MADHUR_SYSTEM_INSTRUCTION,
            );
            if (gem.buffer && gem.buffer.byteLength > 1024) {
              res.status(200);
              res.setHeader('Content-Type', gem.mimeType || 'audio/wav');
              res.setHeader('Content-Length', String(gem.buffer.byteLength));
              res.setHeader('X-TTS-Provider', `gemini-server-${gem.modelUsed}`);
              res.setHeader('X-TTS-Voice', maleVoice);
              res.setHeader('Cache-Control', 'no-store');
              res.send(gem.buffer);
              return;
            }
          } catch {
            // Try next male Gemini voice or fall through to MadhurNeural
          }
        }
      }

      // PRIORITY 2 (Male & Female): Microsoft Edge Neural (MadhurNeural / SwaraNeural at natural 0%, 0Hz)
      if (!directGoogleFallback) {
        try {
          const mp3Buf = await synthesizeEdgeNeuralFullText(trimmed, edgeVoice, ratePercent, pitchHz);
          if (mp3Buf && mp3Buf.byteLength > 1024) {
            res.status(200);
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Content-Length', String(mp3Buf.byteLength));
            res.setHeader('X-TTS-Provider', 'microsoft-edge-neural');
            res.setHeader('X-TTS-Voice', edgeVoice);
            res.setHeader('Cache-Control', 'no-store');
            res.send(mp3Buf);
            return;
          }
        } catch {
          // Fall through to natural 1.0x Google Hindi TTS (tl=hi) fallback
        }
      }

      if (skipGoogleTranslate) {
        res.status(503).json({
          error: isMale
            ? 'Premium male neural voices temporarily unreachable.'
            : 'Premium female neural voices temporarily unreachable.',
          code: isMale ? 'MALE_NEURAL_FALLBACK_REQUIRED' : 'FEMALE_NEURAL_FALLBACK_REQUIRED',
        });
        return;
      }

      // PRIORITY 3 Guaranteed Natural 1.0x Fallback (Male & Female): Indian Hindi TTS (tl=hi) — zero artificial pitch-shift
      const chunks = splitTextForTtsChunks(trimmed, CHUNK_CHAR_LIMIT);
      if (chunks.length === 0) {
        res.status(400).json({ error: 'No speakable text found after cleanup.' });
        return;
      }
      const audioBuffers: Buffer[] = [];
      for (const chunk of chunks) {
        let mp3Buf: Buffer | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const candidate = await fetchGoogleTranslateFemaleChunkMp3(chunk, lang);
            if (candidate && candidate.byteLength > 256) {
              mp3Buf = candidate;
              break;
            }
          } catch {
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 220));
            }
          }
        }
        if (mp3Buf) {
          audioBuffers.push(mp3Buf);
        }
      }
      const combined = Buffer.concat(audioBuffers);
      if (combined.byteLength <= 1024) {
        throw new Error('Free Server Hindi TTS returned an empty or truncated audio stream.');
      }
      res.status(200);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(combined.byteLength));
      res.setHeader('X-TTS-Provider', isMale ? 'google-hi-natural' : 'google-hi-female');
      res.setHeader('X-TTS-Voice', `${lang}-natural`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(combined);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Free Neural TTS failed to synthesize audio.';
      res.status(502).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    process.env.DISABLE_HMR = 'true';
    // When HMR is disabled in AI Studio / Cloud Run middlewareMode, Vite's default /@vite/client
    // still attempts to open wss://<host>:24678 and throws an unhandled WebSocket rejection.
    // Serve a clean WebSocket-free shim with full CSS updateStyle/removeStyle & HMR context stubs.
    app.get('/@vite/client', (_req, res) => {
      res.status(200);
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends (typeof HTMLElement !== 'undefined' ? HTMLElement : Object) {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`OmniFlow Studio server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
