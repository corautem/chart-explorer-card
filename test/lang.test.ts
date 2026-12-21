import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { englishStrings } from '../src/editor/schema';
import { EDITOR } from '../src/editor/strings';
import { CARD } from '../src/localize';

// src/lang/en.json is written from the code (npm run lang); the other languages follow its keys.
const dir = new URL('../src/lang/', import.meta.url);
type Table = Record<string, string>;
const english: Record<string, Table> = { card: { ...CARD }, editor: { ...EDITOR, ...englishStrings() } };
const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

/** "past_h" for past_h_one and past_h_other. */
const pluralBases = (table: Table) => new Set(Object.keys(table).filter((key) => key.endsWith('_other') && `${key.slice(0, -6)}_one` in table).map((key) => key.slice(0, -6)));
const baseOf = (key: string, bases: Set<string>) => {
  const base = key.replace(/_(zero|one|two|few|many|other)$/, '');
  return base !== key && bases.has(base) ? base : undefined;
};

describe('language files', () => {
  it('en.json holds the English of the code', () => {
    const source = `${JSON.stringify(english, null, 2)}\n`;
    if (process.env.UPDATE_LANG) writeFileSync(new URL('en.json', dir), source);
    expect(readFileSync(new URL('en.json', dir), 'utf8')).toBe(source);
  });

  it('no editor key repeats a card key', () => {
    expect(Object.keys(english.editor).filter((key) => key in english.card)).toEqual([]);
  });

  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json') && name !== 'en.json')) {
    const code = file.slice(0, -5);
    const tables = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as Record<string, Table>;
    // The forms the language itself has: Polish adds few and many, Romanian few.
    const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;

    for (const section of ['card', 'editor']) {
      const source = english[section];
      const table = tables[section] ?? {};
      const bases = pluralBases(source);

      it(`${code}, ${section}: the keys of en.json, with each plural form of the language`, () => {
        const wanted = Object.keys(source).flatMap((key) => {
          const base = baseOf(key, bases);
          return base === undefined ? [key] : key.endsWith('_other') ? forms.map((form) => `${base}_${form}`) : [];
        });
        expect(Object.keys(table).sort()).toEqual(wanted.sort());
      });

      it(`${code}, ${section}: the placeholders of en.json, and no empty text`, () => {
        const wrong = Object.entries(table).filter(([key, value]) => {
          const base = baseOf(key, bases);
          const wanted = placeholders(source[base === undefined ? key : `${base}_other`] ?? '');
          const have = placeholders(value);
          // The form for one may leave the number out ("Past hour").
          const fits = key.endsWith('_one') && base !== undefined ? have.every((name) => wanted.includes(name)) : have.join() === wanted.join();
          return !value.trim() || !fits;
        });
        expect(wrong.map(([key]) => key)).toEqual([]);
      });
    }
  }
});
