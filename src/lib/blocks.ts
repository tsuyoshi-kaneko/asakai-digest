export type Block =
  | { type: 'narration'; text: string }
  | { type: 'aside'; text: string }
  | { type: 'hold' }
  | { type: 'line'; speaker: string; text: string };

/**
 * Digest body syntax. Authors write directives; the page renders components.
 *
 * :::narration / :::aside / :::line 名前 / :::hold , closed with :::
 * Text outside a directive is narration, so a forgotten marker still shows.
 * A line without a speaker name is narration too — we never invent a speaker.
 * Text inside :::hold is dropped and never rendered.
 * HTML comments are editor notes (for example, a speaker still to confirm) and are not shown.
 */
export function parseBlocks(source: string): Block[] {
  const withoutFrontmatter = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^---\n[\s\S]*?\n---\n*/, '');
  const lines = withoutFrontmatter.split('\n');
  const blocks: Block[] = [];

  let mode: 'narration' | 'aside' | 'hold' | 'line' | null = null;
  let speaker = '';
  let buf: string[] = [];

  const flush = () => {
    if (mode === null) {
      buf = [];
      return;
    }
    const text = buf.join('\n').trim();
    if (mode === 'hold') {
      blocks.push({ type: 'hold' });
    } else if (mode === 'line') {
      const name = speaker.trim();
      if (name && text) blocks.push({ type: 'line', speaker: name, text });
      else if (text) blocks.push({ type: 'narration', text });
    } else if (text) {
      blocks.push({ type: mode, text });
    }
    mode = null;
    speaker = '';
    buf = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const open = trimmed.match(/^:::(narration|aside|hold|line)(?:\s+(.*))?$/);
    if (open && (open[1] === 'narration' || open[1] === 'aside' || open[1] === 'hold' || open[1] === 'line')) {
      flush();
      mode = open[1];
      speaker = open[1] === 'line' ? (open[2] ?? '') : '';
      buf = [];
      continue;
    }
    if (trimmed === ':::') {
      flush();
      continue;
    }
    if (mode === null) {
      if (trimmed === '') continue;
      mode = 'narration';
      buf = [line];
      continue;
    }
    buf.push(line);
  }
  flush();
  return blocks;
}
