<script setup lang="ts">
import type { Selection } from '../src/contract.ts'
import description from './manifest.json'
defineProps<{ selection: Selection }>()
</script>

<template>
  <section :aria-label="description.name" aria-live="polite">
    <h2>{{ selection?.title || 'Нет выделения' }}</h2>
    <p v-if="!selection">Выберите экран на холсте.</p>
    <dl v-else>
      <dt>Документ</dt><dd>{{ selection.document }}</dd>
      <dt>Экран</dt><dd>{{ selection.screen }}</dd>
      <dt>Ревизия</dt><dd>{{ selection.revision }}</dd>
    </dl>
  </section>
</template>

<style scoped>
section { font: 14px/1.5 system-ui; overflow-wrap: anywhere; color: var(--ink, CanvasText) }
h2 { font-size: 18px; margin: 0 }
dl { display: grid; grid-template-columns: auto 1fr; gap: 8px 18px }
dt { color: var(--muted, #526071) }
dd { margin: 0 }
</style>
