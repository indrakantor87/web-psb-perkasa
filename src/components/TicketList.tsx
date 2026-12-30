'use client'

import { useState, useEffect, Fragment, useCallback, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { clsx } from 'clsx'
import { ChevronDown, ChevronUp, Clipboard, Upload, FileText } from 'lucide-react'
import { marketingNameKey, toDisplayMarketingName } from '@/lib/marketing-users'
import { canDeleteListTickets, canManageListTickets, canDispatchPsbTickets, isAdminRole, hasAnyRole } from '@/lib/access'
import { Card } from '@/components/ui/Card'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { EmptyState } from '@/components/ui/EmptyState'
import { BAFormModal } from '@/components/BAFormModal'

interface Ticket {
  id: number
  customerName: string
  birthDate?: string | null
  locationMap: string
  requestDate: string
  installedDate: string | null
  package: string
  marketingName: string
  teknisi?: string | null
  description: string | null
  phoneNumber: string
  fotoRumah?: string | null
  hasPhoto?: boolean
  pengawalan?: string | null
  kmz?: string | null
  priority?: string | null
  pembayaran?: string | null
  status: string
  closedBy?: { name: string } | null
  odpId?: number | null
  portNumber?: number | null
  assignedTechnicianId?: number | null
  scheduledDate?: string | null
  dispatchedAt?: string | null
  dispatchedBy?: { name: string } | null
  unassignedAt?: string | null
  unassignedBy?: { name: string } | null
  unassignReason?: string | null
}

interface OdpOption {
  id: number
  nama_odp: string
  kapasitas: number
  terpakai: number
}

function getVisibleMarketingName(value: string | null | undefined) {
  return toDisplayMarketingName(value) || '-'
}

/** Penanda kecil untuk tiket PSB yang kolom Pengawalannya masih kosong. */
function PengawalanMissingBadge() {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold normal-case text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
      Belum diisi
    </span>
  )
}

/** Tanggal hari ini menurut zona Asia/Jakarta dalam format input date (YYYY-MM-DD). */
function todayJakartaInputValue() {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000)
  return shifted.toISOString().slice(0, 10)
}

/** Format tanggal jadwal (ISO/UTC midnight) menjadi dd/MM/yyyy tanpa pergeseran zona waktu. */
function formatScheduleDate(value: string | null | undefined) {
  if (!value) return '-'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  const d = new Date(value)
  return isNaN(d.getTime()) ? '-' : format(d, 'dd/MM/yyyy')
}

/** Format timestamp jejak audit (ISO) menjadi dd/MM/yyyy HH:mm menurut zona Asia/Jakarta. */
function formatJakartaDateTime(value: string | null | undefined) {
  if (!value) return '-'
  const d = new Date(value)
  if (isNaN(d.getTime())) return '-'
  const shifted = new Date(d.getTime() + 7 * 60 * 60 * 1000)
  const day = String(shifted.getUTCDate()).padStart(2, '0')
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const year = shifted.getUTCFullYear()
  const hh = String(shifted.getUTCHours()).padStart(2, '0')
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${day}/${month}/${year} ${hh}:${mm}`
}

const FALLBACK_PACKAGES = ['HOME LITE', 'HOME BASIC', 'HOME STREAM', 'HOME ENTERTAIN', 'HOME SMALL', 'HOME ADVAN']

function buildSummaryText(ticket: Ticket) {
  return [
    `Nama: ${ticket.customerName || '-'}`,
    `Tanggal Lahir: ${ticket.birthDate ? format(new Date(ticket.birthDate), 'dd/MM/yyyy') : '-'}`,
    `Link Maps: ${ticket.locationMap || '-'}`,
    `No WA: ${ticket.phoneNumber || '-'}`,
    `Paket: ${ticket.package || '-'}`,
    `Marketing: ${getVisibleMarketingName(ticket.marketingName)}`,
    `Keterangan: ${ticket.description || '-'}`,
  ].join('\n')
}

function TicketDetailSection({
  title,
  rows,
}: {
  title: string
  rows: Array<{ label: string; value: ReactNode }>
}) {
  return (
    <section className="min-w-0">
      <h3 className="border-b border-gray-200 px-3 py-3 text-sm font-semibold text-gray-800 dark:border-gray-600 dark:text-gray-100">
        {title}
      </h3>
      <dl className="divide-y divide-gray-200 dark:divide-gray-600">
        {rows.map(({ label, value }) => (
          <div
            key={label}
            className="grid grid-cols-[minmax(7rem,0.8fr)_auto_minmax(0,1.4fr)] items-start gap-2 px-3 py-2.5 text-sm text-gray-700 dark:text-gray-200"
          >
            <dt className="text-gray-600 dark:text-gray-300">{label}</dt>
            <span aria-hidden="true" className="text-gray-400 dark:text-gray-500">:</span>
            <dd className="min-w-0 whitespace-pre-wrap break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

interface TicketListProps {
  tickets: Ticket[]
  userRole: string
  userName?: string
  isSalesSupervisor?: boolean
  readOnly?: boolean
  initialPeriod: { month: number; year: number }
  initialStatus?: string
  initialMarketing?: string
  initialSearch?: string
  initialPsb?: string
  initialDivision?: string
  pagination?: {
    currentPage: number
    totalPages: number
    totalCount: number
    pageSize?: number
  }
  counts?: {
    OPEN: number
    ON_PROGRESS: number
    CLOSE: number
  }
  defaultTemplateContent?: string
}

export function TicketList({ tickets, userRole, userName, isSalesSupervisor = false, readOnly = false, initialPeriod, initialStatus, initialMarketing, initialSearch, initialPsb, initialDivision, pagination, counts, defaultTemplateContent = '' }: TicketListProps) {
  const router = useRouter()
  const isMarketing = userRole === 'MARKETING'
  const isAdmin = isAdminRole(userRole)
  const [loadingId, setLoadingId] = useState<number | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [isBulkDeleting, setIsBulkDeleting] = useState(false)
  const fileInputId = 'ticket-import-input'
  const [month, setMonth] = useState(initialPeriod.month)
  const [year, setYear] = useState(initialPeriod.year)
  const [status, setStatus] = useState(((initialStatus || 'ALL').toUpperCase() === 'PENDING' ? 'ON_PROGRESS' : (initialStatus || 'ALL').toUpperCase()))
  const [marketing, setMarketing] = useState(initialMarketing || '')
  const [search, setSearch] = useState(initialSearch || '')
  const [psb, setPsb] = useState((initialPsb || 'ALL').toUpperCase())
  const [division, setDivision] = useState((initialDivision || 'ALL').toUpperCase())
  const [kmzEdit, setKmzEdit] = useState<{ id: number; value: string } | null>(null)
  const [summaryTicket, setSummaryTicket] = useState<Ticket | null>(null)
  const [summaryCopied, setSummaryCopied] = useState(false)
  const [summaryCopyError, setSummaryCopyError] = useState('')
  const [editTicket, setEditTicket] = useState<Ticket | null>(null)
  const [expandedTicketId, setExpandedTicketId] = useState<number | null>(null)
  const [mobileExpandedTicketId, setMobileExpandedTicketId] = useState<number | null>(null)
  const [editFile, setEditFile] = useState<File | null>(null)
  const [selectedTicketIds, setSelectedTicketIds] = useState<number[]>([])
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false)
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [scheduleCopied, setScheduleCopied] = useState(false)
  const [baTicket, setBaTicket] = useState<Ticket | null>(null)
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false)
  const [dispatchTechnicianId, setDispatchTechnicianId] = useState('')
  const [dispatchDate, setDispatchDate] = useState(() => todayJakartaInputValue())
  const [dispatchSubmitting, setDispatchSubmitting] = useState(false)
  const [dispatchError, setDispatchError] = useState('')
  const [technicianOptions, setTechnicianOptions] = useState<Array<{ id: number; name: string; role: string }>>([])
  const [undispatchingId, setUndispatchingId] = useState<number | null>(null)
  const canCreateBA = hasAnyRole(userRole, ['ADMIN', 'DEVELOPER', 'CS', 'ADMIN_CS'])
  const closeSummaryModal = useCallback(() => {
    setSummaryTicket(null)
    setSummaryCopied(false)
    setSummaryCopyError('')
  }, [])
  const openSummaryModal = (ticket: Ticket) => {
    setSummaryTicket(ticket)
    setSummaryCopied(false)
    setSummaryCopyError('')
  }
  const closeEditModal = useCallback(() => {
    setEditTicket(null)
    setEditFile(null)
  }, [])
  const closeScheduleModal = useCallback(() => {
    setScheduleModalOpen(false)
    setScheduleCopied(false)
  }, [])
  const closeDispatchModal = useCallback(() => {
    setDispatchModalOpen(false)
    setDispatchError('')
  }, [])
  const hasModalOpen = !!summaryTicket || !!editTicket || scheduleModalOpen || dispatchModalOpen
  
  // Use prop directly
  const defaultTemplate = defaultTemplateContent

  // Local state for tickets to support optimistic updates
  const [ticketsState, setTicketsState] = useState(tickets)
  const [odps, setOdps] = useState<OdpOption[]>([])
  const [packageOptions, setPackageOptions] = useState<string[]>(FALLBACK_PACKAGES)

  const fetchOdps = useCallback(async () => {
    try {
      const res = await fetch('/api/odp?all=1')
      const data = (await res.json()) as OdpOption[]
      if (res.ok) setOdps(data)
    } catch (e) {
      console.error('Failed to fetch ODPs', e)
    }
  }, [])

  useEffect(() => {
    if (editTicket) {
      fetchOdps()
    }
  }, [editTicket, fetchOdps])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const res = await fetch('/api/packages')
        if (!res.ok) throw new Error('Failed to fetch packages')
        const data = (await res.json()) as Array<{ name?: string }>
        const names = data.map((p) => p.name).filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        if (!mounted) return
        if (names.length > 0) setPackageOptions(names)
      } catch {
        if (!mounted) return
        setPackageOptions(FALLBACK_PACKAGES)
      }
    })()
    return () => {
      mounted = false
    }
  }, [])

  // Sync local state when props change
  useEffect(() => {
    setTicketsState(tickets)
  }, [tickets])

  useEffect(() => {
    setSelectedTicketIds([])
  }, [tickets])

  useEffect(() => {
    if (!hasModalOpen) return

    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (editTicket) {
        closeEditModal()
        return
      }
      if (scheduleModalOpen) {
        closeScheduleModal()
        return
      }
      if (dispatchModalOpen) {
        closeDispatchModal()
        return
      }
      if (summaryTicket) {
        closeSummaryModal()
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [closeDispatchModal, closeEditModal, closeScheduleModal, closeSummaryModal, dispatchModalOpen, editTicket, hasModalOpen, scheduleModalOpen, summaryTicket])

  // Listen for app:refresh event from custom PullToRefresh component
  useEffect(() => {
    const handleRefresh = (event: Event) => {
      const customEvent = event as CustomEvent
      if (customEvent.detail && typeof customEvent.detail.register === 'function') {
        // router.refresh() returns void, so we wrap it in a promise if we want the spinner to show
        const refreshPromise = (async () => {
          router.refresh()
          await new Promise(resolve => setTimeout(resolve, 800))
        })()
        customEvent.detail.register(refreshPromise)
      } else {
        router.refresh()
      }
    }

    window.addEventListener('app:refresh', handleRefresh)

    return () => {
      window.removeEventListener('app:refresh', handleRefresh)
    }
  }, [router])
  
  // Pagination from props (Server Side)
  const currentPage = pagination?.currentPage || 1
  const totalPages = pagination?.totalPages || 1
  const totalCount = pagination?.totalCount || tickets.length

  const formatMessage = (template: string, ticket: Ticket) => {
    return template
      .replace(/{{name}}/g, ticket.customerName || '')
      .replace(/{{package}}/g, ticket.package || '')
      .replace(/{{marketing}}/g, toDisplayMarketingName(ticket.marketingName) || '')
      .replace(/{{phone}}/g, ticket.phoneNumber || '')
      .replace(/{{location}}/g, ticket.locationMap || '')
  }

  const handleFilter = useCallback(() => {
    const base = `/list?month=${month}&year=${year}`
    const statusPart = status === 'ALL' ? '' : `&status=${status}`
    const marketingPart = marketing.trim() ? `&marketing=${encodeURIComponent(marketing.trim())}` : ''
    const searchPart = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''
    const psbPart = psb === '1' || psb === '0' ? `&psb=${psb}` : ''
    const divisionPart = isAdmin && division !== 'ALL' ? `&division=${division}` : ''
    const limitPart = pagination?.pageSize && pagination.pageSize !== 25 ? `&limit=${pagination.pageSize}` : ''
    const url = `${base}${statusPart}${marketingPart}${searchPart}${psbPart}${divisionPart}${limitPart}`
    router.replace(url)
    router.refresh()
  }, [division, isAdmin, marketing, month, pagination?.pageSize, psb, router, search, status, year])

  // Auto-filter when state changes
  useEffect(() => {
    const timer = setTimeout(() => {
      handleFilter()
    }, 500)
    return () => clearTimeout(timer)
  }, [handleFilter])

  const handleCloseTicket = async (e: React.MouseEvent, id: number) => {
    e.preventDefault()
    e.stopPropagation()
    // Safety check: Stop execution if user cancels confirmation
    if (!confirm('Are you sure you want to close this ticket?')) {
      return
    }

    const nowIso = new Date().toISOString()
    setTicketsState(prev => prev.map(t =>
      t.id === id ? { ...t, status: 'CLOSE', installedDate: nowIso } : t
    ))

    setLoadingId(id)
    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CLOSE' }),
      })

      if (res.ok) {
        router.refresh()
      } else {
        alert('Failed to close ticket')
        router.refresh()
      }
    } catch {
      alert('An error occurred while closing ticket')
      router.refresh()
    } finally {
      setLoadingId(null)
    }
  }

  const handleOnProgressTicket = async (e: React.MouseEvent, id: number) => {
    e.preventDefault()
    e.stopPropagation()
    
    // Optimistic update
    setTicketsState(prev => prev.map(t => 
      t.id === id ? { ...t, status: 'ON_PROGRESS' } : t
    ))

    setLoadingId(id)
    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ON_PROGRESS' }),
      })

      if (res.ok) {
        router.refresh()
      } else {
        alert('Failed to change status to On Progress')
        router.refresh() // Revert
      }
    } catch {
      alert('An error occurred while changing status')
      router.refresh()
    } finally {
      setLoadingId(null)
    }
  }

  const handleReopenTicket = async (e: React.MouseEvent, id: number) => {
    e.preventDefault()
    e.stopPropagation()
    
    if (!confirm('Apakah Anda yakin ingin membuka kembali tiket ini?')) {
      return
    }

    // Optimistic update
    setTicketsState(prev => prev.map(t => 
      t.id === id ? { ...t, status: 'OPEN' } : t
    ))

    setLoadingId(id)
    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'OPEN' }),
      })

      if (res.ok) {
        router.refresh()
      } else {
        alert('Failed to reopen ticket')
        router.refresh() // Revert
      }
    } catch {
      alert('An error occurred while reopening ticket')
      router.refresh()
    } finally {
      setLoadingId(null)
    }
  }

  const handleUpdatePengawalan = async (id: number, value: string) => {
    const nextValue = value === '' ? null : value
    // Optimistic update
    setTicketsState(prev => prev.map(t => 
      t.id === id ? { ...t, pengawalan: nextValue } : t
    ))

    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pengawalan: nextValue }),
      })

      if (res.ok) {
        router.refresh()
      } else {
        // Revert on failure
        alert('Failed to update pengawalan')
        router.refresh()
      }
    } catch {
      alert('Error updating pengawalan')
      router.refresh()
    }
  }

  const handleUpdatePembayaran = async (id: number, value: string) => {
    // Optimistic update
    setTicketsState(prev => prev.map(t => 
      t.id === id ? { ...t, pembayaran: value } : t
    ))

    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pembayaran: value }),
      })

      if (res.ok) {
        router.refresh()
      } else {
        alert('Failed to update pembayaran')
        router.refresh()
      }
    } catch {
      alert('Error updating pembayaran')
      router.refresh()
    }
  }

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ]
  const years = [2024, 2025, 2026, 2027]
  const packageChoices =
    editTicket && editTicket.package && !packageOptions.includes(editTicket.package)
      ? [editTicket.package, ...packageOptions]
      : packageOptions

  const role = (userRole || '').toUpperCase()
  const canManageRows = !readOnly && (canManageListTickets(role) || isSalesSupervisor)
  const canClose = canManageRows
  // Marketing diberi akses mengisi kolom Pengawalan, terbatas pada tiket miliknya.
  const marketingOwnerKey = isMarketing && userName ? marketingNameKey(userName) : ''
  const canEditPengawalan = (ticket: Ticket) =>
    canClose || (!!marketingOwnerKey && marketingOwnerKey === marketingNameKey(ticket.marketingName))
  const canEditKmz = canManageRows
  const canDelete = !readOnly && (canDeleteListTickets(role) || isSalesSupervisor)
  const canEditStatus = canManageRows
  const canBulkDelete = canDelete
  const canCreateSchedule = !readOnly && (role === 'CS' || role === 'ADMIN_CS' || isSalesSupervisor)
  const canDispatchPsb = !readOnly && (canDispatchPsbTickets(role) || isSalesSupervisor)
  // Filter Ticket PSB ditampilkan untuk role yang mengelola distribusi PSB.
  const canFilterPsb = canDispatchPsbTickets(role) || isAdmin || isSalesSupervisor
  const canSelectRows = canCreateSchedule || canDispatchPsb
  const colSpan = 10 + (canSelectRows ? 1 : 0)
  const divisionDescriptions: Record<string, string> = {
    ALL: 'Menampilkan seluruh data PSB pada periode terpilih.',
    PENJUALAN: 'Perspektif Penjualan menampilkan seluruh data PSB dan tetap cocok dipakai bersama filter marketing.',
    CS_ADMIN: 'Fokus ke tiket yang belum memiliki teknisi, cocok untuk alur CS & Admin CS.',
    NOC_TROUBLESHOOTS: 'Perspektif NOC memakai dataset PSB yang sama seperti CS dan Penjualan agar tindak lanjut teknis tetap melihat antrean lengkap.',
    CREATOR_DIGITAL: 'Menampilkan data PSB milik nama akun yang login, mengikuti aturan yang sama dengan role Marketing.',
  }

  const normalizeStatus = (s: string) => {
    const v = s.toUpperCase().replace(/\s+/g, '_')
    return v === 'PENDING' ? 'ON_PROGRESS' : v
  }

  const handleEditTicket = (e: React.MouseEvent, id: number) => {
    e.preventDefault()
    e.stopPropagation()
    if (!canManageRows) return
    // Find the ticket to edit
    const ticketToEdit = ticketsState.find(t => t.id === id)
    if (ticketToEdit) {
      setEditTicket({
        ...ticketToEdit,
        marketingName: toDisplayMarketingName(ticketToEdit.marketingName),
      })
      setEditFile(null)
    }
  }

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editTicket) return

    setLoadingId(editTicket.id)
    try {
      // Optimistic update
      setTicketsState(prev => prev.map(t => 
        t.id === editTicket.id ? { ...t, ...editTicket } : t
      ))

      const formData = new FormData()
      formData.append('customerName', editTicket.customerName)
      if (editTicket.birthDate) formData.append('birthDate', editTicket.birthDate)
      formData.append('locationMap', editTicket.locationMap)
      formData.append('phoneNumber', editTicket.phoneNumber)
      formData.append('package', editTicket.package)
      formData.append('marketingName', editTicket.marketingName)
      formData.append('description', editTicket.description || '')
      if (editTicket.pengawalan) formData.append('pengawalan', editTicket.pengawalan)
      if (editTicket.kmz) formData.append('kmz', editTicket.kmz)
      if (editTicket.pembayaran) formData.append('pembayaran', editTicket.pembayaran)
      if (editTicket.teknisi) formData.append('teknisi', editTicket.teknisi)
      if (canEditStatus) formData.append('status', normalizeStatus(editTicket.status))
      
      // ODP Integration
      if (editTicket.odpId) formData.append('odpId', String(editTicket.odpId))
      if (editTicket.portNumber) formData.append('portNumber', String(editTicket.portNumber))
      
      // New fields
      if (editTicket.installedDate) formData.append('installedDate', editTicket.installedDate)
      if (editFile) formData.append('fotoRumah', editFile)

      const res = await fetch(`/api/tickets/${editTicket.id}`, {
        method: 'PUT',
        body: formData,
      })

      if (res.ok) {
        setEditTicket(null)
        setEditFile(null)
        router.refresh()
      } else {
        alert('Failed to update ticket')
        router.refresh() // Revert
      }
    } catch {
      alert('An error occurred during update')
      router.refresh()
    } finally {
      setLoadingId(null)
    }
  }

  const handleDeleteTicket = async (e: React.MouseEvent, id: number) => {
    e.preventDefault()
    e.stopPropagation()
    
    const isConfirmed = confirm('Apakah Anda yakin ingin menghapus data ini?')

    if (isConfirmed) {
      setLoadingId(id)
      try {
        const res = await fetch(`/api/tickets/${id}`, {
          method: 'DELETE',
        })

        if (res.ok) {
          router.refresh()
        } else {
          alert('Gagal menghapus data')
        }
      } catch {
        alert('Terjadi kesalahan saat menghapus data')
      } finally {
        setLoadingId(null)
      }
    }
  }

  const handleSaveKmz = async (id: number, value: string) => {
    // Optimistic update
    setTicketsState(prev => prev.map(t => 
      t.id === id ? { ...t, kmz: value } : t
    ))
    setKmzEdit(null)

    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kmz: value }),
      })
      if (res.ok) {
        router.refresh()
      } else {
        alert('Gagal menyimpan KMZ')
        router.refresh()
      }
    } catch {
      alert('Error menyimpan KMZ')
      router.refresh()
    }
  }

  const handleExportExcel = async () => {
    setIsExporting(true)
    try {
      const XLSX = await import('xlsx')

      // Fetch all data based on current filters
      const params = new URLSearchParams()
      params.set('month', month.toString())
      params.set('year', year.toString())
      params.set('all', '1')
      if (status !== 'ALL') params.set('status', status)
      if (marketing) params.set('marketing', marketing)
      if (search) params.set('search', search)
      if (psb === '1' || psb === '0') params.set('psb', psb)

      const res = await fetch(`/api/tickets?${params.toString()}`)
      if (!res.ok) throw new Error('Failed to fetch data for export')
      const allTickets: Ticket[] = await res.json()

      const dataToExport = allTickets.map(ticket => ({
        'Nama Pelanggan': ticket.customerName,
        'Tanggal Lahir': ticket.birthDate ? format(new Date(ticket.birthDate), 'dd/MM/yyyy') : '-',
        'Maps Lokasi': ticket.locationMap,
        'Tgl Request': format(new Date(ticket.requestDate), 'dd/MM/yyyy'),
        'Tanggal Pemasangan': ticket.installedDate ? format(new Date(ticket.installedDate), 'dd/MM/yyyy') : '-',
        'Paket': ticket.package,
        'Marketing': toDisplayMarketingName(ticket.marketingName),
        'Nama Teknisi': ticket.teknisi || '-',
        'Pengawalan': ticket.pengawalan || '-',
        'KMZ': ticket.kmz || '-',
        'Keterangan': ticket.description || '-',
        'Pembayaran': ticket.pembayaran || '-',
        'Status': ticket.status,
        'Status PSB': (ticket.status || '').toUpperCase() === 'CLOSE' ? 'TERPASANG' : 'BELUM TERPASANG',
        'No HP': ticket.phoneNumber,
        'Ditutup Oleh': ticket.closedBy?.name || '-'
      }))

      const worksheet = XLSX.utils.json_to_sheet(dataToExport)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Tickets')
      XLSX.writeFile(workbook, `Tickets_Export_${format(new Date(), 'dd-MM-yyyy')}.xlsx`)
    } catch (error) {
      console.error('Export error:', error)
      alert('Failed to export data. Please try again.')
    } finally {
      setIsExporting(false)
    }
  }

  // Pagination Logic
  const currentTickets = ticketsState
  const pageSize = pagination?.pageSize || 25

  // Standard descending numbering: Page 1 starts from totalCount (newest)
  // Example (totalCount: 50, pageSize: 25, page: 1): index 0 -> 50, index 1 -> 49...
  const startingNumber = totalCount - ((currentPage - 1) * pageSize)
  const indexOfFirstItem = (currentPage - 1) * pageSize
  const indexOfLastItem = indexOfFirstItem + currentTickets.length

  const handlePageChange = (newPage: number) => {
    const url = new URL(window.location.href)
    url.searchParams.set('page', newPage.toString())
    router.replace(url.pathname + url.search)
    router.refresh()
  }

  const handleLimitChange = (newLimit: number) => {
    const base = `/list?month=${month}&year=${year}&page=1`
    const statusPart = status === 'ALL' ? '' : `&status=${status}`
    const marketingPart = marketing.trim() ? `&marketing=${encodeURIComponent(marketing.trim())}` : ''
    const searchPart = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''
    const psbPart = psb === '1' || psb === '0' ? `&psb=${psb}` : ''
    const limitPart = newLimit !== 25 ? `&limit=${newLimit}` : ''
    const url = `${base}${statusPart}${marketingPart}${searchPart}${psbPart}${limitPart}`
    router.replace(url)
    router.refresh()
  }

  const handleImportClick = () => {
    const el = document.getElementById(fileInputId) as HTMLInputElement | null
    el?.click()
  }

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsImporting(true)
    setImportError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch('/api/tickets/import', { method: 'POST', body: form })
      const data = (await res.json()) as { error?: string; message?: string }
      if (!res.ok) {
        throw new Error(data.error || 'Gagal import')
      }
      alert(data.message || 'Import selesai')
      router.refresh()
    } catch (err: unknown) {
      console.error('Import error', err)
      const msg = err instanceof Error ? err.message : String(err)
      setImportError(msg || 'Gagal import')
      alert('Gagal import: ' + (msg || 'Unknown error'))
    } finally {
      setIsImporting(false)
      e.target.value = ''
    }
  }

  const handleBulkDelete = async () => {
    if (!canBulkDelete) return
    const text = prompt('Ketik HAPUS untuk konfirmasi hapus semua data sesuai filter saat ini:')
    if (text !== 'HAPUS') return
    setIsBulkDeleting(true)
    try {
      const res = await fetch('/api/tickets/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          year,
          status,
          marketing,
          search,
          confirmText: text,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert((data as { error?: string })?.error ?? 'Gagal menghapus data')
        return
      }
      setTicketsState([])
      router.refresh()
    } catch {
      alert('Terjadi kesalahan saat menghapus data')
    } finally {
      setIsBulkDeleting(false)
    }
  }

  const selectedSet = new Set(selectedTicketIds)

  const toggleSelectedTicket = (id: number) => {
    setSelectedTicketIds((prev) => {
      const set = new Set(prev)
      if (set.has(id)) set.delete(id)
      else set.add(id)
      return Array.from(set)
    })
  }

  const toggleSelectAllOnPage = () => {
    const pageIds = currentTickets.map((t) => t.id)
    setSelectedTicketIds((prev) => {
      const prevSet = new Set(prev)
      const allSelected = pageIds.length > 0 && pageIds.every((id) => prevSet.has(id))
      if (allSelected) {
        return prev.filter((id) => !pageIds.includes(id))
      }
      for (const id of pageIds) prevSet.add(id)
      return Array.from(prevSet)
    })
  }

  const buildScheduleText = useCallback(
    (dateValue: string, selected: Ticket[]) => {
      const dateText = dateValue ? format(new Date(dateValue), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy')
      const header = `*JADWAL PSB ${dateText}*`

      const normalizeTeam = (value: string | null | undefined) => {
        const raw = String(value ?? '').trim()
        if (!raw) return '-'
        if (/teknisi/i.test(raw)) return raw
        return `Teknisi ${raw}`
      }

      const lines: string[] = [header, '']
      selected.forEach((ticket, idx) => {
        lines.push(`${idx + 1}. Nama\t: ${ticket.customerName || '-'}`)
        lines.push(`   Tanggal Lahir: ${ticket.birthDate ? format(new Date(ticket.birthDate), 'dd/MM/yyyy') : '-'}`)
        lines.push(`   Link Maps\t: \`${ticket.locationMap || '-'}\``)
        lines.push(`   No WA\t: ${ticket.phoneNumber || '-'}`)
        lines.push(`   Paket\t: ${ticket.package || '-'}`)
        lines.push(`   Marketing\t: ${getVisibleMarketingName(ticket.marketingName)}`)
        lines.push(`   Team         : ${normalizeTeam(ticket.teknisi)}`)
        lines.push('')
      })
      return lines.join('\n')
    },
    []
  )

  const handleOpenSchedule = () => {
    if (!canCreateSchedule) return
    if (selectedTicketIds.length === 0) return
    setScheduleCopied(false)
    setScheduleModalOpen(true)
  }

  const handleOpenDispatch = async () => {
    if (!canDispatchPsb) return
    if (selectedTicketIds.length === 0) return
    setDispatchError('')
    setDispatchModalOpen(true)
    if (technicianOptions.length === 0) {
      try {
        const res = await fetch('/api/users?role=TEKNISI,TROUBLESHOOTS,DISMANTLE')
        const data = await res.json().catch(() => [])
        if (res.ok && Array.isArray(data)) {
          setTechnicianOptions(
            data.map((u: { id: number; name: string; role: string }) => ({ id: u.id, name: u.name, role: u.role }))
          )
        }
      } catch {
        // Biarkan kosong; dropdown menampilkan pesan bila gagal dimuat.
      }
    }
  }

  const handleSubmitDispatch = async () => {
    if (!canDispatchPsb) return
    if (selectedTicketIds.length === 0) {
      setDispatchError('Pilih minimal satu data terlebih dahulu.')
      return
    }
    const technicianId = parseInt(dispatchTechnicianId, 10)
    if (!Number.isFinite(technicianId)) {
      setDispatchError('Pilih teknisi terlebih dahulu.')
      return
    }
    setDispatchSubmitting(true)
    setDispatchError('')
    try {
      const res = await fetch('/api/tickets/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedTicketIds, technicianId, scheduledDate: dispatchDate || undefined }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setDispatchError((data as { error?: string })?.error || 'Gagal membuat Ticket PSB')
        return
      }
      setDispatchModalOpen(false)
      setSelectedTicketIds([])
      router.refresh()
    } catch {
      setDispatchError('Terjadi kesalahan saat membuat Ticket PSB.')
    } finally {
      setDispatchSubmitting(false)
    }
  }

  const handleUndispatch = async (ticketId: number) => {
    if (!canDispatchPsb) return
    if (!confirm('Batalkan Ticket PSB untuk data ini? Tiket kembali OPEN dan teknisi dilepas.')) return
    const reasonInput = window.prompt('Alasan pembatalan Ticket PSB (opsional):')
    if (reasonInput === null) return
    const reason = reasonInput.trim()
    setUndispatchingId(ticketId)
    try {
      const res = await fetch('/api/tickets/undispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [ticketId], reason: reason || undefined }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert((data as { error?: string })?.error || 'Gagal membatalkan Ticket PSB')
        return
      }
      setTicketsState((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                status: 'OPEN',
                teknisi: null,
                assignedTechnicianId: null,
                scheduledDate: null,
                dispatchedAt: null,
                dispatchedBy: null,
                unassignedAt: new Date().toISOString(),
                unassignReason: reason || null,
              }
            : t
        )
      )
      router.refresh()
    } catch {
      alert('Terjadi kesalahan saat membatalkan Ticket PSB')
    } finally {
      setUndispatchingId(null)
    }
  }

  const handleCopySchedule = async () => {
    try {
      const selectedTickets = ticketsState.filter((t) => selectedSet.has(t.id))
      const text = buildScheduleText(scheduleDate, selectedTickets)
      await navigator.clipboard.writeText(text)
      setScheduleCopied(true)
      window.setTimeout(() => setScheduleCopied(false), 1200)
    } catch {
      alert('Gagal copy jadwal')
    }
  }

  const handleCopySummary = async () => {
    if (!summaryTicket) return
    try {
      await navigator.clipboard.writeText(buildSummaryText(summaryTicket))
      setSummaryCopyError('')
      setSummaryCopied(true)
      window.setTimeout(() => setSummaryCopied(false), 1500)
    } catch {
      setSummaryCopyError('Gagal menyalin ringkasan tiket.')
    }
  }

  const handleShareScheduleWa = () => {
    const selectedTickets = ticketsState.filter((t) => selectedSet.has(t.id))
    const text = buildScheduleText(scheduleDate, selectedTickets)
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`
    window.open(url, '_blank', 'noreferrer')
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-3">
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-center dark:border-red-800 dark:bg-red-950">
          <div className="flex flex-col items-center justify-center leading-tight">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:text-red-300 md:hidden">Open</span>
            <span className="text-base font-semibold text-red-800 dark:text-red-200 md:hidden">{counts?.OPEN ?? 0}</span>
            <span className="hidden text-xs font-medium text-red-700 dark:text-red-300 md:inline">Open</span>
            <span className="hidden text-lg font-semibold text-red-800 dark:text-red-200 md:inline">{counts?.OPEN ?? 0}</span>
          </div>
        </div>
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-center dark:border-blue-800 dark:bg-blue-950">
          <div className="flex flex-col items-center justify-center leading-tight">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300 md:hidden">On Progress</span>
            <span className="text-base font-semibold text-blue-800 dark:text-blue-200 md:hidden">{counts?.ON_PROGRESS ?? 0}</span>
            <span className="hidden text-xs font-medium text-blue-700 dark:text-blue-300 md:inline">On Progress</span>
            <span className="hidden text-lg font-semibold text-blue-800 dark:text-blue-200 md:inline">{counts?.ON_PROGRESS ?? 0}</span>
          </div>
        </div>
        <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-center dark:border-green-800 dark:bg-green-950">
          <div className="flex flex-col items-center justify-center leading-tight">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-green-700 dark:text-green-300 md:hidden">Close</span>
            <span className="text-base font-semibold text-green-800 dark:text-green-200 md:hidden">{counts?.CLOSE ?? 0}</span>
            <span className="hidden text-xs font-medium text-green-700 dark:text-green-300 md:inline">Close</span>
            <span className="hidden text-lg font-semibold text-green-800 dark:text-green-200 md:inline">{counts?.CLOSE ?? 0}</span>
          </div>
        </div>
      </div>

      <Card className="flex w-full flex-col gap-2 p-3 md:flex-row md:flex-nowrap md:items-end md:gap-3">
        <div className="grid w-full grid-cols-2 gap-2 md:flex md:min-w-0 md:flex-1 md:flex-nowrap md:items-end md:gap-3">
          <div className="flex min-w-0 flex-col md:flex-1">
            <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Bulan</span>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
            >
              {months.map((m, i) => (
                <option key={i} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div className="flex min-w-0 flex-col md:flex-1">
            <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Tahun</span>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
            >
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          <div className="flex min-w-0 flex-col md:flex-1">
            <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value.toUpperCase())}
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
            >
              <option value="ALL">Semua</option>
              <option value="OPEN">OPEN</option>
              <option value="ON_PROGRESS">ON PROGRESS</option>
              <option value="CLOSE">CLOSE</option>
            </select>
          </div>
          {canFilterPsb && (
            <div className="flex min-w-0 flex-col md:flex-1">
              <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Ticket PSB</span>
              <select
                value={psb}
                onChange={(e) => setPsb(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              >
                <option value="ALL">Semua</option>
                <option value="1">Sudah Didistribusikan</option>
                <option value="0">Belum Didistribusikan</option>
              </select>
            </div>
          )}
          {isAdmin && (
            <div className="hidden min-w-0 flex-col md:flex md:flex-1">
              <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Divisi</span>
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              >
                <option value="ALL">Semua Division</option>
                <option value="PENJUALAN">Penjualan</option>
                <option value="CS_ADMIN">CS & Admin CS</option>
                <option value="NOC_TROUBLESHOOTS">NOC & Troubleshoots</option>
                <option value="CREATOR_DIGITAL">Creator Digital</option>
              </select>
            </div>
          )}
          {userRole !== 'MARKETING' && (
            <div className="flex min-w-0 flex-col md:flex-1">
              <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Marketing</span>
              <input
                type="text"
                value={marketing}
                onChange={(e) => setMarketing(e.target.value)}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                placeholder="Cari nama..."
              />
            </div>
          )}
          <div className="col-span-2 flex min-w-0 flex-col md:col-span-1 md:flex-1">
            <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Cari Tiket</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
              placeholder="Nama, No Tiket..."
            />
          </div>
        </div>
        <div className="flex shrink-0 flex-row flex-nowrap items-center justify-end gap-2">
            {canCreateSchedule && (
              <button
                type="button"
                onClick={handleOpenSchedule}
                disabled={selectedTicketIds.length === 0}
                className="whitespace-nowrap rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600 sm:w-auto disabled:opacity-60"
                title={selectedTicketIds.length === 0 ? 'Pilih minimal satu data dulu' : 'Buat jadwal dari data terpilih'}
              >
                Jadwal ({selectedTicketIds.length})
              </button>
            )}
            {canDispatchPsb && (
              <button
                type="button"
                onClick={handleOpenDispatch}
                disabled={selectedTicketIds.length === 0}
                className="whitespace-nowrap rounded-md border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200 dark:hover:bg-indigo-900 sm:w-auto"
                title={selectedTicketIds.length === 0 ? 'Pilih minimal satu data dulu' : 'Buat Ticket PSB untuk teknisi'}
              >
                Ticket ({selectedTicketIds.length})
              </button>
            )}
            {canManageRows && (
              <>
                <input
                  id={fileInputId}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={handleImportFileChange}
                />
                <button
                  onClick={handleImportClick}
                  disabled={isImporting}
                  className="hidden whitespace-nowrap rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600 md:inline-flex sm:w-auto disabled:opacity-60"
                  title="Import Excel (Admin/CS/NOC)"
                >
                  <span className="inline-flex items-center gap-2">
                    <Upload className="h-4 w-4" />
                    {isImporting ? 'Mengimpor...' : 'Import'}
                  </span>
                </button>
              </>
            )}
            <button
              onClick={handleExportExcel}
              disabled={isExporting}
              className="hidden whitespace-nowrap rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600 md:inline-flex sm:w-auto disabled:opacity-60"
            >
              {isExporting ? 'Mengekspor...' : 'Ekspor'}
            </button>
            {canBulkDelete && (
              <button
                onClick={handleBulkDelete}
                disabled={isBulkDeleting}
                className="whitespace-nowrap rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white sm:w-auto disabled:opacity-60"
                title="Hapus semua data sesuai filter"
              >
                {isBulkDeleting ? 'Menghapus...' : 'Hapus'}
              </button>
            )}
        </div>
      </Card>

      {isAdmin && (
        <div className="hidden rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 md:block">
          {divisionDescriptions[division] || divisionDescriptions.ALL}
        </div>
      )}

      {readOnly && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200">
          {isMarketing
            ? 'Role Anda hanya dapat melihat data PSB, tetapi tetap dapat mengisi kolom Pengawalan pada tiket milik Anda.'
            : 'Role Anda hanya dapat melihat data PSB tanpa edit, close, import, atau hapus.'}
        </div>
      )}

      {importError && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
          {importError}
        </div>
      )}

      <div className="space-y-2 md:hidden">
        {currentTickets.length === 0 ? (
          <Card>
            <EmptyState compact title="No data for this period" />
          </Card>
        ) : currentTickets.map((ticket, index) => (
          <Card key={ticket.id} className="overflow-hidden p-0">
            <div className="flex min-w-0 items-center gap-2 p-3">
              {canSelectRows && (
                <input
                  type="checkbox"
                  checked={selectedSet.has(ticket.id)}
                  onChange={() => toggleSelectedTicket(ticket.id)}
                  className="h-4 w-4 shrink-0 rounded border-gray-300 text-gray-900 focus:ring-0 dark:text-gray-100"
                  aria-label={`Pilih ${ticket.customerName}`}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); openSummaryModal(ticket) }}
                    className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-ink hover:underline"
                  >
                    {ticket.customerName}
                  </button>
                  <span className={clsx(
                    'inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight',
                    ticket.status === 'OPEN'
                      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300'
                      : (ticket.status === 'ON_PROGRESS' || ticket.status === 'PENDING')
                        ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300'
                        : ticket.status === 'CLOSE'
                          ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-300'
                          : 'border-gray-200 bg-gray-100 text-gray-700 dark:border-gray-700 dark:bg-gray-700 dark:text-gray-200'
                  )}>
                    {ticket.status === 'PENDING' ? 'ON_PROGRESS' : ticket.status}
                  </span>
                </div>
                <div className="truncate text-[11px] text-ink-muted">
                  #{startingNumber - index} · {format(new Date(ticket.requestDate), 'dd/MM/yyyy')} · {ticket.package || '-'}
                </div>
                {ticket.assignedTechnicianId && (
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                      Ticket PSB
                    </span>
                    <span className="text-[10px] text-ink-muted">
                      {ticket.teknisi || '-'}
                      {ticket.scheduledDate ? ` · ${formatScheduleDate(ticket.scheduledDate)}` : ''}
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileExpandedTicketId(mobileExpandedTicketId === ticket.id ? null : ticket.id)}
                className="shrink-0 text-gray-500 hover:text-blue-600 dark:text-white dark:hover:text-blue-300"
                aria-label={`${mobileExpandedTicketId === ticket.id ? 'Tutup' : 'Buka'} detail ${ticket.customerName}`}
                aria-expanded={mobileExpandedTicketId === ticket.id}
              >
                {mobileExpandedTicketId === ticket.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
            </div>
            {mobileExpandedTicketId === ticket.id && (
              <div className="border-t border-line px-3 pb-3 pt-3">
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Tanggal Request</span>
                    {format(new Date(ticket.requestDate), 'dd/MM/yyyy')}
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Tanggal Pasang</span>
                    {ticket.installedDate ? format(new Date(ticket.installedDate), 'dd/MM/yyyy') : '-'}
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Paket</span>
                    <span className="line-clamp-1">{ticket.package || '-'}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Marketing</span>
                    <span className="line-clamp-1">{getVisibleMarketingName(ticket.marketingName)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Pengawalan</span>
                    {canEditPengawalan(ticket) ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={(ticket.pengawalan || '').toLowerCase()}
                          onChange={(e) => handleUpdatePengawalan(ticket.id, e.target.value)}
                          className="rounded border-gray-300 bg-white py-1 text-xs text-black focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                        >
                          <option value="">-</option>
                          <option value="tidak">Tidak</option>
                          <option value="onsite">Onsite</option>
                          <option value="onchat">Onchat</option>
                        </select>
                        {!(ticket.pengawalan || '').trim() && <PengawalanMissingBadge />}
                      </div>
                    ) : (
                      <span className="capitalize">{ticket.pengawalan ? ticket.pengawalan : <PengawalanMissingBadge />}</span>
                    )}
                  </div>
                  {ticket.assignedTechnicianId && (
                    <div className="col-span-2">
                      <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Ticket PSB</span>
                      <span>
                        {ticket.teknisi || '-'}
                        {ticket.scheduledDate ? ` · Jadwal ${formatScheduleDate(ticket.scheduledDate)}` : ''}
                      </span>
                    </div>
                  )}
                  {ticket.dispatchedAt && (
                    <div className="col-span-2">
                      <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Dijadwalkan Oleh</span>
                      <span>{ticket.dispatchedBy?.name || 'CS'} · {formatJakartaDateTime(ticket.dispatchedAt)}</span>
                    </div>
                  )}
                  {ticket.unassignedAt && (
                    <div className="col-span-2">
                      <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Dibatalkan Oleh</span>
                      <span className="text-amber-700 dark:text-amber-400">
                        {ticket.unassignedBy?.name || '-'} · {formatJakartaDateTime(ticket.unassignedAt)}
                        {ticket.unassignReason ? ` — ${ticket.unassignReason}` : ''}
                      </span>
                    </div>
                  )}
                  <div className="col-span-2">
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">Keterangan</span>
                    <span className="line-clamp-2 whitespace-pre-wrap">{ticket.description || '-'}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="block text-[10px] uppercase text-gray-500 dark:text-gray-400">No WA Aktif</span>
                    <a
                      href={`https://wa.me/${ticket.phoneNumber.replace(/^0/, '62').replace(/\D/g, '')}${defaultTemplate ? `?text=${encodeURIComponent(formatMessage(defaultTemplate, ticket))}` : ''}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {ticket.phoneNumber}
                    </a>
                  </div>
                </div>

                <div className="mt-3 border-t border-line pt-3">
                  <div className="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-200">Aksi</div>
                  <div className="flex flex-wrap gap-2">
                    {canManageRows ? (
                      <>
                        {ticket.status !== 'OPEN' && canClose && (
                          <button
                            onClick={(e) => handleReopenTicket(e, ticket.id)}
                            disabled={loadingId === ticket.id}
                            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
                          >
                            Reopen
                          </button>
                        )}

                        <button
                          onClick={(e) => handleOnProgressTicket(e, ticket.id)}
                          disabled={loadingId === ticket.id || !(ticket.status === 'OPEN' && canClose)}
                          className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-100 disabled:opacity-50"
                        >
                          Process
                        </button>

                        <button
                          onClick={(e) => handleCloseTicket(e, ticket.id)}
                          disabled={loadingId === ticket.id || !(canClose && ['OPEN', 'ON_PROGRESS'].includes(ticket.status === 'PENDING' ? 'ON_PROGRESS' : ticket.status))}
                          className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-xs font-semibold text-green-600 hover:bg-green-100 disabled:opacity-50"
                        >
                          Close
                        </button>

                        <button
                          onClick={(e) => handleEditTicket(e, ticket.id)}
                          className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                        >
                          Edit
                        </button>

                        {canDelete && (
                          <button
                            onClick={(e) => handleDeleteTicket(e, ticket.id)}
                            disabled={loadingId === ticket.id}
                            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-100 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        )}
                        {canCreateBA && (
                          <button
                            onClick={() => setBaTicket(ticket)}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-100"
                          >
                            <FileText size={13} />
                            Create BA
                          </button>
                        )}
                        {ticket.assignedTechnicianId && ticket.status !== 'CLOSE' && (
                          <button
                            onClick={() => handleUndispatch(ticket.id)}
                            disabled={undispatchingId === ticket.id}
                            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                          >
                            {undispatchingId === ticket.id ? 'Membatalkan...' : 'Batal Ticket PSB'}
                          </button>
                        )}
                      </>
                    ) : (
                      ticket.status === 'CLOSE' && (
                        <div className="rounded border border-green-100 bg-green-50 px-2 py-1 text-xs font-medium text-green-600 dark:border-green-800 dark:bg-green-950 dark:text-green-400">
                          by {ticket.closedBy?.name}
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>

      <Card className="mp-table-enhanced hidden overflow-x-auto overflow-y-hidden md:block">
        <table className="min-w-full border-collapse">
          <thead className="hidden bg-gray-50 md:table-header-group dark:bg-gray-900">
            <tr>
              {canSelectRows && (
                <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={currentTickets.length > 0 && currentTickets.every((t) => selectedSet.has(t.id))}
                    onChange={toggleSelectAllOnPage}
                    className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-0 dark:text-gray-100"
                    aria-label="Pilih semua"
                  />
                </th>
              )}
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">No</th>
              <th className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-300">Nama Pelanggan</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Tanggal Request</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Tanggal Pasang</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Paket</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Marketing</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Pengawalan</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Keterangan</th>
              <th className="px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">Status</th>
              <th className="hidden md:table-cell px-3 py-3 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700 dark:text-gray-200">No WA Aktif</th>
            </tr>
          </thead>
          <tbody className="bg-surface text-center divide-y divide-gray-100 dark:divide-gray-700">
            {currentTickets.map((ticket, index) => (
              <Fragment key={ticket.id}>
                <tr key={ticket.id} className={clsx("hover:bg-gray-50 dark:hover:bg-gray-700", !isMarketing && "transition-colors")}>
                  {canSelectRows && (
                    <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-500 dark:text-gray-400">
                      <input
                        type="checkbox"
                        checked={selectedSet.has(ticket.id)}
                        onChange={() => toggleSelectedTicket(ticket.id)}
                        className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-0 dark:text-gray-100"
                        aria-label={`Pilih ${ticket.customerName}`}
                      />
                    </td>
                  )}
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-500 dark:text-gray-400">
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => setExpandedTicketId(expandedTicketId === ticket.id ? null : ticket.id)}
                        className="text-gray-500 hover:text-blue-600 dark:text-white dark:hover:text-blue-300 focus:outline-none"
                      >
                        {expandedTicketId === ticket.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      <span>{startingNumber - index}</span>
                    </div>
                  </td>
                  <td className="hidden md:table-cell px-3 py-3 text-left text-xs text-gray-900 dark:text-white max-w-[200px]">
                    <button 
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        openSummaryModal(ticket)
                      }}
                      className="text-left text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:underline focus:outline-none line-clamp-2"
                    >
                      {ticket.customerName}
                    </button>
                  </td>
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-500 dark:text-gray-400">
                    {format(new Date(ticket.requestDate), 'dd/MM/yyyy')}
                  </td>
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-500 dark:text-gray-400">
                    {ticket.installedDate ? format(new Date(ticket.installedDate), 'dd/MM/yyyy') : '-'}
                  </td>
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-500 dark:text-gray-400">{ticket.package}</td>
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-500 dark:text-gray-400">{getVisibleMarketingName(ticket.marketingName)}</td>
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-gray-700 dark:text-gray-300 capitalize">
                    {ticket.pengawalan ? ticket.pengawalan : <PengawalanMissingBadge />}
                  </td>
                  <td className="hidden md:table-cell max-w-xs px-3 py-3 text-left text-xs text-gray-700 dark:text-gray-300" title={ticket.description || ''}>
                    <div className="line-clamp-3 whitespace-normal">
                      {ticket.description || '-'}
                    </div>
                  </td>
                  <td className="hidden md:table-cell px-3 py-3 text-xs">
                    <div className="flex flex-col items-center gap-1">
                    <span className={clsx(
                      'inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-center font-semibold leading-tight',
                      (ticket.status === 'ON_PROGRESS' || ticket.status === 'PENDING') ? 'text-[9px] whitespace-normal max-w-[70px]' : 'text-[10px] whitespace-nowrap',
                      ticket.status === 'OPEN'
                        ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300'
                        : (ticket.status === 'ON_PROGRESS' || ticket.status === 'PENDING')
                          ? 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          : ticket.status === 'CLOSE' 
                            ? 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950 dark:text-green-300'
                            : 'border-gray-200 bg-gray-100 text-gray-700 dark:border-gray-700 dark:bg-gray-700 dark:text-gray-200'
                    )}>
                      {(ticket.status === 'PENDING' ? 'ON_PROGRESS' : ticket.status).replace(/_/g, ' ')}
                    </span>
                    {ticket.assignedTechnicianId && (
                      <span
                        className="inline-flex items-center justify-center whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-300"
                        title={`Ticket PSB · ${ticket.teknisi || '-'}${ticket.scheduledDate ? ` · ${formatScheduleDate(ticket.scheduledDate)}` : ''}`}
                      >
                        Ticket PSB
                      </span>
                    )}
                    </div>
                  </td>
                  <td className="hidden md:table-cell whitespace-nowrap px-3 py-3 text-xs text-blue-600 dark:text-blue-400">
                    <a
                      href={`https://wa.me/${ticket.phoneNumber.replace(/^0/, '62').replace(/\D/g, '')}${defaultTemplate ? `?text=${encodeURIComponent(formatMessage(defaultTemplate, ticket))}` : ''}`}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {ticket.phoneNumber}
                    </a>
                  </td>
                </tr>
                {expandedTicketId === ticket.id && (
                  <tr className="bg-gray-50 dark:bg-gray-800">
                    <td colSpan={colSpan} className="px-4 py-4 text-left">
                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800">
                        <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
                          <TicketDetailSection
                            title="Detail Pelanggan"
                            rows={[
                              { label: 'Tanggal Lahir', value: ticket.birthDate ? format(new Date(ticket.birthDate), 'dd/MM/yyyy') : '-' },
                              {
                                label: 'Lokasi Maps',
                                value: ticket.locationMap?.trim() ? (
                                  <a href={ticket.locationMap} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                                    Buka Lokasi
                                  </a>
                                ) : '-',
                              },
                              {
                                label: 'Foto Rumah',
                                value: ticket.hasPhoto || ticket.fotoRumah ? (
                                  <a href={ticket.fotoRumah || `/api/tickets/${ticket.id}/photo`} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                                    Lihat Foto
                                  </a>
                                ) : '-',
                              },
                            ]}
                          />
                          <TicketDetailSection
                            title="Data Layanan"
                            rows={[
                              {
                                label: 'Pengawalan',
                                value: canEditPengawalan(ticket) ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      value={(ticket.pengawalan || '').toLowerCase()}
                                      onChange={(e) => handleUpdatePengawalan(ticket.id, e.target.value)}
                                      className="w-full max-w-xs rounded border-gray-300 bg-white py-1.5 text-xs text-black focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                                    >
                                      <option value="">-</option>
                                      <option value="tidak">Tidak</option>
                                      <option value="onsite">Onsite</option>
                                      <option value="onchat">Onchat</option>
                                    </select>
                                    {!(ticket.pengawalan || '').trim() && <PengawalanMissingBadge />}
                                  </div>
                                ) : (ticket.pengawalan || '').trim() ? (
                                  <span className="capitalize">{ticket.pengawalan}</span>
                                ) : <PengawalanMissingBadge />,
                              },
                              {
                                label: 'KMZ',
                                value: canEditKmz ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      value={kmzEdit?.id === ticket.id ? kmzEdit.value : (ticket.kmz || '')}
                                      onChange={(e) => setKmzEdit({ id: ticket.id, value: e.target.value })}
                                      className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1 text-xs text-black dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                                      placeholder="Masukkan atau edit KMZ"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveKmz(ticket.id, kmzEdit?.id === ticket.id ? kmzEdit.value : (ticket.kmz || ''))}
                                      className="rounded bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-blue-700"
                                    >
                                      Simpan
                                    </button>
                                    {kmzEdit?.id === ticket.id && (
                                      <button
                                        type="button"
                                        onClick={() => setKmzEdit(null)}
                                        className="rounded bg-gray-200 px-2 py-1 text-[10px] text-gray-700 hover:bg-gray-300 dark:bg-gray-600 dark:text-gray-200 dark:hover:bg-gray-500"
                                      >
                                        Batal
                                      </button>
                                    )}
                                  </div>
                                ) : ticket.kmz ? (
                                  <a href={ticket.kmz} target="_blank" rel="noreferrer" className="font-medium text-blue-600 hover:underline dark:text-blue-400">Buka KMZ</a>
                                ) : '-',
                              },
                              {
                                label: 'Pembayaran',
                                value: canManageRows ? (
                                  <select
                                    value={ticket.pembayaran || ''}
                                    onChange={(e) => handleUpdatePembayaran(ticket.id, e.target.value)}
                                    className="w-full max-w-xs rounded border-gray-300 bg-white py-1.5 text-xs text-black focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                                  >
                                    <option value="">- Pilih -</option>
                                    <option value="Cash">Cash</option>
                                    <option value="TF">TF</option>
                                  </select>
                                ) : ticket.pembayaran || '-',
                              },
                              {
                                label: 'Ticket PSB',
                                value: ticket.assignedTechnicianId ? (
                                  <span className="font-medium text-indigo-600 dark:text-indigo-300">
                                    {ticket.teknisi || '-'}
                                    {ticket.scheduledDate ? ` · Jadwal ${formatScheduleDate(ticket.scheduledDate)}` : ''}
                                  </span>
                                ) : '-',
                              },
                              {
                                label: 'Dijadwalkan Oleh',
                                value: ticket.dispatchedAt
                                  ? `${ticket.dispatchedBy?.name || 'CS'} · ${formatJakartaDateTime(ticket.dispatchedAt)}`
                                  : '-',
                              },
                              ...(ticket.unassignedAt
                                ? [{
                                    label: 'Dibatalkan Oleh',
                                    value: (
                                      <span className="font-medium text-amber-700 dark:text-amber-400">
                                        {ticket.unassignedBy?.name || '-'} · {formatJakartaDateTime(ticket.unassignedAt)}
                                        {ticket.unassignReason ? ` — ${ticket.unassignReason}` : ''}
                                      </span>
                                    ),
                                  }]
                                : []),
                              { label: 'Ditutup Oleh', value: ticket.closedBy?.name || '-' },
                            ]}
                          />
                        </div>

                        <div className="mt-4 border-t border-gray-200 pt-4 dark:border-gray-600">
                          <div className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-200">Aksi</div>
                          <div className="flex flex-wrap gap-3">
                            {canManageRows ? (
                              <>
                                {ticket.status !== 'OPEN' && canClose && (
                                  <button
                                    onClick={(e) => handleReopenTicket(e, ticket.id)}
                                    disabled={loadingId === ticket.id}
                                    className="rounded-md bg-red-50 text-red-600 px-3 py-2 text-xs font-semibold hover:bg-red-100 disabled:opacity-50 border border-red-200"
                                  >
                                    Reopen
                                  </button>
                                )}

                                <button
                                  onClick={(e) => handleOnProgressTicket(e, ticket.id)}
                                  disabled={loadingId === ticket.id || !(ticket.status === 'OPEN' && canClose)}
                                  className="rounded-md bg-blue-50 text-blue-600 px-3 py-2 text-xs font-semibold hover:bg-blue-100 disabled:opacity-50 border border-blue-200"
                                >
                                  Process
                                </button>
                                
                                <button
                                  onClick={(e) => handleCloseTicket(e, ticket.id)}
                                  disabled={loadingId === ticket.id || !(canClose && ['OPEN', 'ON_PROGRESS'].includes(ticket.status === 'PENDING' ? 'ON_PROGRESS' : ticket.status))}
                                  className="rounded-md bg-green-50 text-green-600 px-3 py-2 text-xs font-semibold hover:bg-green-100 disabled:opacity-50 border border-green-200"
                                >
                                  Close
                                </button>

                                <button
                                  onClick={(e) => handleEditTicket(e, ticket.id)}
                                  className="rounded-md bg-gray-50 text-gray-700 px-3 py-2 text-xs font-semibold hover:bg-gray-100 border border-gray-200"
                                >
                                  Edit
                                </button>

                                {canDelete && (
                                  <button
                                    onClick={(e) => handleDeleteTicket(e, ticket.id)}
                                    disabled={loadingId === ticket.id}
                                    className="rounded-md bg-red-50 text-red-600 px-3 py-2 text-xs font-semibold hover:bg-red-100 disabled:opacity-50 border border-red-200"
                                  >
                                    Delete
                                  </button>
                                )}
                                {canCreateBA && (
                                  <button
                                    onClick={() => setBaTicket(ticket)}
                                    className="inline-flex items-center gap-1 rounded-md bg-amber-50 text-amber-700 px-3 py-2 text-xs font-semibold hover:bg-amber-100 border border-amber-200"
                                  >
                                    <FileText size={13} />
                                    Create BA
                                  </button>
                                )}
                                {ticket.assignedTechnicianId && ticket.status !== 'CLOSE' && (
                                  <button
                                    onClick={() => handleUndispatch(ticket.id)}
                                    disabled={undispatchingId === ticket.id}
                                    className="rounded-md bg-amber-50 text-amber-700 px-3 py-2 text-xs font-semibold hover:bg-amber-100 disabled:opacity-50 border border-amber-200"
                                  >
                                    {undispatchingId === ticket.id ? 'Membatalkan...' : 'Batal Ticket PSB'}
                                  </button>
                                )}
                              </>
                            ) : (
                              ticket.status === 'CLOSE' && (
                                <div className="text-xs text-green-600 dark:text-green-400 font-medium px-2 py-1 bg-green-50 dark:bg-green-950 rounded border border-green-100 dark:border-green-800">
                                  by {ticket.closedBy?.name}
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {ticketsState.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="border border-line">
                  <EmptyState compact title="No data for this period" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      <div className="flex flex-col items-center justify-between space-y-2 py-1 mt-1 md:flex-row md:space-y-0">
        <div className="flex items-center space-x-4">
          <div className="text-xs text-gray-700 dark:text-gray-300">
            Menampilkan <span className="font-medium">{ticketsState.length > 0 ? indexOfFirstItem + 1 : 0}</span> sampai{' '}
            <span className="font-medium">{Math.min(indexOfLastItem, totalCount)}</span> dari{' '}
            <span className="font-medium">{totalCount}</span> hasil
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
           <div className="flex items-center gap-2 mr-2">
            <span className="text-xs text-gray-700 dark:text-gray-300">Tampilkan</span>
            <select
              value={pageSize}
              onChange={(e) => handleLimitChange(Number(e.target.value))}
              className="block rounded-md border-0 py-1 pl-3 pr-8 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-blue-600 text-xs sm:leading-6 dark:bg-gray-700 dark:text-white dark:ring-gray-600 h-8"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={75}>75</option>
              <option value={100}>100</option>
            </select>
          </div>
           <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
              <button
                onClick={() => handlePageChange(Math.max(currentPage - 1, 1))}
                disabled={currentPage === 1}
                className="relative inline-flex items-center rounded-l-md px-1 py-1 text-gray-400 dark:text-gray-300 ring-1 ring-inset ring-gray-300 dark:ring-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 bg-white dark:bg-gray-800 focus:z-20 focus:outline-offset-0 disabled:opacity-50 transition-colors"
              >
                <span className="sr-only">Previous</span>
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
                </svg>
              </button>
              
               <span className="relative inline-flex items-center px-2 py-1 text-xs font-semibold text-gray-900 dark:text-white ring-1 ring-inset ring-gray-300 dark:ring-gray-600 bg-white dark:bg-gray-800 focus:outline-offset-0">
                 {currentPage} / {totalPages}
               </span>

              <button
                onClick={() => handlePageChange(Math.min(currentPage + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="relative inline-flex items-center rounded-r-md px-1 py-1 text-gray-400 dark:text-gray-300 ring-1 ring-inset ring-gray-300 dark:ring-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 bg-white dark:bg-gray-800 focus:z-20 focus:outline-offset-0 disabled:opacity-50 transition-colors"
              >
                <span className="sr-only">Next</span>
                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
                </svg>
              </button>
           </nav>
        </div>
      </div>

      {summaryTicket && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-gray-950/80 p-4 backdrop-blur-sm transition-all duration-300"
          onClick={closeSummaryModal}
        >
          <div className="flex min-h-full items-center justify-center">
          <div
            className="w-full max-w-md overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 sm:px-6 sm:py-4 dark:border-gray-700">
              <SectionHeading title="Ringkasan Tiket" description="Lihat data utama pelanggan secara cepat." />
              <button
                onClick={closeSummaryModal}
                className="rounded-md p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-300"
              >
                <span className="sr-only">Close</span>
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-4 py-4 text-sm text-gray-600 dark:text-gray-300 sm:px-6 sm:py-5">
                  <div className="space-y-3 leading-relaxed">
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">Nama</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span> <span className="text-gray-900 dark:text-white">{summaryTicket.customerName}</span>
                    </div>
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">Tanggal Lahir</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span> <span className="text-gray-900 dark:text-white">{summaryTicket.birthDate ? format(new Date(summaryTicket.birthDate), 'dd/MM/yyyy') : '-'}</span>
                    </div>
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">Link Maps</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span> <span className="text-gray-900 dark:text-white break-all">{summaryTicket.locationMap}</span>
                    </div>
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">No WA</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span> <span className="text-gray-900 dark:text-white">{summaryTicket.phoneNumber}</span>
                    </div>
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">Paket</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span> <span className="text-gray-900 dark:text-white">{summaryTicket.package}</span>
                    </div>
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">Marketing</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span> <span className="text-gray-900 dark:text-white">{getVisibleMarketingName(summaryTicket.marketingName)}</span>
                    </div>
                    <div className="whitespace-pre-wrap" style={{ tabSize: '130px' }}>
                      <span className="font-medium text-gray-500 dark:text-gray-400">Keterangan</span>{'\t'}
                      <span className="font-medium text-gray-400 dark:text-gray-500">:</span>{' '}
                      <span className="text-gray-900 dark:text-white break-words">{summaryTicket.description || '-'}</span>
                    </div>
                  </div>
                </div>
            <div className="rounded-b-xl border-t border-gray-100 bg-gray-50 px-4 py-3 sm:px-6 sm:py-4 dark:border-gray-700 dark:bg-gray-900">
              {summaryCopyError && (
                <p className="mb-2 text-sm text-red-600 dark:text-red-400" role="alert">
                  {summaryCopyError}
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200 dark:hover:bg-blue-900 sm:w-auto"
                  onClick={handleCopySummary}
                >
                  <Clipboard className="h-4 w-4" />
                  {summaryCopied ? 'Tersalin' : 'Salin Ringkasan'}
                </button>
                <button
                  type="button"
                  className="inline-flex w-full justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 sm:w-auto"
                  onClick={closeSummaryModal}
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editTicket && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-gray-950/80 p-4 backdrop-blur-sm"
          onClick={closeEditModal}
        >
          <div className="flex min-h-full items-center justify-center">
          <div
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 px-4 py-3 sm:px-6 sm:py-4">
              <SectionHeading title="Edit Tiket" description="Perbarui data pelanggan dan tindak lanjutnya." />
              <button
                onClick={closeEditModal}
                className="rounded-md p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-300"
              >
                <span className="sr-only">Close</span>
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <form onSubmit={handleUpdateTicket} className="flex-1 min-h-0 flex flex-col">
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto min-h-0">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Nama Pelanggan</label>
                  <input
                    type="text"
                    value={editTicket.customerName}
                    onChange={(e) => setEditTicket({ ...editTicket, customerName: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">No WA</label>
                  <input
                    type="text"
                    value={editTicket.phoneNumber}
                    onChange={(e) => setEditTicket({ ...editTicket, phoneNumber: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Paket</label>
                  <select
                    value={editTicket.package}
                    onChange={(e) => setEditTicket({ ...editTicket, package: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  >
                    {packageChoices.map(pkg => (
                      <option key={pkg} value={pkg}>{pkg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Marketing</label>
                  <input
                    type="text"
                    value={editTicket.marketingName}
                    onChange={(e) => setEditTicket({ ...editTicket, marketingName: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Teknisi</label>
                  <input
                    type="text"
                    value={editTicket.teknisi || ''}
                    onChange={(e) => setEditTicket({ ...editTicket, teknisi: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    placeholder="Nama teknisi..."
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Pembayaran</label>
                  <select
                    value={editTicket.pembayaran || ''}
                    onChange={(e) => setEditTicket({ ...editTicket, pembayaran: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  >
                    <option value="">- Pilih -</option>
                    <option value="Cash">Cash</option>
                    <option value="TF">TF</option>
                  </select>
                </div>

                {/* ODP & Port Integration */}
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">ODP</label>
                  <select
                    value={editTicket.odpId || ''}
                    onChange={(e) => setEditTicket({ ...editTicket, odpId: e.target.value ? Number(e.target.value) : null })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  >
                    <option value="">- Pilih ODP -</option>
                    {odps.map(odp => (
                      <option key={odp.id} value={odp.id}>
                        {odp.nama_odp} ({odp.terpakai}/{odp.kapasitas})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">No. Port</label>
                  <input
                    type="number"
                    value={editTicket.portNumber || ''}
                    onChange={(e) => setEditTicket({ ...editTicket, portNumber: e.target.value ? Number(e.target.value) : null })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    placeholder="Contoh: 1"
                    min="1"
                    max="128"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Link Maps</label>
                  <input
                    type="text"
                    value={editTicket.locationMap}
                    onChange={(e) => setEditTicket({ ...editTicket, locationMap: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    required
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Keterangan</label>
                  <textarea
                    value={editTicket.description || ''}
                    onChange={(e) => setEditTicket({ ...editTicket, description: e.target.value })}
                    rows={3}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Tanggal Pasang</label>
                  <input
                    type="date"
                    value={editTicket.installedDate ? new Date(editTicket.installedDate).toISOString().split('T')[0] : ''}
                    onChange={(e) => setEditTicket({ ...editTicket, installedDate: e.target.value })}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Update Foto Rumah</label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/jpg"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0]
                        if (file.size > 3 * 1024 * 1024) {
                          alert('Max file size 3MB')
                          e.target.value = ''
                          setEditFile(null)
                          return
                        }
                        setEditFile(file)
                      }
                    }}
                    className="w-full rounded-md border border-dashed border-gray-300 bg-white/70 px-3 py-2 text-sm text-gray-500 dark:border-gray-600 dark:bg-gray-900/70 dark:text-gray-400 file:mr-4 file:rounded-md file:border file:border-gray-300 dark:file:border-gray-600 file:bg-white dark:file:bg-gray-700 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-gray-700 dark:file:text-gray-300 hover:file:bg-gray-50 dark:hover:file:bg-gray-600"
                  />
                  <p className="mt-1 text-xs text-gray-500">Maks. 3MB (.jpg, .png)</p>
                </div>
                
                {canManageRows && (
                    <div>
                     <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Pengawalan</label>
                     <select
                       value={(editTicket.pengawalan || 'tidak').toLowerCase()}
                       onChange={(e) => setEditTicket({ ...editTicket, pengawalan: e.target.value })}
                       className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                     >
                       <option value="tidak">No</option>
                       <option value="onsite">Onsite</option>
                       <option value="onchat">Onchat</option>
                     </select>
                   </div>
                 )}

                {canManageRows && (
                   <div className="md:col-span-2">
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">KMZ</label>
                    <input
                      type="text"
                      value={editTicket.kmz || ''}
                      onChange={(e) => setEditTicket({ ...editTicket, kmz: e.target.value })}
                      className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    />
                  </div>
                )}

                {canEditStatus && (
                   <div>
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Status</label>
                    <select
                      value={editTicket.status}
                      onChange={(e) => setEditTicket({ ...editTicket, status: normalizeStatus(e.target.value) })}
                      className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="ON_PROGRESS">ON PROGRESS</option>
                      <option value="CLOSE">CLOSE</option>
                    </select>
                  </div>
                )}
              </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-gray-100 bg-white px-6 py-4 dark:border-gray-700 dark:bg-gray-800">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={loadingId === editTicket.id}
                  className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white"
                >
                  {loadingId === editTicket.id ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
          </div>
        </div>
      )}

      {dispatchModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-gray-950/80 p-4 backdrop-blur-sm"
          onClick={closeDispatchModal}
        >
          <div className="flex min-h-full items-center justify-center">
          <div
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 px-4 py-3 sm:px-6 sm:py-4">
              <SectionHeading
                title="Buat Ticket PSB"
                description={`${selectedTicketIds.length} data dipilih untuk dikirim ke teknisi.`}
              />
              <button
                onClick={closeDispatchModal}
                className="rounded-md p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-300"
              >
                <span className="sr-only">Close</span>
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-6">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Teknisi</label>
                <select
                  value={dispatchTechnicianId}
                  onChange={(e) => setDispatchTechnicianId(e.target.value)}
                  className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                >
                  <option value="">- Pilih Teknisi -</option>
                  {technicianOptions.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                {technicianOptions.length === 0 && (
                  <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                    Memuat daftar teknisi... (jika tetap kosong, muat ulang halaman)
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Tanggal Pemasangan</label>
                <input
                  type="date"
                  value={dispatchDate}
                  onChange={(e) => setDispatchDate(e.target.value)}
                  className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                />
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">Teknisi akan melihat tiket ini pada tanggal tersebut.</p>
              </div>

              {dispatchError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200">
                  {dispatchError}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-100 bg-white px-6 py-4 dark:border-gray-700 dark:bg-gray-800">
              <button
                type="button"
                onClick={closeDispatchModal}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSubmitDispatch}
                disabled={dispatchSubmitting || technicianOptions.length === 0}
                className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {dispatchSubmitting ? 'Mengirim...' : `Kirim ke Teknisi (${selectedTicketIds.length})`}
              </button>
            </div>
          </div>
          </div>
        </div>
      )}

      {scheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-gray-950/80 p-4 backdrop-blur-sm"
          onClick={closeScheduleModal}
        >
          <div className="flex min-h-full items-center justify-center">
          <div
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 px-4 py-3 sm:px-6 sm:py-4">
              <SectionHeading title="Buat Jadwal PSB" description="Ringkasan siap di-copy untuk WA." />
              <button
                onClick={closeScheduleModal}
                className="rounded-md p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-300"
              >
                <span className="sr-only">Close</span>
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto min-h-0">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Tanggal Jadwal</label>
                  <input
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={handleCopySchedule}
                    className="w-full rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
                  >
                    {scheduleCopied ? 'Tercopy' : 'Copy Jadwal'}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareScheduleWa}
                    className="w-full rounded-md bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white"
                  >
                    Kirim WA
                  </button>
                </div>
              </div>

              <textarea
                readOnly
                value={buildScheduleText(scheduleDate, ticketsState.filter((t) => selectedSet.has(t.id)))}
                className="min-h-[260px] w-full rounded-md border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-black focus:border-gray-400 focus:outline-none focus:ring-0 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
              />
            </div>
          </div>
          </div>
        </div>
      )}

      {baTicket && (
        <BAFormModal key={baTicket.id} ticket={baTicket} onClose={() => setBaTicket(null)} />
      )}
    </div>
  )
}
