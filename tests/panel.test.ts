import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { createPanel } from '../src/panel.ts'

const root = {} as HTMLElement
const schema = z.strictObject({ revision: z.int() })

test('состояние до mount, повторный mount и переподключение без старых подписок', () => {
  const host = new EventTarget()
  const revisions: number[] = []
  let disposed = 0
  function connect() {
    let revision = 0
    return createPanel({
      schema,
      receive(value) { revision = value.revision },
      mount(element, { signal, onCleanup }) {
        assert.equal(element, root)
        host.addEventListener('read', () => revisions.push(revision), { signal })
        onCleanup(() => disposed++)
      },
    })
  }
  const first = connect()
  const { receive, mount, dispose } = first
  assert.equal(mount(null), false)
  assert.ok(receive({ revision: 1 }))
  assert.ok(mount(root))
  assert.equal(mount(root), false)
  assert.equal(receive({ revision: 2, html: 'private' }), false)
  host.dispatchEvent(new Event('read'))
  dispose()
  dispose()
  assert.ok(first.signal.aborted)
  assert.equal(disposed, 1)
  assert.equal(receive({ revision: 2 }), false)
  assert.equal(mount(root), false)
  const second = connect()
  assert.ok(second.mount(root))
  host.dispatchEvent(new Event('read'))
  second.dispose()
  assert.deepEqual(revisions, [1, 0])
  assert.equal(disposed, 2)
})

test('ошибка при mount освобождает ресурсы, после dispose обработчики не возвращаются', () => {
  let released = 0
  const panel = createPanel({
    schema, receive() { assert.fail() },
    mount(_, { onCleanup }) {
      onCleanup(() => released++)
      throw new Error('ошибка запуска')
    },
  })
  assert.throws(() => panel.mount(root), /ошибка запуска/)
  assert.equal(released, 1)
  assert.equal(panel.receive({ revision: 1 }), false)
  panel.onCleanup(() => released++)
  assert.equal(released, 2)
})
