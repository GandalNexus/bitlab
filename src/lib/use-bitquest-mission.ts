'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { parseBitquestMission, kindToTab, type BitlabTab } from './bitquest-bridge';
import { useBitquestMissionStore } from './bitquest-mission-store';
import { useBitquestUserStore } from './bitquest-user-store';
import { verifyLaunchTokenAgainstBitquest } from './bitquest-user';
import { useLabStore } from './store';

function pickLaunchTokenOnly(params: URLSearchParams): string | null {
  const raw = params.get('launch_token')?.trim() ?? '';
  if (raw.length < 32 || raw.length > 4096) return null;
  if (raw.split('.').length !== 3) return null;
  return raw;
}

export function useBitquestMission(onTab: (tab: BitlabTab) => void): void {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const setMission = useBitquestMissionStore((s) => s.setMission);
  const currentMission = useBitquestMissionStore((s) => s.mission);
  const setUser = useBitquestUserStore((s) => s.setUser);
  const setLaunchStatus = useBitquestUserStore((s) => s.setLaunchStatus);
  const setSession = useBitquestUserStore((s) => s.setSession);
  const launchStatus = useBitquestUserStore((s) => s.launchStatus);
  const existingUser = useBitquestUserStore((s) => s.user);
  const setNetwork = useLabStore((s) => s.setNetwork);
  const addLog = useLabStore((s) => s.addLog);

  const parsed = useMemo(
    () => (searchParams ? parseBitquestMission(searchParams) : null),
    [searchParams],
  );
  const ssoOnlyToken = useMemo(
    () => (searchParams && !parsed ? pickLaunchTokenOnly(searchParams) : null),
    [searchParams, parsed],
  );
  const loggedOut = useMemo(() => searchParams?.get('logged_out') === '1', [searchParams]);
  const clearUser = useBitquestUserStore((s) => s.clearUser);

  const exchangeLaunchToken = useCallback(
    (token: string) => {
      setLaunchStatus('pending');
      void verifyLaunchTokenAgainstBitquest(token)
        .then((res) => {
          setUser(res.user);
          setSession(res.session.token, new Date(res.session.expiresAt).getTime());
          setLaunchStatus('success');
          addLog({
            kind: 'op',
            module: 'bitquest',
            label: 'identité GandalNexus récupérée',
            detail: {
              pseudo: res.user.pseudo,
              role: res.user.role,
              session_ttl_s: res.session.ttlSeconds,
            },
          });
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'échec inconnu';
          setLaunchStatus('error', msg);
          addLog({
            kind: 'error',
            module: 'bitquest',
            label: 'échec échange launch token',
            detail: { raison: msg },
          });
        });
    },
    [addLog, setLaunchStatus, setSession, setUser],
  );

  useEffect(() => {
    if (!parsed) return;
    if (
      currentMission &&
      currentMission.questCode === parsed.questCode &&
      currentMission.kind === parsed.kind
    ) {
      return;
    }
    setMission(parsed);
    setNetwork(parsed.network);
    onTab(kindToTab(parsed.kind));
    addLog({
      kind: 'op',
      module: 'bitquest',
      label: 'mission reçue de BitQuest',
      detail: {
        quête: parsed.questCode,
        kind: parsed.kind,
        réseau: parsed.network,
        signée: parsed.sig !== null,
        avec_attempt: parsed.attemptId !== null,
        avec_identité: parsed.launchToken !== null,
      },
    });

    if (parsed.launchToken && launchStatus !== 'pending') {
      exchangeLaunchToken(parsed.launchToken);
    }

    router.replace(pathname);
  }, [
    parsed,
    currentMission,
    setMission,
    setNetwork,
    onTab,
    addLog,
    router,
    pathname,
    exchangeLaunchToken,
    launchStatus,
  ]);

  useEffect(() => {
    if (!loggedOut) return;
    clearUser();
    addLog({
      kind: 'op',
      module: 'bitquest',
      label: 'déconnexion globale GandalNexus',
      detail: {},
    });
    router.replace(pathname);
  }, [loggedOut, clearUser, addLog, router, pathname]);

  useEffect(() => {
    if (!ssoOnlyToken) return;
    if (existingUser && launchStatus === 'success') {
      router.replace(pathname);
      return;
    }
    if (launchStatus === 'pending') return;
    exchangeLaunchToken(ssoOnlyToken);
    router.replace(pathname);
  }, [ssoOnlyToken, existingUser, launchStatus, exchangeLaunchToken, router, pathname]);
}
