import { NextRequest, NextResponse } from 'next/server';
import { assertSameOrigin } from '@/lib/api-origin';
import { resetRegtestChain } from '@/lib/regtest-engine/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const csrf = assertSameOrigin(req);
  if (csrf) return csrf;
  const chain = await resetRegtestChain();
  return NextResponse.json({ ok: true, engine: 'embedded', ...chain.info() });
}
