import { getSession } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { canAccessMenu, canManageFieldAssignments, canSubmitFieldCheckpoint } from '@/lib/access'
import { FieldCheckpointManager } from '@/components/FieldCheckpointManager'
import { FieldCheckpointSales } from '@/components/FieldCheckpointSales'

export const dynamic = 'force-dynamic'

export default async function CheckpointPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const { role, position, subdivision, division } = session.user
  if (!canAccessMenu(role, 'checkpoint', position, subdivision, division)) redirect('/')

  const canManage = canManageFieldAssignments(role, position, subdivision, division)
  const isSales = !canManage && canSubmitFieldCheckpoint(role)

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">
          Check Point Marketing Lapangan
        </h1>
      </div>

      {isSales ? <FieldCheckpointSales /> : <FieldCheckpointManager readOnly={!canManage} />}
    </div>
  )
}
