import { prisma } from '@/lib/prisma'

const related = { select: { id: true, productId: true } } as const
type LinkTarget = { id: string; productId: string }
type LinkSource = { id: string; productId: string }

async function main() {
  const [hypotheses, roadmap, features, tasks] = await Promise.all([
    prisma.hypothesis.findMany({
      select: { id: true, productId: true, jtbd: related, segment: related, research: related },
    }),
    prisma.roadmapItem.findMany({
      select: { id: true, productId: true, feature: related, jtbd: related },
    }),
    prisma.feature.findMany({
      select: { id: true, productId: true, jtbds: related, rtbs: related, hypotheses: related },
    }),
    prisma.jTBD.findMany({ select: { id: true, productId: true, segments: related } }),
  ])

  const mismatches: {
    relation: string
    source: LinkSource
    target: LinkTarget
  }[] = []
  function check(relation: string, row: LinkSource, target: LinkTarget | null) {
    if (target && target.productId !== row.productId) {
      mismatches.push({ relation, source: { id: row.id, productId: row.productId }, target })
    }
  }

  for (const row of hypotheses) {
    check('hypothesis-jtbd', row, row.jtbd)
    check('hypothesis-segment', row, row.segment)
    check('hypothesis-research', row, row.research)
  }
  for (const row of roadmap) {
    check('roadmap-feature', row, row.feature)
    check('roadmap-jtbd', row, row.jtbd)
  }
  for (const row of features) {
    for (const target of row.jtbds) check('feature-jtbd', row, target)
    for (const target of row.rtbs) check('feature-rtb', row, target)
    for (const target of row.hypotheses) check('feature-hypothesis', row, target)
  }
  for (const row of tasks) {
    for (const target of row.segments) check('jtbd-segment', row, target)
  }

  console.log(JSON.stringify({ count: mismatches.length, mismatches }, null, 2))
  if (mismatches.length) process.exitCode = 1
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
