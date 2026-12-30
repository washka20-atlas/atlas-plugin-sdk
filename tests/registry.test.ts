import { test } from 'node:test'
import assert from 'node:assert/strict'
import { message } from '../src/contract.ts'
import { type Candidate, resolvePlugins } from '../src/registry.ts'
import example from '../example/manifest.json' with { type: 'json' }

const candidate = (description: unknown = example): Candidate => ({
  description, verified: false, grants: new Set(['selection.read']),
})

test('рабочий профиль требует подтверждения от хоста', () => {
  assert.throws(() => resolvePlugins([candidate()], 'production'), /не проверен/)
  assert.throws(() => resolvePlugins([candidate({ ...example, verified: true })], 'production'))
  assert.equal(resolvePlugins([candidate()], 'sandbox')[0].id, example.id)
  assert.equal(resolvePlugins([{ ...candidate(), verified: true }], 'production').length, 1)
})

test('несовместимость, лишнее право и совпадение команд блокируют подключение', () => {
  assert.throws(() => resolvePlugins([candidate({ ...example, api: 2 })], 'sandbox'))
  assert.throws(() => resolvePlugins([candidate({ ...example, permissions: ['document.read'] })], 'sandbox'), /право/)
  assert.throws(() => resolvePlugins([candidate(),candidate({ ...example, id: 'dev.other' })], 'sandbox'), /Конфликт/)
})

test('порядок зависимостей, цикл и отсутствующий модуль', () => {
  const first = candidate({ ...example, dependencies: ['dev.base'] })
  const base = { ...example, id: 'dev.base', commands: [] }
  assert.throws(() => resolvePlugins([first], 'sandbox'), /Нет зависимости/)
  assert.throws(() => resolvePlugins([first, candidate({ ...base, dependencies: [example.id] })], 'sandbox'), /Цикл/)
  assert.deepEqual(resolvePlugins([first, candidate(base)], 'sandbox').map(p => p.id), [base.id, example.id])
})

test('события проверяются до передачи панели', () => {
  const selection = { document: 'p', screen: 's', title: 'Выбор', revision: 1 }
  assert.ok(message.safeParse({ type: 'selection.changed', selection }).success)
  assert.ok(!message.safeParse({ type: 'selection.changed', selection:{...selection, html:'private'} }).success)
  assert.ok(!message.safeParse({ type: 'command', command: 'atlas.selection.inspect' }).success)
})
