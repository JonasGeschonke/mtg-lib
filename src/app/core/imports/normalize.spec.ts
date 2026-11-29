import {
  binderLocationType,
  normalizeCondition,
  normalizeCurrency,
  normalizeFinish,
  normalizeLanguage,
  parsePrice,
  parseProxy,
  parseQuantity,
  splitBinderPath,
} from './normalize';

describe('normalizeFinish', () => {
  it('maps ManaBox and boolean finish values', () => {
    expect(normalizeFinish('normal')).toBe('nonfoil');
    expect(normalizeFinish('Foil')).toBe('foil');
    expect(normalizeFinish('etched')).toBe('etched');
    expect(normalizeFinish('true')).toBe('foil');
    expect(normalizeFinish('false')).toBe('nonfoil');
  });

  it('returns null for an unknown value so the review can flag it', () => {
    expect(normalizeFinish('sparkly')).toBeNull();
    expect(normalizeFinish('')).toBeNull();
  });
});

describe('normalizeCondition', () => {
  it('maps industry shorthand and written grades', () => {
    expect(normalizeCondition('NM')).toBe('NM');
    expect(normalizeCondition('Near Mint')).toBe('NM');
    expect(normalizeCondition('lightly_played')).toBe('LP');
    expect(normalizeCondition('Moderately Played')).toBe('MP');
    expect(normalizeCondition('heavily played')).toBe('HP');
    expect(normalizeCondition('Damaged')).toBe('DMG');
  });

  it('returns null for unknown grades', () => {
    expect(normalizeCondition('perfect')).toBeNull();
  });
});

describe('normalizeLanguage', () => {
  it('maps language names and keeps short codes', () => {
    expect(normalizeLanguage('English')).toBe('en');
    expect(normalizeLanguage('JAPANESE')).toBe('ja');
    expect(normalizeLanguage('de')).toBe('de');
    expect(normalizeLanguage('zhs')).toBe('zhs');
  });

  it('rejects names it cannot map', () => {
    expect(normalizeLanguage('Klingon')).toBeNull();
  });
});

describe('parseProxy', () => {
  it('accepts the loose true and false values exports use', () => {
    expect(parseProxy('yes')).toBe(true);
    expect(parseProxy('TRUE')).toBe(true);
    expect(parseProxy('proxy')).toBe(true);
    expect(parseProxy('no')).toBe(false);
    expect(parseProxy('')).toBe(false);
    expect(parseProxy(null)).toBe(false);
  });
});

describe('parseQuantity', () => {
  it('defaults to one and clamps absurd values', () => {
    expect(parseQuantity('')).toBe(1);
    expect(parseQuantity('0')).toBe(1);
    expect(parseQuantity('4')).toBe(4);
    expect(parseQuantity('5000')).toBe(1000);
  });
});

describe('purchase data', () => {
  it('parses prices with symbols and thousands separators', () => {
    expect(parsePrice('€1,234.50')).toBe(1234.5);
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('-2')).toBeNull();
  });

  it('normalises three-letter currencies only', () => {
    expect(normalizeCurrency(' eur ')).toBe('EUR');
    expect(normalizeCurrency('euro')).toBeNull();
  });
});

describe('binder paths', () => {
  it('splits folder separators into Location segments', () => {
    expect(splitBinderPath('Trade / Binder A')).toEqual(['Trade', 'Binder A']);
    expect(splitBinderPath('Box > Blue')).toEqual(['Box', 'Blue']);
    expect(splitBinderPath('')).toBeNull();
  });

  it('maps known binder types and falls back to other', () => {
    expect(binderLocationType('Binder')).toBe('binder');
    expect(binderLocationType('box')).toBe('box');
    expect(binderLocationType('shelf')).toBe('other');
  });
});
