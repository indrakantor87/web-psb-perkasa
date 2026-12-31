import { normalizeUserDivision } from '@/lib/user-division'

export type AppMenuKey =
  | 'dashboard'
  | 'input'
  | 'list'
  | 'marketing-activities'
  | 'checkpoint'
  | 'prospects'
  | 'daily-activity'
  | 'isolir'
  | 'dismantle'
  | 'odp'
  | 'jalur'
  | 'trouble-ticket'
  | 'psb-ticket'
  | 'content-calendar'
  | 'campaigns'
  | 'laporan'
  | 'cs-report'
  | 'sales-report'
  | 'noc-report'
  | 'manager-reports'
  | 'annual-plan'
  | 'inventory'
  | 'hr'
  | 'settings'

/**
 * Menu laporan harian per divisi. Hanya tim pemilik laporan yang melihat
 * tautannya, dan Manager Pemasaran & Pelayanan hanya dapat membacanya.
 */
export const REPORT_MENU_KEYS = ['cs-report', 'noc-report', 'laporan', 'sales-report'] as const

export function isReportMenu(menu: AppMenuKey) {
  return (REPORT_MENU_KEYS as readonly AppMenuKey[]).includes(menu)
}

export type AppSettingsKey =
  | 'areas'
  | 'packages'
  | 'templates'
  | 'users'
  | 'role-audit'
  | 'security-logs'
  | 'trouble-ticket'
  | 'priorities'

export type AppDivisionCode = 'ALL' | 'PENJUALAN' | 'CS_ADMIN' | 'NOC_TROUBLESHOOTS' | 'CREATOR_DIGITAL'

export const APP_ROLE_VALUES = [
  'ADMIN',
  'DEVELOPER',
  'PRIORITY',
  'CS',
  'ADMIN_CS',
  'NOC',
  'MARKETING',
  'TEKNISI',
  'TROUBLESHOOTS',
  'CREATOR_DIGITAL',
  'DISMANTLE',
  'HR',
  'FINANCE',
  'GENERAL_AFFAIR',
  'OPERASIONAL',
] as const

export function normalizeRole(role?: string | null) {
  return String(role ?? '').trim().toUpperCase()
}

export function isMarketingServiceManager(
  role?: string | null,
  position?: string | null,
  division?: string | null
) {
  const roleUpper = normalizeRole(role)
  const allowedRoles = new Set(['MARKETING', 'CS', 'ADMIN_CS', 'NOC', 'CREATOR_DIGITAL'])
  return (
    allowedRoles.has(roleUpper) &&
    String(position ?? '').trim().toLowerCase() === 'manager' &&
    normalizeUserDivision(division) === 'Pemasaran dan Pelayanan'
  )
}

export function isSalesSupervisor(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  const normalizedSubdivision = String(subdivision ?? '').trim().toLowerCase()
  return (
    normalizeRole(role) === 'MARKETING' &&
    String(position ?? '').trim().toLowerCase() === 'spv' &&
    ['marketing', 'penjualan'].includes(normalizedSubdivision) &&
    normalizeUserDivision(division) === 'Pemasaran dan Pelayanan'
  )
}

export function isReadOnlyRole(role?: string | null) {
  return normalizeRole(role) === 'PRIORITY'
}

/**
 * Sub role GA Inventory: akun role GENERAL_AFFAIR dengan sub divisi Inventory.
 * Hanya sub role ini yang boleh mengakses modul Inventory.
 */
export function isGaInventory(role?: string | null, subdivision?: string | null) {
  return (
    normalizeRole(role) === 'GENERAL_AFFAIR' &&
    String(subdivision ?? '').trim().toLowerCase() === 'inventory'
  )
}

const PRIORITY_ALLOWED_API_WRITES = new Set([
  'POST /api/auth/logout',
  'POST /api/auth/change-password',
  'POST /api/maps/resolve',
  'POST /api/push-tokens',
  'DELETE /api/push-tokens',
])

/** Role PRIORITY tetap dapat menginput Daily Activity meski umumnya hanya membaca. */
const PRIORITY_ALLOWED_API_WRITE_PREFIXES = ['/api/daily-activity']

export function isPriorityMutationBlocked(role: string | null | undefined, method: string, pathname: string) {
  if (!isReadOnlyRole(role)) return false

  const normalizedMethod = method.trim().toUpperCase()
  const normalizedPath = pathname.trim().replace(/\/+$/, '') || '/'

  if (
    ['GET', 'HEAD'].includes(normalizedMethod) &&
    normalizedPath === '/api/marketing-activities/setup-db'
  ) {
    return true
  }
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(normalizedMethod)) return false

  if (
    PRIORITY_ALLOWED_API_WRITE_PREFIXES.some(
      (prefix) => normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`)
    )
  ) {
    return false
  }

  return !PRIORITY_ALLOWED_API_WRITES.has(`${normalizedMethod} ${normalizedPath}`)
}

export function isAdminRole(role?: string | null) {
  const roleUpper = normalizeRole(role)
  return roleUpper === 'ADMIN' || roleUpper === 'DEVELOPER'
}

export function isDeveloperRole(role?: string | null) {
  return normalizeRole(role) === 'DEVELOPER'
}

export function canViewAllDataRole(role?: string | null) {
  const roleUpper = normalizeRole(role)
  return roleUpper === 'ADMIN' || roleUpper === 'DEVELOPER' || roleUpper === 'PRIORITY'
}

export function isTechnicianRole(role?: string | null) {
  return hasAnyRole(role, ['TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE'])
}

/**
 * Role yang dapat melihat seluruh karyawan (Daftar Karyawan dan absensi semua
 * karyawan). Role lain hanya boleh melihat absensi miliknya sendiri.
 */
export function canAccessHrEmployees(role?: string | null) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'PRIORITY', 'HR'])
}

export function canManageHrRecords(role?: string | null) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'HR'])
}

export function canReadFingerprintMachine(role?: string | null) {
  return isDeveloperRole(role)
}

export function canConfigureFingerprintMachine(role?: string | null) {
  return isDeveloperRole(role)
}

export function canRunAttendanceOperations(role?: string | null) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'HR'])
}

export function canManageTargetUser(actorRole?: string | null, targetRole?: string | null) {
  const actor = normalizeRole(actorRole)
  const target = normalizeRole(targetRole)
  if (actor === 'DEVELOPER') return true
  return actor === 'ADMIN' && target !== 'DEVELOPER'
}

export function normalizeDivision(division?: string | null): AppDivisionCode {
  const divisionUpper = String(division ?? '').trim().toUpperCase()
  if (
    divisionUpper === 'PENJUALAN' ||
    divisionUpper === 'CS_ADMIN' ||
    divisionUpper === 'NOC_TROUBLESHOOTS' ||
    divisionUpper === 'CREATOR_DIGITAL'
  ) {
    return divisionUpper
  }
  return 'ALL'
}

export function getDivisionFromRole(role?: string | null) {
  const roleUpper = normalizeRole(role)
  if (roleUpper === 'MARKETING') return 'PENJUALAN'
  if (roleUpper === 'CS' || roleUpper === 'ADMIN_CS') return 'CS_ADMIN'
  if (roleUpper === 'NOC' || isTechnicianRole(roleUpper)) return 'NOC_TROUBLESHOOTS'
  if (roleUpper === 'CREATOR_DIGITAL') return 'CREATOR_DIGITAL'
  return 'ALL'
}

export function getMenuDataDivision(menu: AppMenuKey, perspectiveDivision?: string | null): AppDivisionCode {
  const division = normalizeDivision(perspectiveDivision)

  switch (menu) {
    case 'input':
    case 'marketing-activities':
    case 'checkpoint':
    case 'prospects':
      return 'PENJUALAN'
    case 'list':
      if (division === 'CS_ADMIN' || division === 'NOC_TROUBLESHOOTS' || division === 'PENJUALAN') return division
      return 'PENJUALAN'
    case 'isolir':
      return division === 'NOC_TROUBLESHOOTS' ? 'NOC_TROUBLESHOOTS' : 'CS_ADMIN'
    case 'dismantle':
      return division === 'NOC_TROUBLESHOOTS' ? 'NOC_TROUBLESHOOTS' : 'CS_ADMIN'
    case 'odp':
      return 'CS_ADMIN'
    case 'jalur':
      return 'CS_ADMIN'
    case 'trouble-ticket':
      return 'NOC_TROUBLESHOOTS'
    case 'psb-ticket':
      return 'NOC_TROUBLESHOOTS'
    case 'content-calendar':
    case 'campaigns':
    case 'laporan':
      return 'CREATOR_DIGITAL'
    case 'cs-report':
      return 'CS_ADMIN'
    case 'sales-report':
      return 'PENJUALAN'
    case 'noc-report':
      return 'NOC_TROUBLESHOOTS'
    default:
      return division
  }
}

export function getMenuHref(menu: Exclude<AppMenuKey, 'dashboard' | 'settings'>, perspectiveDivision?: string | null) {
  const division = getMenuDataDivision(menu, perspectiveDivision)

  switch (menu) {
    case 'input':
      return `/input?division=${division}`
    case 'list':
      return `/list?division=${division}`
    case 'marketing-activities':
      return `/marketing-activities?division=${division}`
    case 'checkpoint':
      return '/checkpoint'
    case 'prospects':
      return '/prospects'
    case 'daily-activity':
      return '/daily-activity'
    case 'isolir':
      return `/isolir?division=${division}`
    case 'dismantle':
      return `/dismantle?division=${division}&status=OPEN`
    case 'odp':
      return `/odp?division=${division}`
    case 'jalur':
      return '/jalur'
    case 'trouble-ticket':
      return `/trouble-ticket?division=${division}`
    case 'psb-ticket':
      return '/psb-ticket'
    case 'content-calendar':
      return '/content-calendar?division=CREATOR_DIGITAL'
    case 'campaigns':
      return '/campaigns?division=CREATOR_DIGITAL'
    case 'laporan':
      return '/laporan?division=CREATOR_DIGITAL'
    case 'cs-report':
      return '/cs-report'
    case 'sales-report':
      return '/sales-daily-report'
    case 'noc-report':
      return '/noc-daily-report'
    case 'manager-reports':
      return '/manager-reports'
    case 'annual-plan':
      return '/annual-plan'
    case 'inventory':
      return '/inventory'
    case 'hr':
      return '/hr'
  }
}

export function getDefaultPathForRole(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  if (canAccessMenu(role, 'dashboard', position, subdivision, division)) return '/'

  const roleUpper = normalizeRole(role)
  const preferredMenus: AppMenuKey[] =
    roleUpper === 'CREATOR_DIGITAL'
      ? ['content-calendar', 'campaigns', 'laporan']
      : ['input', 'list', 'trouble-ticket', 'dismantle', 'content-calendar', 'hr', 'marketing-activities', 'isolir', 'odp']

  const menu = preferredMenus.find((item) => canAccessMenu(role, item, position, subdivision, division))
  if (!menu || menu === 'dashboard' || menu === 'settings') return '/profile'
  return getMenuHref(menu, getDivisionFromRole(role))
}

function menuSet(items: AppMenuKey[]) {
  return new Set<AppMenuKey>(items)
}

function settingsSet(items: AppSettingsKey[]) {
  return new Set<AppSettingsKey>(items)
}

/**
 * Daily Activity diperuntukkan untuk:
 * - Developer, Admin, Priority (selalu all access)
 * - Jabatan General Manager, Manager, SPV, Leader, PIC
 * - General Affair dengan sub divisi Legal atau Inventory
 */
export function canAccessDailyActivity(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null
): boolean {
  const roleUpper = normalizeRole(role)
  if (canViewAllDataRole(roleUpper)) return true

  if (roleUpper === 'GENERAL_AFFAIR') {
    const sub = String(subdivision ?? '').trim().toLowerCase()
    return sub === 'legal' || sub === 'inventory'
  }

  const pos = String(position ?? '').trim().toLowerCase()
  return (
    pos === 'general manager' ||
    pos === 'manager' ||
    pos === 'spv' ||
    pos === 'leader' ||
    pos === 'pic'
  )
}

function getAccessibleMenus(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  const roleUpper = normalizeRole(role)
  const daAllowed = canAccessDailyActivity(roleUpper, position, subdivision)

  let menus: Set<AppMenuKey>

  if (canViewAllDataRole(roleUpper)) {
    menus = menuSet([
      'dashboard',
      'input',
      'list',
      'marketing-activities',
      'daily-activity',
      'isolir',
      'dismantle',
      'odp',
      'jalur',
      'trouble-ticket',
      'psb-ticket',
      'content-calendar',
      'campaigns',
      'laporan',
      'cs-report',
      'sales-report',
      'noc-report',
      'hr',
      'settings',
    ])
    if (roleUpper === 'PRIORITY') {
      menus.delete('input')
      menus.delete('marketing-activities')
      menus.delete('content-calendar')
      menus.delete('campaigns')
    }
    return menus
  }

  if (roleUpper === 'HR') {
    menus = menuSet(['dashboard', 'hr', 'marketing-activities'])
  } else if (roleUpper === 'FINANCE') {
    menus = menuSet(['dashboard', 'hr', 'isolir'])
    // Manager Finance memantau pula aktivitas marketing (hanya lihat).
    if (String(position ?? '').trim().toLowerCase() === 'manager') {
      menus.add('marketing-activities')
    }
  } else if (roleUpper === 'GENERAL_AFFAIR') {
    menus = menuSet(['dashboard', 'hr'])
    // Sub role GA Inventory mendapat modul Inventory; sub role lain tidak.
    if (isGaInventory(roleUpper, subdivision)) menus.add('inventory')
  } else if (roleUpper === 'OPERASIONAL') {
    menus = menuSet(['dashboard', 'list', 'trouble-ticket', 'odp', 'dismantle', 'isolir'])
  } else if (roleUpper === 'MARKETING') {
    menus = menuSet(['input', 'list', 'marketing-activities', 'checkpoint', 'prospects', 'isolir', 'dismantle', 'odp', 'trouble-ticket', 'hr'])
  } else if (roleUpper === 'CS' || roleUpper === 'ADMIN_CS') {
    menus = menuSet(['dashboard', 'input', 'list', 'isolir', 'dismantle', 'odp', 'trouble-ticket', 'cs-report'])
  } else if (roleUpper === 'NOC') {
    menus = menuSet(['dashboard', 'list', 'dismantle', 'odp', 'jalur', 'trouble-ticket', 'noc-report'])
  } else if (roleUpper === 'CREATOR_DIGITAL') {
    menus = menuSet([
      'dashboard',
      'input',
      'list',
      'isolir',
      'dismantle',
      'odp',
      'content-calendar',
      'campaigns',
      'laporan',
    ])
  } else if (isTechnicianRole(roleUpper)) {
    // Teknisi memakai menu "Ticket PSB" (bukan "Data PSB"/list) agar tidak
    // melihat tiket global.
    menus = menuSet(['odp', 'jalur', 'trouble-ticket', 'psb-ticket', 'dismantle'])
  } else {
    menus = menuSet([])
  }

  if (daAllowed) menus.add('daily-activity')
  if (isMarketingServiceManager(roleUpper, position, division)) {
    menus.add('dashboard')
    // Manager Pemasaran & Pelayanan dapat akses List PSB (seperti CS) dan
    // Trouble Ticket (seperti NOC) tanpa memandang role dasar akun.
    menus.add('list')
    menus.add('trouble-ticket')
    // Menu laporan gabungan: membaca keempat laporan divisi (CS, NOC, Digital
    // Creator, Penjualan) hanya lewat satu menu khusus ini.
    for (const reportMenu of REPORT_MENU_KEYS) menus.add(reportMenu)
    menus.add('manager-reports')
    // Menu Rencana Tahunan (plan & monitoring) khusus Manager Pemasaran & Pelayanan.
    menus.add('annual-plan')
    menus.add('checkpoint')
    menus.add('prospects')
  }
  if (isSalesSupervisor(roleUpper, position, subdivision, division)) {
    menus.add('dashboard')
    menus.add('sales-report')
    menus.add('checkpoint')
    menus.add('prospects')
  }
  // Semua role dapat membuka halaman Absensi; cakupan datanya dibatasi ke akun
  // yang login, kecuali Developer/Priority/Admin/HR (lihat canAccessHrEmployees).
  menus.add('hr')
  return menus
}

export function canAccessMenu(
  role: string | null | undefined,
  menu: AppMenuKey,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return getAccessibleMenus(role, position, subdivision, division).has(menu)
}

export function canShowMenuInNavigation(
  role: string | null | undefined,
  menu: AppMenuKey,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  const roleUpper = normalizeRole(role)
  const isReportsManager = isMarketingServiceManager(role, position, division)

  switch (menu) {
    case 'input':
      // Manager Pemasaran & Pelayanan tidak memakai menu Input PSB.
      return !isReportsManager && canAccessMenu(role, menu, position, subdivision, division)
    case 'cs-report':
      return !isReportsManager && (roleUpper === 'CS' || roleUpper === 'ADMIN_CS')
    case 'noc-report':
      return !isReportsManager && roleUpper === 'NOC'
    case 'laporan':
      return !isReportsManager && roleUpper === 'CREATOR_DIGITAL'
    case 'sales-report':
      return !isReportsManager && isSalesSupervisor(roleUpper, position, subdivision, division)
    case 'manager-reports':
      // Menu laporan gabungan khusus Manager Pemasaran & Pelayanan.
      return isReportsManager
    case 'annual-plan':
      // Menu Rencana Tahunan hanya untuk Manager Pemasaran & Pelayanan.
      return isReportsManager
    default:
      return canAccessMenu(role, menu, position, subdivision, division)
  }
}

function getAccessibleSettingsPages(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  const roleUpper = normalizeRole(role)

  if (canViewAllDataRole(roleUpper)) {
    const settingsPages: AppSettingsKey[] = [
      'areas',
      'packages',
      'templates',
      'users',
      'trouble-ticket',
      'priorities',
    ]
    if (isDeveloperRole(roleUpper)) {
      settingsPages.push('role-audit', 'security-logs')
    }
    return settingsSet(settingsPages)
  }

  // Manager Pemasaran & Pelayanan mengelola Master Area, Master Paket,
  // Template WA, dan pengaturan Trouble Ticket. Dicek sebelum cabang NOC agar
  // akun manager berrole NOC tetap mendapat cakupan penuh.
  if (isMarketingServiceManager(roleUpper, position, division)) {
    return settingsSet(['areas', 'packages', 'templates', 'trouble-ticket'])
  }

  if (roleUpper === 'NOC') {
    return settingsSet(['trouble-ticket'])
  }

  // Master Area untuk aktivitas marketing dapat dikelola oleh SPV Penjualan.
  if (isSalesSupervisor(roleUpper, position, subdivision, division)) {
    return settingsSet(['areas'])
  }

  return settingsSet([])
}

export function canAccessSettingsPage(
  role: string | null | undefined,
  page: AppSettingsKey,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return getAccessibleSettingsPages(role, position, subdivision, division).has(page)
}

export function hasAnySettingsAccess(
  role: string | null | undefined,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return getAccessibleSettingsPages(role, position, subdivision, division).size > 0
}

export function canMutateSettingsPage(
  role: string | null | undefined,
  page: AppSettingsKey,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  const roleUpper = normalizeRole(role)

  if (isReadOnlyRole(roleUpper)) return false
  if (isAdminRole(roleUpper)) return true

  // SPV Penjualan dapat mengubah Master Area.
  if (page === 'areas' && isSalesSupervisor(roleUpper, position, subdivision, division)) {
    return true
  }

  // Manager Pemasaran & Pelayanan dapat mengubah Master Area, Master Paket,
  // Template WA, dan pengaturan Trouble Ticket.
  if (
    isMarketingServiceManager(roleUpper, position, division) &&
    (page === 'areas' || page === 'packages' || page === 'templates' || page === 'trouble-ticket')
  ) {
    return true
  }

  return false
}

export function canMutateMenu(
  role: string | null | undefined,
  menu: AppMenuKey,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  const roleUpper = normalizeRole(role)

  // Semua role yang memiliki akses Daily Activity dapat menginput aktivitasnya,
  // termasuk role yang secara umum hanya membaca (mis. PRIORITY/GM).
  if (menu === 'daily-activity') return true

  if (isReadOnlyRole(roleUpper)) return false

  // Manager Pemasaran & Pelayanan hanya boleh membaca keempat laporan divisi.
  if (isReportMenu(menu) && isMarketingServiceManager(role, position, division)) return false

  if (isAdminRole(roleUpper)) return true

  switch (menu) {
    case 'input':
      return roleUpper === 'MARKETING' || roleUpper === 'CS' || roleUpper === 'ADMIN_CS' || roleUpper === 'CREATOR_DIGITAL'
    case 'list':
      return roleUpper === 'CS' || roleUpper === 'ADMIN_CS' || roleUpper === 'NOC' || isTechnicianRole(roleUpper)
    case 'marketing-activities':
      return roleUpper === 'MARKETING'
    case 'checkpoint':
      return (
        roleUpper === 'MARKETING' ||
        isSalesSupervisor(roleUpper, position, subdivision, division) ||
        isMarketingServiceManager(roleUpper, position, division)
      )
    case 'isolir':
      return roleUpper === 'CS' || roleUpper === 'ADMIN_CS' || roleUpper === 'FINANCE'
    case 'dismantle':
      return roleUpper === 'CS' || roleUpper === 'ADMIN_CS' || roleUpper === 'NOC' || isTechnicianRole(roleUpper)
    case 'odp':
      return roleUpper === 'CS' || roleUpper === 'ADMIN_CS' || roleUpper === 'NOC' || isTechnicianRole(roleUpper)
    case 'jalur':
      return roleUpper === 'NOC' || isTechnicianRole(roleUpper)
    case 'trouble-ticket':
      return roleUpper === 'CS' || roleUpper === 'ADMIN_CS' || roleUpper === 'NOC' || isTechnicianRole(roleUpper)
    case 'psb-ticket':
      return isTechnicianRole(roleUpper)
    case 'content-calendar':
    case 'campaigns':
    case 'laporan':
      return roleUpper === 'CREATOR_DIGITAL'
    case 'cs-report':
      return roleUpper === 'CS' || roleUpper === 'ADMIN_CS'
    case 'sales-report':
      return roleUpper === 'MARKETING'
    case 'noc-report':
      return roleUpper === 'NOC'
    case 'annual-plan':
      // Manager Pemasaran & Pelayanan mengelola (buat/ubah) rencana tahunan.
      return isMarketingServiceManager(roleUpper, position, division)
    case 'inventory':
      return isGaInventory(roleUpper, subdivision)
    case 'hr':
      return roleUpper === 'HR'
    default:
      return false
  }
}

export function isReadOnlyMenu(role: string | null | undefined, menu: AppMenuKey) {
  return canAccessMenu(role, menu) && !canMutateMenu(role, menu)
}

export function hasAnyRole(role: string | null | undefined, allowedRoles: string[]) {
  const roleUpper = normalizeRole(role)
  return allowedRoles.some((item) => normalizeRole(item) === roleUpper)
}

export function canManageListTickets(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC']) || isTechnicianRole(role)
}

export function canDeleteListTickets(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC'])
}

/**
 * Role yang boleh membuat/membatalkan "Ticket PSB" (mendistribusikan data PSB
 * ke teknisi). Setara CS/Admin CS/NOC, Manager Pemasaran & Pelayanan, SPV Penjualan.
 */
export function canDispatchPsbTickets(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return (
    hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC']) ||
    isMarketingServiceManager(role, position, division) ||
    isSalesSupervisor(role, position, subdivision, division)
  )
}

export function canImportListTickets(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'ADMIN_CS', 'CS', 'NOC', 'MARKETING', 'CREATOR_DIGITAL'])
}

/**
 * Role yang boleh melihat bukti foto pemasangan Ticket PSB (file store):
 * pengelola Ticket PSB, teknisi, serta role bercakupan nama marketing.
 */
export function canAccessPsbTicketPhotos(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return (
    canDispatchPsbTickets(role, position, subdivision, division) ||
    isTechnicianRole(role) ||
    isMarketingNameScopedRole(role)
  )
}

export function canAccessTroubleTicketRecords(role: string | null | undefined) {
  return canAccessMenu(role, 'trouble-ticket')
}

export function canMutateTroubleTicketRecords(role: string | null | undefined) {
  return canMutateMenu(role, 'trouble-ticket')
}

export function canMutateIsolationRecords(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'FINANCE'])
}

export function canDeleteIsolationRecords(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'FINANCE'])
}

export function canUseAdminIsolationDismantleScope(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'PRIORITY', 'CS', 'ADMIN_CS', 'FINANCE'])
}

export function canMutateMarketingActivities(role: string | null | undefined) {
  return isAdminRole(role) || normalizeRole(role) === 'MARKETING'
}

/**
 * Role yang boleh membuat/mengubah penugasan Check Point Marketing Lapangan.
 * SPV Penjualan dan Manager Pemasaran & Pelayanan.
 */
export function canManageFieldAssignments(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return (
    isSalesSupervisor(role, position, subdivision, division) ||
    isMarketingServiceManager(role, position, division)
  )
}

/**
 * Role yang boleh melihat penugasan & rekap Check Point: SPV Penjualan,
 * Manager Pemasaran & Pelayanan, serta Marketing (sales) untuk data miliknya.
 */
export function canViewFieldCheckpoints(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return (
    canManageFieldAssignments(role, position, subdivision, division) ||
    normalizeRole(role) === 'MARKETING'
  )
}

/** Hanya role MARKETING (sales lapangan) yang melakukan check-in. */
export function canSubmitFieldCheckpoint(role?: string | null) {
  return normalizeRole(role) === 'MARKETING'
}

/**
 * Role yang boleh melihat Database Prospek: SPV Penjualan,
 * Manager Pemasaran & Pelayanan, serta Marketing (sales) untuk data miliknya.
 * Mengikuti aturan akses Check Point karena satu domain.
 */
export function canViewFieldProspects(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  return canViewFieldCheckpoints(role, position, subdivision, division)
}

/** Hanya role MARKETING (sales lapangan) yang menginput prospek. */
export function canSubmitFieldProspect(role?: string | null) {
  return normalizeRole(role) === 'MARKETING'
}

/**
 * Hanya Admin/Developer yang boleh impor massal aktivitas marketing.
 * Role MARKETING hanya boleh membuat/mengubah data miliknya sendiri.
 */
export function canImportMarketingActivities(role: string | null | undefined) {
  return isAdminRole(role)
}

/**
 * Role yang hanya boleh melihat aktivitas marketing miliknya sendiri.
 */
export function isMarketingActivityOwnerScopedRole(role?: string | null) {
  return normalizeRole(role) === 'MARKETING'
}

export function canMutateOdpRecords(role: string | null | undefined) {
  return canMutateMenu(role, 'odp')
}

export function canMutateCreatorDigitalMenu(role: string | null | undefined) {
  return hasAnyRole(role, ['ADMIN', 'DEVELOPER', 'CREATOR_DIGITAL'])
}

/**
 * Role yang hanya boleh melihat data miliknya sendiri berdasarkan akun pembuat.
 * Dipakai oleh modul konten digital (ContentCalendar/Campaign),
 * sedangkan scope data PSB mengikuti aturan nama marketing.
 */
export function isAccountOwnerScopedRole(role?: string | null) {
  return normalizeRole(role) === 'CREATOR_DIGITAL'
}

/**
 * Role yang cakupan data PSB-nya ditentukan oleh nama marketing pada tiket
 * (kolom `marketingName`), bukan id akun pembuat. MARKETING dan CREATOR_DIGITAL
 * memakai aturan yang sama agar konsisten dengan Kinerja Marketing di dashboard.
 */
export function isMarketingNameScopedRole(role?: string | null) {
  const roleUpper = normalizeRole(role)
  return roleUpper === 'MARKETING' || roleUpper === 'CREATOR_DIGITAL'
}

/**
 * Menghasilkan id pemilik untuk filter query.
 * - `null` berarti role tersebut boleh melihat semua data.
 * - `-1` berarti role dibatasi ke data sendiri tetapi id akun tidak tersedia,
 *   sehingga tidak ada record yang cocok (fail-closed).
 */
export function resolveAccountOwnerFilter(role?: string | null, userId?: number | null) {
  if (!isAccountOwnerScopedRole(role)) return null
  return typeof userId === 'number' && Number.isFinite(userId) ? userId : -1
}
