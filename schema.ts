import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { manifest, message, parsePackage } from './src/contract.ts'

const description = manifest.parse(JSON.parse(readFileSync('example/manifest.json', 'utf8')))
for (const [file, value] of Object.entries({
  'manifest.json': description,
  'manifest.schema.json': z.toJSONSchema(manifest),
  'message.schema.json': z.toJSONSchema(message),
  [description.id + '.atlasplugin']: {
    manifest: description,
    js: readFileSync('dist/panel.js', 'utf8'),
    css: readFileSync('dist/plugin.css', 'utf8'),
  },
})) {
  const json = JSON.stringify(value, null, 2) + '\n'
  if (file.endsWith('.atlasplugin')) parsePackage(json)
  writeFileSync('dist/' + file, json)
}
