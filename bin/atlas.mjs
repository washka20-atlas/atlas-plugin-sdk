#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, watch, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { manifest, maxPackageBytes, parsePackage } from '../src/contract.ts'
import template from '../example/manifest.json' with { type: 'json' }
import sdk from '../package.json' with { type: 'json' }

const root = resolve(import.meta.dirname, '..')
const usage = 'atlas create my-plugin | atlas dev [--native <профиль>] | atlas build | atlas check <файл.atlasplugin>'

function create(name) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Для имени используйте строчные латинские буквы, цифры и дефис.')
  const id = 'dev.' + name
  const description = manifest.parse({
    ...template, id, name, version: '0.1.0', commands: [{ ...template.commands[0], id: id + '.inspect' }],
  })
  const dir = resolve(name)
  mkdirSync(dir)
  mkdirSync(join(dir, 'example'))
  for (const file of ['index.html', 'tsconfig.json', '.gitignore']) copyFileSync(join(root, file), join(dir, file))
  for (const file of ['SelectionPanel.vue', 'csp.ts', 'dev.ts', 'panel.ts', 'plugin.ts']) {
    const source = readFileSync(join(root, 'example', file), 'utf8')
      .replaceAll('../src/contract.ts', sdk.name + '/contract')
      .replaceAll('../src/registry.ts', sdk.name + '/registry')
    writeFileSync(join(dir, 'example', file), source)
  }
  writeFileSync(join(dir, 'example/manifest.json'), JSON.stringify(description, null, 2) + '\n')
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name, version: description.version, private: true, type: 'module',
    scripts: { dev: 'atlas dev', build: 'atlas build', check: 'atlas check' },
    dependencies: { [sdk.name]: 'file:' + relative(dir, root), ...sdk.dependencies },
    devDependencies: { '@types/node': sdk.devDependencies['@types/node'] },
  }, null, 2) + '\n')
  console.log(`Создан ${id}. Запустите cd ${name} && npm install --install-links=false && npm run dev`)
}

function native(profile) {
  const dir = realpathSync(profile)
  const registry = join(dir, 'Plugins.test.sqlite3')
  if (!/^\/private\/(tmp|var\/folders)\//.test(dir) || !lstatSync(registry, { throwIfNoEntry: false })?.isFile()) {
    throw Error('Сначала откройте «Плагины» в тестовом профиле Атласа.')
  }
  const catalog = join(dir, 'PluginCatalog')
  mkdirSync(catalog, { recursive: true, mode: 0o700 })
  const identity = () => manifest.parse(JSON.parse(readFileSync('example/manifest.json', 'utf8'))).id
  const id = identity()
  const file = id + '.atlasplugin'
  const target = join(catalog, file)
  function rebuild() {
    try {
      execFileSync(process.execPath, [process.argv[1], 'build'], { stdio: 'inherit' })
      const raw = readFileSync(join('dist', file), 'utf8')
      if (identity() !== id || parsePackage(raw).manifest.id !== id || !lstatSync(registry).isFile() ||
          realpathSync(catalog) !== catalog || lstatSync(target + '.sig', { throwIfNoEntry: false })) {
        throw Error('Проверьте тестовый профиль, ID и подпись пакета.')
      }
      const temp = target + '.' + process.pid
      writeFileSync(temp, raw, { flag: 'wx', mode: 0o600 })
      renameSync(temp, target)
      console.log('Передано в тестовый профиль — ' + id)
    } catch (error) {
      console.error('Панель не заменена. ' + error.message)
    }
  }
  let pending
  watch('example', { recursive: true }, () => {
    clearTimeout(pending)
    pending = setTimeout(rebuild, 150)
  })
  rebuild()
}

async function main([command, arg, ...extra]) {
  if (command === 'dev' && arg === '--native' && extra.length === 1) return native(extra[0])
  if (extra.length) throw Error(usage)
  if (!command || command === '--help') return console.log(usage)
  if (command === 'create' && arg) return create(arg)
  if (command === 'check' && arg) {
    const file = lstatSync(arg)
    if (!file.isFile() || file.size > maxPackageBytes) throw Error('Нужен обычный файл до 4 МиБ.')
    const { manifest: m } = parsePackage(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(arg)))
    console.log(`${m.id} ${m.version}. Формат корректен. Подпись проверяет Атлас.`)
    return
  }
  if (arg || !['dev', 'build'].includes(command)) throw Error(usage)
  const description = manifest.parse(JSON.parse(readFileSync('example/manifest.json', 'utf8')))
  if (description.panel !== 'selection') throw Error('Для стенда нужна панель выделения.')
  const { build, createServer } = await import('vite')
  // Локальная ссылка SDK и проект должны использовать одну копию Zod с настройками WebKit.
  const config = { configFile: join(root, 'vite.config.ts'), root: process.cwd(), resolve: { dedupe: ['zod', 'vue'] } }
  if (command === 'dev') {
    const server = await createServer({ ...config, server: { host: '127.0.0.1' } })
    await server.listen()
    server.printUrls()
    return
  }
  execFileSync(process.execPath, [join(root, 'node_modules/vue-tsc/bin/vue-tsc.js'), '--noEmit'], { stdio: 'inherit' })
  await build({ ...config, mode: 'panel' })
  await import('../schema.ts')
  console.log('Готов неподписанный пакет dist/' + description.id + '.atlasplugin')
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.code === 'EEXIST' ? 'Папка уже существует. Выберите другое имя.' : error.message)
  process.exitCode = 1
})
