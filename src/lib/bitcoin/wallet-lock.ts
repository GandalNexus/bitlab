import type { LabWallet } from './keys';
import { decryptWithPassphrase, encryptWithPassphrase, isEncryptedBlob } from './crypto-at-rest';

export interface LockedWallet {
  id: string;
  label: string;
  type: LabWallet['type'];
  source: LabWallet['source'];
  network?: LabWallet['network'];
  derivationPath?: string;
  publicKeyHex: string;
  address: string;
  createdAt: number;
  locked: true;
  encryptedBlob: string;
}

export type AnyWallet = LabWallet | LockedWallet;

export function isLocked(w: AnyWallet): w is LockedWallet {
  return (w as LockedWallet).locked === true;
}

export async function lockWallet(wallet: LabWallet, passphrase: string): Promise<LockedWallet> {
  if (passphrase.length < 10) {
    throw new Error('Passphrase trop courte (≥ 10 caractères).');
  }
  const secrets = JSON.stringify({
    privateKeyHex: wallet.privateKeyHex,
    wif: wallet.wif,
    mnemonic: wallet.mnemonic ?? null,
  });
  const encryptedBlob = await encryptWithPassphrase(secrets, passphrase);
  return {
    id: wallet.id,
    label: wallet.label,
    type: wallet.type,
    source: wallet.source,
    network: wallet.network,
    derivationPath: wallet.derivationPath,
    publicKeyHex: wallet.publicKeyHex,
    address: wallet.address,
    createdAt: wallet.createdAt,
    locked: true,
    encryptedBlob,
  };
}

export async function unlockWallet(locked: LockedWallet, passphrase: string): Promise<LabWallet> {
  if (!isEncryptedBlob(locked.encryptedBlob)) {
    throw new Error('Blob chiffré malformé.');
  }
  const plaintext = await decryptWithPassphrase(locked.encryptedBlob, passphrase);
  let parsed: { privateKeyHex: string; wif: string; mnemonic: string | null };
  try {
    parsed = JSON.parse(plaintext);
  } catch {
    throw new Error('Secrets déchiffrés mais JSON malformé.');
  }
  return {
    id: locked.id,
    label: locked.label,
    type: locked.type,
    source: locked.source,
    network: locked.network,
    derivationPath: locked.derivationPath,
    privateKeyHex: parsed.privateKeyHex,
    wif: parsed.wif,
    publicKeyHex: locked.publicKeyHex,
    address: locked.address,
    createdAt: locked.createdAt,
    ...(parsed.mnemonic ? { mnemonic: parsed.mnemonic } : {}),
  };
}
