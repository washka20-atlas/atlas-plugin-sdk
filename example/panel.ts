import './csp.ts'
import { ZodError } from 'zod'
import type { Message } from '../src/contract.ts'
import { mount } from './plugin.ts'

declare global {
  interface Window {
    atlasReceive(input: unknown): Message | null
    atlasDispose(): void
  }
}

const element = document.getElementById('panel')
if (!element) throw new Error('В странице хоста отсутствует #panel')

const panel = mount(element)
window.atlasReceive = input => {
  try {
    return panel.receive(input) ?? null
  } catch (error) {
    if (error instanceof ZodError) return null
    throw error
  }
}
window.atlasDispose = panel.dispose
