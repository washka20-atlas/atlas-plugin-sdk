import { z } from 'zod'

const id = z.string().regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/).max(100)
const key = z.string().min(1).max(256)
const permission = z.enum(['selection.read', 'document.read'])
export const manifest = z.strictObject({
  id,
  name: z.string().trim().min(1).max(80),
  version: z.string().regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/),
  api: z.literal(1),
  dataVersion: z.int().positive(),
  permissions: z.array(permission),
  dependencies: z.array(id).max(32),
  commands: z.array(z.strictObject({ id, title: z.string().trim().min(1).max(100) })).max(64),
  panel: z.enum(['selection', 'document']),
})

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
