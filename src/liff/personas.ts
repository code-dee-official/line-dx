import type { BuiltInPersonaId, LiffPersona } from './types';

/** Built-in personas for the mock engine. */
export const PERSONAS: Readonly<Record<BuiltInPersonaId, LiffPersona>> = Object.freeze({
  admin: {
    id: 'admin',
    label: 'Admin',
    profile: {
      userId: 'U00000000000000000000000000admin',
      displayName: 'Admin (mock)',
      pictureUrl: 'https://profile.line-scdn.net/mock/admin.png',
      statusMessage: 'I manage this Official Account',
    },
    loggedIn: true,
    inClient: true,
    os: 'ios',
    language: 'en',
    friend: true,
    tokenExpired: false,
    accessToken: 'mock-access-token-admin',
    email: 'admin@example.com',
  },
  guest: {
    id: 'guest',
    label: 'Guest',
    profile: {
      userId: 'U00000000000000000000000000guest',
      displayName: 'Guest (mock)',
    },
    loggedIn: false,
    inClient: false,
    os: 'web',
    language: 'en',
    friend: false,
    tokenExpired: false,
    accessToken: 'mock-access-token-guest',
  },
  expired: {
    id: 'expired',
    label: 'Expired Token',
    profile: {
      userId: 'U0000000000000000000000000expired',
      displayName: 'Expired (mock)',
    },
    loggedIn: true,
    inClient: true,
    os: 'android',
    language: 'en',
    friend: true,
    tokenExpired: true,
    accessToken: 'mock-access-token-expired',
  },
});

/** Create a custom persona, starting from a built-in one. */
export function definePersona(
  overrides: Partial<LiffPersona> & Pick<LiffPersona, 'id'>,
  base: BuiltInPersonaId = 'admin',
): LiffPersona {
  const from = PERSONAS[base];
  return {
    ...from,
    label: overrides.id,
    accessToken: `mock-access-token-${overrides.id}`,
    ...overrides,
    profile: { ...from.profile, ...overrides.profile },
  };
}
