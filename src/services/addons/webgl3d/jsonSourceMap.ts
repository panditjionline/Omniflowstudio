/**
 * OmniFlow Phase 3 Helper: Lightweight Read-Only JSON Source-Span Indexer
 *
 * Maps canonical JSONPath strings (`$`, `$.shots[0].webgl3d.meshes[2].parentId`)
 * to 1-based `{ line, column }` coordinates during import/validation ONLY.
 * Never runs during live playback or 60fps MP4 export. Zero external dependencies.
 */

export interface JsonSourceLocation {
  line: number;
  column: number;
}

export type JsonSourceMap = Map<string, JsonSourceLocation>;

const MAX_INDEXED_PATHS = 20_000;

export function buildJsonSourceMap(rawJson: string): JsonSourceMap {
  const map: JsonSourceMap = new Map();
  if (typeof rawJson !== 'string' || rawJson.length === 0) return map;

  const len = rawJson.length;
  let pos = 0;
  let line = 1;
  let col = 1;

  const advance = (count = 1) => {
    for (let i = 0; i < count && pos < len; i++) {
      if (rawJson.charCodeAt(pos) === 10) {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
      pos += 1;
    }
  };

  const skipWhitespace = () => {
    while (pos < len) {
      const ch = rawJson.charCodeAt(pos);
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
        advance(1);
      } else {
        break;
      }
    }
  };

  const readString = (capture: boolean): string => {
    advance(1); // opening quote
    const start = pos;
    let hasEscape = false;
    while (pos < len) {
      const ch = rawJson.charCodeAt(pos);
      if (ch === 92) {
        hasEscape = true;
        advance(2);
        continue;
      }
      if (ch === 34) {
        const end = pos;
        advance(1); // closing quote
        if (!capture) return '';
        const slice = rawJson.slice(start, end);
        if (!hasEscape) return slice;
        try {
          return JSON.parse(`"${slice}"`) as string;
        } catch {
          return slice;
        }
      }
      advance(1);
    }
    return '';
  };

  const skipPrimitive = () => {
    while (pos < len) {
      const ch = rawJson.charCodeAt(pos);
      if (
        ch === 32 ||
        ch === 9 ||
        ch === 10 ||
        ch === 13 ||
        ch === 44 ||
        ch === 93 ||
        ch === 125
      ) {
        break;
      }
      advance(1);
    }
  };

  const parseValue = (path: string, depth: number) => {
    skipWhitespace();
    if (pos >= len) return;

    if (map.size < MAX_INDEXED_PATHS) {
      map.set(path, { line, column: col });
    }

    const ch = rawJson.charCodeAt(pos);
    if (ch === 123) {
      // '{' object
      advance(1);
      skipWhitespace();
      if (pos < len && rawJson.charCodeAt(pos) === 125) {
        advance(1);
        return;
      }
      while (pos < len) {
        skipWhitespace();
        if (pos >= len || rawJson.charCodeAt(pos) === 125) {
          if (pos < len) advance(1);
          break;
        }
        if (rawJson.charCodeAt(pos) !== 34) {
          // Malformed key; bail cleanly without throwing
          break;
        }
        const keyLoc: JsonSourceLocation = { line, column: col };
        const key = readString(depth <= 10);
        skipWhitespace();
        if (pos < len && rawJson.charCodeAt(pos) === 58) {
          advance(1); // ':'
        } else {
          break;
        }
        const childPath = key ? `${path}.${key}` : path;
        parseValue(childPath, depth + 1);
        // Prefer key token position if value collapsed or keep value location; store key fallback if missing
        if (childPath !== path && !map.has(childPath) && map.size < MAX_INDEXED_PATHS) {
          map.set(childPath, keyLoc);
        }
        skipWhitespace();
        if (pos < len && rawJson.charCodeAt(pos) === 44) {
          advance(1);
          continue;
        }
        if (pos < len && rawJson.charCodeAt(pos) === 125) {
          advance(1);
          break;
        }
        break;
      }
    } else if (ch === 91) {
      // '[' array
      advance(1);
      skipWhitespace();
      if (pos < len && rawJson.charCodeAt(pos) === 93) {
        advance(1);
        return;
      }
      let idx = 0;
      while (pos < len) {
        skipWhitespace();
        if (pos >= len || rawJson.charCodeAt(pos) === 93) {
          if (pos < len) advance(1);
          break;
        }
        const elemPath = `${path}[${idx}]`;
        parseValue(elemPath, depth + 1);
        idx += 1;
        skipWhitespace();
        if (pos < len && rawJson.charCodeAt(pos) === 44) {
          advance(1);
          continue;
        }
        if (pos < len && rawJson.charCodeAt(pos) === 93) {
          advance(1);
          break;
        }
        break;
      }
    } else if (ch === 34) {
      readString(false);
    } else {
      skipPrimitive();
    }
  };

  parseValue('$', 0);
  return map;
}

/**
 * Looks up `{ line, column }` for a JSONPath string, walking up parent segments
 * if an exact key was omitted/Synthesized so diagnostics always point to the enclosing node.
 */
export function lookupJsonSourceLocation(
  map: JsonSourceMap | undefined,
  path: string,
): JsonSourceLocation | undefined {
  if (!map || map.size === 0 || !path) return undefined;
  const exact = map.get(path);
  if (exact) return exact;

  let cur = path;
  while (cur.length > 1) {
    const dotIdx = cur.lastIndexOf('.');
    const bracketIdx = cur.lastIndexOf('[');
    const cut = Math.max(dotIdx, bracketIdx);
    if (cut <= 0) break;
    cur = cur.slice(0, cut);
    const hit = map.get(cur);
    if (hit) return hit;
  }
  return map.get('$');
}
