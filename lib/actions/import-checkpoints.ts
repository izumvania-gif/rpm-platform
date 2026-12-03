'use server'

import { Prisma } from '@prisma/client'
import { getCurrentUserId } from '@/lib/current-user'
import { prisma } from '@/lib/prisma'
import { progressSchema, type ImportProgress } from '@/lib/import-kit/progress'

export async function readImportCheckpoint(key: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) return null
  const row = await prisma.productImportDraft.findUnique({
    where: { userId_key: { userId: getCurrentUserId(), key } },
  })
  if (!row) return null
  return { progress: progressSchema.parse(row.progress), revision: row.revision }
}

export async function writeImportCheckpoint(value: ImportProgress, revision: number) {
  const validated = progressSchema.safeParse(value)
  if (!validated.success || !Number.isSafeInteger(revision) || revision < 0) {
    return { ok: false as const, error: 'Проверьте поля и длину записей черновика.' }
  }
  const userId = getCurrentUserId()
  const { key, filename } = validated.data.data
  const progress = validated.data as Prisma.InputJsonObject
  const conflict = { ok: false as const, error: 'Черновик изменился в другой вкладке. Откройте сохранённую версию.' }
  try {
    if (revision === 0) {
      await prisma.productImportDraft.create({ data: { userId, key, filename, progress } })
    } else {
      const updated = await prisma.productImportDraft.updateMany({
        where: { userId, key, revision },
        data: { progress, revision: { increment: 1 } },
      })
      if (!updated.count) return conflict
    }
    return { ok: true as const, revision: revision + 1 }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return conflict
    return { ok: false as const, error: 'Не удалось сохранить черновик. Повторите действие.' }
  }
}
