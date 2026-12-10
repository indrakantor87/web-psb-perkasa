import assert from 'node:assert/strict'
import test from 'node:test'
import {
  APP_ROLE_VALUES,
  canAccessSettingsPage,
  canAccessMenu,
  canShowMenuInNavigation,
  canAccessTroubleTicketRecords,
  canConfigureFingerprintMachine,
  canDeleteIsolationRecords,
  canMutateIsolationRecords,
  canMutateMenu,
  canMutateOdpRecords,
  canMutateSettingsPage,
  canMutateTroubleTicketRecords,
  canReadFingerprintMachine,
  canRunAttendanceOperations,
  isAccountOwnerScopedRole,
  isDeveloperRole,
  isGaInventory,
  isPriorityMutationBlocked,
  isReadOnlyRole,
  isMarketingNameScopedRole,
  isMarketingServiceManager,
  isSalesSupervisor,
  resolveAccountOwnerFilter,
} from '@/lib/access'
import { isMarketingOwnerMatch } from '@/lib/marketing-users'
import { canManageGmDailyReport, canReadGmDailyReport } from '@/lib/gm-daily-report-access'

const menus = [
  'dashboard',
  'input',
  'list',
  'marketing-activities',
  'daily-activity',
  'isolir',
  'dismantle',
  'odp',
  'trouble-ticket',
  'content-calendar',
  'campaigns',
  'cs-report',
  'sales-report',
  'noc-report',
  'hr',
  'settings',
] as const

test('Audit Role and Log Aktivitas are Developer-only settings', () => {
  const developerOnlySettings = ['role-audit', 'security-logs'] as const
  for (const setting of developerOnlySettings) {
    assert.equal(canAccessSettingsPage('DEVELOPER', setting), true)
    for (const role of APP_ROLE_VALUES.filter((item) => item !== 'DEVELOPER')) {
      assert.equal(canAccessSettingsPage(role, setting), false, `${role} must not access ${setting}`)
    }
  }
  assert.equal(canAccessSettingsPage('ADMIN', 'users'), true)
  assert.equal(canAccessSettingsPage('PRIORITY', 'users'), true)
})

test('ADMIN and DEVELOPER can access and mutate every menu', () => {
  for (const role of ['ADMIN', 'DEVELOPER']) {
    for (const menu of menus) {
      assert.equal(canAccessMenu(role, menu), true, `${role} should access ${menu}`)
      assert.equal(canMutateMenu(role, menu), true, `${role} should mutate ${menu}`)
    }
  }
})

test('PRIORITY keeps global read access except input, marketing activity, and Digital menus', () => {
  const restrictedMenus = new Set<string>([
    'input',
    'marketing-activities',
    'content-calendar',
    'campaigns',
  ])

  for (const menu of menus) {
    const shouldHaveAccess = !restrictedMenus.has(menu)
    assert.equal(canAccessMenu('PRIORITY', menu), shouldHaveAccess, `unexpected PRIORITY access to ${menu}`)
    // PRIORITY hanya dapat menginput Daily Activity; menu lain tetap read-only.
    const expectedMutate = menu === 'daily-activity'
    assert.equal(canMutateMenu('PRIORITY', menu), expectedMutate, `unexpected PRIORITY mutation right for ${menu}`)
  }
})

test('PRIORITY is blocked from API data mutations while account and system actions remain available', () => {
  assert.equal(isReadOnlyRole('PRIORITY'), true)
  assert.equal(isReadOnlyRole(' priority '), true)
  assert.equal(isReadOnlyRole('ADMIN'), false)

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.equal(isPriorityMutationBlocked('PRIORITY', method, '/api/tickets'), true, `${method} must be blocked`)
  }
  assert.equal(isPriorityMutationBlocked('PRIORITY', 'GET', '/api/tickets'), false)
  for (const method of ['GET', 'HEAD']) {
    assert.equal(isPriorityMutationBlocked('PRIORITY', method, '/api/marketing-activities/setup-db'), true)
  }

  for (const [method, path] of [
    ['POST', '/api/auth/logout'],
    ['POST', '/api/auth/change-password'],
    ['POST', '/api/maps/resolve'],
    ['POST', '/api/push-tokens'],
    ['DELETE', '/api/push-tokens'],
  ]) {
    assert.equal(isPriorityMutationBlocked('PRIORITY', method, path), false, `${method} ${path} is a non-business action`)
  }
  assert.equal(isPriorityMutationBlocked('ADMIN', 'POST', '/api/tickets'), false)
})

test('every role with Daily Activity access can input daily activity', () => {
  for (const role of ['ADMIN', 'DEVELOPER', 'PRIORITY', 'HR', 'FINANCE', 'GENERAL_AFFAIR', 'MARKETING', 'TEKNISI']) {
    assert.equal(canMutateMenu(role, 'daily-activity'), true, `${role} should be able to input daily activity`)
  }
  // Role tetap read-only pada menu lain.
  assert.equal(canMutateMenu('PRIORITY', 'marketing-activities'), false)

  assert.equal(isPriorityMutationBlocked('PRIORITY', 'POST', '/api/daily-activity'), false)
  assert.equal(isPriorityMutationBlocked('PRIORITY', 'PATCH', '/api/daily-activity/12'), false)
  assert.equal(isPriorityMutationBlocked('PRIORITY', 'DELETE', '/api/daily-activity/12'), false)
  assert.equal(isPriorityMutationBlocked('PRIORITY', 'PATCH', '/api/daily-activity/profile'), false)
  assert.equal(isPriorityMutationBlocked('PRIORITY', 'POST', '/api/daily-activities'), true)
})

test('HR can manage HR while marketing activity access remains read-only', () => {
  assert.equal(canAccessMenu('HR', 'dashboard'), true)
  assert.equal(canAccessMenu('HR', 'marketing-activities'), true)
  assert.equal(canMutateMenu('HR', 'marketing-activities'), false)
  assert.equal(canMutateMenu('HR', 'hr'), true)
  assert.equal(canAccessMenu('HR', 'settings'), false)
})

test('MARKETING receives the assigned operational modules without Dashboard access', () => {
  for (const menu of ['input', 'list', 'marketing-activities', 'isolir', 'dismantle', 'odp', 'trouble-ticket', 'hr'] as const) {
    assert.equal(canAccessMenu('MARKETING', menu), true, `MARKETING should access ${menu}`)
  }
  assert.equal(canAccessMenu('MARKETING', 'dashboard'), false)
  assert.equal(canAccessMenu('MARKETING', 'settings'), false)
  assert.equal(canMutateMenu('MARKETING', 'input'), true)
  for (const menu of ['list', 'isolir', 'dismantle', 'odp', 'trouble-ticket', 'hr'] as const) {
    assert.equal(canMutateMenu('MARKETING', menu), false, `MARKETING must not mutate ${menu}`)
  }
  assert.equal(canMutateMenu('MARKETING', 'marketing-activities'), true)
})

test('CS roles can access and manage daily CS reports', () => {
  for (const role of ['CS', 'ADMIN_CS']) {
    assert.equal(canAccessMenu(role, 'cs-report'), true)
    assert.equal(canMutateMenu(role, 'cs-report'), true)
  }
  for (const role of ['MARKETING', 'NOC', 'CREATOR_DIGITAL']) {
    assert.equal(canAccessMenu(role, 'cs-report'), false)
    assert.equal(canMutateMenu(role, 'cs-report'), false)
  }
  assert.equal(canAccessMenu('PRIORITY', 'cs-report'), true)
  assert.equal(canMutateMenu('PRIORITY', 'cs-report'), false)
  assert.equal(canAccessMenu('ADMIN', 'cs-report'), true)
  assert.equal(canMutateMenu('ADMIN', 'cs-report'), true)
})

test('navigation shows report menus only to their assigned teams', () => {
  const reportMenus = ['cs-report', 'sales-report', 'noc-report', 'laporan'] as const

  for (const role of ['ADMIN', 'DEVELOPER', 'PRIORITY', 'HR', 'FINANCE', 'GENERAL_AFFAIR', 'OPERASIONAL', 'MARKETING']) {
    for (const menu of reportMenus) {
      assert.equal(canShowMenuInNavigation(role, menu), false, `${role} must not see ${menu}`)
    }
  }

  assert.equal(canShowMenuInNavigation('CS', 'cs-report'), true)
  assert.equal(canShowMenuInNavigation('ADMIN_CS', 'cs-report'), true)
  assert.equal(canShowMenuInNavigation('NOC', 'noc-report'), true)
  assert.equal(canShowMenuInNavigation('CREATOR_DIGITAL', 'laporan'), true)
  assert.equal(
    canShowMenuInNavigation('MARKETING', 'sales-report', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'),
    true,
  )
  assert.equal(canShowMenuInNavigation('MARKETING', 'sales-report', 'Manager', null, 'Pemasaran dan Pelayanan'), false)

  // Hak baca Admin tetap ada; hanya tautan laporan yang disembunyikan dari navigasi.
  assert.equal(canAccessMenu('ADMIN', 'cs-report'), true)
  assert.equal(canAccessMenu('ADMIN', 'sales-report'), true)
  assert.equal(canAccessMenu('ADMIN', 'noc-report'), true)
  assert.equal(canAccessMenu('ADMIN', 'laporan'), true)
})

test('menu laporan gabungan hanya tersedia untuk Manager Pemasaran dan Pelayanan', () => {
  const role = 'NOC'
  const position = 'Manager'
  const division = 'Pemasaran dan Pelayanan'
  const reportMenus = ['cs-report', 'noc-report', 'laporan', 'sales-report'] as const

  // Manager dapat membaca keempat laporan divisi lewat satu menu gabungan.
  for (const menu of [...reportMenus, 'manager-reports'] as const) {
    assert.equal(canAccessMenu(role, menu, position, null, division), true, `manager should read ${menu}`)
  }
  // Hanya baca: keempat laporan divisi tidak dapat diubah manager.
  for (const menu of reportMenus) {
    assert.equal(canMutateMenu(role, menu, position, null, division), false, `manager must not mutate ${menu}`)
  }

  // Navigasi: menu laporan lama disembunyikan, hanya menu gabungan ditampilkan.
  for (const menu of reportMenus) {
    assert.equal(
      canShowMenuInNavigation(role, menu, position, null, division),
      false,
      `manager must not see the ${menu} link`,
    )
  }
  assert.equal(canShowMenuInNavigation(role, 'manager-reports', position, null, division), true)

  // Menu ini eksklusif: role lain tidak melihat maupun mengaksesnya.
  for (const otherRole of APP_ROLE_VALUES) {
    assert.equal(
      canShowMenuInNavigation(otherRole, 'manager-reports'),
      false,
      `${otherRole} must not see the manager report menu`,
    )
  }
  for (const otherRole of [
    'ADMIN',
    'DEVELOPER',
    'PRIORITY',
    'TEKNISI',
    'TROUBLESHOOTS',
    'DISMANTLE',
    'HR',
    'FINANCE',
    'GENERAL_AFFAIR',
    'OPERASIONAL',
  ] as const) {
    assert.equal(
      canAccessMenu(otherRole, 'manager-reports', 'Manager', null, 'Pemasaran dan Pelayanan'),
      false,
      `${otherRole} must not access the manager report menu`,
    )
  }
})

test('Manager Pemasaran dan Pelayanan mendapat dashboard khusus', () => {
  assert.equal(isMarketingServiceManager('MARKETING', 'Manager', 'Pemasaran dan Pelayanan'), true)
  assert.equal(
    canAccessMenu('MARKETING', 'dashboard', 'Manager', null, 'Pemasaran dan Pelayanan'),
    true
  )
  assert.equal(isMarketingServiceManager('FINANCE', 'Manager', 'Finance & HR'), false)
  assert.equal(isMarketingServiceManager('MARKETING', 'SPV', 'Pemasaran dan Pelayanan'), false)
  assert.equal(isMarketingServiceManager('MARKETING', 'Manager', 'Teknisi'), false)
})

test('Manager Pemasaran dan Pelayanan tidak memakai menu Input PSB', () => {
  const division = 'Pemasaran dan Pelayanan'

  // Menu Input PSB disembunyikan untuk Manager Pemasaran & Pelayanan.
  for (const role of ['MARKETING', 'CS', 'ADMIN_CS', 'NOC', 'CREATOR_DIGITAL'] as const) {
    assert.equal(
      canShowMenuInNavigation(role, 'input', 'Manager', null, division),
      false,
      `${role} manager must not see the Input PSB menu`,
    )
  }

  // Role yang sama tanpa jabatan manager tetap melihat menu Input PSB.
  assert.equal(canShowMenuInNavigation('MARKETING', 'input'), true)
  assert.equal(canShowMenuInNavigation('CS', 'input'), true)
  assert.equal(canShowMenuInNavigation('CREATOR_DIGITAL', 'input'), true)
  // Manager di divisi lain tidak terpengaruh.
  assert.equal(canShowMenuInNavigation('MARKETING', 'input', 'Manager', null, 'Teknisi'), true)
})

test('SPV Penjualan dikenali hanya pada sub-divisi Marketing Pemasaran dan Pelayanan', () => {
  assert.equal(isSalesSupervisor('MARKETING', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'), true)
  assert.equal(isSalesSupervisor('MARKETING', 'SPV', 'Penjualan', 'Pemasaran dan Pelayanan'), true)
  assert.equal(
    canAccessMenu('MARKETING', 'dashboard', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'),
    true
  )
  assert.equal(canReadGmDailyReport('MARKETING', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'), true)
  assert.equal(canManageGmDailyReport('MARKETING'), false)
  assert.equal(canReadGmDailyReport('MARKETING'), false)
  assert.equal(isSalesSupervisor('MARKETING', 'SPV', 'Customer Service', 'Pemasaran dan Pelayanan'), false)
  assert.equal(isSalesSupervisor('CS', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'), false)
  assert.equal(isSalesSupervisor('MARKETING', 'Leader', 'Marketing', 'Pemasaran dan Pelayanan'), false)
  assert.equal(isSalesSupervisor('MARKETING', 'SPV', 'Marketing', 'Teknisi'), false)
})

test('SPV Penjualan dan Manager Pemasaran dapat mengakses dan mengubah Master Area', () => {
  // SPV Penjualan hanya mengelola Master Area.
  assert.equal(
    canAccessSettingsPage('MARKETING', 'areas', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'),
    true
  )
  assert.equal(
    canMutateSettingsPage('MARKETING', 'areas', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'),
    true
  )
  assert.equal(
    canAccessSettingsPage('MARKETING', 'packages', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'),
    false
  )
  // Manager Pemasaran & Pelayanan mengelola Master Area, Master Paket,
  // Template WA, dan pengaturan Trouble Ticket.
  assert.equal(
    canAccessSettingsPage('MARKETING', 'areas', 'Manager', null, 'Pemasaran dan Pelayanan'),
    true
  )
  assert.equal(
    canMutateSettingsPage('MARKETING', 'areas', 'Manager', null, 'Pemasaran dan Pelayanan'),
    true
  )
  for (const page of ['packages', 'templates', 'trouble-ticket'] as const) {
    assert.equal(
      canAccessSettingsPage('MARKETING', page, 'Manager', null, 'Pemasaran dan Pelayanan'),
      true,
      `akses ${page}`
    )
    assert.equal(
      canMutateSettingsPage('MARKETING', page, 'Manager', null, 'Pemasaran dan Pelayanan'),
      true,
      `ubah ${page}`
    )
  }
  // Marketing biasa (bukan SPV/Manager) tidak mendapat akses areas
  assert.equal(
    canAccessSettingsPage('MARKETING', 'areas', 'Marketing', null, 'Pemasaran dan Pelayanan'),
    false
  )
  // Menu lain tetap hanya untuk Admin/Developer.
  assert.equal(
    canAccessSettingsPage('MARKETING', 'users', 'Manager', null, 'Pemasaran dan Pelayanan'),
    false
  )
})

test('fingerprint machine configuration and db-update authority are Developer-only', () => {
  for (const role of ['ADMIN', 'PRIORITY', 'HR']) {
    assert.equal(canReadFingerprintMachine(role), false)
    assert.equal(canConfigureFingerprintMachine(role), false)
    assert.equal(isDeveloperRole(role), false)
  }
  assert.equal(canReadFingerprintMachine('DEVELOPER'), true)
  assert.equal(canConfigureFingerprintMachine('DEVELOPER'), true)
  assert.equal(isDeveloperRole('DEVELOPER'), true)
})

test('HR attendance operations are available only to Admin, Developer, and HR', () => {
  for (const role of ['ADMIN', 'DEVELOPER', 'HR']) {
    assert.equal(canRunAttendanceOperations(role), true)
  }
  for (const role of ['PRIORITY', 'MARKETING', 'CS']) {
    assert.equal(canRunAttendanceOperations(role), false)
  }
})

test('ADMIN_CS preserves the same menu and mutation matrix as CS', () => {
  for (const menu of menus) {
    assert.equal(canAccessMenu('ADMIN_CS', menu), canAccessMenu('CS', menu), menu)
    assert.equal(canMutateMenu('ADMIN_CS', menu), canMutateMenu('CS', menu), menu)
  }
})

test('CS and ADMIN_CS gain the operational dashboard without mutation rights', () => {
  for (const role of ['CS', 'ADMIN_CS'] as const) {
    assert.equal(canAccessMenu(role, 'dashboard'), true, `${role} should access the dashboard`)
    assert.equal(canMutateMenu(role, 'dashboard'), false, `${role} must not mutate the dashboard`)
  }
})

test('NOC gains its read-only operational dashboard', () => {
  assert.equal(canAccessMenu('NOC', 'dashboard'), true)
  assert.equal(canMutateMenu('NOC', 'dashboard'), false)
  assert.equal(canAccessMenu('NOC', 'noc-report'), true)
  assert.equal(canMutateMenu('NOC', 'noc-report'), true)
  assert.equal(canAccessMenu('TEKNISI', 'noc-report'), false)
  assert.equal(canMutateMenu('TEKNISI', 'noc-report'), false)
  assert.equal(canAccessMenu('PRIORITY', 'noc-report'), true)
  assert.equal(canMutateMenu('PRIORITY', 'noc-report'), false)
})

test('legacy technician roles preserve TEKNISI menu and mutation access', () => {
  for (const role of ['TROUBLESHOOTS', 'DISMANTLE']) {
    for (const menu of menus) {
      assert.equal(canAccessMenu(role, menu), canAccessMenu('TEKNISI', menu), `${role} access ${menu}`)
      assert.equal(canMutateMenu(role, menu), canMutateMenu('TEKNISI', menu), `${role} mutate ${menu}`)
    }
  }
})

test('marketing ownership requires a non-empty matching session owner', () => {
  assert.equal(isMarketingOwnerMatch('  Siti   Aminah ', 'Siti Aminah'), true)
  assert.equal(isMarketingOwnerMatch('Siti Aminah', ''), false)
  assert.equal(isMarketingOwnerMatch('', 'Siti Aminah'), false)
  assert.equal(isMarketingOwnerMatch('Budi Santoso', 'Siti Aminah'), false)
})

test('Isolir and Dismantle mutations stay limited to Admin, Developer, CS, Admin CS, and Finance', () => {
  for (const role of ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'FINANCE']) {
    assert.equal(canMutateIsolationRecords(role), true, `${role} should mutate Isolir`)
    assert.equal(canDeleteIsolationRecords(role), true, `${role} should delete Isolir`)
  }
  for (const role of ['PRIORITY', 'MARKETING', 'NOC', 'TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE', 'HR']) {
    assert.equal(canMutateIsolationRecords(role), false, `${role} must not mutate Isolir`)
    assert.equal(canDeleteIsolationRecords(role), false, `${role} must not delete Isolir`)
  }
})

test('Trouble Ticket access allows Marketing read-only while technicians keep mutation', () => {
  assert.equal(canAccessTroubleTicketRecords('MARKETING'), true)
  assert.equal(canMutateTroubleTicketRecords('MARKETING'), false)
  assert.equal(canAccessTroubleTicketRecords('PRIORITY'), true)
  assert.equal(canMutateTroubleTicketRecords('PRIORITY'), false)
  for (const role of ['TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE', 'NOC', 'CS', 'ADMIN_CS']) {
    assert.equal(canAccessTroubleTicketRecords(role), true, `${role} should read Trouble Ticket`)
    assert.equal(canMutateTroubleTicketRecords(role), true, `${role} should mutate Trouble Ticket`)
  }
  assert.equal(canAccessTroubleTicketRecords('HR'), false)
})

test('ODP mutations follow the ODP menu matrix', () => {
  for (const role of ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS', 'NOC', 'TEKNISI']) {
    assert.equal(canMutateOdpRecords(role), true, `${role} should mutate ODP`)
  }
  for (const role of ['PRIORITY', 'MARKETING', 'HR']) {
    assert.equal(canMutateOdpRecords(role), false, `${role} must not mutate ODP`)
  }
})

test('CREATOR_DIGITAL gains Dashboard and PSB input while keeping read-only operational menus', () => {
  assert.equal(canAccessMenu('CREATOR_DIGITAL', 'dashboard'), true)
  for (const menu of [
    'input',
    'list',
    'isolir',
    'dismantle',
    'odp',
    'content-calendar',
    'campaigns',
  ] as const) {
    assert.equal(canAccessMenu('CREATOR_DIGITAL', menu), true, `CREATOR_DIGITAL should access ${menu}`)
  }
  assert.equal(canMutateMenu('CREATOR_DIGITAL', 'input'), true)
  for (const menu of ['list', 'isolir', 'dismantle', 'odp', 'marketing-activities'] as const) {
    assert.equal(canMutateMenu('CREATOR_DIGITAL', menu), false, `CREATOR_DIGITAL must not mutate ${menu}`)
  }
})

test('account owner scope fails closed when the account id is unavailable', () => {
  assert.equal(isAccountOwnerScopedRole('CREATOR_DIGITAL'), true)
  for (const role of ['ADMIN', 'DEVELOPER', 'PRIORITY', 'MARKETING', 'CS', 'HR']) {
    assert.equal(isAccountOwnerScopedRole(role), false, `${role} should keep full data visibility`)
  }
  assert.equal(resolveAccountOwnerFilter('CREATOR_DIGITAL', 42), 42)
  assert.equal(resolveAccountOwnerFilter('CREATOR_DIGITAL', null), -1)
  assert.equal(resolveAccountOwnerFilter('ADMIN', 42), null)
})

test('marketing-name scope covers MARKETING and CREATOR_DIGITAL only', () => {
  assert.equal(isMarketingNameScopedRole('MARKETING'), true)
  assert.equal(isMarketingNameScopedRole('CREATOR_DIGITAL'), true)
  for (const role of ['ADMIN', 'DEVELOPER', 'PRIORITY', 'CS', 'NOC', 'HR']) {
    assert.equal(isMarketingNameScopedRole(role), false, `${role} must not be name-scoped`)
  }
})

test('modul Inventory hanya untuk sub role GA Inventory', () => {
  // GA Inventory satu-satunya yang dapat mengakses & mengubah modul Inventory.
  assert.equal(isGaInventory('GENERAL_AFFAIR', 'Inventory'), true)
  assert.equal(canAccessMenu('GENERAL_AFFAIR', 'inventory', null, 'Inventory', 'General Affair'), true)
  assert.equal(canMutateMenu('GENERAL_AFFAIR', 'inventory', null, 'Inventory', 'General Affair'), true)
  assert.equal(
    canShowMenuInNavigation('GENERAL_AFFAIR', 'inventory', null, 'Inventory', 'General Affair'),
    true,
  )

  // Sub divisi General Affair lain (mis. Legal) tidak mendapat modul Inventory.
  assert.equal(isGaInventory('GENERAL_AFFAIR', 'Legal'), false)
  assert.equal(canAccessMenu('GENERAL_AFFAIR', 'inventory', null, 'Legal', 'General Affair'), false)
  assert.equal(canAccessMenu('GENERAL_AFFAIR', 'inventory'), false)

  // Role lain tidak melihat maupun mengakses modul Inventory.
  for (const role of APP_ROLE_VALUES.filter((item) => item !== 'GENERAL_AFFAIR')) {
    assert.equal(canAccessMenu(role, 'inventory'), false, `${role} must not access Inventory`)
    assert.equal(canShowMenuInNavigation(role, 'inventory'), false, `${role} must not see Inventory`)
  }

  // GA Inventory tetap dapat mengisi Daily Activity seperti GA Legal.
  assert.equal(canMutateMenu('GENERAL_AFFAIR', 'daily-activity', null, 'Inventory', 'General Affair'), true)
})
