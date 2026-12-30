import assert from 'node:assert/strict'
import test from 'node:test'
import { APP_ROLE_VALUES, canAccessMenu, canShowMenuInNavigation } from '@/lib/access'
import {
  canAccessMobileHome,
  canShowMobilePsbSummary,
  getMobileHomeHref,
  getMobilePrimaryLinks,
  getMobileShortcuts,
  isMobileTechnicianRole,
  mobileMenuEntries,
} from '@/lib/mobile-nav'

test('Mobile Beranda teknisi dan NOC memakai halaman khusus', () => {
  for (const role of ['TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE']) {
    assert.equal(canAccessMobileHome(role), true)
    assert.equal(canAccessMenu(role, 'dashboard'), false)
    assert.equal(isMobileTechnicianRole(role), true)
    assert.equal(getMobileHomeHref(role), '/beranda')
  }
  assert.equal(canAccessMobileHome('NOC'), true)
  assert.equal(canAccessMenu('NOC', 'dashboard'), true)
  assert.equal(isMobileTechnicianRole('NOC'), true)
  assert.equal(getMobileHomeHref('NOC'), '/beranda')
})

test('Mobile Beranda tetap mengikuti akses dashboard role lain', () => {
  assert.equal(canAccessMobileHome('ADMIN'), true)
  assert.equal(canAccessMobileHome('MARKETING'), true)
  assert.equal(getMobileHomeHref('MARKETING'), '/beranda')
})

test('Manager Pemasaran dan Pelayanan diarahkan ke dashboard di mobile', () => {
  assert.equal(
    getMobileHomeHref('NOC', 'Manager', null, 'Pemasaran dan Pelayanan'),
    '/'
  )
})

test('SPV Penjualan diarahkan ke dashboard di mobile', () => {
  assert.equal(
    getMobileHomeHref('MARKETING', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan'),
    '/'
  )
})

test('PRIORITY Beranda tetap menyembunyikan modul marketing dan Digital', () => {
  const restrictedMenus = [
    'marketing-activities',
    'content-calendar',
    'campaigns',
  ] as const
  const shortcuts = getMobileShortcuts('PRIORITY').map((item) => item.key)

  for (const menu of restrictedMenus) {
    assert.equal(canAccessMenu('PRIORITY', menu), false, `${menu} must not be accessible`)
    assert.equal(shortcuts.includes(menu), false, `${menu} must not appear on Beranda`)
  }
})

test('Beranda menampilkan semua modul mobile yang diizinkan untuk setiap role', () => {
  for (const role of APP_ROLE_VALUES) {
    const shortcuts = new Set(getMobileShortcuts(role).map((item) => item.key))
    const primaryLinks = getMobilePrimaryLinks(role)
    assert.equal(canAccessMobileHome(role), true, `${role} needs a Beranda link`)
    assert.ok(primaryLinks.length <= 4, `${role} exceeds the mobile quick-link limit`)
    assert.equal(new Set(primaryLinks.map((item) => item.key)).size, primaryLinks.length)

    for (const entry of mobileMenuEntries) {
      if (canShowMenuInNavigation(role, entry.key)) {
        assert.ok(shortcuts.has(entry.key), `${role} loses ${entry.key} from Beranda`)
      }
    }
    for (const link of primaryLinks) {
      assert.equal(canShowMenuInNavigation(role, link.key), true, `${role} has an unauthorized quick link`)
    }

    const expectedHome = isMobileTechnicianRole(role) || !canAccessMenu(role, 'dashboard')
      ? '/beranda'
      : '/'
    assert.equal(getMobileHomeHref(role), expectedHome, `${role} has the wrong Beranda target`)
  }
})

test('Admin mempertahankan empat pintasan utama di bar bawah', () => {
  // Sejak menu Ticket PSB masuk urutan pintasan utama, slot keempat diisi
  // PSB menggantikan Jalur; Jalur tetap dapat diakses lewat daftar modul.
  assert.deepEqual(
    getMobilePrimaryLinks('ADMIN').map((item) => item.key),
    ['list', 'trouble-ticket', 'psb-ticket', 'odp'],
  )
})

test('CS mendapat pintasan Laporan di navigasi mobile', () => {
  assert.ok(
    getMobilePrimaryLinks('CS').some((item) => item.key === 'cs-report'),
    'CS report must remain reachable from the mobile navigation',
  )
})

test('NOC mendapat pintasan Laporan NOC di navigasi mobile', () => {
  assert.equal(
    getMobilePrimaryLinks('NOC')[0]?.key,
    'noc-report',
    'NOC report should be a primary mobile shortcut',
  )
})

test('pintasan laporan mobile hanya muncul untuk tim pemilik laporan', () => {
  const reportKeys = ['cs-report', 'sales-report', 'noc-report', 'laporan']

  for (const role of APP_ROLE_VALUES) {
    if (['CS', 'ADMIN_CS', 'NOC', 'CREATOR_DIGITAL'].includes(role)) continue
    const visibleReports = getMobileShortcuts(role)
      .map((item) => item.key)
      .filter((key) => reportKeys.includes(key))
    assert.deepEqual(visibleReports, [], `${role} must not see report shortcuts`)
  }

  assert.ok(getMobileShortcuts('CS').some((item) => item.key === 'cs-report'))
  assert.ok(getMobileShortcuts('ADMIN_CS').some((item) => item.key === 'cs-report'))
  assert.ok(getMobileShortcuts('NOC').some((item) => item.key === 'noc-report'))
  assert.ok(getMobileShortcuts('CREATOR_DIGITAL').some((item) => item.key === 'laporan'))
  assert.ok(
    getMobileShortcuts('MARKETING', 'SPV', 'Marketing', 'Pemasaran dan Pelayanan')
      .some((item) => item.key === 'sales-report'),
  )
})

test('pintasan laporan gabungan hanya untuk Manager Pemasaran dan Pelayanan', () => {
  const shortcuts = getMobileShortcuts('NOC', 'Manager', null, 'Pemasaran dan Pelayanan').map((item) => item.key)
  assert.ok(shortcuts.includes('manager-reports'), 'manager must see the combined report shortcut')
  for (const key of ['cs-report', 'noc-report', 'laporan', 'sales-report'] as const) {
    assert.equal(shortcuts.includes(key), false, `manager must not see the ${key} shortcut`)
  }
  // Input PSB juga tidak muncul di Beranda Manager Pemasaran & Pelayanan.
  assert.equal(shortcuts.includes('input'), false, 'manager must not see the Input PSB shortcut')
  assert.equal(
    getMobilePrimaryLinks('NOC', 'Manager', null, 'Pemasaran dan Pelayanan')[0]?.key,
    'manager-reports',
    'the combined report should be the manager primary shortcut',
  )

  for (const role of APP_ROLE_VALUES) {
    assert.equal(
      getMobileShortcuts(role).some((item) => item.key === 'manager-reports'),
      false,
      `${role} must not see the combined report shortcut`,
    )
  }
})

test('Beranda menyertakan Daily Activity sesuai jabatan dan sub divisi', () => {
  assert.ok(getMobileShortcuts('OPERASIONAL', 'Manager').some((item) => item.key === 'daily-activity'))
  assert.ok(getMobileShortcuts('GENERAL_AFFAIR', null, 'Legal').some((item) => item.key === 'daily-activity'))
})

test('pintasan Inventory hanya muncul untuk sub role GA Inventory', () => {
  assert.ok(
    getMobileShortcuts('GENERAL_AFFAIR', null, 'Inventory').some((item) => item.key === 'inventory'),
    'GA Inventory harus melihat pintasan Inventory di Beranda',
  )
  assert.equal(
    getMobileShortcuts('GENERAL_AFFAIR', null, 'Legal').some((item) => item.key === 'inventory'),
    false,
    'GA Legal tidak boleh melihat pintasan Inventory',
  )
  for (const role of APP_ROLE_VALUES) {
    if (role === 'GENERAL_AFFAIR') continue
    assert.equal(
      getMobileShortcuts(role).some((item) => item.key === 'inventory'),
      false,
      `${role} tidak boleh melihat pintasan Inventory`,
    )
  }
})

test('Beranda teknisi tidak menampilkan ringkasan PSB global', () => {
  for (const role of ['TEKNISI', 'TROUBLESHOOTS', 'DISMANTLE', 'NOC']) {
    assert.equal(canShowMobilePsbSummary(role), false)
  }
  assert.equal(canShowMobilePsbSummary('ADMIN'), true)
})
