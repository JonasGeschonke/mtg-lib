import { expect, test } from 'bun:test';

import { readJsonlGzip, type JsonlLine } from './jsonl.ts';

function gzip(text: string): ReadableStream<Uint8Array> {
  return new Blob([Bun.gzipSync(new TextEncoder().encode(text))]).stream();
}

async function collect(stream: ReadableStream<Uint8Array>, skip = 0): Promise<JsonlLine[]> {
  const lines: JsonlLine[] = [];
  for await (const line of readJsonlGzip(stream, { skip })) lines.push(line);
  return lines;
}

test('decodes every JSONL line with a 1-based index', async () => {
  const lines = await collect(gzip('{"a":1}\n{"b":2}\n{"c":3}'));

  expect(lines).toEqual([
    { index: 1, line: '{"a":1}' },
    { index: 2, line: '{"b":2}' },
    { index: 3, line: '{"c":3}' },
  ]);
});

test('resumes past the checkpoint', async () => {
  const lines = await collect(gzip('{"a":1}\n{"b":2}\n{"c":3}\n'), 2);

  expect(lines).toEqual([{ index: 3, line: '{"c":3}' }]);
});

test('yields the final line without a trailing newline', async () => {
  const lines = await collect(gzip('{"a":1}'));

  expect(lines).toEqual([{ index: 1, line: '{"a":1}' }]);
});

test('reports a readable error for a stream that is not gzip', async () => {
  const stream = new Blob([new Uint8Array([1, 2, 3])]).stream();

  await expect(collect(stream)).rejects.toThrow(/compressed catalog stream/);
});
