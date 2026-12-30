import assert from 'node:assert/strict'
import { test } from 'node:test'
import { manifest, parsePackage } from '../src/contract.ts'
import { resolvePlugins } from '../src/registry.ts'
import selection from '../example/manifest.json' with { type: 'json' }

const panel = { manifest: selection, js: 'mount()', css: '' }
const builtins = [
  ['canvas', 'canvas', 'canvas.control'],
  ['library', 'library', 'library.read'],
  ['artifacts', 'document', 'document.read'],
] as const
const services = [
  'discussions', 'tasks', 'assistants', 'backups', 'notifications', 'tools', 'lessons', 'diagnostics', 'team',
] as const

test('рабочий профиль принимает все тринадцать подтверждённых пакетов', () => {
  const packages = [
    panel,
    ...builtins.map(([key, kind, right]) => ({
      ...panel, manifest: {
        ...selection, id: 'atlas.' + key, panel: kind, permissions: [right],
        commands: [{ id: 'atlas.' + key + '.open', title: 'Открыть' }],
      },
    })),
    ...services.map(key => ({
      js: '', css: '', manifest: {
        ...selection, id: 'atlas.' + key, panel: 'service', permissions: [key + '.use'], commands: [],
      },
    })),
  ]
  const candidates = packages.map(value => {
    const description = parsePackage(JSON.stringify(value), 'catalog').manifest
    const grants = new Set(description.permissions)
    assert.deepEqual(description, value.manifest)
    return { description, grants, verified: true }
  })
  assert.equal(resolvePlugins(candidates, 'production').length, 13)
})

test('сторонние панели выделения доступны локально, привилегии штатных плагинов не наследуют', () => {
  const local = { ...selection, id: 'dev.other' }
  assert.deepEqual(parsePackage({ ...panel, manifest: local }).manifest, local)
  assert.throws(() => parsePackage({ ...panel, manifest: local }, 'catalog'))
  for (const [key, kind, right] of builtins) {
    const id = 'atlas.' + key
    const valid = { ...selection, id, panel: kind, permissions: [right], commands: [{ id: id + '.open', title: 'Открыть' }] }
    for (const change of [{ id: local.id }, { permissions: ['selection.read'] }, { panel: 'selection' },
      { dependencies: ['dev.base'] }, { commands: [] }, { commands: selection.commands }]) {
      assert.equal(manifest.safeParse({ ...valid, ...change }).success, false)
    }
    assert.equal(manifest.safeParse({ ...local, commands: valid.commands }).success, false)
  }
  assert.equal(manifest.safeParse({ ...local, dependencies: ['atlas.team'] }).success, false)
  assert.equal(manifest.safeParse({ ...local, commands: [{ id: 'atlas.team.open', title: 'Открыть' }] }).success, false)
  const dependency = { ...panel, manifest: { ...selection, dependencies: ['dev.base'] } }
  assert.deepEqual(parsePackage(dependency), dependency)
  assert.throws(() => parsePackage(dependency, 'catalog'))
})

test('службы требуют проверку хостом даже в песочнице и не содержат исполняемый код', () => {
  const description = { ...selection, id: 'atlas.team', panel: 'service', permissions: ['team.use'], commands: [] }
  const candidate = { description, grants: new Set(['team.use'] as const), verified: false }
  assert.throws(() => resolvePlugins([candidate], 'sandbox'), /не проверен/)
  assert.throws(() => resolvePlugins([{ ...candidate, verified: true, grants: new Set() }], 'sandbox'), /право/)
  assert.throws(() => parsePackage({ ...panel, manifest: description }))
  assert.throws(() => parsePackage({ manifest: description, js: '', css: ' ' }))
  for (const change of [{ panel: 'selection', permissions: ['selection.read'] }, { permissions: ['tasks.use'] },
    { id: 'atlas.unknown' }, { dependencies: ['atlas.selection'] }, { commands: selection.commands }]) {
    assert.equal(manifest.safeParse({ ...description, ...change }).success, false)
  }
})

test('входные данные проверяются строго, без обрезки заголовков и потери исходной строки', () => {
  const valid = { ...selection, version: '4294967295.0.1', name: '  👩‍💻  ' }
  assert.deepEqual(manifest.parse(valid), valid)
  for (const change of [{ api: 2 }, { dataVersion: 2 }, { dataVersion: true }, { name: '  ' }, { name: 'x\n' },
    { name: '🔥'.repeat(41) }, { name: '\ud800' }, { version: '1.4294967296.0' }, { version: '01.2.3' },
    { commands: [{ id: 'dev.cmd', title: 'a\u007f' }] }, { permissions: [] }, { verified: true }]) {
    assert.equal(manifest.safeParse({ ...selection, ...change }).success, false, JSON.stringify(change))
  }
  assert.throws(() => parsePackage({ ...panel, js: '  ' }))
  assert.throws(() => parsePackage({ ...panel, verified: true }))
  assert.throws(() => parsePackage({ ...panel, css: '\udfff' }))
  assert.throws(() => parsePackage({ ...panel, manifest: { ...selection, commands: [...selection.commands, ...selection.commands] } }))
  for (const dependencies of [[selection.id], ['atlas.canvas', 'atlas.canvas']]) {
    assert.throws(() => parsePackage({ ...panel, manifest: { ...selection, dependencies } }))
  }
})

test('файл не маскирует дубли ключей и дробные версии, содержимое кода не трактуется как JSON', () => {
  const content = { ...panel, js: 'const data = { "inner:" : "a\\b", version: 1.0e2 }' }
  const raw = JSON.stringify(content)
  assert.deepEqual(parsePackage(raw), content)
  assert.throws(() => parsePackage(raw.replace('"api":1', '"api":2,"\\u0061pi":1')), /Повтор/)
  assert.throws(() => parsePackage(raw.replace('"api":1', '"api":1e0')), /целыми/)
  assert.throws(() => parsePackage(raw.replace('"dataVersion":1', '"dataVersion":1.0')), /целыми/)
})

test('лимит 4 МиБ измеряется в байтах UTF-8 исходного пакета', () => {
  const limit = 4 * 1024 * 1024
  const input = JSON.stringify({ ...panel, css: 'я' })
  const exact = input + ' '.repeat(limit - Buffer.byteLength(input))
  assert.equal(parsePackage(exact).css, 'я')
  assert.throws(() => parsePackage(exact + ' '), /4 МиБ/)
  assert.throws(() => parsePackage({ ...panel, js: 'я'.repeat(limit / 2) }), /4 МиБ/)
})
