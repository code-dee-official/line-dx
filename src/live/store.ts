import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Recipient {
  id: string;
  owner: string;
  ownerName: string;
  userId: string;
  name: string;
  createdAt: number;
}
export interface Invite {
  hash: string;
  owner: string;
  ownerName: string;
  expiresAt: number;
}
export interface SendReceipt {
  id: string;
  owner: string;
  digest: string;
  retryKey: string;
  createdAt: number;
  status: 'pending' | 'accepted' | 'failed';
}
export interface LiveData {
  version: 1;
  recipients: Recipient[];
  invites: Invite[];
  receipts: SendReceipt[];
}
export interface LiveStore {
  read(): Readonly<LiveData>;
  update<T>(change: (data: LiveData) => T): T;
}

/** Single-process store. Atomic replacement; no access tokens or Flex payloads on disk. */
export function createLiveStore(file?: string): LiveStore {
  let data: LiveData = { version: 1, recipients: [], invites: [], receipts: [] };
  if (file) {
    try {
      const loaded = JSON.parse(readFileSync(file, 'utf8')) as LiveData;
      if (loaded.version !== 1 || !Array.isArray(loaded.recipients) || !Array.isArray(loaded.invites) || !Array.isArray(loaded.receipts)) {
        throw new Error('Unsupported live-send database format.');
      }
      data = loaded;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return {
    read: () => structuredClone(data),
    update(change) {
      const next = structuredClone(data);
      const result = change(next);
      if (file) {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        const temporary = file + '.tmp';
        writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
        renameSync(temporary, file);
      }
      data = next;
      return result;
    },
  };
}
