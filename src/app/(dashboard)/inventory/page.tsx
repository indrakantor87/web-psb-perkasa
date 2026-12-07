import { redirect } from 'next/navigation'
import { InventoryView } from '@/components/InventoryView'
import { getSession } from '@/lib/auth'
import { canAccessMenu } from '@/lib/access'

export const dynamic = 'force-dynamic'

export default async function InventoryPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const { role, position, subdivision, division } = session.user
  if (!canAccessMenu(role, 'inventory', position, subdivision, division)) redirect('/')

  return <InventoryView currentUserName={session.user.name} />
}
