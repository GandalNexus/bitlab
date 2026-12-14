'use client';

import { useEffect } from 'react';
import { useBitquestUserStore } from './bitquest-user-store';
import { getBitquestUrl, isBitquestConfigured } from './bitquest-user';
import { useLabStore } from './store';

const SILENT_TRIED_KEY = 'bq_silent_sso_tried_at';
const SILENT_TRIED_TTL_MS = 10 * 60 * 1000; // 10 minutes

function alreadyTriedRecently(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(SILENT_TRIED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < SILENT_TRIED_TTL_MS;
  } catch {
    return true;
  }
}

function markTried(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SILENT_TRIED_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function useSilentSso(): void {
  const existingUser = useBitquestUserStore((s) => s.user);
  const launchStatus = useBitquestUserStore((s) => s.launchStatus);
  const addLog = useLabStore((s) => s.addLog);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const url = new URL(window.location.href);

    if (url.searchParams.has('sso_silent')) {
      markTried();
      url.searchParams.delete('sso_silent');
      const cleaned = url.pathname + (url.search || '') + url.hash;
      window.history.replaceState(null, '', cleaned);
      addLog({
        kind: 'op',
        module: 'bitquest',
        label: 'SSO silent : aucune session BitQuest détectée',
        detail: {},
      });
      return;
    }
    if (url.searchParams.has('launch_token')) {
      markTried();
      return;
    }

    if (
      existingUser ||
      launchStatus === 'pending' ||
      launchStatus === 'success' ||
      launchStatus === 'error'
    ) {
      return;
    }

    if (alreadyTriedRecently()) return;

    if (!isBitquestConfigured()) {
      addLog({
        kind: 'op',
        module: 'bitquest',
        label: 'SSO silent ignoré : NEXT_PUBLIC_BITQUEST_URL non configurée.',
        detail: {},
      });
      return;
    }

    const returnTo = window.location.href;
    const ssoUrl = new URL('/api/auth/bitlab-sso', getBitquestUrl());
    ssoUrl.searchParams.set('returnTo', returnTo);
    ssoUrl.searchParams.set('silent', '1');

    markTried();
    addLog({
      kind: 'op',
      module: 'bitquest',
      label: 'SSO silent : vérification session BitQuest…',
      detail: { bq: getBitquestUrl() },
    });
    window.location.replace(ssoUrl.toString());
  }, [existingUser, launchStatus, addLog]);
}

export function resetSilentSsoTried(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SILENT_TRIED_KEY);
  } catch {
    // ignore
  }
}
