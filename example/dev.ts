import { resolvePlugins } from '../src/registry.ts'
import { message } from '../src/contract.ts'
import description from './manifest.json'
import { mount } from './plugin.ts'

const enabled = document.querySelector<HTMLInputElement>('#enabled')!
const selection = document.querySelector<HTMLSelectElement>('#selection')!
const panel = document.querySelector<HTMLElement>('#panel')!
const command = document.querySelector<HTMLButtonElement>('#inspect')!
const result = document.querySelector<HTMLOutputElement>('#result')!
const [plugin] = resolvePlugins([{description, verified:false, grants:new Set(['selection.read'])}], 'sandbox')
let instance: ReturnType<typeof mount> | undefined

function publish(): void {
  result.value = ''
  instance?.receive({
    type: 'selection.changed',
    selection: selection.value ? {
      document: 'demo', screen: selection.value, title: selection.selectedOptions[0].text, revision: 1,
    } : null,
  })
}

function toggle(): void {
  instance?.dispose()
  instance = enabled.checked ? mount(panel) : undefined
  panel.hidden = !instance
  command.disabled = !instance
  publish()
}

selection.onchange = publish
enabled.onchange = toggle
command.textContent = plugin.commands[0].title
command.onclick = () => {
  const reply = message.parse(instance?.receive({
    type: 'command', command: plugin.commands[0].id, request: crypto.randomUUID(),
  }))
  result.value = reply.type === 'result' ? reply.selection?.title ?? 'Нет выделения' : 'Команда недоступна'
}
toggle()
