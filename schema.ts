import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { manifest, message } from './src/contract.ts'
import example from './example/manifest.json' with { type: 'json' }

const description = manifest.parse(example)
for (const [file, value] of Object.entries({
  'manifest.json': description,
  'manifest.schema.json': z.toJSONSchema(manifest),
  'message.schema.json': z.toJSONSchema(message),
  [description.id + '.atlasplugin']: {
    manifest: description,
    js: readFileSync('dist/panel.js', 'utf8'),
    css: readFileSync('dist/plugin.css', 'utf8'),
  },
})) writeFileSync('dist/' + file, JSON.stringify(value, null, 2) + '\n')
