import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { webkit } from 'playwright'
import { z } from 'zod'
import { manifest, message } from '../src/contract.ts'
import example from '../example/manifest.json' with { type: 'json' }

function artifact(file: string): unknown {
  return JSON.parse(readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8'))
}

test('манифест и схемы соответствуют исходному контракту', () => {
  assert.deepEqual(manifest.parse(artifact('manifest.json')), example)
  assert.deepEqual(artifact(example.id + '.atlasplugin'), {
    manifest: example,
    js: readFileSync('dist/panel.js', 'utf8'),
    css: readFileSync('dist/plugin.css', 'utf8'),
  })
  assert.deepEqual(artifact('manifest.schema.json'), z.toJSONSchema(manifest))
  assert.deepEqual(artifact('message.schema.json'), z.toJSONSchema(message))
})

test('WebKit загружает автономную панель и сбрасывает выбор при переподключении', async t => {
  const browser = await webkit.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 280, height: 600 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()) })
  page.on('request', request => { if (!request.url().startsWith('file:')) errors.push(request.url()) })
  await page.goto(new URL('./host.html', import.meta.url).href)
  assert.deepEqual(errors, [])

  const receive = (raw: unknown) => page.evaluate(input => window.atlasReceive(input), raw)
  const panel = page.getByRole('region', { name: example.name })
  const heading = panel.getByRole('heading')
  const command = { type: 'command', command: example.commands[0].id, request: 'inspect-1' }
  const empty = { type: 'result', request: command.request, selection: null }
  assert.equal(await heading.innerText(), 'Нет выделения')
  assert.deepEqual(await receive(command), empty)
  for (const screen of ['order', 'delivery']) {
    const selection = { document: 'demo', screen, title: screen + 'Я'.repeat(120), revision: 1 }
    assert.equal(await receive({ type: 'selection.changed', selection }), null)
    assert.equal(await heading.innerText(), selection.title)
    assert.equal(await panel.evaluate(el => el.scrollWidth <= el.clientWidth), true)
    assert.equal(await receive({ type: 'selection.changed', selection: { ...selection, html: 'private' } }), null)
    assert.deepEqual(await receive(command), { ...empty, selection })
  }
  assert.deepEqual(await receive({ ...command, command: 'other.command' }),
    { type: 'error', request: command.request, code: 'unknown-command' })
  await page.evaluate(() => window.atlasDispose())
  assert.equal(await panel.count(), 0)
  assert.equal(await receive(command), null)
  await page.addScriptTag({ url: '../dist/panel.js' })
  assert.equal(await heading.innerText(), 'Нет выделения')
  assert.deepEqual(await receive(command), empty)
  assert.deepEqual(errors, [])
})
