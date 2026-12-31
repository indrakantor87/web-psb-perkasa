import {
  Activity,
  Ban,
  Boxes,
  CalendarDays,
  ClipboardList,
  FileInput,
  FileText,
  Fingerprint,
  List,
  MapPin,
  MapPinned,
  Megaphone,
  PackageCheck,
  ShieldCheck,
  Target,
  UserPlus,
  Wifi,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { canAccessMenu, canShowMenuInNavigation, isMarketingServiceManager, isTechnicianRole, normalizeRole, type AppMenuKey } from '@/lib/access'

export type MobileMenuKey = Exclude<AppMenuKey, 'dashboard' | 'settings'>

export type MobileMenuEntry = {
  key: MobileMenuKey
  label: string
  shortLabel?: string
  detail: string
  group: 'Operasional' | 'Digital' | 'HR'
  activePath: string
  icon: LucideIcon
  tone: string
}

export const mobileMenuEntries: MobileMenuEntry[] = [
  { key: 'input', label: 'Input PSB', detail: 'Daftarkan pelanggan baru', group: 'Operasional', activePath: '/input', icon: FileInput, tone: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
  { key: 'list', label: 'List Data PSB', shortLabel: 'List PSB', detail: 'Cari dan kelola tiket PSB', group: 'Operasional', activePath: '/list', icon: List, tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
  { key: 'marketing-activities', label: 'Aktivitas Marketing', detail: 'Pantau aktivitas marketing', group: 'Operasional', activePath: '/marketing-activities', icon: Activity, tone: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' },
  { key: 'checkpoint', label: 'Check Point', shortLabel: 'Check Point', detail: 'Penugasan & check point lapangan', group: 'Operasional', activePath: '/checkpoint', icon: MapPin, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  { key: 'prospects', label: 'Database Prospek', shortLabel: 'Prospek', detail: 'Input & monitoring prospek lapangan', group: 'Operasional', activePath: '/prospects', icon: UserPlus, tone: 'bg-pink-50 text-pink-700 dark:bg-pink-950/60 dark:text-pink-300' },
  { key: 'daily-activity', label: 'Daily Activity', shortLabel: 'Daily', detail: 'Rencana & laporan aktivitas harian', group: 'Operasional', activePath: '/daily-activity', icon: ClipboardList, tone: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
  { key: 'cs-report', label: 'Laporan CS', shortLabel: 'Laporan', detail: 'Monitoring harian Customer Service', group: 'Operasional', activePath: '/cs-report', icon: FileText, tone: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300' },
  { key: 'sales-report', label: 'Laporan Penjualan', shortLabel: 'Lap Penjualan', detail: 'Rekap harian penjualan & event', group: 'Operasional', activePath: '/sales-daily-report', icon: FileText, tone: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300' },
  { key: 'noc-report', label: 'Laporan NOC', shortLabel: 'Lap NOC', detail: 'Monitoring harian NOC & Troubleshoots', group: 'Operasional', activePath: '/noc-daily-report', icon: FileText, tone: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  { key: 'manager-reports', label: 'Laporan', shortLabel: 'Laporan', detail: 'Rekap CS, NOC, Digital Creator, dan Penjualan', group: 'Operasional', activePath: '/manager-reports', icon: FileText, tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
  { key: 'annual-plan', label: 'Rencana Tahunan', shortLabel: 'Rencana', detail: 'Target tahunan & monitoring plan desa', group: 'Operasional', activePath: '/annual-plan', icon: Target, tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
  { key: 'isolir', label: 'Isolir', detail: 'Kelola isolasi layanan', group: 'Operasional', activePath: '/isolir', icon: Ban, tone: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300' },
  { key: 'dismantle', label: 'Dismantle', detail: 'Proses perangkat pelanggan', group: 'Operasional', activePath: '/dismantle', icon: Wrench, tone: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' },
  { key: 'odp', label: 'Port ODP', detail: 'Cek kapasitas dan pelanggan', group: 'Operasional', activePath: '/odp', icon: Wifi, tone: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300' },
  { key: 'jalur', label: 'Jalur Jaringan', shortLabel: 'Jalur', detail: 'Peta jalur kabel & titik splice', group: 'Operasional', activePath: '/jalur', icon: MapPinned, tone: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300' },
  { key: 'trouble-ticket', label: 'Trouble Ticket', shortLabel: 'TT', detail: 'Pantau gangguan jaringan', group: 'Operasional', activePath: '/trouble-ticket', icon: ShieldCheck, tone: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  { key: 'psb-ticket', label: 'Ticket PSB', shortLabel: 'PSB', detail: 'Pemasangan PSB hari ini', group: 'Operasional', activePath: '/psb-ticket', icon: PackageCheck, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  { key: 'content-calendar', label: 'Calendar', detail: 'Jadwal konten', group: 'Digital', activePath: '/content-calendar', icon: CalendarDays, tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  { key: 'campaigns', label: 'Campaign', detail: 'Kelola campaign', group: 'Digital', activePath: '/campaigns', icon: Megaphone, tone: 'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300' },
  { key: 'laporan', label: 'Laporan', detail: 'Laporan performa konten harian', group: 'Digital', activePath: '/laporan', icon: FileText, tone: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-950/60 dark:text-fuchsia-300' },
  { key: 'hr', label: 'Absensi Karyawan', shortLabel: 'Absen', detail: 'Data absensi dari mesin fingerprint', group: 'HR', activePath: '/hr', icon: Fingerprint, tone: 'bg-lime-50 text-lime-700 dark:bg-lime-950/60 dark:text-lime-300' },
  { key: 'inventory', label: 'Inventory', shortLabel: 'Stok', detail: 'Kelola stok & permintaan barang', group: 'HR', activePath: '/inventory', icon: Boxes, tone: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
]

export const MOBILE_PRIMARY_ORDER: MobileMenuKey[] = [
  'list',
  'trouble-ticket',
  'psb-ticket',
  'odp',
  'jalur',
  'cs-report',
  'noc-report',
  'input',
  'content-calendar',
  'laporan',
  'isolir',
  'dismantle',
  'campaigns',
  'marketing-activities',
  'checkpoint',
  'daily-activity',
  'inventory',
  'hr',
]

export function canAccessMobileHome(role?: string | null) {
  return Boolean(normalizeRole(role))
}

export function isMobileTechnicianRole(role?: string | null) {
  return isTechnicianRole(role) || normalizeRole(role) === 'NOC'
}

export function getMobileHomeHref(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null
) {
  if (isMarketingServiceManager(role, position, division)) return '/'
  return isMobileTechnicianRole(role) || !canAccessMenu(role, 'dashboard', position, subdivision, division) ? '/beranda' : '/'
}

export function canShowMobilePsbSummary(role?: string | null) {
  return canAccessMenu(role, 'list') && !isMobileTechnicianRole(role)
}

export function getMobileShortcuts(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null,
) {
  return mobileMenuEntries.filter((item) =>
    canShowMenuInNavigation(role, item.key, position, subdivision, division),
  )
}

export function getMobilePrimaryLinks(
  role?: string | null,
  position?: string | null,
  subdivision?: string | null,
  division?: string | null,
) {
  const primaryOrder =
    isMarketingServiceManager(role, position, division)
      ? (['manager-reports', ...MOBILE_PRIMARY_ORDER] as MobileMenuKey[])
      : normalizeRole(role) === 'NOC'
        ? (['noc-report', ...MOBILE_PRIMARY_ORDER] as MobileMenuKey[])
        : MOBILE_PRIMARY_ORDER

  return primaryOrder
    .filter((key) => canShowMenuInNavigation(role, key, position, subdivision, division))
    .slice(0, 4)
    .map((key) => mobileMenuEntries.find((item) => item.key === key))
    .filter((item): item is MobileMenuEntry => Boolean(item))
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin',
  DEVELOPER: 'Developer',
  MARKETING: 'Marketing',
  CS: 'CS',
  ADMIN_CS: 'Admin CS',
  NOC: 'NOC',
  TEKNISI: 'Teknisi',
  TROUBLESHOOTS: 'Troubleshoots',
  DISMANTLE: 'Dismantle',
  CREATOR_DIGITAL: 'Creator Digital',
  HR: 'HR',
  FINANCE: 'Finance & HR',
}

export function getRoleLabel(role?: string | null) {
  return ROLE_LABELS[normalizeRole(role)] ?? 'Pengguna'
}
