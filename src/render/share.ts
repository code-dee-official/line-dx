/** Default URL of the hosted line-dx playground. */
export const PLAYGROUND_URL = 'https://code-dee-official.github.io/line-dx/';

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Build a shareable playground link that opens with `payload` pre-loaded. */
export function createPlaygroundUrl(payload: unknown, base: string = PLAYGROUND_URL): string {
  return `${base.replace(/#.*$/, '')}#json=${toBase64Url(JSON.stringify(payload))}`;
}

/** Read the JSON text from a playground URL hash (`#json=...`). Returns `null` if absent or malformed. */
export function readPlaygroundHash(hash: string): string | null {
  const m = /(?:^#|&)json=([A-Za-z0-9_-]+)/.exec(hash);
  if (!m) return null;
  try {
    return fromBase64Url(m[1]!);
  } catch {
    return null;
  }
}
