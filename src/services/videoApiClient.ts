import { VideoApiKeyEntry, VideoAspectRatio, VideoProviderId } from '../types/studio';

export interface VideoProviderPreset {
  id: VideoProviderId;
  name: string;
  shortName: string;
  defaultModel: string;
  models: string[];
  endpointHint: string;
  note: string;
}

export const VIDEO_PROVIDER_PRESETS: Record<VideoProviderId, VideoProviderPreset> = {
  veo: {
    id: 'veo',
    name: 'Google Gemini Veo (REST)',
    shortName: 'Gemini Veo',
    defaultModel: 'veo-2.0-generate-001',
    models: ['veo-2.0-generate-001', 'veo-3.0-generate-preview'],
    endpointHint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:predictLongRunning',
    note: 'Direct CORS REST API using a billing-enabled Google AI Studio API key.',
  },
  fal: {
    id: 'fal',
    name: 'Fal.ai Queue',
    shortName: 'Fal.ai',
    defaultModel: 'fal-ai/wan-t2v',
    models: ['fal-ai/wan-t2v', 'fal-ai/luma-dream-machine', 'fal-ai/minimax-video'],
    endpointHint: 'https://queue.fal.run/{model}',
    note: 'Browser-CORS friendly queue API for Wan, Luma, and Minimax MP4 generation.',
  },
  huggingface: {
    id: 'huggingface',
    name: 'Hugging Face Router',
    shortName: 'Hugging Face',
    defaultModel: 'Wan-AI/Wan2.1-T2V-14B',
    models: ['Wan-AI/Wan2.1-T2V-14B', 'Lightricks/LTX-Video'],
    endpointHint: 'https://router.huggingface.co/hf-inference/models/{model}',
    note: 'Direct inference endpoint returning raw video/mp4 blobs with your HF access token.',
  },
  custom_video: {
    id: 'custom_video',
    name: 'Custom CORS Video API',
    shortName: 'Custom Video',
    defaultModel: 'default',
    models: ['default'],
    endpointHint: 'https://your-cors-video-api.example/generate',
    note: 'Any CORS-enabled POST endpoint accepting { prompt, aspectRatio } and returning video/mp4 or { videoUrl }.',
  },
};

export interface GeneratedVideoClipResult {
  objectUrl: string;
  blob: Blob;
  providerLabel: string;
}

const VIDEO_REQ_TIMEOUT_MS = 45_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new Error(`Video provider timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function assertValidVideoBlob(
  resp: Response,
  providerLabel: string,
): Promise<Blob> {
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (
    contentType.includes('application/json') ||
    contentType.startsWith('text/') ||
    contentType.includes('html')
  ) {
    const snippet = (await resp.text()).slice(0, 160);
    throw new Error(`${providerLabel} returned a non-video response (${contentType}): ${snippet}`);
  }

  const blob = await resp.blob();
  const blobType = (blob.type || contentType).toLowerCase();
  const isVideoMime =
    blobType.startsWith('video/') || blobType === 'application/octet-stream' || blobType === '';

  if (!isVideoMime || blob.size < 8192) {
    throw new Error(
      `${providerLabel} did not return a valid playable video clip (${blobType || 'unknown'}, ${blob.size} bytes).`,
    );
  }

  return blob;
}

/**
 * Generates a real .mp4 clip directly from the browser using the user's BYOK video provider key.
 */
export async function generateAiVideoClip(
  key: VideoApiKeyEntry,
  prompt: string,
  aspect: VideoAspectRatio,
  onStatus?: (msg: string) => void,
  signal?: AbortSignal,
): Promise<GeneratedVideoClipResult> {
  const apiKey = key.apiKey.trim();
  const model = key.model.trim();
  if (!apiKey) throw new Error('Selected video API key is empty.');

  try {
    if (key.provider === 'veo') {
      onStatus?.(`Submitting prompt to ${key.label} (${model})...`);
      const startUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predictLongRunning?key=${encodeURIComponent(apiKey)}`;
      const startResp = await fetch(startUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            aspectRatio: aspect === '1:1' ? '16:9' : aspect,
            sampleCount: 1,
          },
        }),
        signal,
      });

      if (!startResp.ok) {
        const errBody = await startResp.text();
        throw new Error(`Gemini Veo HTTP ${startResp.status}: ${errBody.slice(0, 180)}`);
      }

      const op = (await startResp.json()) as { name?: string };
      if (!op.name) throw new Error('Veo did not return a long-running operation ID.');

      let done = false;
      let videoUri = '';
      for (let i = 0; i < 40 && !done; i++) {
        onStatus?.(`Rendering Veo AI video (${(i + 1) * 4}s)...`);
        await new Promise((r) => window.setTimeout(r, 4000));
        const pollResp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/${op.name}?key=${encodeURIComponent(apiKey)}`,
          { signal },
        );
        if (!pollResp.ok) continue;
        const pollData = (await pollResp.json()) as {
          done?: boolean;
          error?: { message?: string };
          response?: {
            generateVideoResponse?: {
              generatedSamples?: Array<{ video?: { uri?: string } }>;
            };
          };
        };
        if (pollData.error?.message) throw new Error(pollData.error.message);
        if (pollData.done) {
          done = true;
          videoUri =
            pollData.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri || '';
        }
      }

      if (!videoUri) throw new Error('Veo finished without returning a downloadable video URI.');
      onStatus?.('Downloading generated MP4 clip...');
      const dlUrl = videoUri.includes('key=')
        ? videoUri
        : `${videoUri}${videoUri.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`;
      const vidResp = await fetchWithTimeout(dlUrl, { method: 'GET' }, VIDEO_REQ_TIMEOUT_MS, signal);
      if (!vidResp.ok) throw new Error(`Failed to download Veo video (HTTP ${vidResp.status}).`);
      const blob = await assertValidVideoBlob(vidResp, key.label);
      return { objectUrl: URL.createObjectURL(blob), blob, providerLabel: key.label };
    }

    if (key.provider === 'fal') {
      onStatus?.(`Queueing job on Fal.ai (${model})...`);
      const queueResp = await fetchWithTimeout(
        `https://queue.fal.run/${model}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Key ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt, aspect_ratio: aspect }),
        },
        VIDEO_REQ_TIMEOUT_MS,
        signal,
      );
      if (!queueResp.ok) {
        throw new Error(`Fal.ai HTTP ${queueResp.status}: ${(await queueResp.text()).slice(0, 180)}`);
      }
      const queued = (await queueResp.json()) as {
        status_url?: string;
        response_url?: string;
        video?: { url?: string };
      };

      let finalUrl = queued.video?.url || '';
      if (!finalUrl && queued.status_url && queued.response_url) {
        for (let i = 0; i < 30; i++) {
          onStatus?.(`Generating video on Fal.ai (${(i + 1) * 3}s)...`);
          await new Promise((r) => window.setTimeout(r, 3000));
          const stResp = await fetchWithTimeout(
            queued.status_url,
            { headers: { Authorization: `Key ${apiKey}` } },
            20_000,
            signal,
          );
          if (!stResp.ok) continue;
          const st = (await stResp.json()) as { status?: string };
          if (st.status === 'COMPLETED') {
            const resResp = await fetchWithTimeout(
              queued.response_url,
              { headers: { Authorization: `Key ${apiKey}` } },
              20_000,
              signal,
            );
            const resData = (await resResp.json()) as { video?: { url?: string } };
            finalUrl = resData.video?.url || '';
            break;
          }
          if (st.status === 'FAILED') throw new Error('Fal.ai generation failed.');
        }
      }
      if (!finalUrl) throw new Error('Fal.ai timed out or did not return a video URL.');
      const vidResp = await fetchWithTimeout(finalUrl, { method: 'GET' }, VIDEO_REQ_TIMEOUT_MS, signal);
      if (!vidResp.ok) throw new Error(`Failed to download Fal.ai clip (HTTP ${vidResp.status}).`);
      const blob = await assertValidVideoBlob(vidResp, key.label);
      return { objectUrl: URL.createObjectURL(blob), blob, providerLabel: key.label };
    }

    if (key.provider === 'huggingface') {
      onStatus?.(`Requesting video from Hugging Face (${model})...`);
      const resp = await fetchWithTimeout(
        `https://router.huggingface.co/hf-inference/models/${encodeURIComponent(model)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ inputs: prompt }),
        },
        VIDEO_REQ_TIMEOUT_MS,
        signal,
      );
      if (!resp.ok) {
        throw new Error(
          `Hugging Face HTTP ${resp.status}: ${(await resp.text()).slice(0, 180)}`,
        );
      }
      const blob = await assertValidVideoBlob(resp, key.label);
      return { objectUrl: URL.createObjectURL(blob), blob, providerLabel: key.label };
    }

    // Custom CORS video endpoint
    const endpoint = (key.customEndpoint || '').trim();
    if (!endpoint) throw new Error('Custom video endpoint URL is missing.');
    onStatus?.(`Calling custom video endpoint (${key.label})...`);
    const resp = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model, prompt, aspectRatio: aspect }),
      },
      VIDEO_REQ_TIMEOUT_MS,
      signal,
    );
    if (!resp.ok) {
      throw new Error(`Custom Video API HTTP ${resp.status}: ${(await resp.text()).slice(0, 180)}`);
    }
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('video/')) {
      const blob = await assertValidVideoBlob(resp, key.label);
      return { objectUrl: URL.createObjectURL(blob), blob, providerLabel: key.label };
    }
    const json = (await resp.json()) as { videoUrl?: string; url?: string };
    const foundUrl = json.videoUrl || json.url;
    if (!foundUrl) throw new Error('Custom endpoint response missing "videoUrl" or video blob.');
    const dl = await fetchWithTimeout(foundUrl, { method: 'GET' }, VIDEO_REQ_TIMEOUT_MS, signal);
    if (!dl.ok) throw new Error(`Failed to download video from custom URL (HTTP ${dl.status}).`);
    const blob = await assertValidVideoBlob(dl, key.label);
    return { objectUrl: URL.createObjectURL(blob), blob, providerLabel: key.label };
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        `CORS or network block reaching ${key.label}. Verify the provider supports direct browser CORS.`,
      );
    }
    throw err;
  }
}
