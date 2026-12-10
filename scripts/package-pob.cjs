const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

const enginePath = 'vendor/PathOfBuilding-PoE2';

function isPrivatePath(path) {
  return /(?:^|\/)(?:\.env(?:\.[^/]+)?|\.git[^/]*|\.codex|\.aws|builds|profiles?|(?:credentials?|secrets?|tokens?)(?:[-_.][^/]+)?|companion\.json|settings\.xml|config\.toml|last-item\.json)(?:\/|$)|\.(?:xml|toml|pem|pfx|p12|key|log|bak|ini)$/i.test(path);
}

function engineFiles(root) {
  const cwd = join(root, enginePath);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(git('status', '--porcelain', '--untracked-files=no').trim(), '', 'The PoB engine has tracked local changes');
  const files = git('ls-files', '-z', '--', 'src', 'runtime', 'LICENSE.md').split('\0').filter(Boolean)
    .filter((name) => !isPrivatePath(name) && !/^src\/TreeData\/.*\.(?:png|jpg|zst)$/i.test(name) && !/^runtime\/.*\.exe$/i.test(name));
  assert.ok(files.includes('runtime/lua51.dll') && files.includes('src/HeadlessWrapper.lua'), 'PoB runtime and wrapper are required');
  return files;
}

// Each tracked, reviewed input becomes an exact file mapping. User-generated files in
// the engine directory are outside the list even when they have a runtime extension.
async function beforePack({ packager }) {
  assert.ok(!packager.config.extraResources?.length, 'PoB is the only supported extra resource mapping');
  packager.config.extraResources = [{
    from: enginePath,
    to: 'pob',
    filter: engineFiles(packager.projectDir).map((name) => name.replace(/([*?{}\[\]()+!])/g, '[$1]')),
  }];
}

module.exports = beforePack;
module.exports.engineFiles = engineFiles;
module.exports.isPrivatePath = isPrivatePath;
