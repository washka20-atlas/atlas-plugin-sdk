interface Lifecycle {
  readonly signal: AbortSignal
  onCleanup(cleanup: () => void): void
}

interface Panel extends Lifecycle {
  receive(input: unknown): boolean
  mount(root: HTMLElement | null | false): boolean
  dispose(): void
}

interface PanelOptions<T> {
  schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } }
  receive(value: T): void
  mount(root: HTMLElement, lifecycle: Lifecycle): void
}

/** Хост может прислать состояние до появления DOM. После dispose нужен новый экземпляр. */
export function createPanel<T>(options: PanelOptions<T>): Panel {
  const controller = new AbortController()
  const { signal } = controller
  let mounted = false
  function onCleanup(cleanup: () => void): void {
    if (signal.aborted) cleanup()
    else signal.addEventListener('abort', cleanup, { once: true })
  }
  return {
    signal,
    onCleanup,
    receive(input) {
      if (signal.aborted) return false
      const state = options.schema.safeParse(input)
      if (!state.success) return false
      options.receive(state.data)
      return true
    },
    mount(root) {
      if (!root || mounted || signal.aborted) return false
      mounted = true
      try {
        options.mount(root, { signal, onCleanup })
        return true
      } catch (error) {
        controller.abort()
        throw error
      }
    },
    dispose() { controller.abort() },
  }
}
