import { afterEach, expect, it, vi } from 'vitest'
import { completeJson } from '@/lib/ai/client'
import { suggestConversationInsights } from '@/lib/actions/ai-insights'
import { prisma } from '@/lib/prisma'
import { createTestProduct } from '../helpers'

vi.mock('@/lib/ai/client', () => ({ completeJson: vi.fn(), isAiConfigured: () => true }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('only returns drafts with verbatim source excerpts and leaves saving to the user', async () => {
  vi.stubEnv('AI_TRANSCRIPTS_ENABLED', 'true')
  const product = await createTestProduct()
  const transcript = 'Согласование заявки обычно занимает два дня.'
  const conversation = await prisma.conversation.create({
    data: { title: 'Вымышленное интервью', productId: product.id, userId: product.userId, transcript },
  })
  const supported = { text: 'Согласование задерживает подачу заявки.', excerpt: transcript }
  vi.mocked(completeJson).mockResolvedValueOnce({
    insights: [supported, { text: 'Недостоверный инсайт', excerpt: 'Согласование занимает месяц.' }],
  })

  expect(await suggestConversationInsights(conversation.id)).toEqual({ ok: true, drafts: [supported] })
  expect(await prisma.insight.count({ where: { conversationId: conversation.id } })).toBe(0)
})

it('does not send data when transcript suggestions are disabled', async () => {
  vi.stubEnv('AI_TRANSCRIPTS_ENABLED', 'false')
  expect(await suggestConversationInsights('unused')).toMatchObject({ ok: false })
  expect(completeJson).not.toHaveBeenCalled()
})
