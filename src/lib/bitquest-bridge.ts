import type { NetId } from './networks';
import { getBitquestUrl } from './bitquest-user';

export type BitquestKind = 'TX' | 'BLOCK' | 'INVOICE' | 'CHANNEL' | 'ADDRESS';

export const BITQUEST_KINDS = ['TX', 'BLOCK', 'INVOICE', 'CHANNEL', 'ADDRESS'] as const;

export interface BitquestMission {
  questCode: string;
  kind: BitquestKind;
  network: NetId;
  returnTo: string;
  ts: number | null;
  sig: string | null;
  title: string | null;
  instructions: string | null;
  attemptId: string | null;
  launchToken: string | null;
}

const TITLE_MAX = 120;
const INSTRUCTIONS_MAX = 300;

export const RETURN_FIELD_BY_KIND: Record<BitquestKind, string> = {
  TX: 'txid',
  BLOCK: 'hash',
  INVOICE: 'bolt11',
  CHANNEL: 'scid',
  ADDRESS: 'address',
};

const KEBAB_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const JWT_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const KNOWN_NETWORKS: readonly NetId[] = ['testnet4', 'signet', 'regtest'] as const;

function isKind(v: string): v is BitquestKind {
  return (BITQUEST_KINDS as readonly string[]).includes(v);
}

function isAllowedNetwork(v: string): v is NetId {
  return (KNOWN_NETWORKS as readonly string[]).includes(v);
}

function bitquestOrigin(): string {
  try {
    return new URL(getBitquestUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isBitquestOrigin(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === bitquestOrigin()
    );
  } catch {
    return false;
  }
}

function isSafeReturnTo(raw: string): boolean {
  return isBitquestOrigin(raw);
}

export function isValidLaunchTokenShape(raw: string): boolean {
  if (raw.length < 32 || raw.length > 4096) return false;
  const segments = raw.split('.');
  return segments.length === 3 && segments.every((segment) => JWT_SEGMENT_RE.test(segment));
}

export function parseBitquestMission(params: URLSearchParams): BitquestMission | null {
  const questCode = params.get('questCode')?.trim() ?? '';
  const kindRaw = params.get('kind')?.trim() ?? '';
  const networkRaw = params.get('network')?.trim() ?? '';
  const returnTo = params.get('returnTo')?.trim() ?? '';

  if (!questCode || !KEBAB_RE.test(questCode)) return null;
  if (!isKind(kindRaw)) return null;
  if (!isAllowedNetwork(networkRaw)) return null;
  if (!returnTo || !isSafeReturnTo(returnTo)) return null;

  const tsRaw = params.get('ts');
  const sigRaw = params.get('sig');
  const ts = tsRaw && /^\d{1,15}$/.test(tsRaw) ? Number(tsRaw) : null;
  const sig = sigRaw && /^[A-Za-z0-9_-]{16,128}$/.test(sigRaw) ? sigRaw : null;

  const title = sanitizeHint(params.get('title'), TITLE_MAX);
  const instructions = sanitizeHint(params.get('instructions'), INSTRUCTIONS_MAX);

  const attemptIdRaw = params.get('attemptId')?.trim() ?? '';
  const attemptId = /^[a-z0-9]{20,64}$/i.test(attemptIdRaw) ? attemptIdRaw : null;
  const launchTokenRaw = params.get('launch_token')?.trim() ?? '';
  const launchToken = isValidLaunchTokenShape(launchTokenRaw) ? launchTokenRaw : null;

  return {
    questCode,
    kind: kindRaw,
    network: networkRaw,
    returnTo,
    ts,
    sig,
    title,
    instructions,
    attemptId,
    launchToken,
  };
}

function sanitizeHint(raw: string | null, max: number): string | null {
  if (raw === null) return null;
  const cleaned = raw.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim();
  if (cleaned.length === 0) return null;
  return cleaned.slice(0, max);
}

export function isValidReturnValue(kind: BitquestKind, raw: string): boolean {
  const v = raw.trim();
  if (v.length === 0) return false;
  switch (kind) {
    case 'TX':
    case 'BLOCK':
      return /^[0-9a-f]{64}$/i.test(v);
    case 'INVOICE':
      return /^ln[a-z0-9]{10,}$/i.test(v);
    case 'CHANNEL':
      return /^\d+x\d+x\d+$/.test(v) || /^\d{10,24}$/.test(v);
    case 'ADDRESS':
      return /^[a-zA-Z0-9]{10,100}$/.test(v);
  }
}

export function buildReturnUrl(mission: BitquestMission, value: string): string {
  const url = new URL(mission.returnTo);
  url.searchParams.set('bitlab_result', '1');
  url.searchParams.set('kind', mission.kind);
  url.searchParams.set('network', mission.network);
  url.searchParams.set(RETURN_FIELD_BY_KIND[mission.kind], value);
  if (mission.ts !== null) url.searchParams.set('ts', String(mission.ts));
  if (mission.sig !== null) url.searchParams.set('sig', mission.sig);
  return url.toString();
}

export type BitlabTab =
  'dashboard' | 'portefeuille' | 'transactions' | 'lightning' | 'mineur' | 'explorateur';

export function kindToTab(kind: BitquestKind): BitlabTab {
  switch (kind) {
    case 'TX':
      return 'transactions';
    case 'BLOCK':
      return 'mineur';
    case 'INVOICE':
    case 'CHANNEL':
      return 'lightning';
    case 'ADDRESS':
      return 'portefeuille';
  }
}
