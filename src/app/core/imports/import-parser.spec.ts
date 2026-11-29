import { importFormatLabel, parseImport } from './import-parser';

const MANABOX_CSV = [
  'Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,ManaBox ID,Scryfall ID,Purchase price,Condition,Language,Purchase price currency,Binder Name,Binder Type',
  'Sol Ring,CMR,Commander Legends,1,normal,uncommon,2,abc,11111111-1111-4111-8111-111111111111,1.50,Near Mint,English,EUR,Trade / Binder A,Binder',
  'Arcane Signet,MOC,March of the Machine Commander,123,foil,common,1,def,22222222-2222-4222-8222-222222222222,,Lightly Played,Japanese,,"Box > Blue",Box',
].join('\n');

describe('parseImport', () => {
  it('detects a ManaBox export and normalises its rows', () => {
    const parsed = parseImport(MANABOX_CSV, 'collection.csv');

    expect(parsed.source).toBe('manabox');
    expect(parsed.format).toBe('manabox');
    expect(importFormatLabel(parsed.format)).toBe('ManaBox CSV');
    expect(parsed.rows).toHaveLength(3);

    expect(parsed.rows[0].query).toMatchObject({
      scryfallId: '11111111-1111-4111-8111-111111111111',
      name: 'Sol Ring',
      setCode: 'cmr',
      collectorNumber: '1',
      finish: 'nonfoil',
      condition: 'NM',
      language: 'en',
      purchasePrice: 1.5,
      purchaseCurrency: 'EUR',
      binderPath: ['Trade', 'Binder A'],
      binderType: 'binder',
    });
    expect(parsed.rows[2].query).toMatchObject({
      finish: 'foil',
      condition: 'LP',
      language: 'ja',
      purchasePrice: null,
      purchaseCurrency: null,
      binderPath: ['Box', 'Blue'],
      binderType: 'box',
    });
  });

  it('expands a quantity into one row per physical Card Copy', () => {
    const parsed = parseImport(MANABOX_CSV, 'collection.csv');

    expect(parsed.rows.map((row) => row.rowNumber)).toEqual([1, 2, 3]);
    expect(parsed.rows[0].query.name).toBe('Sol Ring');
    expect(parsed.rows[1].query.name).toBe('Sol Ring');
    expect(parsed.rows[2].query.name).toBe('Arcane Signet');
  });

  it('maps a generic header CSV and respects a corrected mapping', () => {
    const csv = ['Card,Set,Number,Count,Quality', 'Sol Ring,CMR,1,3,LP'].join('\n');
    const guessed = parseImport(csv, 'cards.csv');

    expect(guessed.source).toBe('csv');
    expect(guessed.rows).toHaveLength(3);
    expect(guessed.rows[0].query).toMatchObject({
      name: 'Sol Ring',
      setCode: 'cmr',
      collectorNumber: '1',
      condition: 'LP',
    });

    const corrected = parseImport(csv, 'cards.csv', {
      name: 'Card',
      quantity: 'Count',
      condition: 'Quality',
    });

    expect(corrected.rows).toHaveLength(3);
    expect(corrected.rows[0].query.setCode).toBeNull();
  });

  it('warns when a purchase price has no currency and drops the pair', () => {
    const csv = ['Name,Purchase price', 'Sol Ring,2.00'].join('\n');
    const parsed = parseImport(csv, 'cards.csv');

    expect(parsed.rows[0].query.purchasePrice).toBeNull();
    expect(parsed.rows[0].warnings[0]).toContain('no three-letter currency');
  });

  it('falls back to plaintext for a list', () => {
    const parsed = parseImport('1 Sol Ring (CMR) 1\n3x Island', 'list.txt');

    expect(parsed.source).toBe('text');
    expect(parsed.format).toBe('text');
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[0].query).toMatchObject({ name: 'Sol Ring', setCode: 'cmr' });
    expect(parsed.rows[3].query.name).toBe('Island');
  });

  it('does not treat a plaintext line with a comma as a CSV header', () => {
    const parsed = parseImport('1 Atraxa, Grand Unifier (ONE) 196', 'list.txt');

    expect(parsed.source).toBe('text');
    expect(parsed.rows[0].query.name).toBe('Atraxa, Grand Unifier');
  });
});
