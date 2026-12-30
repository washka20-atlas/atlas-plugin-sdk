import { z } from 'zod'

const id = z.string().regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/).max(100)
const key = z.string().min(1).max(256)
const services = [
  'discussions', 'tasks', 'assistants', 'backups', 'notifications', 'tools', 'lessons', 'diagnostics', 'team',
] as const
const servicePermissions = services.map(name => `${name}.use` as const)
const permission = z.enum(['selection.read', 'document.read', 'canvas.control', 'library.read', ...servicePermissions] as const)
const builtins = new Map<string, readonly [string, Permission]>([
  ['atlas.artifacts', ['document', 'document.read']],
  ['atlas.canvas', ['canvas', 'canvas.control']],
  ['atlas.library', ['library', 'library.read']],
])
services.forEach((name, i) => builtins.set('atlas.' + name, ['service', servicePermissions[i]]))

// Zod считает символы, а хост ограничивает длину в кодовых единицах UTF-16.
const label = (limit: number) => z.string().max(limit).regex(/^[^\p{Cc}\p{Cs}]+$/u).regex(/\P{White_Space}/u)
  .refine(text => text.length <= limit, 'Слишком длинная строка в UTF-16')
const version = z.string().regex(/^(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})$/)
  .refine(value => value.split('.').every(part => Number(part) <= 0xffffffff), 'Версия вне диапазона u32')

export const manifest = z.strictObject({
  id,
  name: label(80),
  version,
  api: z.literal(1),
  dataVersion: z.literal(1),
  permissions: z.array(permission).length(1),
  dependencies: z.array(id).max(32),
  commands: z.array(z.strictObject({ id, title: label(100) })).max(64),
  panel: z.enum(['selection', 'document', 'canvas', 'library', 'service']),
}).refine(value => {
  const { panel, permissions, commands, dependencies } = value
  const builtin = builtins.get(value.id)
  if (builtin) {
    if (panel !== builtin[0] || permissions[0] !== builtin[1] || dependencies.length) return false
    return panel === 'service' ? !commands.length : commands.length === 1 && commands[0].id === value.id + '.open'
  }
  return panel === 'selection' && permissions[0] === 'selection.read'
    && dependencies.every(dep => builtins.get(dep)?.[0] !== 'service')
    && commands.every(cmd => !cmd.id.endsWith('.open') || !builtins.has(cmd.id.slice(0, -'.open'.length)))
}, 'Неверное право, команда или зависимость панели')

const packageSchema = z.strictObject({
  manifest,
  js: z.string().refine(value => !/\p{Cs}/u.test(value), 'Неверная строка JavaScript'),
  css: z.string().refine(value => !/\p{Cs}/u.test(value), 'Неверная строка CSS'),
})
type Package = z.infer<typeof packageSchema>
export const maxPackageBytes = 4 * 1024 * 1024

function checkSize(raw: string): void {
  if (raw.length > maxPackageBytes || new TextEncoder().encode(raw).length > maxPackageBytes) throw Error('Пакет больше 4 МиБ')
}

// JSON.parse затирает повторы полей и превращает 1.0 в 1. Rust и издатель отклоняют такие пакеты.
function checkEncoding(raw: string, pack: Package): void {
  let fields = 0
  let quoted = false
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quoted && c === '\\') i++
    else if (c === '"') quoted = !quoted
    else if (!quoted && c === ':') fields++
    else if (!quoted && (c === '.' || c === 'e' || c === 'E')) throw Error('Версии API и данных должны быть целыми')
  }
  const expected = Object.keys(pack).length + Object.keys(pack.manifest).length
    + pack.manifest.commands.reduce((count, command) => count + Object.keys(command).length, 0)
  if (fields !== expected) throw Error('Повтор поля JSON')
}

/** Для проверки точного размера файла передайте исходный JSON. Подпись проверяет хост. */
export function parsePackage(input: unknown, target: 'local' | 'catalog' = 'local'): Package {
  if (typeof input === 'string') checkSize(input)
  const pack = packageSchema.parse(typeof input === 'string' ? JSON.parse(input) : input)
  if (typeof input === 'string') checkEncoding(input, pack)
  else checkSize(JSON.stringify(pack))
  const { manifest: m, js, css } = pack
  if (m.panel === 'service') {
    if (js || css) throw Error('Служба не может содержать код или стили')
  } else if (!/\P{White_Space}/u.test(js)) throw Error('Пустой код плагина')
  if (new Set(m.commands.map(c => c.id)).size !== m.commands.length) throw Error('Конфликт команд')
  if (new Set(m.dependencies).size !== m.dependencies.length || m.dependencies.includes(m.id)) {
    throw Error('Повтор зависимости или зависимость от самого себя')
  }
  if (target === 'catalog' && [m.id, ...m.dependencies].some(key => key !== 'atlas.selection' && !builtins.has(key))) {
    throw Error('Идентификатор не допущен к публикации в каталоге')
  }
  return pack
}

const selection = z.strictObject({
  document: key,
  screen: key,
  title: z.string().max(512),
  revision: z.int().nonnegative(),
}).nullable()
export const message = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('command'), request: key, command: id }),
  z.strictObject({ type: z.literal('result'), request: key, selection }),
  z.strictObject({ type: z.literal('error'), request: key, code: z.enum(['denied', 'unknown-command', 'stale']) }),
  z.strictObject({ type: z.literal('selection.changed'), selection }),
])

export type Manifest = z.infer<typeof manifest>
export type Message = z.infer<typeof message>
export type Selection = z.infer<typeof selection>
export type Permission = z.infer<typeof permission>
