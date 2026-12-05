import { redirect } from 'next/navigation'
import { CsDailyReportView } from '@/components/CsDailyReportView'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'

export const dynamic = 'force-dynamic'

export default async function CsReportPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (!canAccessMenu(session.user.role, 'cs-report')) redirect('/')

  return (
    <CsDailyReportView
      readOnly={
        !canMutateMenu(
          session.user.role,
          'cs-report',
          session.user.position,
          session.user.subdivision,
          session.user.division
        )
      }
    />
  )
}
