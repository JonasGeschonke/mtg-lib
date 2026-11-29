import {
  detectDelimiter,
  guessMapping,
  looksLikeHeaderRow,
  normalizeHeader,
  parseDelimited,
  parseDelimitedTable,
} from './delimited';

describe('parseDelimited', () => {
  it('handles quoted commas, escaped quotes, and embedded newlines', () => {
    const text = 'Name,Notes\n"Sol Ring, Commander","He said ""hi""\nsecond line"\n';
    expect(parseDelimited(text, ',')).toEqual([
      ['Name', 'Notes'],
      ['Sol Ring, Commander', 'He said "hi"\nsecond line'],
    ]);
  });

  it('drops trailing blank records', () => {
    expect(parseDelimited('a,b\r\n1,2\r\n\r\n', ',')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('detectDelimiter', () => {
  it('picks semicolons and tabs', () => {
    expect(detectDelimiter('Name;Set\nSol Ring;CMR')).toBe(';');
    expect(detectDelimiter('Name\tSet\nSol Ring\tCMR')).toBe('\t');
  });

  it('returns null for a single-column list', () => {
    expect(detectDelimiter('1 Sol Ring')).toBeNull();
  });
});

describe('header mapping', () => {
  it('normalises header punctuation and BOMs', () => {
    expect(normalizeHeader('\uFEFFScryfall ID')).toBe('scryfall id');
    expect(normalizeHeader('Collection Number')).toBe('collection number');
  });

  it('guesses ManaBox and generic headers', () => {
    expect(guessMapping(['Name', 'Set code', 'Collector number', 'Scryfall ID', 'Foil'])).toEqual({
      name: 'Name',
      setCode: 'Set code',
      collectorNumber: 'Collector number',
      scryfallId: 'Scryfall ID',
      finish: 'Foil',
    });
  });

  it('recognises a real header row but not a plaintext card line', () => {
    expect(looksLikeHeaderRow(['Name', 'Set', 'Collector'])).toBe(true);
    expect(looksLikeHeaderRow(['1 Sol Ring (CMR) 1'])).toBe(false);
  });
});

describe('parseDelimitedTable', () => {
  it('keys records by the original headers', () => {
    const table = parseDelimitedTable('Name,Set code\nSol Ring,CMR\n');

    expect(table?.headers).toEqual(['Name', 'Set code']);
    expect(table?.records).toEqual([{ Name: 'Sol Ring', 'Set code': 'CMR' }]);
  });

  it('keeps a header-only CSV as an empty import', () => {
    expect(parseDelimitedTable('Name,Set code')).toEqual({
      delimiter: ',',
      headers: ['Name', 'Set code'],
      records: [],
    });
  });
});
