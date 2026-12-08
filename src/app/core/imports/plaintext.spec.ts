import { parsePlaintext, splitQuantity, splitSetSuffix } from './plaintext';

describe('splitQuantity', () => {
  it('reads quantity prefixes with or without an x', () => {
    expect(splitQuantity('4 Sol Ring')).toEqual({ quantity: 4, rest: 'Sol Ring' });
    expect(splitQuantity('4x Sol Ring')).toEqual({ quantity: 4, rest: 'Sol Ring' });
    expect(splitQuantity('Sol Ring')).toEqual({ quantity: 1, rest: 'Sol Ring' });
  });
});

describe('splitSetSuffix', () => {
  it('reads parenthesis, bracket, pair, and pipe suffixes', () => {
    expect(splitSetSuffix('Sol Ring (CMR) 1')).toEqual({
      name: 'Sol Ring',
      setCode: 'CMR',
      collectorNumber: '1',
    });
    expect(splitSetSuffix('Sol Ring [CMR] 1')).toEqual({
      name: 'Sol Ring',
      setCode: 'CMR',
      collectorNumber: '1',
    });
    expect(splitSetSuffix('Sol Ring [CMR:1]')).toEqual({
      name: 'Sol Ring',
      setCode: 'CMR',
      collectorNumber: '1',
    });
    expect(splitSetSuffix('Sol Ring | CMR | 1')).toEqual({
      name: 'Sol Ring',
      setCode: 'CMR',
      collectorNumber: '1',
    });
  });
});

describe('parsePlaintext', () => {
  it('parses a mixed list and expands nothing at this stage', () => {
    const entries = parsePlaintext(`
      // my collection
      Deck
      1 Sol Ring (CMR) 1
      4x Arcane Signet [MOC] 123 *F*
      2 Counterspell [MH2: 267] (NM)
      Llanowar Elves
    `);

    expect(entries.map((entry) => entry.quantity)).toEqual([1, 4, 2, 1]);
    expect(entries[0].query).toMatchObject({
      name: 'Sol Ring',
      setCode: 'cmr',
      collectorNumber: '1',
    });
    expect(entries[1].query.finish).toBe('foil');
    expect(entries[1].query.name).toBe('Arcane Signet');
    expect(entries[2].query.condition).toBe('NM');
    expect(entries[2].query.collectorNumber).toBe('267');
    expect(entries[3].query).toMatchObject({
      name: 'Llanowar Elves',
      setCode: null,
      collectorNumber: null,
    });
  });

  it('keeps double-faced Card names intact', () => {
    const [entry] = parsePlaintext('1 Delver of Secrets // Insectile Aberration (ISD) 51');

    expect(entry.query.name).toBe('Delver of Secrets // Insectile Aberration');
    expect(entry.query.setCode).toBe('isd');
    expect(entry.query.collectorNumber).toBe('51');
  });

  it('reports a line with no Card name', () => {
    const [entry] = parsePlaintext('4 (CMR) 1');

    expect(entry.query.name).toBeNull();
    expect(entry.quantity).toBe(4);
    expect(entry.warning).toContain('no Card name');
  });
});
