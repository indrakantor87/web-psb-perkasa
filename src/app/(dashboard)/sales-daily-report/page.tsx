import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { redirect } from 'next/navigation'
import { SalesDailyReportView } from '@/components/SalesDailyReportView'

export const dynamic = 'force-dynamic'

export default async function SalesDailyReportPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (!canAccessMenu(session.user.role, 'sales-report', session.user.position, session.user.subdivision, session.user.division)) {
    redirect('/')
  }

  const readOnly = !canMutateMenu(
    session.user.role,
    'sales-report',
    session.user.position,
    session.user.subdivision,
    session.user.division
  )

  return (
    <div className="space-y-4 sm:space-y-6">
      <SalesDailyReportView readOnly={readOnly} />
    </div>
  )
}
