import { describe, expect, it } from 'vitest';
import { parseRiotId } from './index.js';

describe('parseRiotId', () => {
  it('parst gültige Riot-IDs mit Leerzeichen im Namen', () => {
    expect(parseRiotId('TaktikFuchs#EUW')).toEqual({ name: 'TaktikFuchs', tag: 'EUW' });
    expect(parseRiotId('  Der Fuchs # DE1 ')).toEqual({ name: 'Der Fuchs', tag: 'DE1' });
  });

  it('lehnt ungültige Eingaben ab', () => {
    expect(parseRiotId('')).toBeNull();
    expect(parseRiotId('OhneTag')).toBeNull();
    expect(parseRiotId('#EUW')).toBeNull();
    expect(parseRiotId('Name#')).toBeNull();
    expect(parseRiotId('Name#SehrLangerTag12345')).toBeNull();
  });
});
