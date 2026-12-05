import { NocDailyReportView } from '@/components/NocDailyReportView'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function NocDailyReportPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (!canAccessMenu(session.user.role, 'noc-report')) redirect('/')

  return (
    <NocDailyReportView
      readOnly={
        !canMutateMenu(
          session.user.role,
          'noc-report',
          session.user.position,
          session.user.subdivision,
          session.user.division
        )
      }
    />
  )
}
