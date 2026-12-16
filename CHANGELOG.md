# Changelog

All notable changes to bitlab are documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [SemVer](https://semver.org/).

## [0.4.10] - 2026-12-17

### Security

- Rebuilt the lnlab WASM artifacts in `public/lnlab/` from source after the
  crate-level input sanitization (lnlab PR #4, submodule `rust/lnlab` bumped
  from `ceaeba2` to `b76448d`). The binary now enforces, before any LDK
  parsing or large allocation: block hex capped at 8,400,000 characters
  (consensus max block), transaction hex at 200,000, BOLT11 invoices at
  32,000 and BOLT12 offers at 128,000. Restored KV snapshots are bounded to
  4,096 entries with 512-character keys and 1 MiB per record, and values
  must be `Uint8Array` instances, so a corrupted IndexedDB store fails the
  boot with a readable error instead of blowing up memory.
- BitQuest bridge hardening (`src/lib/bitquest-bridge.ts`): `returnTo` must
  now resolve to the configured BitQuest origin (NEXT_PUBLIC_BITQUEST_URL),
  closing the open-redirect style result exfiltration via crafted quest
  links. `launch_token` segments must be non-empty JWT base64url
  (`[A-Za-z0-9_-]+`), `sig` is restricted to `[A-Za-z0-9_-]{16,128}` and
  `ts` to 15 digits. Attempt "Reprendre" links in the GandalNexus panel are
  only rendered when the attempt's `returnTo` passes the same origin check.
- The launch token shape check is shared between the bridge and
  `use-bitquest-mission.ts` (`isValidLaunchTokenShape`), removing the
  duplicated length and segment logic.

### Changed

- Version bump 0.4.9 to 0.4.10.

### Fixed

- Bumped the locked `semver` versions to 6.3.2 and 7.8.6 in `bun.lock`
  (GHSA-rfgr-cjwv-66j6, ReDoS in range parsing, pulled in through
  `next > sharp` and `eslint-config-next > typescript-eslint`). `bun audit`
  exits 0 again, so the scheduled Dependency audit workflow passes. The
  audit workflow step comment was also rewritten in English.

## [0.4.9] - 2026-12-15

### Security

- Replaced the `bolt11` library with `light-bolt11-decoder` 3.2.0
  (decode only). `bolt11` pulls `elliptic` through `secp256k1`: advisory
  GHSA-848j-6mx2-7j84 has no patched release, and the library is in
  minimal maintenance mode. `light-bolt11-decoder` relies on
  `@scure/base` (audited, zero dependency), and **`elliptic` is now
  completely gone from the dependency tree** (bun.lock).
- `audit.yml` workflow: removed the `--ignore=GHSA-848j-6mx2-7j84`
  flag, the advisory no longer applies.

### Changed

- `bolt11PaymentHash` (`src/lib/lightning.ts`) and `decodeBolt11`
  (`src/components/bitlab/lightning.tsx`) adapted to the `sections`
  format of the new library, with a BOLT11 amount parser (multipliers
  `m`/`u`/`n`/`p` to satoshis; a missing amount or an amount not exact
  in msat returns `null`, same behavior as the old library).
- Version bump 0.4.8 to 0.4.9.

### Known regressions

- The payee pubkey is no longer extracted from invoices: the library
  does not verify signatures (no ECDSA crypto). The "Destination" row
  of the preview and the self payment warning are therefore inactive;
  the underlying protection (routing to self is impossible, rejected by
  LDK) stays in place.
