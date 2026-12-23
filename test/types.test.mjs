import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('strict TypeScript consumer sees typed templates, tools, refs and snapshots', () => {
  execFileSync(process.execPath, [
    fileURLToPath(import.meta.resolve('typescript/bin/tsc')),
    '--strict', '--noEmit', '--skipLibCheck', '--target', 'ES2022',
    '--module', 'NodeNext', '--jsx', 'react-jsx', 'test/types.tsx'
  ], {stdio: 'inherit'});
});
