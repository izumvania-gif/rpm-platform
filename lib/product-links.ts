import { prisma } from '@/lib/prisma'

const productRecords = {
  jtbd: (id: string, userId: string) =>
    prisma.jTBD.findFirst({ where: { id, userId }, select: { productId: true } }),
  segment: (id: string, userId: string) =>
    prisma.segment.findFirst({ where: { id, userId }, select: { productId: true } }),
  research: (id: string, userId: string) =>
    prisma.research.findFirst({ where: { id, userId }, select: { productId: true } }),
  feature: (id: string, userId: string) =>
    prisma.feature.findFirst({ where: { id, userId }, select: { productId: true } }),
  rtb: (id: string, userId: string) =>
    prisma.rTB.findFirst({ where: { id, userId }, select: { productId: true } }),
  hypothesis: (id: string, userId: string) =>
    prisma.hypothesis.findFirst({ where: { id, userId }, select: { productId: true } }),
}

type ProductRecord = keyof typeof productRecords

export const PRODUCT_LINK_ERROR = 'Связанные записи должны принадлежать выбранному продукту'

export async function linkedProductId(model: ProductRecord, id: string, userId: string) {
  const record = await productRecords[model](id, userId)
  return record?.productId
}

export async function validProductLinks(
  productId: string,
  userId: string,
  links: readonly (readonly [ProductRecord, string | null | undefined])[]
) {
  const valid = await Promise.all(
    links.map(async ([model, id]) => !id || (await linkedProductId(model, id, userId)) === productId)
  )
  return valid.every(Boolean)
}
