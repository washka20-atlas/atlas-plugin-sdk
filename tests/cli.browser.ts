import { execFileSync, spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { webkit } from 'playwright'
import { parsePackage } from '../src/contract.ts'

test('новая панель запускается на тестовой доске, собирается и отвечает на свою команду', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas sdk-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  // Глобально установленный atlas не должен скрывать ошибку в команде из README.
  const env = { ...process.env, PATH: [join(import.meta.dirname, '../bin'), dirname(process.execPath)].join(delimiter) }
  const create = (name: string) => execFileSync('atlas', ['create', name], { cwd: dir, env, stdio: 'pipe' })
  assert.throws(() => create('../outside'), /имени/)
  create('my-plugin')
  const cwd = join(dir, 'my-plugin')
  const file = join(cwd, 'example/manifest.json')
  const description = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(description.id, 'dev.my-plugin')
  assert.equal(description.version, '0.1.0')
  assert.equal(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).version, description.version)
  description.name = 'Проверка из SDK'
  description.commands[0] = { id: 'dev.my-plugin.show', title: 'Показать экран' }
  writeFileSync(file, JSON.stringify(description))
  assert.throws(() => create('my-plugin'), /уже существует/)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), description)
  execFileSync('npm', ['install', '--install-links=false', '--ignore-scripts', '--no-fund', '--no-audit', '--prefer-offline'], { cwd })
  assert.ok(lstatSync(join(cwd, 'node_modules/@washka20-atlas/atlas-plugin-sdk')).isSymbolicLink())
  const atlas = (...args: string[]) => execFileSync('atlas', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' })
  atlas('build')
  const output = 'dist/dev.my-plugin.atlasplugin'
  const raw = readFileSync(join(cwd, output), 'utf8')
  assert.deepEqual(parsePackage(raw).manifest, description)
  const checked = atlas('check', output)
  assert.match(checked, /dev\.my-plugin/)
  assert.equal(execFileSync(join(cwd, 'node_modules/.bin/atlas'), ['check', output], { cwd, encoding: 'utf8' }), checked)
  assert.throws(() => atlas('check', 'example/manifest.json'))

  const browser = await webkit.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()) })
  const dev = spawn('atlas', ['dev'], { cwd, env: { ...env, NO_COLOR: '1' } })
  t.after(() => { dev.kill() })
  const url = await new Promise<string>((resolve, reject) => {
    let log = ''
    dev.on('error', reject)
    dev.on('exit', code => reject(new Error('atlas dev ' + code + '\n' + log)))
    dev.stderr.on('data', chunk => { log += chunk })
    dev.stdout.on('data', chunk => {
      log += chunk
      const local = stripVTControlCharacters(log).match(/http:\/\/127\.0\.0\.1:\d+\//)
      if (local) resolve(local[0])
    })
  })
  await page.goto(url)
  const panel = page.getByRole('region', { name: description.name })
  assert.equal(await panel.getByRole('heading').innerText(), 'Оформление заказа')
  await page.getByRole('button', { name: description.commands[0].title }).click()
  assert.equal(await page.getByRole('status').innerText(), 'Оформление заказа')
  const renamed = 'Панель после правки'
  writeFileSync(file, JSON.stringify({ ...description, name: renamed }))
  await page.getByRole('region', { name: renamed }).waitFor()
  assert.deepEqual(errors, [])
  const host = join(cwd, 'host.html')
  writeFileSync(host, readFileSync(join(import.meta.dirname, 'host.html'), 'utf8').replaceAll('../dist/', './dist/'))
  await page.goto(pathToFileURL(host).href)
  assert.equal(await panel.getByRole('heading').innerText(), 'Нет выделения')
  assert.equal(await page.evaluate(() => window.atlasReceive({ type: 'invalid' })), null)
  const command = { type: 'command', command: description.commands[0].id, request: 'custom' }
  assert.deepEqual(await page.evaluate(data => window.atlasReceive(data), command),
    { type: 'result', selection: null, request: 'custom' })
  assert.deepEqual(errors, [])
  dev.kill()

  assert.throws(() => atlas('dev', '--native', dir), /тестовом профиле/)
  writeFileSync(join(dir, 'Plugins.test.sqlite3'), '')
  const native = spawn('atlas', ['dev', '--native', dir], { cwd, env })
  t.after(() => { native.kill() })
  const log = createInterface({ input: native.stdout })[Symbol.asyncIterator]()
  const catalog = join(dir, 'PluginCatalog', description.id + '.atlasplugin')
  async function updated(name: string) {
    const timer = setTimeout(() => native.kill(), 30_000)
    try {
      for (;;) {
        const line = await log.next()
        assert.ok(!line.done, 'atlas dev --native не передал сборку')
        if (line.value.includes('Передано в тестовый профиль')) break
      }
      assert.equal(parsePackage(readFileSync(catalog, 'utf8')).manifest.name, name)
    } finally { clearTimeout(timer) }
  }
  await updated(renamed)
  writeFileSync(file, JSON.stringify(description))
  await updated(description.name)
})
