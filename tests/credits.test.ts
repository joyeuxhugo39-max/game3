import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDITS } from '../src/config/credits';

describe('crédits (D7, D19)', () => {
  const md = readFileSync(new URL('../public/CREDITS.md', import.meta.url), 'utf8');
  it('chaque ressource créditée en jeu figure dans public/CREDITS.md, avec sa licence et sa source', () => {
    for (const c of CREDITS) {
      const row = md.split('\n').find((l) => l.includes(c.what));
      expect(row, c.what).toBeDefined();
      expect(row).toContain(c.author);
      expect(row).toContain(c.licence);
      expect(row).toContain(c.url);
    }
  });
});
