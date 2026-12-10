import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { applicationFiles } = require('../scripts/check-package.cjs') as {
  applicationFiles: (files: string[], dependencies: Set<string>) => void;
};
const { isPrivatePath } = require('../scripts/package-pob.cjs') as {
  isPrivatePath: (path: string) => boolean;
};
const application: string[] = require('../package.json').build.files;
const dependencies = new Set(['builder-util-runtime', 'semver']);

describe('package privacy policy', () => {
  it('accepts the app and locked runtime dependency layouts', () => {
    expect(() => applicationFiles([
      ...application,
      'node_modules/builder-util-runtime/out/CancellationToken.js',
      'node_modules/builder-util-runtime/node_modules/semver/package.json',
    ], dependencies)).not.toThrow();
  });

  it.each([
    'dist/private-build.xml',
    'dist/mcp-profile/companion.json',
    'dist/assisted-trade-session.html',
    'dist/main.js.map',
    'node_modules/builder-util-runtime/config.toml',
    'node_modules/builder-util-runtime/profile.json',
    'node_modules/unknown/index.js',
  ])('rejects unexpected application entry %s', (file) => {
    expect(() => applicationFiles([...application, file], dependencies)).toThrow('Unexpected application file');
  });

  it.each(['src/Builds/local.xml', 'src/Settings.xml', 'runtime/.env.local', 'src/config.toml', 'runtime/private.pfx'])(
    'excludes private PoB paths such as %s',
    (file) => expect(isPrivatePath(file)).toBe(true),
  );
});
