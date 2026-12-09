import { MobileHome } from '@/components/MobileHome'
import { NocDashboard } from '@/components/NocDashboard'
import { getSession } from '@/lib/auth'
import { normalizeRole } from '@/lib/access'
import { redirect } from 'next/navigation'

export default async function TechnicianHomePage() {
  const session = await getSession()

  if (!session) redirect('/login')
  const userName = session.user.name ?? ''
  const userRole = session.user.role
  const isNoc = normalizeRole(userRole) === 'NOC'
  const mobileShortcuts = (
    <MobileHome
      userName={userName}
      userRole={userRole}
      position={session.user.position}
      subdivision={session.user.subdivision}
      division={session.user.division}
      statusCounts={{ total: 0, open: 0, close: 0, on_progress: 0 }}
      showPsbSummaryOverride={false}
      mobileOnly={isNoc}
    />
  )

  if (isNoc) {
    return (
      <>
        {/* Portrait (HP ≤639px) pakai tampilan mobile; landscape/desktop tampilkan dashboard penuh. */}
        <div className="mp-only-mobile-portrait">{mobileShortcuts}</div>
        <div className="mp-hide-mobile-portrait">
          <NocDashboard />
        </div>
      </>
    )
  }

  return mobileShortcuts
}
