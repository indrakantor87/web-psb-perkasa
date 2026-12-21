import { getSession } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { canAccessMenu, canManageFieldAssignments, canSubmitFieldProspect } from '@/lib/access'
import { FieldProspectForm } from '@/components/FieldProspectForm'
import { FieldProspectManager } from '@/components/FieldProspectManager'

export const dynamic = 'force-dynamic'

export default async function ProspectsPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const { role, position, subdivision, division } = session.user
  if (!canAccessMenu(role, 'prospects', position, subdivision, division)) redirect('/')

  const canManage = canManageFieldAssignments(role, position, subdivision, division)
  const isSales = !canManage && canSubmitFieldProspect(role)

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">
            Database Prospek
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            {canManage
              ? 'Monitoring prospek dari seluruh marketing per area penugasan.'
              : 'Input prospek hasil kunjungan lapangan sesuai area penugasan Anda.'}
          </p>
        </div>
      </div>

      {isSales ? <FieldProspectForm /> : <FieldProspectManager />}
    </div>
  )
}
