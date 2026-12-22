/**
 * OmniFlow Memory-Safe Segmented MP4 Export & Chunked Stream Concatenation
 *
 * Enables uncapped 3+ minute 1080p MP4 exports inside the browser without OOM crashes:
 * 1. `ChunkedStreamMp4Buffer`: positional 4 MiB chunk storage backed by `mp4-muxer`'s
 *    `StreamTarget` so huge 100MB+ MP4s are NEVER held in one giant contiguous `ArrayBuffer`.
 *    Handles both sequential `mdat` streaming and random-access header box patches cleanly,
 *    then produces a zero-copy concatenated `Blob('video/mp4')`.
 * 2. `computeExportSegments`: splits long timelines (> 65s or > 18 shots) into clean GOP-aligned
 *    36-second temporal segments so `VideoEncoder` can be flushed and recycled between segments,
 *    preventing WebCodecs GPU/driver memory accumulation while keeping timestamps monotonic.
 */

export interface ExportTemporalSegment {
  segmentIndex: number;
  totalSegments: number;
  startFrame: number;
  endFrame: number; // exclusive
}

/**
 * Splits a frame timeline into GOP-aligned temporal segments for memory-safe WebCodecs encoding.
 * For short timelines (<= 65s and <= 18 shots), returns a single segment.
 */
export function computeExportSegments(params: {
  totalFrames: number;
  fps: number;
  sceneCount: number;
  segmentDurationSec?: number;
}): {
  useSegmentedMode: boolean;
  segments: ExportTemporalSegment[];
} {
  const safeFrames = Math.max(1, Math.round(params.totalFrames));
  const safeFps = Math.max(1, Math.round(params.fps));
  const totalDurationSec = safeFrames / safeFps;
  const useSegmentedMode = totalDurationSec > 65 || params.sceneCount > 18;

  if (!useSegmentedMode) {
    return {
      useSegmentedMode: false,
      segments: [
        {
          segmentIndex: 0,
          totalSegments: 1,
          startFrame: 0,
          endFrame: safeFrames,
        },
      ],
    };
  }

  // Align segment length to exact 2-second keyframe GOP boundary (default 36s)
  const gopFrames = safeFps * 2;
  const rawSegFrames = Math.max(gopFrames * 8, Math.round((params.segmentDurationSec ?? 36) * safeFps));
  const alignedSegFrames = Math.max(gopFrames, Math.round(rawSegFrames / gopFrames) * gopFrames);

  const segments: ExportTemporalSegment[] = [];
  for (let start = 0; start < safeFrames; start += alignedSegFrames) {
    const end = Math.min(safeFrames, start + alignedSegFrames);
    segments.push({
      segmentIndex: segments.length,
      totalSegments: 0,
      startFrame: start,
      endFrame: end,
    });
  }
  const totalSegments = segments.length;
  for (const seg of segments) {
    seg.totalSegments = totalSegments;
  }

  return {
    useSegmentedMode: true,
    segments,
  };
}

/**
 * Positional chunked byte writer for `mp4-muxer` `StreamTarget`.
 * Stores output in fixed-size 4 MiB `Uint8Array` pages (allocated lazily) so random-access
 * MP4 box patches (ftyp/mdat/moov size headers) succeed cleanly without ever allocating one
 * giant contiguous 100MB+ ArrayBuffer.
 */
export class ChunkedStreamMp4Buffer {
  private readonly pageSize: number;
  private readonly pages = new Map<number, Uint8Array<ArrayBuffer>>();
  private totalLength = 0;

  constructor(pageSizeBytes = 4 * 1024 * 1024) {
    this.pageSize = Math.max(256 * 1024, pageSizeBytes);
  }

  /**
   * Callback compatible with `new StreamTarget({ onData: (data, pos) => buf.writeAt(data, pos) })`.
   */
  public writeAt(data: Uint8Array, position: number): void {
    if (!data || data.byteLength === 0) return;
    let srcOffset = 0;
    let dstPos = Math.max(0, position);
    const remainingTotal = data.byteLength;

    while (srcOffset < remainingTotal) {
      const pageIndex = Math.floor(dstPos / this.pageSize);
      const pageOffset = dstPos % this.pageSize;
      const bytesToCopy = Math.min(remainingTotal - srcOffset, this.pageSize - pageOffset);

      let page = this.pages.get(pageIndex);
      if (!page) {
        page = new Uint8Array(new ArrayBuffer(this.pageSize));
        this.pages.set(pageIndex, page);
      }

      page.set(data.subarray(srcOffset, srcOffset + bytesToCopy), pageOffset);
      srcOffset += bytesToCopy;
      dstPos += bytesToCopy;
    }

    if (dstPos > this.totalLength) {
      this.totalLength = dstPos;
    }
  }

  public get byteLength(): number {
    return this.totalLength;
  }

  /**
   * Concatenates all positional pages into a single standards-compliant `video/mp4` Blob
   * without creating an intermediate flat ArrayBuffer copy, then clears references for GC.
   */
  public toBlob(mimeType = 'video/mp4'): Blob {
    if (this.totalLength <= 0) {
      return new Blob([], { type: mimeType });
    }
    const pageCount = Math.ceil(this.totalLength / this.pageSize);
    const parts: BlobPart[] = [];
    for (let idx = 0; idx < pageCount; idx++) {
      const isLast = idx === pageCount - 1;
      const validBytes = isLast
        ? this.totalLength - idx * this.pageSize
        : this.pageSize;
      const page = this.pages.get(idx);
      if (page) {
        parts.push(validBytes === page.byteLength ? page : page.subarray(0, validBytes));
      } else {
        parts.push(new Uint8Array(new ArrayBuffer(validBytes)));
      }
    }
    const blob = new Blob(parts, { type: mimeType });
    this.pages.clear();
    return blob;
  }

  public clear(): void {
    this.pages.clear();
    this.totalLength = 0;
  }
}
