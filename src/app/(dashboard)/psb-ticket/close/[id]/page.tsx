import { getSession } from '@/lib/auth'
import { canAccessMenu, isTechnicianRole } from '@/lib/access'
import { redirect } from 'next/navigation'
import { PsbTicketCloseForm } from '@/components/PsbTicketCloseForm'

export const dynamic = 'force-dynamic'

export default async function PsbTicketClosePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const session = await getSession()
  if (!session) redirect('/login')
  if (!canAccessMenu(session.user.role, 'psb-ticket')) redirect('/')

  const { id } = await params
  const ticketId = parseInt(id, 10)
  if (!Number.isFinite(ticketId) || ticketId < 1) redirect('/psb-ticket')

  const isTroubleshoots = isTechnicianRole(session.user.role)

  return (
    <div className={isTroubleshoots ? 'space-y-4' : 'space-y-6'}>
      {!isTroubleshoots && (
        <div className="flex flex-col md:flex-row md:items-center md:justify-between">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Close Ticket PSB</h1>
        </div>
      )}
      <PsbTicketCloseForm ticketId={ticketId} />
    </div>
  )
}
