import { manifest, type Manifest, type Permission } from './contract.ts'

export interface Candidate {
  description: unknown
  // Supplied by the host after verification, never read from the package.
  verified: boolean
  grants: ReadonlySet<Permission>
}

export function resolvePlugins(candidates: Candidate[], profile: 'sandbox' | 'production'): Manifest[] {
  const plugins = new Map<string, Manifest>()
  const commands = new Set<string>()
  for (const candidate of candidates) {
    const plugin = manifest.parse(candidate.description)
    if ((profile !== 'sandbox' || plugin.panel === 'service') && candidate.verified !== true) throw Error('Пакет не проверен')
    if (plugins.has(plugin.id)) throw Error('Повтор ID плагина ' + plugin.id)
    for (const grant of plugin.permissions) {
      if (!candidate.grants.has(grant)) throw Error('Не выдано право ' + grant)
    }
    for (const command of plugin.commands) {
      if (commands.has(command.id)) throw Error('Конфликт команд ' + command.id)
      commands.add(command.id)
    }
    plugins.set(plugin.id, plugin)
  }
  const ordered: Manifest[] = []
  const active = new Set<string>()
  const seen = new Set<string>()
  function visit(id: string): void {
    if (seen.has(id)) return
    if (active.has(id)) throw Error('Цикл зависимостей ' + id)
    const plugin = plugins.get(id)
    if (!plugin) throw Error('Нет зависимости ' + id)
    active.add(id)
    for (const dependency of plugin.dependencies) visit(dependency)
    active.delete(id)
    seen.add(id)
    ordered.push(plugin)
  }
  for (const id of plugins.keys()) visit(id)
  return ordered
}
