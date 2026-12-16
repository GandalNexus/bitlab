import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/api-origin';
import { decodeRegtestHeader, isLocalHost, type RegtestCfg } from '@/lib/regtest';
import {
  blockHashByHeight,
  chainInfoToTipHash,
  chainInfoToTipHeight,
  coreBlockToSummary,
  coreTxToEsplora,
  headersToFirstHeader,
  mempoolContentsToRecent,
  mempoolInfoToStats,
  planRegtestRequest,
  scantxoutsetToAddressInfo,
  scantxoutsetToUtxos,
} from '@/lib/bitcoin/regtest-translate';

const UPSTREAMS: Record<string, string> = {
  mainnet: 'https://mempool.space/api',
  testnet3: 'https://mempool.space/testnet/api',
  testnet4: 'https://mempool.space/testnet4/api',
  signet: 'https://mempool.space/signet/api',
};

const DEFAULT_NET = 'testnet4';

// Every request path accepted by the proxy. Dynamic paths are split into
// slash-free segments, each full-matched by an anchored bounded regex; the
// upstream URL is assembled from those segments only — never from raw
// request input (request-forgery hardening).
interface ParsedPath {
  path: string; // sanitized path: regtest routing + cache key
  segments: string[]; // validated path segments (no slashes)
  rawBinary: boolean; // true for block/<hash>/raw
}

function parseApiPath(raw: string | null): ParsedPath | null {
  if (!raw) return null;
  let path: string;
  try {
    path = decodeURIComponent(raw).replace(/[^a-zA-Z0-9/_-]/g, '');
  } catch {
    return null;
  }
  // Dynamic paths are split into segments, each full-matched by an anchored
  // bounded regex; static paths become a single verbatim segment.
  const dynamic =
    /^tx\/([a-f0-9]{64})(?:\/(hex))?$/i.exec(path) ??
    /^address\/([a-z0-9]{6,90})(?:\/(utxo|txs))?$/i.exec(path) ??
    /^block-height\/(\d{1,7})$/.exec(path) ??
    /^block\/([a-f0-9]{64})(?:\/(raw|header))?$/i.exec(path) ??
    /^v1\/blocks\/(\d{1,2})$/.exec(path);
  if (dynamic) {
    const segments = dynamic.slice(1).filter((s): s is string => s !== undefined);
    return { path, segments, rawBinary: path.toLowerCase().endsWith('/raw') };
  }
  switch (path) {
    case 'v1/fees/recommended':
    case 'blocks/tip/height':
    case 'blocks/tip/hash':
    case 'v1/blocks':
    case 'mempool':
    case 'mempool/recent':
    case 'v1/lightning/statistics/latest':
      return { path, segments: [path], rawBinary: false };
  }
  return null;
}

function sanitizeNet(raw: string | null): string {
  return raw && (raw in UPSTREAMS || raw === 'regtest') ? raw : DEFAULT_NET;
}

// Assembles the upstream fetch target from validated segments. Every dynamic
// segment is percent-encoded, so it can only extend the pathname of the
// constant base — it can never change the host (request-forgery defense in
// depth).
function externalUpstream(net: string, segments: string[]): URL {
  const base = UPSTREAMS[net];
  const path = segments.map(encodeURIComponent).join('/');
  const url = new URL(`${base}/${path}`);
  if (url.origin !== new URL(base).origin) throw new Error('origine upstream invalide');
  return url;
}

const REST_TIMEOUT_MS = 8_000;
const RPC_TIMEOUT_MS = 15_000;

function safeRegtestCfg(req: NextRequest): RegtestCfg | null {
  const cfg = decodeRegtestHeader(req.headers.get('x-regtest-cfg'));
  if (!cfg || !isLocalHost(cfg.host)) return null;
  return cfg;
}

// Sink-side revalidation of the regtest node target: strict anchored patterns
// limited to loopback and RFC1918 ranges, applied again at every fetch site
// regardless of the earlier isLocalHost() gate.
function validatedRegtestTarget(cfg: RegtestCfg): { host: string; port: string } | null {
  const h = cfg.host.trim().toLowerCase();
  const m =
    /^(?:localhost|\[::1\]|::1)$/.exec(h) ??
    /^(?:127|10)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)$/.exec(
      h,
    ) ??
    /^192\.168\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)$/.exec(
      h,
    ) ??
    /^172\.(?:1[6-9]|2\d|3[01])\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]\d|\d)$/.exec(
      h,
    );
  const port = String(cfg.port);
  if (!m || !/^\d{1,5}$/.exec(port) || Number(port) < 1 || Number(port) > 65535) return null;
  return { host: m[0] === '::1' ? '[::1]' : m[0], port };
}

// Sink-side revalidation of the REST path emitted by planRegtestRequest().
const REGTEST_UPSTREAM_RE =
  /^(?:chaininfo|block\/[a-f0-9]{64}|tx\/[a-f0-9]{64}|headers\/1\/[a-f0-9]{64}|blockhashbyheight\/\d{1,7}|mempool\/info|mempool\/contents)\.(?:json|hex|bin)$/;

async function regtestRpc(cfg: RegtestCfg, method: string, params: unknown[]): Promise<unknown> {
  const target = validatedRegtestTarget(cfg);
  if (!target) throw new Error('cible regtest invalide');
  const auth = Buffer.from(`${cfg.user}:${cfg.pass}`).toString('base64');
  const res = await fetch(`http://${target.host}:${target.port}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Basic ${auth}` },
    body: JSON.stringify({ jsonrpc: '1.0', id: 'bitlab', method, params }),
    cache: 'no-store',
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as {
    result?: unknown;
    error?: { message?: string };
  } | null;
  if (!body) throw new Error(`réponse RPC illisible (${res.status})`);
  if (body.error) throw new Error(body.error.message ?? 'erreur RPC');
  return body.result;
}

function jsonRes(body: unknown, status = 200): NextResponse {
  return new NextResponse(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'x-network': 'regtest' },
  });
}

function textRes(body: string, status = 200): NextResponse {
  return new NextResponse(body, {
    status,
    headers: { 'content-type': 'text/plain', 'x-network': 'regtest' },
  });
}

async function regtestRest(
  cfg: RegtestCfg,
  upstream: string,
  accept: 'json' | 'bin' | 'hex',
  path: string,
): Promise<NextResponse> {
  const target = validatedRegtestTarget(cfg);
  if (!target || !REGTEST_UPSTREAM_RE.test(upstream)) {
    return jsonRes({ erreur: 'Nœud regtest : cible invalide.' }, 400);
  }
  const url = `http://${target.host}:${target.port}/rest/${upstream}`;
  const res = await fetch(url, {
    headers: { accept: accept === 'bin' ? 'application/octet-stream' : 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(REST_TIMEOUT_MS),
  });
  if (!res.ok) {
    const detail =
      accept === 'bin' ? 'bloc indisponible' : (await res.text().catch(() => '')).slice(0, 160);
    return jsonRes(
      { erreur: `Nœud regtest : ${detail || `REST ${res.status}`}` },
      res.status === 404 ? 404 : 502,
    );
  }
  if (accept === 'bin') {
    const bytes = new Uint8Array(await res.arrayBuffer());
    return new NextResponse(bytes, {
      status: 200,
      headers: { 'content-type': 'application/octet-stream', 'x-network': 'regtest' },
    });
  }
  const text = (await res.text()).trim();
  if (accept === 'hex') return textRes(text);

  const json: unknown = text ? JSON.parse(text) : null;

  if (path === 'blocks/tip/height') {
    const h = chainInfoToTipHeight(json as { blocks?: unknown });
    return h === null ? jsonRes({ erreur: 'chaininfo illisible' }, 502) : textRes(String(h));
  }
  if (path === 'blocks/tip/hash') {
    const h = chainInfoToTipHash(json as { bestblockhash?: unknown });
    return h === null ? jsonRes({ erreur: 'chaininfo illisible' }, 502) : textRes(h);
  }
  if (/^block-height\/\d+$/.test(path)) {
    const h = blockHashByHeight(json);
    return h === null ? jsonRes({ erreur: `aucun bloc à cette hauteur` }, 404) : textRes(h);
  }
  if (/^block\/[0-9a-f]{64}\/header$/i.test(path)) {
    const header = headersToFirstHeader(json);
    return header === null ? jsonRes({ erreur: 'en-tête indisponible' }, 502) : textRes(header);
  }
  if (/^tx\/[0-9a-f]{64}$/i.test(path)) {
    return jsonRes(coreTxToEsplora(json, path.slice(3).toLowerCase()));
  }
  if (path === 'mempool') return jsonRes(mempoolInfoToStats(json));
  if (path === 'mempool/recent') return jsonRes(mempoolContentsToRecent(json));

  if (path === 'v1/blocks' || /^v1\/blocks\/\d{1,2}$/.test(path)) {
    const wanted = Number(path.split('/')[2] ?? 10) || 10;
    const tipHash = chainInfoToTipHash(json as { bestblockhash?: unknown });
    if (!tipHash) return jsonRes({ erreur: 'chaininfo illisible' }, 502);
    const summaries: unknown[] = [];
    let hash: string | null = tipHash;
    for (let i = 0; i < Math.min(wanted, 10) && hash !== null; i++) {
      const current: string = hash;
      const blockRes = await fetch(
        `http://${target.host}:${target.port}/rest/block/${current}.json`,
        {
          cache: 'no-store',
          signal: AbortSignal.timeout(REST_TIMEOUT_MS),
        },
      );
      if (!blockRes.ok) break;
      const block = (await blockRes.json().catch(() => null)) as {
        previousblockhash?: unknown;
      } | null;
      const summary = coreBlockToSummary(block);
      if (!summary) break;
      summaries.push(summary);
      const prev = block?.previousblockhash;
      hash = typeof prev === 'string' && /^[0-9a-f]{64}$/i.test(prev) ? prev : null;
    }
    return jsonRes(summaries);
  }

  return jsonRes({ erreur: 'chemin regtest non traduit' }, 400);
}

async function regtestGet(path: string, cfg: RegtestCfg | null): Promise<NextResponse> {
  const plan = planRegtestRequest(path);
  switch (plan.kind) {
    case 'static':
      return jsonRes(plan.body);
    case 'empty':
      return jsonRes([]);
    case 'unsupported':
      return jsonRes({ erreur: 'Chemin API non autorisé.' }, 400);
    case 'rest':
      if (!cfg)
        return jsonRes(
          {
            erreur:
              'Regtest : hôte du nœud local non configuré (carte Réglages du module Portefeuille).',
          },
          400,
        );
      return regtestRest(cfg, plan.upstream, plan.accept, path);
    case 'rpc':
      if (!cfg)
        return jsonRes(
          {
            erreur:
              'Regtest : hôte du nœud local non configuré (carte Réglages du module Portefeuille).',
          },
          400,
        );
      if (!cfg.user) {
        return jsonRes(
          {
            erreur:
              'Regtest : identifiants RPC requis (rpcuser/rpcpass de bitcoin.conf — carte Réglages du module Portefeuille).',
          },
          400,
        );
      }
      try {
        const result = await regtestRpc(cfg, 'scantxoutset', ['start', [`addr(${plan.address})`]]);
        if (path.toLowerCase().endsWith('/utxo')) return jsonRes(scantxoutsetToUtxos(result));
        return jsonRes(scantxoutsetToAddressInfo(result, plan.address));
      } catch (err) {
        return jsonRes({ erreur: `RPC scantxoutset : ${(err as Error).message}` }, 502);
      }
  }
}

const cache = new Map<string, { at: number; body: string; status: number }>();
const TTL = 60_000;
const MAX_CACHE_ENTRIES = 300;

function evictCache(): void {
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (cache.size <= MAX_CACHE_ENTRIES) break;
    if (now - entry.at >= TTL) cache.delete(key);
  }
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export async function GET(req: NextRequest) {
  const parsed = parseApiPath(req.nextUrl.searchParams.get('path'));
  if (!parsed) {
    return NextResponse.json({ erreur: 'Chemin API non autorisé.' }, { status: 400 });
  }
  const net = sanitizeNet(req.nextUrl.searchParams.get('network'));

  if (net === 'regtest') {
    const cfg = safeRegtestCfg(req);
    if (cfg) {
      try {
        return await regtestGet(parsed.path, cfg);
      } catch {
        return NextResponse.json(
          { erreur: 'Nœud regtest injoignable — vérifiez que Bitcoin Core tourne avec -rest=1.' },
          { status: 502 },
        );
      }
    }
    // Embedded-mode requests are now handled browser-side by the regtest chain
    // worker. If a request arrives here without an x-regtest-cfg header it
    // means the client is running in an environment that bypasses the worker
    // (e.g. the LN worker which runs in a different context). Return a clear
    // error rather than a silent 500.
    return NextResponse.json(
      { erreur: 'Regtest embarqué : utilisez le moteur navigateur (worker).' },
      { status: 400 },
    );
  }

  const cacheKey = `${net}:${parsed.path}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL) {
    return new NextResponse(hit.body, {
      status: hit.status,
      headers: { 'content-type': 'application/json', 'x-cache': 'hit', 'x-network': net },
    });
  }
  try {
    if (parsed.rawBinary) {
      const upstream = await fetch(externalUpstream(net, parsed.segments), {
        headers: { accept: 'application/octet-stream' },
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
      });
      if (!upstream.ok) {
        return NextResponse.json(
          { erreur: `Bloc indisponible sur ${net}.` },
          { status: upstream.status },
        );
      }
      const bytes = new Uint8Array(await upstream.arrayBuffer());
      return new NextResponse(bytes, {
        status: 200,
        headers: { 'content-type': 'application/octet-stream', 'x-network': net },
      });
    }
    const upstream = await fetch(externalUpstream(net, parsed.segments), {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
    const body = await upstream.text();
    if (upstream.ok) {
      cache.set(cacheKey, { at: Date.now(), body, status: upstream.status });
      evictCache();
    }
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
        'x-cache': 'miss',
        'x-network': net,
      },
    });
  } catch {
    return NextResponse.json(
      { erreur: `Nœud ${net} injoignable depuis le proxy.` },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const path = req.nextUrl.searchParams.get('path');
  if (path !== 'tx') {
    return NextResponse.json(
      { erreur: 'Seule la diffusion de transaction (path=tx) est autorisée.' },
      { status: 400 },
    );
  }
  const net = sanitizeNet(req.nextUrl.searchParams.get('network'));
  const raw = (await req.text()).trim();
  if (!/^[0-9a-fA-F]{120,}$/.test(raw)) {
    return NextResponse.json(
      { erreur: 'Transaction brute hexadécimale invalide.' },
      { status: 400 },
    );
  }

  if (net === 'regtest') {
    const cfg = safeRegtestCfg(req);
    if (cfg) {
      if (!cfg.user)
        return NextResponse.json(
          { erreur: 'Regtest : identifiants RPC requis pour diffuser une transaction.' },
          { status: 400 },
        );
      try {
        const txid = await regtestRpc(cfg, 'sendrawtransaction', [raw]);
        const id = typeof txid === 'string' ? txid.replace(/"/g, '').trim() : '';
        if (!/^[0-9a-f]{64}$/i.test(id)) throw new Error('réponse inattendue');
        return new NextResponse(id, {
          status: 200,
          headers: { 'content-type': 'text/plain', 'x-network': net },
        });
      } catch (err) {
        return NextResponse.json(
          { erreur: `Diffusion regtest refusée : ${(err as Error).message}` },
          { status: 400 },
        );
      }
    }
    // No embedded chain on the server anymore — the browser worker handles this.
    return NextResponse.json(
      { erreur: 'Regtest embarqué : utilisez le moteur navigateur (worker).' },
      { status: 400 },
    );
  }

  try {
    const upstream = await fetch(`${UPSTREAMS[net]}/tx`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: raw,
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    const body = await upstream.text();
    return new NextResponse(body, {
      status: upstream.status,
      headers: { 'content-type': 'text/plain', 'x-network': net },
    });
  } catch {
    return NextResponse.json(
      { erreur: `Nœud ${net} injoignable pour la diffusion.` },
      { status: 502 },
    );
  }
}
