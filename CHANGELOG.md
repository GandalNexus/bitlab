# Changelog

Toutes les modifications notables de bitlab sont documentées dans ce fichier.
Format basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
versionnement [SemVer](https://semver.org/lang/fr/).

## [0.4.9] — 2026-12-15

### Sécurité

- Remplacement de la librairie `bolt11` par `light-bolt11-decoder` 3.2.0
  (decode-only). `bolt11` tire `elliptic` via `secp256k1` : advisory
  GHSA-848j-6mx2-7j84 sans version patchée, librairie de facto en fin de
  vie. `light-bolt11-decoder` repose sur `@scure/base` (audité, zéro
  dépendance) — **`elliptic` a totalement disparu de l'arbre de
  dépendances** (bun.lock).
- Workflow `audit.yml` : suppression du `--ignore=GHSA-848j-6mx2-7j84`,
  l'advisory ne s'applique plus.

### Changements

- `bolt11PaymentHash` (`src/lib/lightning.ts`) et `decodeBolt11`
  (`src/components/bitlab/lightning.tsx`) adaptés au format `sections` de
  la nouvelle librairie, avec un parseur de montants BOLT11
  (multiplicateurs `m`/`u`/`n`/`p` → satoshis ; montant absent ou non
  exact en msat → `null`, comportement identique à l'ancienne librairie).
- Version 0.4.8 → 0.4.9.

### Régressions assumées

- La pubkey du payé (`payee`) n'est plus extraite des factures : la
  librairie ne vérifie pas les signatures (aucune crypto ECDSA). La ligne
  « Destination » de l'aperçu et l'avertissement d'auto-paiement sont donc
  inactifs ; la protection sous-jacente (routage impossible vers soi-même,
  rejet par LDK) reste en place. La restauration du `payee` + la
  vérification de signature feront partie de l'implémentation maison
  BOLT11 GandalNexus (remediation.md §7, 5–8 j-h, vecteurs officiels
  `lightning/bolts/bolt11/invoice-test.json`).
