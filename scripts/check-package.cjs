const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readdirSync, readFileSync, existsSync } = require('node:fs');
const { join, resolve, sep } = require('node:path');
const { getRawHeader, extractFile } = require('@electron/asar');
const { engineFiles, isPrivatePath } = require('./package-pob.cjs');

const root = resolve(__dirname, '..');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const checksum = (data) => createHash('sha256').update(data).digest('hex');
const expectedApp = new Set([
  'package.json', 'dist/main.js', 'dist/preload.js', 'dist/engine.js', 'dist/mcp.js',
  'dist/app.js', 'dist/overlay.js', 'dist/bridge.lua', 'dist/app.html', 'dist/overlay.html',
  'dist/base.css', 'dist/app.css', 'dist/overlay.css',
]);
const electronFiles = new Set([
  'chrome_100_percent.pak', 'chrome_200_percent.pak', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll',
  'electron_wer.dll', 'ffmpeg.dll', 'icudtl.dat', 'LICENSE.electron.txt', 'LICENSES.chromium.html',
  'resources.pak', 'snapshot_blob.bin', 'v8_context_snapshot.bin', 'version',
  'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll',
]);

function applicationFiles(entries, dependencies) {
  for (const name of entries) {
    if (expectedApp.has(name)) continue;
    const dependency = name.match(/^(?:node_modules\/(?:@[^/]+\/)?[^/]+\/)*node_modules\/((?:@[^/]+\/)?[^/]+)\/(.+)$/);
    assert.ok(dependency && dependencies.has(dependency[1]) && !isPrivatePath(name)
      && (!/\.(?:json|ya?ml|html?)$/i.test(name) || dependency[2] === 'package.json')
      && !/(?:^|\/)[^/]*(?:assisted-trade|mcp-profile|companion)[^/]*(?:\/|$)/i.test(dependency?.[2] ?? ''),
    'Unexpected application file: ' + name);
  }
  for (const name of expectedApp) assert.ok(entries.includes(name), 'Missing application file: ' + name);
}

function diskFiles(folder, prefix = '') {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const name = prefix + entry.name;
    assert.ok(entry.isFile() || entry.isDirectory(), 'Unexpected filesystem entry: ' + name);
    return entry.isDirectory() ? diskFiles(join(folder, entry.name), name + '/') : [name];
  });
}

function archivedFiles(files, prefix = '') {
  return Object.entries(files).flatMap(([base, entry]) => {
    const name = prefix + base;
    assert.ok(!entry.link, 'ASAR links are not allowed: ' + name);
    return entry.files ? archivedFiles(entry.files, name + '/') : [{ name, unpacked: !!entry.unpacked }];
  });
}

function validate(appOutDir, projectDir = root) {
  const resources = join(appOutDir, 'resources');
  const archive = join(resources, 'app.asar');
  const allowedResources = new Set(['app.asar', 'app.asar.unpacked', 'pob', 'app-update.yml', 'elevate.exe']);
  const { productName } = readJson(join(projectDir, 'package.json'));
  for (const entry of readdirSync(appOutDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      assert.ok(entry.name === 'resources' || entry.name === 'locales', 'Unexpected package directory: ' + entry.name);
    } else {
      assert.ok(entry.isFile() && (electronFiles.has(entry.name) || entry.name === productName + '.exe'), 'Unexpected package file: ' + entry.name);
    }
  }
  for (const name of diskFiles(join(appOutDir, 'locales'))) assert.match(name, /^[a-zA-Z0-9-]+\.pak$/);
  for (const name of readdirSync(resources)) assert.ok(allowedResources.has(name), 'Unexpected resource: ' + name);
  const lock = readJson(join(projectDir, 'package-lock.json'));
  const dependencies = new Map();
  for (const [location, meta] of Object.entries(lock.packages)) {
    if (!location.startsWith('node_modules/') || meta.dev) continue;
    const name = location.split(/(?:^|\/)node_modules\//).at(-1);
    const versions = dependencies.get(name) ?? new Set();
    versions.add(meta.version);
    dependencies.set(name, versions);
  }
  const entries = archivedFiles(getRawHeader(archive).header.files);
  applicationFiles(entries.map(({ name }) => name), dependencies);
  const extract = (name) => extractFile(archive, name.replaceAll('/', sep));
  for (const { name } of entries) {
    if (!name.startsWith('node_modules/') || !name.endsWith('/package.json')) continue;
    const metadata = JSON.parse(extract(name));
    const dependency = name.slice(0, -'/package.json'.length).split(/(?:^|\/)node_modules\//).at(-1);
    assert.ok(metadata.name === dependency && dependencies.get(dependency)?.has(metadata.version), 'Unexpected dependency version: ' + name);
  }

  const unpacked = archive + '.unpacked';
  assert.deepEqual(diskFiles(unpacked).sort(), entries.filter((entry) => entry.unpacked).map(({ name }) => name).sort(),
    'Unpacked files differ from the ASAR header');
  for (const name of expectedApp) {
    if (name === 'package.json') continue; // Electron Builder rewrites package metadata.
    assert.equal(checksum(extract(name)), checksum(readFileSync(join(projectDir, name))), 'Application bytes differ: ' + name);
  }

  const expectedEngine = engineFiles(projectDir).sort();
  assert.deepEqual(diskFiles(join(resources, 'pob')).sort(), expectedEngine, 'PoB package files differ from the Git allowlist');
  for (const name of expectedEngine) {
    assert.equal(checksum(readFileSync(join(resources, 'pob', name))), checksum(readFileSync(join(projectDir, 'vendor', 'PathOfBuilding-PoE2', name))),
      'PoB package bytes differ: ' + name);
  }
  const updater = join(resources, 'app-update.yml');
  if (existsSync(updater)) assert.ok(!/(?:token|password|credential|authorization|^\s*headers)\s*:/im.test(readFileSync(updater, 'utf8')), 'Private updater configuration');
  console.log(`Package verified: ${entries.length} ASAR files, ${expectedEngine.length} PoB files`);
}

module.exports = ({ appOutDir, packager }) => validate(appOutDir, packager.projectDir);
module.exports.applicationFiles = applicationFiles;
module.exports.validate = validate;

if (require.main === module) validate(resolve(process.argv[2] ?? join(root, 'release', 'win-unpacked')));
