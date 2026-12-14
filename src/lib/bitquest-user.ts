export interface BitquestUser {
  id: string;
  pseudo: string;
  role: string;
  email: string | null;
  emailVerified: boolean;
  isGuest: boolean;
  isBot: boolean;
}

export function getBitquestUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_BITQUEST_URL?.trim();
  if (envUrl) return envUrl.replace(/\/$/, '');
  return 'http://localhost:3000';
}

export function isBitquestConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_BITQUEST_URL?.trim());
}

export interface LaunchTokenExchangeResult {
  user: BitquestUser;
  session: {
    token: string;
    expiresAt: string; // ISO
    ttlSeconds: number;
  };
}

export async function verifyLaunchTokenAgainstBitquest(
  token: string,
): Promise<LaunchTokenExchangeResult> {
  const url = `${getBitquestUrl()}/api/auth/verify-launch-token`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
    credentials: 'omit',
    mode: 'cors',
  });
  if (!res.ok) {
    let msg = `BitQuest verify-launch-token ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const body = (await res.json()) as {
    ok: boolean;
    user: BitquestUser;
    session?: { token: string; expiresAt: string; ttlSeconds: number };
  };
  if (!body.ok || !body.user?.id) {
    throw new Error('BitQuest : réponse malformée.');
  }
  if (!body.session?.token) {
    throw new Error('BitQuest : session token absent de la réponse.');
  }
  return { user: body.user, session: body.session };
}

export interface GandalNexusAttempt {
  id: string;
  questCode: string;
  questTitle: string;
  kind: string;
  network: string;
  state: string;
  launchedAt: string;
  expiresAt: string;
  completedAt: string | null;
  failedAt: string | null;
  failReason: string | null;
  proofId: string | null;
  result: Record<string, unknown> | null;
  returnTo: string | null;
}

export async function fetchMyAttempts(opts: {
  sessionToken: string;
  state?: 'active' | 'all';
  limit?: number;
}): Promise<GandalNexusAttempt[]> {
  const params = new URLSearchParams();
  if (opts.state) params.set('state', opts.state);
  if (opts.limit !== undefined) params.set('limit', String(opts.limit));
  const url = `${getBitquestUrl()}/api/bitlab/me/attempts${
    params.toString() ? `?${params.toString()}` : ''
  }`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${opts.sessionToken}` },
    credentials: 'omit',
    mode: 'cors',
  });
  if (!res.ok) {
    let msg = `BitQuest /bitlab/me/attempts ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = body.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const body = (await res.json()) as { attempts: GandalNexusAttempt[] };
  return body.attempts ?? [];
}
