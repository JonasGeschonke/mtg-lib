import { buildLabelUrl, buildLocationLabel, labelSize, shortLocationId } from './label';

const LOCATION_ID = '123e4567-e89b-12d3-a456-426614174000';

describe('QR Label identity', () => {
  it('builds an absolute opaque Location URL and normalizes trailing slashes', () => {
    expect(buildLabelUrl('https://mtg.example.com/', LOCATION_ID)).toBe(
      `https://mtg.example.com/l/${LOCATION_ID}`,
    );
    expect(buildLabelUrl('http://localhost:4200', LOCATION_ID)).toBe(
      `http://localhost:4200/l/${LOCATION_ID}`,
    );
  });

  it('rejects an empty public base URL', () => {
    expect(() => buildLabelUrl('  ', LOCATION_ID)).toThrow('public base URL');
  });

  it('uses a short uppercase id for the printed label', () => {
    expect(shortLocationId(LOCATION_ID)).toBe('123E4567');
  });

  it('builds a label from the current base URL only', () => {
    const label = buildLocationLabel({ id: LOCATION_ID, name: 'Binder A' }, 'https://one.example');

    expect(label).toEqual({
      id: LOCATION_ID,
      name: 'Binder A',
      url: `https://one.example/l/${LOCATION_ID}`,
      shortId: '123E4567',
    });

    const moved = buildLocationLabel({ id: LOCATION_ID, name: 'Binder A' }, 'https://two.example');
    expect(moved.url).toBe(`https://two.example/l/${LOCATION_ID}`);
    expect(label.url).toBe(`https://one.example/l/${LOCATION_ID}`);
  });
});

describe('Label sizes', () => {
  it('falls back to the standard size for an unknown id', () => {
    expect(labelSize('standard')).toMatchObject({ widthMm: 70, heightMm: 40 });
    expect(labelSize('missing' as never)).toBe(labelSize('standard'));
  });
});
