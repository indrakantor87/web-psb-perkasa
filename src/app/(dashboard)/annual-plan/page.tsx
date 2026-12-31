import { redirect } from 'next/navigation'
import { AnnualPlanView } from '@/components/AnnualPlanView'
import { getSession } from '@/lib/auth'
import { canAccessMenu, canMutateMenu } from '@/lib/access'

export const dynamic = 'force-dynamic'

export default async function AnnualPlanPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (
    !canAccessMenu(
      session.user.role,
      'annual-plan',
      session.user.position,
      session.user.subdivision,
      session.user.division
    )
  ) {
    redirect('/')
  }

  const canMutate = canMutateMenu(
    session.user.role,
    'annual-plan',
    session.user.position,
    session.user.subdivision,
    session.user.division
  )

  return <AnnualPlanView canMutate={canMutate} />
}
