import { describe, expect, it } from 'vitest';
import { isCrossSite } from '../src/lib/api-origin';

describe('isCrossSite (garde same-origin des POST API)', () => {
  it('refuse sec-fetch-site: cross-site', () => {
    expect(isCrossSite('cross-site', null, 'localhost:3000')).toBe(true);
  });

  it('accepte sec-fetch-site: same-origin / same-site / none', () => {
    expect(isCrossSite('same-origin', null, 'localhost:3000')).toBe(false);
    expect(isCrossSite('same-site', null, 'localhost:3000')).toBe(false);
    expect(isCrossSite('none', null, 'localhost:3000')).toBe(false);
  });

  it("refuse une Origin d'un hôte différent", () => {
    expect(isCrossSite(null, 'https://evil.example', 'localhost:3000')).toBe(true);
    expect(isCrossSite('cross-site', 'http://localhost:3000', 'localhost:3000')).toBe(true);
  });

  it('accepte une Origin du même hôte', () => {
    expect(isCrossSite(null, 'http://localhost:3000', 'localhost:3000')).toBe(false);
  });

  it('refuse une Origin malformée', () => {
    expect(isCrossSite(null, 'not-a-url', 'localhost:3000')).toBe(true);
  });

  it('laisse passer les clients sans signaux (curl, tests)', () => {
    expect(isCrossSite(null, null, 'localhost:3000')).toBe(false);
  });
});
