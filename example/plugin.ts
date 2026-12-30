import { createApp, h, shallowRef } from 'vue'
import { message, type Message, type Selection } from '../src/contract.ts'
import SelectionPanel from './SelectionPanel.vue'
import description from './manifest.json'

export function mount(element: HTMLElement) {
  const selection = shallowRef<Selection>(null)
  const app = createApp(() => h(SelectionPanel, { selection: selection.value }))
  app.mount(element)
  let active = true
  return {
    receive(raw: unknown): Message | undefined {
      if (!active) return
      const event = message.parse(raw)
      if (event.type === 'selection.changed') selection.value = event.selection
      if (event.type !== 'command') return
      return event.command === description.commands[0].id
        ? { type: 'result', request: event.request, selection: selection.value }
        : { type: 'error', request: event.request, code: 'unknown-command' }
    },
    dispose(): void {
      if (!active) return
      active = false
      selection.value = null
      app.unmount()
    },
  }
}
