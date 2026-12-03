import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { DEFAULT_USER_ID } from '@/lib/current-user'

const products = [
  { slug: 'pilot-atlas', name: 'Атлас (демо)', segment: 'Сервисные команды', task: 'Назначить заявку дежурному', feature: 'Очередь заявок', extension: 'Правила распределения', quote: 'Мы теряем заявки, когда вручную ищем свободного дежурного.' },
  { slug: 'pilot-beacon', name: 'Маяк (демо)', segment: 'Команды эксплуатации', task: 'Найти причину сбоя', feature: 'Журнал инцидентов', extension: 'Связь событий с релизом', quote: 'Поиск причины занимает дольше, если журнал событий ведётся в нескольких местах.' },
] as const

async function main() {
  const passwordHash = await hash(randomUUID(), 10)
  await prisma.$transaction(async (tx) => {
    const { id: userId } = await tx.user.upsert({
      where: { id: DEFAULT_USER_ID },
      update: {},
      create: { id: DEFAULT_USER_ID, email: 'pilot@example.invalid', passwordHash },
    })

    let department = await tx.department.findFirst({ where: { userId, name: 'Пилот (демо)' } })
    for (const sample of products) {
      if (await tx.product.findUnique({ where: { slug: sample.slug } })) continue
      department ??= await tx.department.create({ data: { userId, name: 'Пилот (демо)' } })
      const owner = await tx.person.create({ data: { userId, name: `PM — ${sample.name}`, role: 'Продакт-менеджер', skills: [] } })
      const { id: productId } = await tx.product.create({
        data: { userId, slug: sample.slug, name: sample.name, description: `Вымышленный продукт. Задача клиента — ${sample.task.toLowerCase()}.`, ownerId: owner.id, departmentId: department.id },
      })
      await tx.productTeamMember.create({ data: { productId, personId: owner.id } })
      const refs = { userId, productId }
      const segment = await tx.segment.create({ data: { ...refs, name: sample.segment, slug: 'demo-segment', color: '#3B82F6', tags: [] } })
      const jtbd = await tx.jTBD.create({ data: { ...refs, title: sample.task, category: 'Операции', segments: { connect: { id: segment.id } } } })
      const conversation = await tx.conversation.create({ data: { ...refs, title: 'Демо-интервью', transcript: sample.quote, segmentId: segment.id, tags: [] } })
      const hypothesis = await tx.hypothesis.create({
        data: {
          ...refs, statement: `Если улучшить «${sample.feature}», время до результата сократится.`,
          validationCriterion: 'В трёх повторных интервью подтвердить экономию не менее 15 минут.',
          status: 'IN_REVIEW', statusChanges: { create: { status: 'IN_REVIEW' } },
          segmentId: segment.id, jtbdId: jtbd.id, tags: [],
        },
      })
      await tx.insight.create({
        data: { ...refs, text: sample.quote, conversationId: conversation.id, hypothesisId: hypothesis.id, segmentId: segment.id, jtbdId: jtbd.id, stance: 'SUPPORTS', tags: [] },
      })
      const feature = await tx.feature.create({
        data: { ...refs, name: sample.feature, availability: 'AVAILABLE', jtbds: { connect: { id: jtbd.id } }, hypotheses: { connect: { id: hypothesis.id } } },
      })
      await tx.roadmapItem.create({ data: { ...refs, title: sample.extension, featureId: feature.id, jtbdId: jtbd.id, ownerId: owner.id } })
      await tx.process.create({
        data: { productId, title: 'Разбор клиентских сигналов', steps: { create: { title: 'Сверить инсайт с гипотезой', x: 0, y: 0, assignedPersonId: owner.id } } },
      })
    }
  })
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
