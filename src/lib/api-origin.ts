import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// State-changing POST routes reject requests that provably originate from
// another site: a cross-site form or no-cors fetch POST executes without
// waiting for CORS, so CSRF-style calls (faucet drain, chain reset, tx
// broadcast) must be blocked by inspecting browser-provided request
// signals. Deny on positive cross-site evidence only; when the signals are
// absent (curl, tests, proxies), allow — the routes never trust the client
// beyond that.
export function isCrossSite(site: string | null, origin: string | null, host: string): boolean {
  if (site && site !== 'same-origin' && site !== 'same-site' && site !== 'none') return true;
  if (!origin) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function assertSameOrigin(req: NextRequest): NextResponse | null {
  if (
    !isCrossSite(req.headers.get('sec-fetch-site'), req.headers.get('origin'), req.nextUrl.host)
  ) {
    return null;
  }
  return NextResponse.json({ erreur: 'requête cross-site refusée.' }, { status: 403 });
}
