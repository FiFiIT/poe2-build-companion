import assert from 'node:assert/strict';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, renameSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { deflateSync, inflateSync } from 'node:zlib';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const submodule = 'vendor/PathOfBuilding-PoE2';
const engine = join(root, submodule);
const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const version = (folder) => read(join(folder, 'manifest.xml')).match(/<Version\b[^>]*\bnumber="([^"]+)"/)?.[1];
const sourceFiles = ['Modules/CalcOffence.lua', 'Modules/CalcDefence.lua', 'Modules/CalcSetup.lua', 'Classes/PassiveTree.lua'];

function track() {
  const expected = json(join(root, 'pob-engine.json'));
  const actual = {
    repository: git(engine, 'remote', 'get-url', 'origin'),
    version: version(engine),
    commit: git(engine, 'rev-parse', 'HEAD'),
    lua51Sha256: hash(join(engine, 'runtime/lua51.dll')),
  };
  assert.deepEqual(actual, expected, 'Unexpected engine version, origin, commit or LuaJIT binary');
  assert.equal(git(root, 'ls-files', '-s', '--', submodule).split(/\s+/)[1], actual.commit, 'Stage the reviewed gitlink first');
  assert.equal(git(engine, 'status', '--porcelain', '--untracked-files=all'), '', 'Engine checkout must be clean');
  return actual;
}

async function session(entry, env, run) {
  const child = spawn(process.execPath, ['-e',
    "global.fetch = () => { throw Error('Network disabled for PoB validation'); }; require(process.argv[1]);", entry], {
    cwd: root, env: { ...process.env, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let diagnostics = '';
  child.stderr.setEncoding('utf8').on('data', (data) => { diagnostics += data; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const closed = new Promise((done) => child.once('close', done));
  let spawnError;
  child.on('error', (error) => { spawnError = error; });
  child.stdin.on('error', () => { /* An exited child is reported by the reader. */ });
  const timeout = setTimeout(() => child.kill(), 180_000);
  const next = async () => {
    const line = await lines.next();
    assert.ok(!line.done, spawnError?.message ?? 'PoB process exited or timed out before replying');
    return JSON.parse(line.value);
  };
  let id = 0;
  const request = async (data) => {
    child.stdin.write(JSON.stringify({ id: ++id, ...data }) + '\n');
    const reply = await next();
    assert.equal(reply.id, id);
    return reply;
  };
  let result;
  try {
    result = await run(request, next);
  } finally {
    child.stdin.end();
    const shutdown = setTimeout(() => child.kill(), 3000);
    await closed;
    clearTimeout(shutdown);
    clearTimeout(timeout);
  }
  return { result, missingNodes: [...diagnostics.matchAll(/missing node (\d+)/g)].map(([, node]) => node) };
}

function exportFixture(folder) {
  const code = read(join(root, 'test/fixtures/deadeye.code')).trim();
  const xml = inflateSync(Buffer.from(code, 'base64url')).toString('utf8');
  assert.match(xml, /useSecondWeaponSet="true"/);
  const cases = { fixture: xml, alternate: xml.replaceAll('useSecondWeaponSet="true"', 'useSecondWeaponSet="nil"') };
  for (const [name, content] of Object.entries(cases)) writeFileSync(join(folder, name + '.xml'), content);
  const file = join(folder, 'fixture.xml');
  writeFileSync(join(folder, 'companion.json'), JSON.stringify({
    settings: { mcp: true },
    build: { code, source: { kind: 'file', name: 'fixture', path: file }, leagueName: 'Standard' },
  }));
  return cases;
}

async function mcp(folder, cases, headless) {
  await session(join(root, 'dist/mcp.js'), { COMPANION_USER_DATA: folder }, async (request) => {
    const rpc = (method, params) => request({ jsonrpc: '2.0', method, params });
    const call = async (name, args = {}) => {
      const { result, error } = await rpc('tools/call', { name, arguments: args });
      assert.ok(result && !result.isError, error?.message ?? result?.content[0].text);
      return JSON.parse(result.content[0].text);
    };
    assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'poe2-build-companion');
    const tools = (await rpc('tools/list')).result.tools;
    assert.ok(tools.some(({ name }) => name === 'search_upgrades'));
    assert.ok((await call('list_builds')).builds.some(({ name }) => name === 'fixture'));
    await call('use_build', { name: 'fixture' });
    const character = await call('get_character');
    const baseline = await call('get_stats');
    assert.equal(character.level, 100);
    assert.equal(character.mainSkill, 'Twister');
    assert.ok(character.gear.length && character.passives.points);
    const fixture = join(folder, 'fixture.xml');
    const save = (xml) => {
      const temporary = join(folder, 'save.tmp');
      writeFileSync(temporary, xml);
      renameSync(temporary, fixture);
    };
    save(cases.alternate.replace(/(<Build\s[^>]*\blevel=")100"/, (_, prefix) => prefix + '99"'));
    const reloaded = await call('get_character');
    assert.equal(reloaded.level, 99);
    assert.notEqual(reloaded.weaponSet, character.weaponSet);
    save(cases.alternate);
    const alternate = await call('get_stats');
    for (const [name, stats] of [['fixture', baseline], ['alternate', alternate]]) {
      assert.equal(stats.mainSkill, headless[name].skill);
      for (const key of ['CombinedDPS', 'TotalEHP']) {
        assert.ok(Math.abs(stats.stats[key] - headless[name][key]) <= 0.51, name + ' MCP differs in ' + key);
      }
    }
    save(cases.fixture);
    assert.deepEqual(await call('get_stats'), baseline);

    const boots = 'Item Class: Boots\nRarity: Rare\nValidation Boots\nSekhema Sandals\nQuality: 7%\nImplicits: 0\n30% increased Movement Speed\n+50 to maximum Life';
    const helmet = 'Item Class: Helmets\nRarity: Rare\nValidation Helm\nGrinning Mask\nImplicits: 0\n+80 to maximum Life';
    const compare = await call('evaluate_item', { item_text: boots });
    assert.ok(compare.slots.some(({ slot }) => slot === 'Boots'));
    assert.equal(compare.item.quality, 7);
    const args = { slots: ['Boots', 'Helmet'], league: 'Standard', budget: 10, currency: 'divine' };
    const plan = await call('search_upgrades', args);
    assert.equal(plan.slots.length, args.slots.length);
    assert.ok(plan.slots.every((slot) => new URL(slot.searchUrl).hostname === 'www.pathofexile.com'));
    const candidates = args.slots.map((slot, index) => ({
      slot, item_text: [boots, helmet][index], price: 5, currency: 'divine', price_source: 'estimate',
    }));
    const total = await call('search_upgrades', { ...args, budget_scope: 'total', candidates });
    assert.equal(total.weaponSet, character.weaponSet);
    assert.equal(total.evaluated, 3);
    assert.ok(total.ranked.some((set) => set.action === 'keep' && set.totalPrice.amount === 0));
    assert.ok(total.ranked.some((set) => set.items.length === 2 && set.totalPrice.amount === 10));
    await call('what_if', { mods: ['+50 to maximum Life'] });
    assert.deepEqual(await call('get_stats'), baseline);
  });
}

async function snapshots(folder, names) {
  const cases = {};
  for (const name of names) {
    const file = join(folder, name + '.xml');
    const xml = read(file);
    const { result, missingNodes } = await session(join(root, 'dist/engine.js'), { POB_DIR: engine }, async (request, next) => {
      assert.ok((await next()).ready, 'Headless startup failed');
      const { result } = await request({ cmd: 'load', xml });
      assert.ok(!result.error, result.error);
      return result;
    });
    const tree = xml.match(/\btreeVersion="([\d_]+)"/)?.[1];
    assert.ok(tree);
    cases[name] = {
      xmlSha256: hash(file), tree, weaponSet: result.weaponSet, skill: result.mainSkill,
      CombinedDPS: result.stats.CombinedDPS, TotalEHP: result.stats.TotalEHP,
      missingNodes: [...new Set(missingNodes)].sort(),
    };
    for (const key of ['CombinedDPS', 'TotalEHP']) assert.ok(Number.isFinite(cases[name][key]), name + ' missing ' + key);
  }
  assert.notEqual(cases.fixture.weaponSet, cases.alternate.weaponSet, 'Fixtures must exercise different weapon sets');
  return cases;
}

function compareDesktop(folder, readingsFile, report) {
  assert.equal(version(folder), report.engine.version, 'Desktop manifest version differs');
  const desktopSource = existsSync(join(folder, 'src', 'Modules')) ? join(folder, 'src') : folder;
  const desktopDll = existsSync(join(folder, 'runtime', 'lua51.dll')) ? join(folder, 'runtime', 'lua51.dll') : join(folder, 'lua51.dll');
  assert.equal(hash(desktopDll), report.engine.lua51Sha256);
  const files = [...sourceFiles, ...Object.values(report.cases).map(({ tree }) => `TreeData/${tree}/tree.lua`)];
  for (const file of new Set(files)) assert.equal(hash(join(desktopSource, file)), hash(join(engine, 'src', file)), 'Desktop file differs: ' + file);
  const desktop = json(readingsFile);
  assert.equal(desktop.commit, report.engine.commit, 'Desktop provenance must use the exact engine commit');
  for (const [name, headless] of Object.entries(report.cases)) {
    const row = desktop.cases[name];
    assert.equal(row?.xmlSha256, headless.xmlSha256, 'Different input XML for ' + name);
    assert.equal(row.weaponSet, headless.weaponSet, name + ' weapon set');
    assert.equal(row.skill, headless.skill, name + ' main skill');
    for (const key of ['CombinedDPS', 'TotalEHP']) {
      assert.ok(Number.isFinite(row[key]), name + ' missing desktop ' + key);
      assert.ok(Math.abs(row[key] - headless[key]) <= Math.max(0.001, Math.abs(headless[key]) * 0.001), name + ' differs in ' + key);
    }
  }
}

export async function validate(phase) {
  assert.equal(process.platform, 'win32', 'Run on Windows so native PoB regression tests are included');
  const { values } = parseArgs({ options: {
    previous: { type: 'string' }, desktop: { type: 'string' }, readings: { type: 'string' },
    'smoke-only': { type: 'boolean' },
  } });
  const identity = track();
  if (phase === 'post' && !values['smoke-only']) {
    assert.ok(values.previous && values.desktop && values.readings, 'Post-update release gate needs --previous, --desktop and --readings');
  }
  for (const command of ['npm.cmd test', 'npm.cmd run typecheck', 'npm.cmd run build']) {
    execSync(command, { cwd: root, stdio: 'inherit' });
  }
  const output = join(root, 'local-validation', 'pob-update');
  mkdirSync(output, { recursive: true });
  const folder = mkdtempSync(join(output, phase + '-'));
  const xml = exportFixture(folder);
  const cases = await snapshots(folder, Object.keys(xml));
  await mcp(folder, xml, cases);
  const report = {
    phase, engine: identity, companionHead: git(root, 'rev-parse', 'HEAD'),
    bridgeSha256: hash(join(root, 'src/engine/bridge.lua')),
    nodeVersion: process.version, architecture: process.arch, cases, desktopVerified: false,
  };
  const previous = values.previous && json(resolve(values.previous));
  if (previous) {
    report.newMissingNodes = Object.fromEntries(Object.entries(cases).map(([name, data]) =>
      [name, data.missingNodes.filter((id) => !previous.cases[name]?.missingNodes.includes(id))]));
  }
  const reportFile = join(folder, 'report.json');
  writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  console.log('Raport: ' + reportFile);
  if (values.desktop || values.readings) {
    assert.ok(values.desktop && values.readings, 'Provide both --desktop and --readings');
    compareDesktop(resolve(values.desktop), resolve(values.readings), report);
    report.desktopVerified = true;
    writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  }
  if (report.newMissingNodes) assert.ok(Object.values(report.newMissingNodes).every((list) => !list.length),
    'New passive tree warnings. Review newMissingNodes in the report before release.');
  console.log(report.desktopVerified ? 'Desktop/headless comparison passed.' : 'Only headless/MCP checks completed.');
}
