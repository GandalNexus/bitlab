# Changelog

All notable changes to bitlab are documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [SemVer](https://semver.org/).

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
