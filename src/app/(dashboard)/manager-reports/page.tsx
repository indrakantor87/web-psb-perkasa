import { redirect } from 'next/navigation'
import { ManagerReportsView } from '@/components/ManagerReportsView'
import { getSession } from '@/lib/auth'
import { canAccessMenu } from '@/lib/access'

export const dynamic = 'force-dynamic'

export default async function ManagerReportsPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (
    !canAccessMenu(
      session.user.role,
      'manager-reports',
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    redirect('/')
  }

  return <ManagerReportsView userRole={session.user.role} />
}
