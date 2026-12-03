import { PrismaClient } from '@prisma/client'
import { DEFAULT_USER_ID } from '../lib/current-user'

const prisma = new PrismaClient()

async function removeDemo() {
  const match = {
    userId: DEFAULT_USER_ID,
    slug: 'rutoken-clm',
    name: 'Рутокен CLM',
    description: { startsWith: 'Система централизованного управления жизненным циклом цифровых сертификатов (Certificate Lifecycle Management) для крупного энтерпрайза:' },
  }
  const product = await prisma.product.findFirst({ where: match, select: { id: true, name: true, _count: true } })
  if (!product) {
    console.log('Исходный демопродукт не найден.')
    return
  }
  console.log(product)
  if (process.argv.includes('--apply')) {
    const deleted = await prisma.product.deleteMany({ where: { ...match, id: product.id } })
    console.log('Удалено демопродуктов:', deleted.count)
  } else {
    console.log('Предпросмотр. Для удаления передайте --apply.')
  }
}

removeDemo().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
}).finally(() => prisma.$disconnect())
