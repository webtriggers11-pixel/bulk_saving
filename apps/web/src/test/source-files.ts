import { readFileSync } from 'node:fs';

/**
 * For tests that read the app's own source. A Windows checkout has `\` in paths and CRLF line
 * endings; a guard written for `/` and LF then fails, or worse, matches nothing and passes (BUG-039).
 */
export function toPosix(path: string): string {
  return path.replaceAll('\\', '/');
}

export function toLf(text: string): string {
  return text.replaceAll('\r\n', '\n');
}

/** A source file's text with LF line endings, whatever the checkout uses. */
export function readSource(path: string): string {
  return toLf(readFileSync(path, 'utf8'));
}
