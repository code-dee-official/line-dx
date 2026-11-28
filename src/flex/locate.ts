/**
 * Map validator paths (e.g. `$.contents.body.contents[0].text`) back to a
 * position in the original JSON source text, so tools can show `file:line:col`
 * or highlight the exact spot in an editor.
 */

export interface JsonLocation {
  /** The path that was found (may be an ancestor of the requested path). */
  path: string;
  /** `true` when the exact path exists; `false` when an ancestor was used. */
  exact: boolean;
  /** 0-based offset of the value (or the property key when available). */
  start: number;
  /** 0-based offset just after the value. */
  end: number;
  /** 1-based line. */
  line: number;
  /** 1-based column. */
  column: number;
}

interface Range {
  start: number;
  end: number;
  keyStart?: number;
}

/** Parse JSON text and record the source range of every path. Returns `null` for invalid JSON. */
export function indexJsonPaths(source: string): Map<string, Range> | null {
  const map = new Map<string, Range>();
  let i = 0;

  const ws = () => {
    while (i < source.length && /\s/.test(source[i]!)) i++;
  };
  const fail = (): never => {
    throw new SyntaxError('invalid json');
  };

  const parseString = (): string => {
    if (source[i] !== '"') fail();
    const start = i++;
    while (i < source.length && source[i] !== '"') i += source[i] === '\\' ? 2 : 1;
    if (source[i] !== '"') fail();
    i++;
    return JSON.parse(source.slice(start, i)) as string;
  };

  const parseValue = (path: string, keyStart?: number): void => {
    ws();
    const start = i;
    const ch = source[i];
    if (ch === '{') {
      i++;
      ws();
      if (source[i] === '}') i++;
      else {
        for (;;) {
          ws();
          const kStart = i;
          const key = parseString();
          ws();
          if (source[i] !== ':') fail();
          i++;
          parseValue(`${path}.${key}`, kStart);
          ws();
          if (source[i] === ',') {
            i++;
            continue;
          }
          if (source[i] === '}') {
            i++;
            break;
          }
          fail();
        }
      }
    } else if (ch === '[') {
      i++;
      ws();
      if (source[i] === ']') i++;
      else {
        for (let n = 0; ; n++) {
          parseValue(`${path}[${n}]`);
          ws();
          if (source[i] === ',') {
            i++;
            continue;
          }
          if (source[i] === ']') {
            i++;
            break;
          }
          fail();
        }
      }
    } else if (ch === '"') {
      parseString();
    } else {
      const m = /^(-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(source.slice(i, i + 64));
      if (!m) fail();
      i += m![0].length;
    }
    map.set(path, keyStart === undefined ? { start, end: i } : { start, end: i, keyStart });
  };

  try {
    parseValue('$');
    ws();
    if (i !== source.length) return null;
    return map;
  } catch {
    return null;
  }
}

function lineColumn(source: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let k = 0; k < offset && k < source.length; k++) {
    if (source.charCodeAt(k) === 10) {
      line++;
      last = k;
    }
  }
  return { line, column: offset - last };
}

/** Strip the last segment of a path: `$.a.b[2]` → `$.a.b` → `$.a`. */
function parentPath(path: string): string | null {
  if (path === '$') return null;
  const m = /^(.*)(\.[^.[\]]+|\[\d+\])$/.exec(path);
  return m ? m[1] || '$' : null;
}

/**
 * Locate a validator path inside JSON source text. Falls back to the nearest
 * existing ancestor (useful for "missing field" errors). Returns `null` if the
 * source is not valid JSON.
 */
export function locateJsonPath(source: string, path: string, index = indexJsonPaths(source)): JsonLocation | null {
  if (!index) return null;
  let current: string | null = path;
  let exact = true;
  while (current !== null) {
    const range = index.get(current);
    if (range) {
      const start = range.keyStart ?? range.start;
      return { path: current, exact, start, end: range.end, ...lineColumn(source, start) };
    }
    current = parentPath(current);
    exact = false;
  }
  return null;
}
