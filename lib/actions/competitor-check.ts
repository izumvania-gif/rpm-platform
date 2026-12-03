'use server'

import { revalidatePath } from 'next/cache'
import { WebSearchError } from '@/lib/competitor-check/errors'
import { AiResponseError } from '@/lib/ai/json'
import { checkRequest, evidenceNote, webEvidence, type WebEvidence } from '@/lib/competitor-check/schema'
import { researchCompetitor, isCompetitorSearchConfigured } from '@/lib/competitor-check/search'
import { getCurrentUserId } from '@/lib/current-user'
import { prisma } from '@/lib/prisma'

export async function checkCompetitor(value: unknown) {
  const checked = checkRequest.safeParse(value)
  if (!checked.success) {
    return { ok: false as const, error: 'Укажите название и публичное утверждение. Если указан домен, уберите https:// и путь.' }
  }
  if (!isCompetitorSearchConfigured()) return { ok: false as const, error: 'Интернет-поиск не настроен.' }
  try {
    return { ok: true as const, evidence: await researchCompetitor(checked.data) }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return { ok: false as const, error: error instanceof AiResponseError || error instanceof WebSearchError
      ? message : 'Не удалось прочитать источники или получить ответ ИИ. Можно повторить проверку.' }
  }
}

export async function saveCompetitorCheck(id: string, value: WebEvidence) {
  const checked = webEvidence.safeParse(value)
  if (!checked.success) return { ok: false as const, error: 'Результат проверки недоступен.' }
  const evidence = checked.data
  const saved = await prisma.$transaction(async tx => {
    const update = await tx.competitor.updateMany({
      where: { id, userId: getCurrentUserId(), name: evidence.name },
      data: { lastCheckedAt: new Date() },
    })
    if (!update.count) return false
    const note = evidenceNote(evidence)
    const existing = await tx.competitorNewsItem.findFirst({
      where: { competitorId: id, url: evidence.url, note },
      select: { id: true },
    })
    if (!existing) await tx.competitorNewsItem.create({ data: {
      competitorId: id, title: 'Проверка · ' + evidence.title, url: evidence.url, note,
      date: new Date(evidence.checkedAt),
    } })
    return true
  })
  if (!saved) return { ok: false as const, error: 'Запись изменилась. Откройте карточку заново.' }
  revalidatePath('/competitors/' + id)
  revalidatePath('/competitors')
  return { ok: true as const }
}
