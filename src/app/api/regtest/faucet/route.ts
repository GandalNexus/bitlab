import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/api-origin';
import { getRegtestChain, persist } from '@/lib/regtest-engine/server';
import { FAUCET_DEFAULT_SATS } from '@/lib/regtest-engine/params';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  let body: { address?: unknown; sats?: unknown };
  try {
    body = (await req.json()) as { address?: unknown; sats?: unknown };
  } catch {
    return NextResponse.json({ ok: false, detail: 'corps JSON illisible' }, { status: 400 });
  }
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  if (!address) {
    return NextResponse.json({ ok: false, detail: 'adresse regtest requise' }, { status: 400 });
  }
  if (!/^bcrt1[a-z0-9]{8,90}$/.test(address)) {
    return NextResponse.json(
      { ok: false, detail: 'adresse regtest invalide (format bcrt1 attendu)' },
      { status: 400 },
    );
  }
  const satsRaw = Number(body.sats);
  const sats = Number.isFinite(satsRaw) && satsRaw > 0 ? Math.floor(satsRaw) : FAUCET_DEFAULT_SATS;

  const chain = await getRegtestChain();
  try {
    const result = chain.faucetSend(address, sats);
    await persist(chain);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ ok: false, detail: (err as Error).message }, { status: 400 });
  }
}
