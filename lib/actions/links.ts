'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/current-user'
import { NOT_OWNED_ERROR } from '@/lib/ownership'
import { linkedProductId, PRODUCT_LINK_ERROR } from '@/lib/product-links'
import { linkMatrixByKind, type LinkKind } from '@/lib/link-matrix'

// One toggle of one cell in a link matrix (Связи).
//
// Non-redirecting on purpose — the whole value of the grid is that ticking
// forty boxes does not cost forty navigations, so this follows the
// createXQuick convention: `{ ok }` back to the client, which holds the
// optimistic state and reverts on failure.
//
// Both records must belong to the caller. A mismatched existing link may
// still be disconnected so repair stays possible.

export async function setLink(
  kind: LinkKind,
  rowId: string,
  colId: string,
  linked: boolean
): Promise<{ ok: true } | { ok: false; error: string }> {
  const meta = linkMatrixByKind(kind)
  const userId = getCurrentUserId()

  const [rowProduct, columnProduct] = await Promise.all([
    linkedProductId(meta.rowModel, rowId, userId),
    linkedProductId(meta.colModel, colId, userId),
  ])
  if (!rowProduct || !columnProduct) return { ok: false, error: NOT_OWNED_ERROR }
  if (linked && rowProduct !== columnProduct) return { ok: false, error: PRODUCT_LINK_ERROR }

  const op = linked ? 'connect' : 'disconnect'

  switch (kind) {
    case 'segment-jtbd':
      await prisma.jTBD.update({
        where: { id: rowId },
        data: { segments: { [op]: { id: colId } } },
      })
      break
    case 'jtbd-feature':
      await prisma.feature.update({
        where: { id: rowId },
        data: { jtbds: { [op]: { id: colId } } },
      })
      break
    case 'feature-rtb':
      await prisma.feature.update({
        where: { id: rowId },
        data: { rtbs: { [op]: { id: colId } } },
      })
      break
    case 'hypothesis-feature':
      await prisma.feature.update({
        where: { id: rowId },
        data: { hypotheses: { [op]: { id: colId } } },
      })
      break
  }

  // Everything that counts attachments rather than rows.
  revalidatePath('/jtbd')
  revalidatePath('/features')
  revalidatePath('/marketing')
  revalidatePath('/segments')
  revalidatePath('/hypotheses')
  revalidatePath('/reports/gaps')
  revalidatePath('/reports/segments-jtbd')
  revalidatePath('/')
  return { ok: true }
}
