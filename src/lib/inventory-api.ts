import { NextResponse } from 'next/server'
import { getSession, type SessionUser } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { ensureInventorySchemaOnce } from '@/lib/inventory-schema'

/** Hasil pemeriksaan sesi & hak akses modul Inventory. */
export type InventoryGuard =
  | { ok: true; user: SessionUser; canMutate: boolean }
  | { ok: false; response: NextResponse }

/**
 * Memastikan pemanggil memiliki akses modul Inventory.
 * `mode` menentukan apakah kebutuhan bersifat baca atau ubah.
 */
export async function guardInventory(mode: 'read' | 'mutate' = 'read'): Promise<InventoryGuard> {
  const session = await getSession()
  if (!session) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const { role, position, subdivision, division } = session.user
  const hasAccess = canAccessMenu(role, 'inventory', position, subdivision, division)
  if (!hasAccess) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Tidak memiliki akses ke modul Inventory.' }, { status: 403 }),
    }
  }

  const canMutate = canMutateMenu(role, 'inventory', position, subdivision, division)
  if (mode === 'mutate' && !canMutate) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Hanya GA Inventory yang dapat mengubah data.' }, { status: 403 }),
    }
  }

  await ensureInventorySchemaOnce()
  return { ok: true, user: session.user, canMutate }
}

export function inventoryErrorResponse(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback
  return NextResponse.json({ error: message }, { status: 500 })
}
