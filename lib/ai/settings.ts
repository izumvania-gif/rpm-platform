import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'

const schema = z.object({
  url: z.string().url(), token: z.string().min(1), model: z.string().min(1),
})
const settingsPath = () => join(process.cwd(), '.rpm-ai.json')

export function getAiSettings() {
  if (existsSync(settingsPath())) return schema.parse(JSON.parse(readFileSync(settingsPath(), 'utf8')))
  return {
    url: process.env.AI_API_URL || '',
    token: process.env.AI_API_TOKEN || '',
    model: process.env.AI_MODEL || '',
  }
}

export function saveAiSettings(value: z.infer<typeof schema>) {
  const parsed = schema.parse(value)
  const temporary = settingsPath() + '.' + randomUUID() + '.tmp'
  writeFileSync(temporary, JSON.stringify(parsed), { mode: 0o600 })
  renameSync(temporary, settingsPath())
}
