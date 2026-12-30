import { config } from 'zod'

// До создания первой схемы Zod отключаем пробный вызов Function в WebKit.
config({ jitless: true })
