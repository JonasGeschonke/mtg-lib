// Streams Scryfall's gzipped JSONL bulk files line by line.
//
// The default_cards file is ~78 MB compressed and ~650 MB decompressed, so nothing is ever held
// in memory beyond a single line. `skip` re-reads past lines a previous run already committed,
// which is what makes an interrupted sync resumable without storing the file anywhere.

export interface JsonlLine {
  /** 1-based position of the line in the decompressed file, so checkpoints stay comparable. */
  index: number;
  line: string;
}

export interface JsonlOptions {
  /** Lines already committed by an earlier run; they are counted but not yielded. */
  skip?: number;
}

export async function* readJsonlGzip(
  source: ReadableStream<Uint8Array>,
  options: JsonlOptions = {},
): AsyncGenerator<JsonlLine> {
  const skip = options.skip ?? 0;
  // TypeScript's DOM lib types DecompressionStream's writable side as BufferSource, which does
  // not line up with ReadableStream<Uint8Array>; the runtime accepts the bytes either way.
  const decompressed = source.pipeThrough(
    new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array>,
  );
  const decoded = decompressed.pipeThrough(
    new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>,
  );
  const reader = decoded.getReader();
  let buffer = '';
  let index = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += value;
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        index += 1;
        if (index > skip) yield { index, line };
        newline = buffer.indexOf('\n');
      }
    }

    // The last line has no trailing newline.
    if (buffer.length > 0) {
      index += 1;
      if (index > skip) yield { index, line: buffer };
    }
  } catch (error) {
    throw new Error(`failed to read the compressed catalog stream: ${String(error)}`, {
      cause: error,
    });
  } finally {
    // Cancel on early exit (for example a --limit stop) so the download is not left hanging.
    reader.cancel().catch(() => undefined);
  }
}
