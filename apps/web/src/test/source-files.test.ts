import { describe, expect, it } from 'vitest';
import { toLf, toPosix } from './source-files';

describe('source files read the same on every OS (BUG-039)', () => {
  it('gives a Windows path forward slashes and leaves a POSIX path alone', () => {
    expect(toPosix('C:\\repo\\src\\features\\admin\\Page.tsx')).toBe('C:/repo/src/features/admin/Page.tsx');
    expect(toPosix('/repo/src/App.tsx')).toBe('/repo/src/App.tsx');
  });

  it('gives CRLF text LF line endings and leaves LF text alone', () => {
    expect(toLf(':root,\r\n[data-theme]\r\n')).toBe(':root,\n[data-theme]\n');
    expect(toLf('a\nb')).toBe('a\nb');
  });
});
