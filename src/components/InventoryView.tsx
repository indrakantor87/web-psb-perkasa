'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  Boxes,
  Camera,
  Check,
  ClipboardList,
  FileDown,
  Layers,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import type { AssetPoint } from './InventoryAssetMap'
import type { InventoryQrItem } from './InventoryQrLabelPrint'

const InventoryAssetMap = dynamic(() => import('./InventoryAssetMap').then((m) => m.InventoryAssetMap), {
  ssr: false,
  loading: () => <div className="flex h-[420px] items-center justify-center rounded-xl border border-line text-sm text-ink-muted">Memuat peta...</div>,
})
const InventoryQrLabelPrint = dynamic(() => import('./InventoryQrLabelPrint').then((m) => m.InventoryQrLabelPrint), {
  ssr: false,
})
const InventoryQrScanner = dynamic(() => import('./InventoryQrScanner').then((m) => m.InventoryQrScanner), {
  ssr: false,
})
import { Card } from '@/components/ui/Card'
import { jakartaDayKey } from '@/lib/jakarta-time'
import { INVENTORY_LIST_LIMIT, buildInventoryNumber } from '@/lib/inventory'

type InventorySummary = {
  totalItems: number
  totalStock: number
  lowStockCount: number
  openRequests: number
  stockInThisMonth: number
  stockOutThisMonth: number
}

type InventoryCategory = { id: number; name: string; itemCount?: number }

type InventoryItem = {
  id: number
  code: string
  name: string
  unit: string
  categoryId: number | null
  categoryName: string | null
  minStock: number
  notes: string
  stock: number
  pic: string
  location: string
  condition: string
  purchaseDate: string | null
  issueDate: string | null
  price: number | null
  needsTracking: boolean
}

type InventoryMovement = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  type: 'IN' | 'OUT'
  quantity: number
  date: string
  code: string
  partyName: string
  note: string
  createdByName: string | null
  createdAt: string
}

type InventoryRequest = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  quantity: number
  requesterName: string
  requesterDivision: string
  status: 'OPEN' | 'DONE' | 'CANCEL'
  note: string
  processedByName: string | null
  processedAt: string | null
  createdAt: string
}

type InventoryAsset = {
  type: 'ODC' | 'ODP' | 'TIANG'
  id: number
  source: 'existing' | 'pole'
  code: string
  name: string
  address: string
  latitude: number | null
  longitude: number | null
  capacity: number | null
  used: number | null
  status: string | null
  popId: number | null
  popName: string | null
}

type DamagedItem = {
  id: number
  inventoryNo: string
  type: string
  name: string
  reason: string
}

type Deployment = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  inventoryNo: string
  status: string
  statusLabel: string
  currentHolder: string
  currentLocation: string
  latitude: number | null
  longitude: number | null
  deployedToRef: string
  notes: string
  createdAt: string
  updatedAt: string
}

type DeploymentLog = {
  id: number
  status: string
  statusLabel: string
  holder: string
  location: string
  latitude: number | null
  longitude: number | null
  note: string
  createdByName: string | null
  createdAt: string
}

type DeploymentDetail = Deployment & { logs: DeploymentLog[] }

type InventoryNumberFormat = {
  id: number
  jenis: string
  pattern: string
  nextNumber: number
  preview: string
}

type TabKey = 'barang' | 'kategori' | 'nomor' | 'tracking' | 'mutasi' | 'permintaan' | 'rusak' | 'laporan' | 'asset'

const TAB_LABELS: Record<TabKey, string> = {
  barang: 'Master Barang',
  kategori: 'Kategori',
  nomor: 'No. Inventory',
  tracking: 'Tracking Barang',
  mutasi: 'Stok Masuk/Keluar',
  permintaan: 'Permintaan Barang',
  rusak: 'Barang Rusak',
  laporan: 'Laporan & Rekap',
  asset: 'Asset Jaringan',
}

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
const labelClass = 'mb-1 block text-xs font-semibold text-ink-muted'
const primaryButton =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60'
const ghostButton =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60'
const dangerButton =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-rose-900/60 dark:hover:bg-rose-950/40'
const today = jakartaDayKey(new Date())
const formatNumber = (value: number) => new Intl.NumberFormat('id-ID').format(Number(value) || 0)

const DEPLOYMENT_STATUS_ICONS: Record<string, string> = {
  GUDANG: '📦',
  SIAP_KELUAR: '📋',
  DALAM_PERJALANAN: '🚚',
  TERPASANG: '✅',
  DALAM_PERBAIKAN: '🔧',
  DIPINJAM: '🤝',
  HILANG_RUSAK: '⚠️',
}

function statusColor(status: string): { dot: string; badge: string; text: string } {
  switch (status) {
    case 'GUDANG':
      return { dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200', text: 'text-slate-600' }
    case 'SIAP_KELUAR':
      return { dot: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300', text: 'text-blue-600' }
    case 'DALAM_PERJALANAN':
      return { dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300', text: 'text-amber-600' }
    case 'TERPASANG':
      return { dot: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300', text: 'text-emerald-600' }
    case 'DALAM_PERBAIKAN':
      return { dot: 'bg-orange-500', badge: 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300', text: 'text-orange-600' }
    case 'DIPINJAM':
      return { dot: 'bg-violet-500', badge: 'bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300', text: 'text-violet-600' }
    case 'HILANG_RUSAK':
      return { dot: 'bg-rose-500', badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300', text: 'text-rose-600' }
    default:
      return { dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-700', text: 'text-slate-600' }
  }
}

/** Paginasi daftar generik untuk semua tabel/data inventory. */
function usePagination<T>(list: T[]) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return list.slice(start, start + pageSize)
  }, [list, safePage, pageSize])
  return { paged, page: safePage, setPage, pageSize, setPageSize, totalPages, total: list.length }
}

/** Kontrol paginasi seragam: pilihan 25/50/100 + tombol navigasi. */
function ListPagination({
  total,
  page,
  totalPages,
  pageSize,
  setPage,
  setPageSize,
  label,
}: {
  total: number
  page: number
  totalPages: number
  pageSize: number
  setPage: React.Dispatch<React.SetStateAction<number>>
  setPageSize: React.Dispatch<React.SetStateAction<number>>
  label: string
}) {
  if (total === 0) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
      <div className="flex items-center gap-2">
        <span>Tampilkan</span>
        <select
          value={pageSize}
          onChange={(event) => {
            setPageSize(Number(event.target.value))
            setPage(1)
          }}
          className={`${inputClass} w-auto py-1`}
        >
          {[25, 50, 100].map((size) => (
            <option key={size} value={size}>{size} data</option>
          ))}
        </select>
        <span>dari {formatNumber(total)} {label}</span>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page <= 1}
          className="rounded-md border border-line px-3 py-1 text-sm disabled:opacity-40 hover:bg-surface-muted"
        >
          Sebelumnya
        </button>
        <span className="px-2 text-sm font-semibold text-ink">{page} / {totalPages}</span>
        <button
          type="button"
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={page >= totalPages}
          className="rounded-md border border-line px-3 py-1 text-sm disabled:opacity-40 hover:bg-surface-muted"
        >
          Berikutnya
        </button>
      </div>
    </div>
  )
}

type ItemFormState = {
  id: number | null
  code: string
  name: string
  unit: string
  categoryId: string
  minStock: string
  notes: string
  pic: string
  location: string
  condition: string
  purchaseDate: string
  issueDate: string
  price: string
  needsTracking: boolean
}

function emptyItemForm(): ItemFormState {
  return {
    id: null, code: '', name: '', unit: 'pcs', categoryId: '', minStock: '0', notes: '',
    pic: '', location: '', condition: '', purchaseDate: '', issueDate: '', price: '',
    needsTracking: false,
  }
}

type DamagedFormState = { id: number | null; inventoryNo: string; type: string; name: string; reason: string }

function emptyDamagedForm(): DamagedFormState {
  return { id: null, inventoryNo: '', type: '', name: '', reason: '' }
}

type NumberFormatFormState = { id: number | null; jenis: string; pattern: string; nextNumber: string }

function emptyNumberFormatForm(): NumberFormatFormState {
  return { id: null, jenis: '', pattern: '', nextNumber: '1' }
}

export function InventoryView({ currentUserName = '' }: { currentUserName?: string }) {
  const [tab, setTab] = useState<TabKey>('barang')
  const [summary, setSummary] = useState<InventorySummary | null>(null)
  const [categories, setCategories] = useState<InventoryCategory[]>([])
  const [items, setItems] = useState<InventoryItem[]>([])
  const [movements, setMovements] = useState<InventoryMovement[]>([])
  const [requests, setRequests] = useState<InventoryRequest[]>([])
  const [damaged, setDamaged] = useState<DamagedItem[]>([])
  const [numberFormats, setNumberFormats] = useState<InventoryNumberFormat[]>([])
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [selectedDeployment, setSelectedDeployment] = useState<DeploymentDetail | null>(null)
  const [syncingTracking, setSyncingTracking] = useState(false)
  const [trackingSearch, setTrackingSearch] = useState('')
  const [trackingStatus, setTrackingStatus] = useState('')
  const [statusForm, setStatusForm] = useState<{
    status: string
    holder: string
    location: string
    latitude: string
    longitude: string
    note: string
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [search, setSearch] = useState('')
  const [damagedSearch, setDamagedSearch] = useState('')
  const [itemForm, setItemForm] = useState<ItemFormState | null>(null)
  const [damagedForm, setDamagedForm] = useState<DamagedFormState | null>(null)
  const [numberFormatForm, setNumberFormatForm] = useState<NumberFormatFormState | null>(null)
  const [itemNumberJenis, setItemNumberJenis] = useState('')
  const [selectedItemIds, setSelectedItemIds] = useState<Set<number>>(new Set())
  const [qrPrintItems, setQrPrintItems] = useState<InventoryQrItem[] | null>(null)
  const [printingLabels, setPrintingLabels] = useState(false)
  const [scanTarget, setScanTarget] = useState<'movement' | 'request' | 'tracking' | null>(null)
  const [categoryName, setCategoryName] = useState('')
  const [reportItemId, setReportItemId] = useState('')
  const [importing, setImporting] = useState(false)
  const [assets, setAssets] = useState<InventoryAsset[]>([])
  const [assetPops, setAssetPops] = useState<Array<{ id: number; name: string }>>([])
  const [assetTotals, setAssetTotals] = useState({ odc: 0, odp: 0, tiang: 0, noCoord: 0 })
  const [assetType, setAssetType] = useState<'ALL' | 'ODC' | 'ODP' | 'TIANG'>('ALL')
  const [assetPop, setAssetPop] = useState<string>('all')
  const [assetPage, setAssetPage] = useState(1)
  const [assetPageSize, setAssetPageSize] = useState(25)
  const [assetPagination, setAssetPagination] = useState({
    total: 0,
    totalPages: 1,
    hasPrev: false,
    hasNext: false,
  })
  const [showAssetMap, setShowAssetMap] = useState(false)
  const [poleForm, setPoleForm] = useState<{
    id: number | null
    code: string
    name: string
    address: string
    latitude: string
    longitude: string
    status: string
    notes: string
    popId: string
  } | null>(null)

  const [movementForm, setMovementForm] = useState({
    itemId: '',
    type: 'IN',
    quantity: '1',
    date: today,
    code: '',
    partyName: '',
    note: '',
  })
  // Unit yang tersedia di gudang (status GUDANG) untuk barang tracking yang dipilih.
  const [movementAvailableUnits, setMovementAvailableUnits] = useState<Deployment[]>([])
  // No. Inventory yang dipilih untuk Stok Keluar barang tracking.
  const [movementSelectedUnits, setMovementSelectedUnits] = useState<Set<string>>(new Set())
  const [loadingAvailableUnits, setLoadingAvailableUnits] = useState(false)
  const [requestForm, setRequestForm] = useState({
    itemId: '',
    quantity: '1',
    requesterName: currentUserName,
    requesterDivision: '',
    note: '',
  })

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [summaryRes, categoriesRes, itemsRes, movementsRes, requestsRes, damagedRes, numberFormatsRes, assetsRes, deploymentsRes] = await Promise.all([
        fetch('/api/inventory/summary', { cache: 'no-store' }),
        fetch('/api/inventory/categories', { cache: 'no-store' }),
        fetch('/api/inventory/items', { cache: 'no-store' }),
        fetch('/api/inventory/movements', { cache: 'no-store' }),
        fetch('/api/inventory/requests', { cache: 'no-store' }),
        fetch('/api/inventory/damaged', { cache: 'no-store' }),
        fetch('/api/inventory/number-formats', { cache: 'no-store' }),
        fetch(`/api/inventory/assets?type=${assetType}&pop=${assetPop}&page=${assetPage}&pageSize=${assetPageSize}`, { cache: 'no-store' }),
        fetch('/api/inventory/deployments', { cache: 'no-store' }),
      ])
      const [summaryData, categoriesData, itemsData, movementsData, requestsData, damagedData, numberFormatsData, assetsData, deploymentsData] = await Promise.all([
        summaryRes.json(),
        categoriesRes.json(),
        itemsRes.json(),
        movementsRes.json(),
        requestsRes.json(),
        damagedRes.json(),
        numberFormatsRes.json(),
        assetsRes.json(),
        deploymentsRes.json(),
      ])
      if (!summaryRes.ok) throw new Error(summaryData.error || 'Gagal memuat ringkasan inventory.')
      if (!categoriesRes.ok) throw new Error(categoriesData.error || 'Gagal memuat kategori.')
      if (!itemsRes.ok) throw new Error(itemsData.error || 'Gagal memuat data barang.')
      if (!movementsRes.ok) throw new Error(movementsData.error || 'Gagal memuat mutasi stok.')
      if (!requestsRes.ok) throw new Error(requestsData.error || 'Gagal memuat permintaan barang.')

      setSummary(summaryData)
      setCategories(Array.isArray(categoriesData) ? categoriesData : [])
      setItems(Array.isArray(itemsData) ? itemsData : [])
      setMovements(Array.isArray(movementsData) ? movementsData : [])
      setRequests(Array.isArray(requestsData) ? requestsData : [])
      setDamaged(Array.isArray(damagedData) ? damagedData : [])
      setNumberFormats(Array.isArray(numberFormatsData) ? numberFormatsData : [])
      setDeployments(Array.isArray(deploymentsData) ? deploymentsData : [])
      setAssets(Array.isArray(assetsData.assets) ? assetsData.assets : [])
      setAssetPops(Array.isArray(assetsData.pops) ? assetsData.pops : [])
      setAssetTotals({
        odc: assetsData.totals?.odc ?? 0,
        odp: assetsData.totals?.odp ?? 0,
        tiang: assetsData.totals?.tiang ?? 0,
        noCoord: assetsData.totals?.noCoord ?? 0,
      })
      setAssetPagination({
        total: assetsData.pagination?.total ?? 0,
        totalPages: assetsData.pagination?.totalPages ?? 1,
        hasPrev: assetsData.pagination?.hasPrev ?? false,
        hasNext: assetsData.pagination?.hasNext ?? false,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data inventory.')
    } finally {
      setLoading(false)
    }
  }, [assetType, assetPop, assetPage, assetPageSize])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const loadDeployments = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (trackingStatus) params.set('status', trackingStatus)
      if (trackingSearch.trim()) params.set('search', trackingSearch.trim())
      const res = await fetch(`/api/inventory/deployments?${params.toString()}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal memuat tracking barang.')
      setDeployments(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat tracking barang.')
    }
  }, [trackingStatus, trackingSearch])

  const openDeploymentDetail = useCallback(async (id: number) => {
    try {
      const res = await fetch(`/api/inventory/deployments/${id}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal memuat detail tracking.')
      setSelectedDeployment(data)
      setStatusForm({
        status: data.status,
        holder: data.currentHolder,
        location: data.currentLocation,
        latitude: data.latitude != null ? String(data.latitude) : '',
        longitude: data.longitude != null ? String(data.longitude) : '',
        note: '',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail tracking.')
    }
  }, [])

  const handleDeploymentStatusUpdate = async () => {
    if (!selectedDeployment || !statusForm) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        status: statusForm.status,
        holder: statusForm.holder,
        location: statusForm.location,
        latitude: statusForm.latitude ? Number(statusForm.latitude) : null,
        longitude: statusForm.longitude ? Number(statusForm.longitude) : null,
        note: statusForm.note,
      }
      await submitJson(`/api/inventory/deployments/${selectedDeployment.id}`, 'PATCH', payload)
      flash('Status tracking berhasil diperbarui.')
      await loadDeployments()
      await openDeploymentDetail(selectedDeployment.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status.')
    } finally {
      setSaving(false)
    }
  }

  // Muat ulang daftar tracking saat filter/status berubah (debounce untuk pencarian).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDeployments()
    }, 300)
    return () => window.clearTimeout(timer)
  }, [trackingSearch, trackingStatus, loadDeployments])

  // Barang yang sedang dipilih di form mutasi (untuk deteksi needsTracking).
  const selectedMovementItem = useMemo(
    () => items.find((item) => item.id === Number(movementForm.itemId)) ?? null,
    [items, movementForm.itemId]
  )
  const isTrackingMovement = Boolean(selectedMovementItem?.needsTracking)

  // Muat unit yang tersedia (status GUDANG) saat barang tracking dipilih untuk Stok Keluar.
  useEffect(() => {
    if (!isTrackingMovement || movementForm.type !== 'OUT') {
      setMovementAvailableUnits([])
      setMovementSelectedUnits(new Set())
      return
    }
    let cancelled = false
    setLoadingAvailableUnits(true)
    fetch(`/api/inventory/deployments?itemId=${movementForm.itemId}&status=GUDANG`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        setMovementAvailableUnits(Array.isArray(data) ? data : [])
        setMovementSelectedUnits(new Set())
      })
      .catch(() => {
        if (!cancelled) setMovementAvailableUnits([])
      })
      .finally(() => {
        if (!cancelled) setLoadingAvailableUnits(false)
      })
    return () => {
      cancelled = true
    }
  }, [isTrackingMovement, movementForm.itemId, movementForm.type])

  const toggleMovementUnit = (inventoryNo: string) => {
    setMovementSelectedUnits((prev) => {
      const next = new Set(prev)
      if (next.has(inventoryNo)) next.delete(inventoryNo)
      else next.add(inventoryNo)
      return next
    })
  }

  const toggleAllMovementUnits = () => {
    if (movementSelectedUnits.size === movementAvailableUnits.length) {
      setMovementSelectedUnits(new Set())
    } else {
      setMovementSelectedUnits(new Set(movementAvailableUnits.map((u) => u.inventoryNo)))
    }
  }

  const flash = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3200)
  }

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return items
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(keyword) ||
        item.code.toLowerCase().includes(keyword) ||
        (item.categoryName ?? '').toLowerCase().includes(keyword)
    )
  }, [items, search])

  const filteredDamaged = useMemo(() => {
    const keyword = damagedSearch.trim().toLowerCase()
    if (!keyword) return damaged
    return damaged.filter(
      (item) =>
        item.inventoryNo.toLowerCase().includes(keyword) ||
        item.name.toLowerCase().includes(keyword) ||
        item.type.toLowerCase().includes(keyword) ||
        item.reason.toLowerCase().includes(keyword)
    )
  }, [damaged, damagedSearch])

  // Paginasi untuk seluruh daftar data inventory.
  const barangPagination = usePagination(filteredItems)
  const kategoriPagination = usePagination(categories)
  const mutasiPagination = usePagination(movements)
  const permintaanPagination = usePagination(requests)
  const damagedPagination = usePagination(filteredDamaged)
  const nomorPagination = usePagination(numberFormats)
  const laporanPagination = usePagination(items)

  const lowStockItems = useMemo(() => items.filter((item) => item.stock < item.minStock), [items])

  const reportItem = useMemo(
    () => items.find((item) => String(item.id) === reportItemId) ?? null,
    [items, reportItemId]
  )
  const reportMovements = useMemo(() => {
    if (!reportItem) return []
    return movements
      .filter((m) => m.itemId === reportItem.id)
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id))
  }, [movements, reportItem])
  const reportIn = useMemo(
    () => reportMovements.filter((m) => m.type === 'IN').reduce((t, m) => t + m.quantity, 0),
    [reportMovements]
  )
  const reportOut = useMemo(
    () => reportMovements.filter((m) => m.type === 'OUT').reduce((t, m) => t + m.quantity, 0),
    [reportMovements]
  )

  async function submitJson(url: string, method: string, body: unknown) {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error((data as { error?: string }).error || 'Terjadi kesalahan.')
    return data
  }

  const handleItemSubmit = async () => {
    if (!itemForm) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        code: itemForm.code,
        name: itemForm.name,
        unit: itemForm.unit,
        categoryId: itemForm.categoryId ? Number(itemForm.categoryId) : null,
        minStock: Number(itemForm.minStock) || 0,
        notes: itemForm.notes,
        pic: itemForm.pic,
        location: itemForm.location,
        condition: itemForm.condition,
        purchaseDate: itemForm.purchaseDate || null,
        issueDate: itemForm.issueDate || null,
        price: itemForm.price ? Number(itemForm.price) : null,
        needsTracking: itemForm.needsTracking,
      }
      if (itemForm.id) {
        const res = await submitJson(`/api/inventory/items/${itemForm.id}`, 'PATCH', payload)
        const createdUnits = Number((res as { createdUnits?: number })?.createdUnits ?? 0)
        flash(
          createdUnits > 0
            ? `Barang diperbarui. ${createdUnits} unit tracking dibuat dari stok yang ada.`
            : 'Barang berhasil diperbarui.'
        )
      } else {
        await submitJson('/api/inventory/items', 'POST', payload)
        flash('Barang berhasil ditambahkan.')
      }
      setItemForm(null)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteItem = async (item: InventoryItem) => {
    if (!window.confirm(`Hapus barang "${item.name}"? Mutasi & permintaan terkait juga akan terhapus.`)) return
    setSaving(true)
    setError('')
    try {
      await submitJson(`/api/inventory/items/${item.id}`, 'DELETE', {})
      flash('Barang berhasil dihapus.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus barang.')
    } finally {
      setSaving(false)
    }
  }

  const handleDamagedSubmit = async () => {
    if (!damagedForm) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        inventoryNo: damagedForm.inventoryNo,
        type: damagedForm.type,
        name: damagedForm.name,
        reason: damagedForm.reason,
      }
      if (damagedForm.id) {
        await submitJson(`/api/inventory/damaged?id=${damagedForm.id}`, 'PATCH', payload)
        flash('Barang rusak berhasil diperbarui.')
      } else {
        await submitJson('/api/inventory/damaged', 'POST', payload)
        flash('Barang rusak berhasil ditambahkan.')
      }
      setDamagedForm(null)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan barang rusak.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteDamaged = async (item: DamagedItem) => {
    if (!window.confirm(`Hapus "${item.name}" dari daftar barang rusak?`)) return
    setSaving(true)
    setError('')
    try {
      await submitJson(`/api/inventory/damaged?id=${item.id}`, 'DELETE', {})
      flash('Barang rusak berhasil dihapus.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus barang rusak.')
    } finally {
      setSaving(false)
    }
  }

  const handleNumberFormatSubmit = async () => {
    if (!numberFormatForm) return
    setSaving(true)
    setError('')
    try {
      const payload = {
        jenis: numberFormatForm.jenis,
        pattern: numberFormatForm.pattern,
        nextNumber: Number(numberFormatForm.nextNumber) || 1,
      }
      if (numberFormatForm.id) {
        await submitJson(`/api/inventory/number-formats/${numberFormatForm.id}`, 'PATCH', payload)
        flash('Pola No. Inventory berhasil diperbarui.')
      } else {
        await submitJson('/api/inventory/number-formats', 'POST', payload)
        flash('Pola No. Inventory berhasil ditambahkan.')
      }
      setNumberFormatForm(null)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pola No. Inventory.')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteNumberFormat = async (format: InventoryNumberFormat) => {
    if (!window.confirm(`Hapus pola No. Inventory untuk jenis "${format.jenis}"?`)) return
    setSaving(true)
    setError('')
    try {
      await submitJson(`/api/inventory/number-formats/${format.id}`, 'DELETE', {})
      flash('Pola No. Inventory berhasil dihapus.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus pola No. Inventory.')
    } finally {
      setSaving(false)
    }
  }

  const handleGenerateItemCode = async (formatId: number) => {
    setSaving(true)
    setError('')
    try {
      const data = await submitJson(`/api/inventory/number-formats/${formatId}/next`, 'POST', {})
      setItemForm((prev) => (prev ? { ...prev, code: data.number } : prev))
      flash(`Nomor inventory dibuat: ${data.number}`)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat nomor inventory.')
    } finally {
      setSaving(false)
    }
  }

  const toggleSelectItem = (id: number) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAllItems = () => {
    setSelectedItemIds((prev) => {
      if (prev.size === filteredItems.length && filteredItems.length > 0) {
        return new Set()
      }
      return new Set(filteredItems.map((item) => item.id))
    })
  }

  // Cetak label dari Master Barang. Untuk barang bertanda tracking, label berisi
  // No. Inventory setiap unit (unik); barang biasa memakai kode barang.
  const handlePrintLabels = async () => {
    const selectedItems = items.filter((item) => selectedItemIds.has(item.id))
    if (selectedItems.length === 0) {
      setError('Pilih minimal satu barang untuk dicetak labelnya.')
      return
    }
    setPrintingLabels(true)
    setError('')
    try {
      const labels: InventoryQrItem[] = []
      const pushStockCopies = (item: InventoryItem) => {
        const copies = Math.max(0, Math.floor(item.stock))
        for (let i = 0; i < copies; i++) labels.push({ code: item.code, name: item.name })
      }
      for (const item of selectedItems) {
        if (item.needsTracking) {
          const res = await fetch(`/api/inventory/deployments?itemId=${item.id}&limit=5000`, { cache: 'no-store' })
          const data = await res.json()
          if (!res.ok) throw new Error(data.error || `Gagal memuat unit ${item.name}.`)
          const units = Array.isArray(data) ? data : []
          if (units.length === 0) {
            pushStockCopies(item)
          } else {
            for (const unit of units) {
              labels.push({ code: unit.inventoryNo ?? item.code, name: item.name })
            }
          }
        } else {
          pushStockCopies(item)
        }
      }
      if (labels.length === 0) {
        setError('Tidak ada label untuk dicetak.')
        return
      }
      setQrPrintItems(labels)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyiapkan label.')
    } finally {
      setPrintingLabels(false)
    }
  }

  // Melengkapi unit tracking dari stok yang sudah ada (untuk barang yang baru diaktifkan tracking).
  const handleSyncTrackingUnits = async () => {
    setSyncingTracking(true)
    setError('')
    try {
      const res = await submitJson('/api/inventory/deployments/sync', 'POST', {})
      const created = Number((res as { created?: number })?.created ?? 0)
      if (created > 0) flash(`${created} unit tracking dibuat dari stok yang tersedia.`)
      else flash('Semua unit tracking sudah sesuai dengan stok.')
      await loadDeployments()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyinkronkan unit tracking.')
    } finally {
      setSyncingTracking(false)
    }
  }

  // Export Rekap Stok Barang ke PDF (seluruh barang, bukan hanya halaman aktif).
  const exportRekapStokPdf = async () => {
    if (items.length === 0) {
      setError('Belum ada data barang untuk diekspor.')
      return
    }
    setError('')
    try {
      const { jsPDF } = await import('jspdf')
      const { default: autoTable } = await import('jspdf-autotable')
      const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
      const generatedAt = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
      doc.setFontSize(14)
      doc.text('Rekap Stok Barang', 40, 40)
      doc.setFontSize(9)
      doc.setTextColor(100)
      doc.text(`Perkasa Networks - Dibuat: ${generatedAt}`, 40, 56)
      autoTable(doc, {
        startY: 70,
        head: [['No', 'Kode', 'Barang', 'Kategori', 'Stok', 'Min', 'Status']],
        body: items.map((item, index) => [
          index + 1,
          item.code,
          item.name,
          item.categoryName ?? '-',
          `${formatNumber(item.stock)} ${item.unit}`,
          formatNumber(item.minStock),
          item.stock < item.minStock ? 'Perlu Restock' : 'Aman',
        ]),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [37, 99, 235], textColor: 255 },
        alternateRowStyles: { fillColor: [245, 247, 250] },
        columnStyles: {
          0: { halign: 'center', cellWidth: 30 },
          4: { halign: 'right' },
          5: { halign: 'right' },
        },
      })
      doc.save(`rekap-stok-barang-${jakartaDayKey(new Date())}.pdf`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor PDF.')
    }
  }

  // Export Laporan Stok per Item ke PDF untuk barang yang sedang dipilih.
  const exportLaporanItemPdf = async () => {
    if (!reportItem) {
      setError('Pilih barang terlebih dahulu untuk diekspor.')
      return
    }
    setError('')
    try {
      const { jsPDF } = await import('jspdf')
      const { default: autoTable } = await import('jspdf-autotable')
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' })
      const generatedAt = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })
      doc.setFontSize(14)
      doc.text('Laporan Stok per Item', 40, 40)
      doc.setFontSize(10)
      doc.text(`Nama Item: ${reportItem.name} (${reportItem.code})`, 40, 58)
      doc.setFontSize(9)
      doc.setTextColor(100)
      doc.text(`Perkasa Networks - Dibuat: ${generatedAt}`, 40, 74)
      autoTable(doc, {
        startY: 88,
        head: [['No', 'Hari / Tanggal', 'Kode', 'Nama', 'In', 'Out', 'Keterangan']],
        body: reportMovements.map((movement, index) => [
          index + 1,
          movement.date,
          movement.code || '-',
          movement.partyName || '-',
          movement.type === 'IN' ? formatNumber(movement.quantity) : '',
          movement.type === 'OUT' ? formatNumber(movement.quantity) : '',
          movement.note || '-',
        ]),
        foot: [
          [
            '',
            '',
            '',
            'TOTAL SISA',
            formatNumber(reportIn),
            formatNumber(reportOut),
            formatNumber(reportIn - reportOut),
          ],
        ],
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [217, 119, 6], textColor: 255 },
        footStyles: { fillColor: [217, 119, 6], textColor: 255, fontStyle: 'bold' },
        columnStyles: {
          0: { halign: 'center', cellWidth: 30 },
          4: { halign: 'right' },
          5: { halign: 'right' },
        },
      })
      doc.save(`laporan-stok-${reportItem.code}-${jakartaDayKey(new Date())}.pdf`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor PDF.')
    }
  }

  const handleScanResult = (code: string) => {
    const trimmed = code.trim()
    setScanTarget(null)
    if (scanTarget === 'tracking') {
      const matched = deployments.find((d) => d.inventoryNo.trim().toLowerCase() === trimmed.toLowerCase())
      if (matched) {
        openDeploymentDetail(matched.id)
        flash(`Unit ditemukan: ${matched.inventoryNo}`)
      } else {
        setTrackingSearch(trimmed)
        setError(`Unit dengan nomor "${trimmed}" tidak ditemukan dalam daftar tracking.`)
      }
      return
    }
    const matched = items.find((item) => item.code.trim().toLowerCase() === trimmed.toLowerCase())
    if (!matched) {
      setError(`Barang dengan kode "${trimmed}" tidak ditemukan.`)
      return
    }
    if (scanTarget === 'movement') {
      setMovementForm({ ...movementForm, itemId: String(matched.id) })
      flash(`Barang ditemukan: ${matched.name}`)
    } else if (scanTarget === 'request') {
      setRequestForm({ ...requestForm, itemId: String(matched.id) })
      flash(`Barang ditemukan: ${matched.name}`)
    }
  }

  const handleCategorySubmit = async () => {
    if (!categoryName.trim()) return
    setSaving(true)
    setError('')
    try {
      await submitJson('/api/inventory/categories', 'POST', { name: categoryName })
      setCategoryName('')
      flash('Kategori berhasil ditambahkan.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kategori.')
    } finally {
      setSaving(false)
    }
  }

  const handleMovementSubmit = async () => {
    if (!movementForm.itemId) {
      setError('Pilih barang terlebih dahulu.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const payload: Record<string, unknown> = {
        itemId: Number(movementForm.itemId),
        type: movementForm.type,
        quantity: Number(movementForm.quantity) || 0,
        date: movementForm.date,
        code: movementForm.code,
        partyName: movementForm.partyName,
        note: movementForm.note,
      }
      // Untuk Stok Keluar barang tracking, kirim daftar No. Inventory yang dipilih.
      if (isTrackingMovement && movementForm.type === 'OUT') {
        payload.inventoryNos = Array.from(movementSelectedUnits)
      }
      await submitJson('/api/inventory/movements', 'POST', payload)
      setMovementForm({ itemId: '', type: 'IN', quantity: '1', date: today, code: '', partyName: '', note: '' })
      setMovementSelectedUnits(new Set())
      flash('Mutasi stok berhasil dicatat.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan mutasi stok.')
    } finally {
      setSaving(false)
    }
  }

  const handleRequestSubmit = async () => {
    if (!requestForm.itemId) {
      setError('Pilih barang terlebih dahulu.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await submitJson('/api/inventory/requests', 'POST', {
        itemId: Number(requestForm.itemId),
        quantity: Number(requestForm.quantity) || 0,
        requesterName: requestForm.requesterName,
        requesterDivision: requestForm.requesterDivision,
        note: requestForm.note,
      })
      setRequestForm({ itemId: '', quantity: '1', requesterName: currentUserName, requesterDivision: '', note: '' })
      flash('Permintaan barang berhasil dibuat.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan permintaan barang.')
    } finally {
      setSaving(false)
    }
  }

  const handleRequestAction = async (request: InventoryRequest, action: 'process' | 'cancel') => {
    const label = action === 'process' ? 'proses (stok keluar)' : 'batalkan'
    if (!window.confirm(`Yakin ingin ${label} permintaan untuk "${request.itemName}"?`)) return
    setSaving(true)
    setError('')
    try {
      await submitJson(`/api/inventory/requests/${request.id}`, 'PATCH', { action })
      flash(action === 'process' ? 'Permintaan diproses, stok berkurang.' : 'Permintaan dibatalkan.')
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses permintaan.')
    } finally {
      setSaving(false)
    }
  }

  const handleImportExcel = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setError('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      const response = await fetch('/api/inventory/import', { method: 'POST', body: formData })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error((data as { error?: string }).error || 'Gagal mengimpor file.')
      flash((data as { message?: string }).message || 'Import selesai.')
      const errs = (data as { errors?: string[] }).errors ?? []
      if (errs.length > 0) {
        setError('Beberapa data gagal diproses:\n' + errs.map((e, i) => `${i + 1}. ${e}`).join('\n'))
      }
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengimpor file Excel.')
    } finally {
      setImporting(false)
    }
  }

  const handlePoleSubmit = async () => {
    if (!poleForm) return
    setError('')
    try {
      const url = poleForm.id
        ? `/api/inventory/assets?id=${poleForm.id}`
        : '/api/inventory/assets'
      const method = poleForm.id ? 'PATCH' : 'POST'
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: poleForm.code,
          name: poleForm.name,
          address: poleForm.address,
          latitude: poleForm.latitude,
          longitude: poleForm.longitude,
          status: poleForm.status,
          notes: poleForm.notes,
          popId: poleForm.popId,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error((data as { error?: string }).error || 'Gagal menyimpan tiang.')
      flash((data as { message?: string }).message || 'Tiang berhasil disimpan.')
      setPoleForm(null)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tiang.')
    }
  }

  const handlePoleDelete = async (id: number) => {
    if (!window.confirm('Hapus tiang ini?')) return
    fetch(`/api/inventory/assets?id=${id}`, { method: 'DELETE' })
      .then(async (response) => response.json().catch(() => ({})))
      .then((data) => {
        flash((data as { message?: string }).message || 'Tiang dihapus.')
        return loadAll()
      })
      .catch(() => setError('Gagal menghapus tiang.'))
  }

  const statusBadge = (status: InventoryRequest['status']) => {
    const map: Record<InventoryRequest['status'], string> = {
      OPEN: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
      DONE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      CANCEL: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    }
    const labels: Record<InventoryRequest['status'], string> = {
      OPEN: 'Menunggu',
      DONE: 'Selesai',
      CANCEL: 'Dibatalkan',
    }
    return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${map[status]}`}>{labels[status]}</span>
  }

  const previewNumberFormat = (pattern: string, jenis: string, nextNumber: string) => {
    try {
      return buildInventoryNumber(pattern, jenis || 'Jenis', Number(nextNumber) || 1)
    } catch {
      return '-'
    }
  }

  const summaryCards = [
    { label: 'Jenis Barang', value: summary?.totalItems ?? 0, icon: Package, tone: 'text-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300' },
    { label: 'Total Stok', value: summary?.totalStock ?? 0, icon: Boxes, tone: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300' },
    { label: 'Stok Menipis', value: summary?.lowStockCount ?? 0, icon: AlertTriangle, tone: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-300' },
    { label: 'Permintaan Baru', value: summary?.openRequests ?? 0, icon: ClipboardList, tone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300' },
    { label: 'Stok Masuk (Bulan Ini)', value: summary?.stockInThisMonth ?? 0, icon: ArrowDownToLine, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300' },
    { label: 'Stok Keluar (Bulan Ini)', value: summary?.stockOutThisMonth ?? 0, icon: ArrowUpFromLine, tone: 'text-orange-600 bg-orange-50 dark:bg-orange-950/50 dark:text-orange-300' },
  ]

  return (
    <div className="space-y-4 pb-8 sm:space-y-5">
      <section className="rounded-2xl border border-blue-100 bg-gradient-to-r from-white via-blue-50 to-sky-100 p-5 shadow-sm dark:border-blue-900/50 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              <Boxes className="h-7 w-7 text-blue-600 dark:text-blue-300" /> Inventory
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Kelola master barang, stok masuk/keluar, dan permintaan barang General Affair.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {summaryCards.map((card) => (
          <Card key={card.label} className="p-3 shadow-sm">
            <div className={`mb-2 inline-flex h-8 w-8 items-center justify-center rounded-lg ${card.tone}`}>
              <card.icon className="h-4 w-4" />
            </div>
            <p className="text-xl font-bold text-ink">{formatNumber(card.value)}</p>
            <p className="text-[11px] font-medium text-ink-muted">{card.label}</p>
          </Card>
        ))}
      </div>

      {notice ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      ) : null}

      <Card className="p-4 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-wrap gap-1.5">
          {(Object.keys(TAB_LABELS) as TabKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                tab === key ? 'bg-blue-600 text-white shadow-sm' : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
              }`}
            >
              {TAB_LABELS[key]}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat data inventory...
          </div>
        ) : (
          <>
            {tab === 'barang' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value)
                        barangPagination.setPage(1)
                      }}
                      placeholder="Cari nama / kode / kategori"
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  {selectedItemIds.size > 0 ? (
                    <button
                      type="button"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                      onClick={handlePrintLabels}
                      disabled={printingLabels}
                      title="Barang bertanda tracking akan dicetak label per-unit (No. Inventory)"
                    >
                      {printingLabels ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                      Cetak Label ({selectedItemIds.size})
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={primaryButton}
                    onClick={() => {
                      setItemForm(emptyItemForm())
                      setItemNumberJenis('')
                    }}
                  >
                    <Plus className="h-4 w-4" /> Barang Baru
                  </button>
                  <label className={`${ghostButton} cursor-pointer ${importing ? 'opacity-60' : ''}`}>
                    {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {importing ? 'Mengimpor...' : 'Import Excel'}
                    <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportExcel} disabled={importing} />
                  </label>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1020px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 w-10">
                          <input
                            type="checkbox"
                            checked={filteredItems.length > 0 && selectedItemIds.size === filteredItems.length}
                            onChange={toggleSelectAllItems}
                            aria-label="Pilih semua"
                          />
                        </th>
                        <th className="px-3 py-2 font-semibold">Kode</th>
                        <th className="px-3 py-2 font-semibold">Nama Barang</th>
                        <th className="px-3 py-2 font-semibold">Kategori</th>
                        <th className="px-3 py-2 text-right font-semibold">Stok</th>
                        <th className="px-3 py-2 text-right font-semibold">Min</th>
                        <th className="px-3 py-2 font-semibold">Satuan</th>
                        <th className="px-3 py-2 font-semibold">PIC</th>
                        <th className="px-3 py-2 font-semibold">Lokasi</th>
                        <th className="px-3 py-2 font-semibold">Kondisi</th>
                        <th className="px-3 py-2 text-right font-semibold">Harga</th>
                        <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredItems.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="px-3 py-8 text-center text-ink-muted">
                            Belum ada data barang.
                          </td>
                        </tr>
                      ) : (
                        barangPagination.paged.map((item) => (
                          <tr key={item.id} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={selectedItemIds.has(item.id)}
                                onChange={() => toggleSelectItem(item.id)}
                                aria-label={`Pilih ${item.name}`}
                              />
                            </td>
                            <td className="px-3 py-2 font-mono text-xs text-ink-muted">{item.code}</td>
                            <td className="px-3 py-2 font-semibold text-ink">
                              {item.name}
                              {item.needsTracking ? (
                                <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300">
                                  Tracking
                                </span>
                              ) : null}
                              {item.stock < item.minStock ? (
                                <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                                  Stok menipis
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 text-ink-muted">{item.categoryName ?? '-'}</td>
                            <td className="px-3 py-2 text-right font-bold text-ink">{formatNumber(item.stock)}</td>
                            <td className="px-3 py-2 text-right text-ink-muted">{formatNumber(item.minStock)}</td>
                            <td className="px-3 py-2 text-ink-muted">{item.unit}</td>
                            <td className="px-3 py-2 text-ink-muted">{item.pic || '-'}</td>
                            <td className="px-3 py-2 text-ink-muted">{item.location || '-'}</td>
                            <td className="px-3 py-2 text-ink-muted">{item.condition || '-'}</td>
                            <td className="px-3 py-2 text-right text-ink-muted">
                              {item.price != null ? `Rp ${formatNumber(item.price)}` : '-'}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className={ghostButton}
                                  onClick={() =>
                                    setItemForm({
                                      id: item.id,
                                      code: item.code,
                                      name: item.name,
                                      unit: item.unit,
                                      categoryId: item.categoryId ? String(item.categoryId) : '',
                                      minStock: String(item.minStock),
                                      notes: item.notes ?? '',
                                      pic: item.pic ?? '',
                                      location: item.location ?? '',
                                      condition: item.condition ?? '',
                                      purchaseDate: item.purchaseDate ?? '',
                                      issueDate: item.issueDate ?? '',
                                      price: item.price != null ? String(item.price) : '',
                                      needsTracking: item.needsTracking ?? false,
                                    })
                                  }
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </button>
                                <button type="button" className={dangerButton} onClick={() => handleDeleteItem(item)}>
                                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {filteredItems.length > 0 ? (
                  <ListPagination
                    total={barangPagination.total}
                    page={barangPagination.page}
                    totalPages={barangPagination.totalPages}
                    pageSize={barangPagination.pageSize}
                    setPage={barangPagination.setPage}
                    setPageSize={barangPagination.setPageSize}
                    label="barang"
                  />
                ) : null}
              </div>
            ) : null}

            {tab === 'kategori' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[220px] flex-1">
                    <label className={labelClass}>Nama Kategori</label>
                    <input
                      value={categoryName}
                      onChange={(event) => setCategoryName(event.target.value)}
                      placeholder="Contoh: Perangkat Jaringan"
                      className={inputClass}
                    />
                  </div>
                  <button type="button" className={primaryButton} onClick={handleCategorySubmit} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Tambah
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {categories.length === 0 ? (
                    <p className="col-span-full py-6 text-center text-sm text-ink-muted">Belum ada kategori.</p>
                  ) : (
                    kategoriPagination.paged.map((category) => (
                      <div key={category.id} className="flex items-center justify-between rounded-lg border border-line bg-surface-muted px-3 py-2">
                        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <Layers className="h-4 w-4 text-blue-500" /> {category.name}
                        </span>
                        <span className="text-xs text-ink-muted">{formatNumber(category.itemCount ?? 0)} barang</span>
                      </div>
                    ))
                  )}
                </div>
                <ListPagination
                  total={kategoriPagination.total}
                  page={kategoriPagination.page}
                  totalPages={kategoriPagination.totalPages}
                  pageSize={kategoriPagination.pageSize}
                  setPage={kategoriPagination.setPage}
                  setPageSize={kategoriPagination.setPageSize}
                  label="kategori"
                />
              </div>
            ) : null}

            {tab === 'nomor' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-ink-muted">
                    Atur format nomor inventory per jenis barang. Nomor dibuat otomatis & berurutan, dan bisa
                    dipakai langsung pada form Master Barang.
                  </p>
                  <button type="button" className={primaryButton} onClick={() => setNumberFormatForm(emptyNumberFormatForm())}>
                    <Plus className="h-4 w-4" /> Jenis Baru
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 font-semibold">Jenis</th>
                        <th className="px-3 py-2 font-semibold">Pola</th>
                        <th className="px-3 py-2 font-semibold">Contoh Nomor Berikutnya</th>
                        <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {numberFormats.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-8 text-center text-ink-muted">
                            Belum ada format No. Inventory. Tambahkan jenis barang terlebih dahulu.
                          </td>
                        </tr>
                      ) : (
                        nomorPagination.paged.map((format) => (
                          <tr key={format.id} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2 font-semibold text-ink">{format.jenis}</td>
                            <td className="px-3 py-2 font-mono text-xs text-ink-muted">{format.pattern}</td>
                            <td className="px-3 py-2 font-mono text-xs font-semibold text-blue-600 dark:text-blue-300">
                              {format.preview}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  className={ghostButton}
                                  onClick={() =>
                                    setNumberFormatForm({
                                      id: format.id,
                                      jenis: format.jenis,
                                      pattern: format.pattern,
                                      nextNumber: String(format.nextNumber),
                                    })
                                  }
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </button>
                                <button
                                  type="button"
                                  className={dangerButton}
                                  onClick={() => handleDeleteNumberFormat(format)}
                                  disabled={saving}
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <ListPagination
                  total={nomorPagination.total}
                  page={nomorPagination.page}
                  totalPages={nomorPagination.totalPages}
                  pageSize={nomorPagination.pageSize}
                  setPage={nomorPagination.setPage}
                  setPageSize={nomorPagination.setPageSize}
                  label="jenis"
                />
              </div>
            ) : null}

            {tab === 'tracking' ? (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      type="text"
                      placeholder="Cari nomor inventory / pemegang / nama barang..."
                      value={trackingSearch}
                      onChange={(e) => setTrackingSearch(e.target.value)}
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  <select
                    value={trackingStatus}
                    onChange={(e) => setTrackingStatus(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Semua Status</option>
                    <option value="GUDANG">Di Gudang</option>
                    <option value="SIAP_KELUAR">Siap Keluar</option>
                    <option value="DALAM_PERJALANAN">Dalam Perjalanan</option>
                    <option value="TERPASANG">Terpasang / Digunakan</option>
                    <option value="DALAM_PERBAIKAN">Dalam Perbaikan</option>
                    <option value="DIPINJAM">Dipinjam</option>
                    <option value="HILANG_RUSAK">Hilang / Rusak</option>
                  </select>
                  <button type="button" className={ghostButton} onClick={() => setScanTarget('tracking')}>
                    <Search className="h-4 w-4" /> Scan QR
                  </button>
                  <button
                    type="button"
                    className={ghostButton}
                    onClick={handleSyncTrackingUnits}
                    disabled={syncingTracking}
                    title="Buat unit tracking dari stok yang sudah ada (barang yang baru diaktifkan tracking)"
                  >
                    {syncingTracking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    Sinkronkan Unit
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-surface-muted text-xs uppercase text-ink-muted">
                      <tr>
                        <th className="px-3 py-2">No. Inventory</th>
                        <th className="px-3 py-2">Barang</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Pemegang</th>
                        <th className="px-3 py-2">Diperbarui</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deployments.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-8 text-center text-ink-muted">
                            Belum ada unit yang ditracking. Unit dibuat otomatis saat Stok Masuk barang bertanda &quot;Perlu Tracking&quot;.
                            Untuk barang yang stoknya sudah ada, klik <span className="font-semibold text-ink">Sinkronkan Unit</span>.
                          </td>
                        </tr>
                      ) : (
                        deployments.map((d) => {
                          const color = statusColor(d.status)
                          return (
                            <tr
                              key={d.id}
                              className="cursor-pointer border-b border-line/70 last:border-0 hover:bg-surface-muted/60"
                              onClick={() => openDeploymentDetail(d.id)}
                            >
                              <td className="px-3 py-2 font-mono text-xs font-semibold text-ink">{d.inventoryNo || '-'}</td>
                              <td className="px-3 py-2 text-ink">{d.itemName ?? '-'}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${color.badge}`}>
                                  {d.statusLabel}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-ink-muted">{d.currentHolder || '-'}</td>
                              <td className="px-3 py-2 text-xs text-ink-muted">{d.updatedAt}</td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {tab === 'mutasi' ? (
              <div className="space-y-4">
                <div className="grid gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className={labelClass}>Barang</label>
                    <div className="flex gap-2">
                      <select
                        value={movementForm.itemId}
                        onChange={(event) => setMovementForm({ ...movementForm, itemId: event.target.value })}
                        className={inputClass}
                      >
                        <option value="">Pilih barang</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.code})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="inline-flex shrink-0 items-center justify-center rounded-lg border border-line px-3 text-ink-muted hover:bg-surface-muted"
                        onClick={() => setScanTarget('movement')}
                        title="Scan QR"
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Jenis</label>
                    <select
                      value={movementForm.type}
                      onChange={(event) => setMovementForm({ ...movementForm, type: event.target.value })}
                      className={inputClass}
                    >
                      <option value="IN">Masuk</option>
                      <option value="OUT">Keluar</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Jumlah</label>
                    {isTrackingMovement && movementForm.type === 'OUT' ? (
                      <div className={`${inputClass} flex items-center justify-between`}>
                        <span className="font-semibold">{movementSelectedUnits.size}</span>
                        <span className="text-xs text-ink-muted">unit dipilih</span>
                      </div>
                    ) : (
                      <input
                        type="number"
                        min={1}
                        value={movementForm.quantity}
                        onChange={(event) => setMovementForm({ ...movementForm, quantity: event.target.value })}
                        className={inputClass}
                      />
                    )}
                  </div>
                  <div>
                    <label className={labelClass}>Kode</label>
                    <input
                      value={movementForm.code}
                      onChange={(event) => setMovementForm({ ...movementForm, code: event.target.value })}
                      placeholder="Contoh: .018"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Nama</label>
                    <input
                      value={movementForm.partyName}
                      onChange={(event) => setMovementForm({ ...movementForm, partyName: event.target.value })}
                      placeholder="Nama teknisi / sumber"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Tanggal</label>
                    <input
                      type="date"
                      value={movementForm.date}
                      onChange={(event) => setMovementForm({ ...movementForm, date: event.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Catatan</label>
                    <input
                      value={movementForm.note}
                      onChange={(event) => setMovementForm({ ...movementForm, note: event.target.value })}
                      placeholder="Opsional"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <button type="button" className={primaryButton} onClick={handleMovementSubmit} disabled={saving}>
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Catat Mutasi
                    </button>
                  </div>
                </div>

                {/* Preview No. Inventory untuk Stok Masuk barang tracking */}
                {isTrackingMovement && movementForm.type === 'IN' && selectedMovementItem ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
                    <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-300">
                      <Package className="h-4 w-4" />
                      Akan dibuat {Number(movementForm.quantity) || 0} nomor inventory otomatis
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from({ length: Math.min(Number(movementForm.quantity) || 0, 20) }).map((_, i) => {
                        const existingCount = deployments.filter((d) => d.itemId === selectedMovementItem.id).length
                        const seq = existingCount + i + 1
                        return (
                          <span key={i} className="rounded-md border border-blue-200 bg-white px-2 py-0.5 font-mono text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200">
                            {selectedMovementItem.code}-{String(seq).padStart(4, '0')}
                          </span>
                        )
                      })}
                      {(Number(movementForm.quantity) || 0) > 20 ? (
                        <span className="px-2 py-0.5 text-xs text-blue-600 dark:text-blue-400">
                          +{(Number(movementForm.quantity) || 0) - 20} lagi...
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-xs text-blue-600/70 dark:text-blue-400/70">
                      Nomor final ditentukan server berdasarkan jumlah unit yang sudah ada.
                    </p>
                  </div>
                ) : null}

                {/* Daftar unit untuk Stok Keluar barang tracking */}
                {isTrackingMovement && movementForm.type === 'OUT' ? (
                  <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <Package className="h-4 w-4" />
                        Pilih unit yang akan dikeluarkan
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700 dark:bg-blue-900/50 dark:text-blue-300">
                          {movementSelectedUnits.size}/{movementAvailableUnits.length}
                        </span>
                      </div>
                      {movementAvailableUnits.length > 0 ? (
                        <button
                          type="button"
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400"
                          onClick={toggleAllMovementUnits}
                        >
                          {movementSelectedUnits.size === movementAvailableUnits.length ? 'Batalkan semua' : 'Pilih semua'}
                        </button>
                      ) : null}
                    </div>
                    {loadingAvailableUnits ? (
                      <div className="flex items-center gap-2 py-4 text-sm text-ink-muted">
                        <Loader2 className="h-4 w-4 animate-spin" /> Memuat daftar unit...
                      </div>
                    ) : movementAvailableUnits.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">
                        Tidak ada unit tersedia di gudang. Lakukan Stok Masuk terlebih dahulu untuk membuat unit.
                      </div>
                    ) : (
                      <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
                        {movementAvailableUnits.map((unit) => {
                          const checked = movementSelectedUnits.has(unit.inventoryNo)
                          return (
                            <label
                              key={unit.id}
                              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                checked
                                  ? 'border-blue-400 bg-blue-50 dark:border-blue-700 dark:bg-blue-950/40'
                                  : 'border-line bg-surface hover:bg-surface-muted'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleMovementUnit(unit.inventoryNo)}
                                className="h-3.5 w-3.5 rounded border-line text-blue-600 focus:ring-blue-500"
                              />
                              <span className="font-mono font-semibold text-ink">{unit.inventoryNo}</span>
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {movements.length >= INVENTORY_LIST_LIMIT ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                    Menampilkan {formatNumber(INVENTORY_LIST_LIMIT)} mutasi terbaru. Data yang lebih lama tidak ditampilkan.
                  </div>
                ) : null}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 font-semibold">Tanggal</th>
                        <th className="px-3 py-2 font-semibold">Barang</th>
                        <th className="px-3 py-2 font-semibold">Kode</th>
                        <th className="px-3 py-2 font-semibold">Nama</th>
                        <th className="px-3 py-2 font-semibold">Jenis</th>
                        <th className="px-3 py-2 text-right font-semibold">Jumlah</th>
                        <th className="px-3 py-2 font-semibold">Catatan</th>
                        <th className="px-3 py-2 font-semibold">Dicatat oleh</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-3 py-8 text-center text-ink-muted">
                            Belum ada mutasi stok.
                          </td>
                        </tr>
                      ) : (
                        mutasiPagination.paged.map((movement) => (
                          <tr key={movement.id} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2 text-ink-muted">{movement.date}</td>
                            <td className="px-3 py-2 font-semibold text-ink">
                              {movement.itemName}
                              <span className="ml-1 font-mono text-xs font-normal text-ink-muted">({movement.itemCode})</span>
                            </td>
                            <td className="px-3 py-2 font-mono text-ink-muted">{movement.code || '-'}</td>
                            <td className="px-3 py-2 text-ink-muted">{movement.partyName || '-'}</td>
                            <td className="px-3 py-2">
                              {movement.type === 'IN' ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  <ArrowDownToLine className="h-3 w-3" /> Masuk
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
                                  <ArrowUpFromLine className="h-3 w-3" /> Keluar
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-ink">
                              {formatNumber(movement.quantity)} {movement.unit ?? ''}
                            </td>
                            <td className="px-3 py-2 text-ink-muted">{movement.note || '-'}</td>
                            <td className="px-3 py-2 text-ink-muted">{movement.createdByName || '-'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <ListPagination
                  total={mutasiPagination.total}
                  page={mutasiPagination.page}
                  totalPages={mutasiPagination.totalPages}
                  pageSize={mutasiPagination.pageSize}
                  setPage={mutasiPagination.setPage}
                  setPageSize={mutasiPagination.setPageSize}
                  label="mutasi"
                />
              </div>
            ) : null}

            {tab === 'permintaan' ? (
              <div className="space-y-4">
                <div className="grid gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className={labelClass}>Barang</label>
                    <div className="flex gap-2">
                      <select
                        value={requestForm.itemId}
                        onChange={(event) => setRequestForm({ ...requestForm, itemId: event.target.value })}
                        className={inputClass}
                      >
                        <option value="">Pilih barang</option>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.code})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="inline-flex shrink-0 items-center justify-center rounded-lg border border-line px-3 text-ink-muted hover:bg-surface-muted"
                        onClick={() => setScanTarget('request')}
                        title="Scan QR"
                      >
                        <Camera className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Jumlah</label>
                    <input
                      type="number"
                      min={1}
                      value={requestForm.quantity}
                      onChange={(event) => setRequestForm({ ...requestForm, quantity: event.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Pemohon</label>
                    <input
                      value={requestForm.requesterName}
                      onChange={(event) => setRequestForm({ ...requestForm, requesterName: event.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Divisi / Unit</label>
                    <input
                      value={requestForm.requesterDivision}
                      onChange={(event) => setRequestForm({ ...requestForm, requesterDivision: event.target.value })}
                      placeholder="Opsional"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className={labelClass}>Catatan</label>
                    <input
                      value={requestForm.note}
                      onChange={(event) => setRequestForm({ ...requestForm, note: event.target.value })}
                      placeholder="Opsional"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <button type="button" className={primaryButton} onClick={handleRequestSubmit} disabled={saving}>
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Buat Permintaan
                    </button>
                  </div>
                </div>

                {requests.length >= INVENTORY_LIST_LIMIT ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                    Menampilkan {formatNumber(INVENTORY_LIST_LIMIT)} permintaan terbaru. Data yang lebih lama tidak ditampilkan.
                  </div>
                ) : null}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 font-semibold">Tanggal</th>
                        <th className="px-3 py-2 font-semibold">Barang</th>
                        <th className="px-3 py-2 text-right font-semibold">Jumlah</th>
                        <th className="px-3 py-2 font-semibold">Pemohon</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                        <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-8 text-center text-ink-muted">
                            Belum ada permintaan barang.
                          </td>
                        </tr>
                      ) : (
                        permintaanPagination.paged.map((request) => (
                          <tr key={request.id} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2 text-ink-muted">{request.createdAt}</td>
                            <td className="px-3 py-2 font-semibold text-ink">
                              {request.itemName}
                              <span className="ml-1 font-mono text-xs font-normal text-ink-muted">({request.itemCode})</span>
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-ink">
                              {formatNumber(request.quantity)} {request.unit ?? ''}
                            </td>
                            <td className="px-3 py-2 text-ink-muted">
                              {request.requesterName}
                              {request.requesterDivision ? ` · ${request.requesterDivision}` : ''}
                            </td>
                            <td className="px-3 py-2">{statusBadge(request.status)}</td>
                            <td className="px-3 py-2">
                              {request.status === 'OPEN' ? (
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                                    onClick={() => handleRequestAction(request, 'process')}
                                    disabled={saving}
                                  >
                                    <Check className="h-3.5 w-3.5" /> Proses
                                  </button>
                                  <button
                                    type="button"
                                    className={dangerButton}
                                    onClick={() => handleRequestAction(request, 'cancel')}
                                    disabled={saving}
                                  >
                                    <Ban className="h-3.5 w-3.5" /> Batal
                                  </button>
                                </div>
                              ) : (
                                <p className="text-right text-xs text-ink-muted">
                                  {request.processedByName ? `oleh ${request.processedByName}` : '-'}
                                </p>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <ListPagination
                  total={permintaanPagination.total}
                  page={permintaanPagination.page}
                  totalPages={permintaanPagination.totalPages}
                  pageSize={permintaanPagination.pageSize}
                  setPage={permintaanPagination.setPage}
                  setPageSize={permintaanPagination.setPageSize}
                  label="permintaan"
                />
              </div>
            ) : null}

            {tab === 'rusak' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      value={damagedSearch}
                      onChange={(event) => {
                        setDamagedSearch(event.target.value)
                        damagedPagination.setPage(1)
                      }}
                      placeholder="Cari nomor inventory / tipe / nama / keterangan"
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  <span className="rounded-lg bg-surface-muted px-3 py-2 text-sm font-semibold text-ink">
                    Total {formatNumber(filteredDamaged.length)} unit rusak
                  </span>
                  <button type="button" className={primaryButton} onClick={() => setDamagedForm(emptyDamagedForm())}>
                    <Plus className="h-4 w-4" /> Barang Rusak
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 font-semibold">No. Inventory</th>
                        <th className="px-3 py-2 font-semibold">Tipe</th>
                        <th className="px-3 py-2 font-semibold">Nama Barang</th>
                        <th className="px-3 py-2 font-semibold">Keterangan</th>
                        <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDamaged.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-ink-muted">
                            Belum ada data barang rusak. Tambahkan lewat tombol di atas atau impor file laporan barang rusak.
                          </td>
                        </tr>
                      ) : (
                        damagedPagination.paged.map((item) => (
                          <tr key={item.id} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2 font-mono text-xs font-semibold text-ink">
                              {item.inventoryNo || <span className="font-sans font-normal text-ink-muted">Belum diisi</span>}
                            </td>
                            <td className="px-3 py-2 font-semibold text-ink">{item.type || '-'}</td>
                            <td className="px-3 py-2 text-ink">{item.name}</td>
                            <td className="px-3 py-2 text-ink-muted">{item.reason || '-'}</td>
                            <td className="px-3 py-2">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  className={ghostButton}
                                  onClick={() => setDamagedForm({
                                    id: item.id,
                                    inventoryNo: item.inventoryNo,
                                    type: item.type,
                                    name: item.name,
                                    reason: item.reason,
                                  })}
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Edit
                                </button>
                                <button type="button" className={dangerButton} onClick={() => handleDeleteDamaged(item)} disabled={saving}>
                                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <ListPagination
                  total={damagedPagination.total}
                  page={damagedPagination.page}
                  totalPages={damagedPagination.totalPages}
                  pageSize={damagedPagination.pageSize}
                  setPage={damagedPagination.setPage}
                  setPageSize={damagedPagination.setPageSize}
                  label="unit rusak"
                />
              </div>
            ) : null}

            {tab === 'laporan' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <ClipboardList className="h-4 w-4 text-blue-500" /> Rekap Stok Barang
                  </h3>
                  <div className="flex items-center gap-2">
                    <button type="button" className={ghostButton} onClick={() => window.print()}>
                      <Printer className="h-4 w-4" /> Cetak
                    </button>
                    <button
                      type="button"
                      className={ghostButton}
                      onClick={exportRekapStokPdf}
                      disabled={items.length === 0}
                    >
                      <FileDown className="h-4 w-4" /> Export PDF
                    </button>
                  </div>
                </div>

                {lowStockItems.length > 0 ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                    {lowStockItems.length} barang memiliki stok di bawah batas minimum.
                  </div>
                ) : null}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 font-semibold">Kode</th>
                        <th className="px-3 py-2 font-semibold">Barang</th>
                        <th className="px-3 py-2 font-semibold">Kategori</th>
                        <th className="px-3 py-2 text-right font-semibold">Stok</th>
                        <th className="px-3 py-2 text-right font-semibold">Min</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-8 text-center text-ink-muted">
                            Belum ada data barang.
                          </td>
                        </tr>
                      ) : (
                        laporanPagination.paged.map((item) => (
                          <tr key={item.id} className="border-b border-line/70 last:border-0">
                            <td className="px-3 py-2 font-mono text-xs text-ink-muted">{item.code}</td>
                            <td className="px-3 py-2 font-semibold text-ink">{item.name}</td>
                            <td className="px-3 py-2 text-ink-muted">{item.categoryName ?? '-'}</td>
                            <td className="px-3 py-2 text-right font-bold text-ink">
                              {formatNumber(item.stock)} {item.unit}
                            </td>
                            <td className="px-3 py-2 text-right text-ink-muted">{formatNumber(item.minStock)}</td>
                            <td className="px-3 py-2">
                              {item.stock < item.minStock ? (
                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                                  Perlu Restock
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  Aman
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <ListPagination
                  total={laporanPagination.total}
                  page={laporanPagination.page}
                  totalPages={laporanPagination.totalPages}
                  pageSize={laporanPagination.pageSize}
                  setPage={laporanPagination.setPage}
                  setPageSize={laporanPagination.setPageSize}
                  label="barang"
                />

                <div className="rounded-xl border border-line p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                      <ClipboardList className="h-4 w-4 text-blue-500" /> Laporan Stok per Item
                    </h3>
                    {reportItem ? (
                      <div className="flex items-center gap-2">
                        <button type="button" className={ghostButton} onClick={() => window.print()}>
                          <Printer className="h-4 w-4" /> Cetak
                        </button>
                        <button type="button" className={ghostButton} onClick={exportLaporanItemPdf}>
                          <FileDown className="h-4 w-4" /> Export PDF
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <div className="mb-3 max-w-sm">
                    <label className={labelClass}>Pilih barang untuk melihat mutasi harian</label>
                    <select
                      value={reportItemId}
                      onChange={(event) => setReportItemId(event.target.value)}
                      className={inputClass}
                    >
                      <option value="">-- Pilih barang --</option>
                      {items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  {reportItem ? (
                    <div className="print:block">
                      <div className="mb-2 text-base font-semibold text-ink">
                        Nama Item: {reportItem.name}
                        <span className="ml-2 text-sm font-normal text-ink-muted">({reportItem.code})</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse border border-line text-sm">
                          <thead>
                            <tr className="bg-amber-600 text-white">
                              <th className="border border-amber-700 px-3 py-2 text-center font-semibold">No</th>
                              <th className="border border-amber-700 px-3 py-2 text-left font-semibold">Hari / Tanggal</th>
                              <th className="border border-amber-700 px-3 py-2 text-left font-semibold">Kode</th>
                              <th className="border border-amber-700 px-3 py-2 text-left font-semibold">Nama</th>
                              <th className="border border-amber-700 px-3 py-2 text-right font-semibold">In</th>
                              <th className="border border-amber-700 px-3 py-2 text-right font-semibold">Out</th>
                              <th className="border border-amber-700 px-3 py-2 text-left font-semibold">Keterangan</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reportMovements.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="border border-line px-3 py-6 text-center text-ink-muted">
                                  Belum ada mutasi untuk barang ini.
                                </td>
                              </tr>
                            ) : (
                              reportMovements.map((movement, index) => (
                                <tr key={movement.id} className="odd:bg-white even:bg-amber-50/40">
                                  <td className="border border-line px-3 py-2 text-center">{index + 1}</td>
                                  <td className="border border-line px-3 py-2">{movement.date}</td>
                                  <td className="border border-line px-3 py-2 font-mono">{movement.code || '-'}</td>
                                  <td className="border border-line px-3 py-2">{movement.partyName || '-'}</td>
                                  <td className="border border-line px-3 py-2 text-right">
                                    {movement.type === 'IN' ? formatNumber(movement.quantity) : ''}
                                  </td>
                                  <td className="border border-line px-3 py-2 text-right">
                                    {movement.type === 'OUT' ? formatNumber(movement.quantity) : ''}
                                  </td>
                                  <td className="border border-line px-3 py-2">{movement.note || '-'}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                          <tfoot>
                            <tr className="bg-amber-600 font-bold text-white">
                              <td colSpan={4} className="border border-amber-700 px-3 py-2 text-center">
                                TOTAL SISA
                              </td>
                              <td className="border border-amber-700 px-3 py-2 text-right">{formatNumber(reportIn)}</td>
                              <td className="border border-amber-700 px-3 py-2 text-right">{formatNumber(reportOut)}</td>
                              <td className="border border-amber-700 px-3 py-2 text-right">
                                {formatNumber(reportIn - reportOut)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">
                      Pilih barang terlebih dahulu untuk melihat laporan stok harian.
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            {tab === 'asset' ? (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-line bg-surface p-3">
                    <div className="text-xs font-semibold text-ink-muted">Total ODC</div>
                    <div className="mt-1 text-2xl font-bold text-blue-600">
                      {assetTotals.odc}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-surface p-3">
                    <div className="text-xs font-semibold text-ink-muted">Total ODP</div>
                    <div className="mt-1 text-2xl font-bold text-emerald-600">
                      {assetTotals.odp}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-surface p-3">
                    <div className="text-xs font-semibold text-ink-muted">Total Tiang</div>
                    <div className="mt-1 text-2xl font-bold text-orange-600">
                      {assetTotals.tiang}
                    </div>
                  </div>
                  <div className="rounded-xl border border-line bg-surface p-3">
                    <div className="text-xs font-semibold text-ink-muted">Tanpa Koordinat</div>
                    <div className="mt-1 text-2xl font-bold text-rose-600">
                      {assetTotals.noCoord}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {(['ALL', 'ODC', 'ODP', 'TIANG'] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => { setAssetType(type); setAssetPage(1) }}
                          className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                            assetType === type
                              ? 'bg-blue-600 text-white'
                              : 'border border-line text-ink-muted hover:bg-surface-muted'
                          }`}
                        >
                          {type === 'ALL' ? 'Semua' : type}
                        </button>
                      ))}
                    </div>
                    <div className="max-w-xs">
                      <select
                        value={assetPop}
                        onChange={(event) => { setAssetPop(event.target.value); setAssetPage(1) }}
                        className={inputClass}
                      >
                        <option value="all">Semua POP</option>
                        {assetPops.map((pop) => (
                          <option key={pop.id} value={pop.id}>
                            {pop.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={`${ghostButton} ${showAssetMap ? '' : 'border-blue-300 text-blue-600 bg-blue-50'}`}
                      onClick={() => setShowAssetMap((prev) => !prev)}
                    >
                      <MapPin className="h-4 w-4" /> {showAssetMap ? 'Sembunyikan Peta' : 'Tampilkan Peta'}
                    </button>
                    <button
                      type="button"
                      className={primaryButton}
                      onClick={() =>
                        setPoleForm({
                          id: null,
                          code: '',
                          name: '',
                          address: '',
                          latitude: '',
                          longitude: '',
                          status: 'Tegak',
                          notes: '',
                          popId: '',
                        })
                      }
                    >
                      <Plus className="h-4 w-4" /> Tiang Baru
                    </button>
                  </div>
                </div>

                {showAssetMap ? (
                  <InventoryAssetMap
                    assets={
                      assetType === 'ALL'
                        ? (assets as AssetPoint[])
                        : (assets.filter((a) => a.type === assetType) as AssetPoint[])
                    }
                  />
                ) : null}

                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full min-w-[800px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line bg-surface-muted text-left text-xs uppercase tracking-wide text-ink-muted">
                        <th className="px-3 py-2 font-semibold">Tipe</th>
                        <th className="px-3 py-2 font-semibold">Nama</th>
                        <th className="px-3 py-2 font-semibold">Kode</th>
                        <th className="px-3 py-2 font-semibold">POP</th>
                        <th className="px-3 py-2 font-semibold">Lokasi</th>
                        <th className="px-3 py-2 text-right font-semibold">Koordinat</th>
                        <th className="px-3 py-2 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-3 py-8 text-center text-ink-muted">
                            Tidak ada data asset.
                          </td>
                        </tr>
                      ) : assets.map((asset) => (
                        <tr key={`${asset.type}-${asset.source}-${asset.id}`} className="border-b border-line/70 last:border-0">
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                asset.type === 'ODC'
                                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                                  : asset.type === 'ODP'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300'
                              }`}
                            >
                              {asset.type}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-semibold text-ink">{asset.name}</td>
                          <td className="px-3 py-2 font-mono text-xs text-ink-muted">{asset.code}</td>
                          <td className="px-3 py-2 text-ink-muted">{asset.popName || '-'}</td>
                          <td className="px-3 py-2 text-ink-muted">{asset.address || '-'}</td>
                          <td className="px-3 py-2 text-right font-mono text-xs text-ink-muted">
                            {asset.latitude !== null
                              ? `${asset.latitude}, ${asset.longitude}`
                              : <span className="text-rose-500">belum ada</span>}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {asset.source === 'pole' ? (
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPoleForm({
                                      id: asset.id,
                                      code: asset.code,
                                      name: asset.name,
                                      address: asset.address,
                                      latitude: asset.latitude?.toString() ?? '',
                                      longitude: asset.longitude?.toString() ?? '',
                                      status: asset.status ?? 'Tegak',
                                      notes: '',
                                      popId: asset.popId?.toString() ?? '',
                                    })
                                  }
                                  className="rounded-md border border-line p-1 text-ink-muted hover:bg-surface-muted"
                                  aria-label="Edit tiang"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handlePoleDelete(asset.id)}
                                  className="rounded-md border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                                  aria-label="Hapus tiang"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-ink-muted">data ODP</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
                  <div className="flex items-center gap-2">
                    <span>Tampilkan</span>
                    <select
                      value={assetPageSize}
                      onChange={(event) => { setAssetPageSize(Number(event.target.value)); setAssetPage(1) }}
                      className={`${inputClass} w-auto py-1`}
                    >
                      {[25, 50, 100].map((size) => (
                        <option key={size} value={size}>{size} data</option>
                      ))}
                    </select>
                    <span>dari {assetPagination.total.toLocaleString()} total</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAssetPage((p) => Math.max(1, p - 1))}
                      disabled={!assetPagination.hasPrev}
                      className="rounded-md border border-line px-3 py-1 text-sm disabled:opacity-40 hover:bg-surface-muted"
                    >
                      Sebelumnya
                    </button>
                    <span className="px-2 text-sm font-semibold text-ink">
                      {assetPage} / {assetPagination.totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAssetPage((p) => p + 1)}
                      disabled={!assetPagination.hasNext}
                      className="rounded-md border border-line px-3 py-1 text-sm disabled:opacity-40 hover:bg-surface-muted"
                    >
                      Berikutnya
                    </button>
                  </div>
                </div>

                <p className="text-xs text-ink-muted">
                  <MapPin className="mr-1 inline h-3 w-3" />
                  ODC, ODP, dan Tiang bersumber dari data modul jaringan yang dikelola teknisi/NOC (read-only di Inventory).
                  Tiang tanpa ODP dapat ditambahkan manual di sini.
                </p>
              </div>
            ) : null}
          </>
        )}
      </Card>

      {itemForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="mt-10 w-full max-w-lg rounded-2xl border border-line bg-surface p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{itemForm.id ? 'Edit Barang' : 'Barang Baru'}</h2>
              <button type="button" onClick={() => setItemForm(null)} className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={labelClass}>Kode Barang / No. Inventory</label>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={itemForm.code}
                    onChange={(event) => setItemForm({ ...itemForm, code: event.target.value })}
                    placeholder="Contoh: MDM-0001"
                    className={`${inputClass} min-w-[160px] flex-1`}
                  />
                  {numberFormats.length > 0 ? (
                    <>
                      <select
                        value={itemNumberJenis}
                        onChange={(event) => setItemNumberJenis(event.target.value)}
                        className={`${inputClass} w-auto`}
                      >
                        <option value="">Pilih jenis…</option>
                        {numberFormats.map((format) => (
                          <option key={format.id} value={format.id}>
                            {format.jenis}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className={ghostButton}
                        disabled={!itemNumberJenis || saving}
                        onClick={() => {
                          const format = numberFormats.find((f) => String(f.id) === itemNumberJenis)
                          if (format) void handleGenerateItemCode(format.id)
                        }}
                      >
                        Buat Nomor
                      </button>
                    </>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {numberFormats.length > 0
                    ? 'Pilih jenis lalu klik "Buat Nomor" untuk mengisi otomatis, atau ketik manual.'
                    : 'Atur format di tab "No. Inventory" untuk membuat nomor otomatis.'}
                </p>
              </div>
              <div>
                <label className={labelClass}>Satuan</label>
                <input
                  value={itemForm.unit}
                  onChange={(event) => setItemForm({ ...itemForm, unit: event.target.value })}
                  placeholder="pcs / set / unit"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Nama Barang</label>
                <input
                  value={itemForm.name}
                  onChange={(event) => setItemForm({ ...itemForm, name: event.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Kategori</label>
                <select
                  value={itemForm.categoryId}
                  onChange={(event) => setItemForm({ ...itemForm, categoryId: event.target.value })}
                  className={inputClass}
                >
                  <option value="">Tanpa kategori</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Stok Minimum</label>
                <input
                  type="number"
                  min={0}
                  value={itemForm.minStock}
                  onChange={(event) => setItemForm({ ...itemForm, minStock: event.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Catatan</label>
                <input
                  value={itemForm.notes}
                  onChange={(event) => setItemForm({ ...itemForm, notes: event.target.value })}
                  placeholder="Opsional"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-ink-muted">Informasi Aset</p>
              </div>
              <div>
                <label className={labelClass}>PIC</label>
                <input
                  value={itemForm.pic}
                  onChange={(event) => setItemForm({ ...itemForm, pic: event.target.value })}
                  placeholder="GA / NOC / dll"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Lokasi</label>
                <input
                  value={itemForm.location}
                  onChange={(event) => setItemForm({ ...itemForm, location: event.target.value })}
                  placeholder="Ruang GA / Lt 2"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Kondisi</label>
                <input
                  value={itemForm.condition}
                  onChange={(event) => setItemForm({ ...itemForm, condition: event.target.value })}
                  placeholder="Belum Dipakai / Sudah Terpakai"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Harga (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={itemForm.price}
                  onChange={(event) => setItemForm({ ...itemForm, price: event.target.value })}
                  placeholder="0"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Tgl Pembelian</label>
                <input
                  type="date"
                  value={itemForm.purchaseDate}
                  onChange={(event) => setItemForm({ ...itemForm, purchaseDate: event.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Tgl Pengeluaran</label>
                <input
                  type="date"
                  value={itemForm.issueDate}
                  onChange={(event) => setItemForm({ ...itemForm, issueDate: event.target.value })}
                  className={inputClass}
                />
              </div>
            </div>
            <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-muted/40 p-3">
              <input
                type="checkbox"
                checked={itemForm.needsTracking}
                onChange={(event) => setItemForm({ ...itemForm, needsTracking: event.target.checked })}
                className="h-4 w-4 rounded border-line text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm font-semibold text-ink">Perlu Tracking per-unit</span>
              <span className="text-xs text-ink-muted">(saat barang keluar, otomatis dibuat nomor & riwayat tracking)</span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={ghostButton} onClick={() => setItemForm(null)} disabled={saving}>
                Batal
              </button>
              <button type="button" className={primaryButton} onClick={handleItemSubmit} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Simpan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {damagedForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="mt-10 w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{damagedForm.id ? 'Edit Barang Rusak' : 'Barang Rusak Baru'}</h2>
              <button type="button" onClick={() => setDamagedForm(null)} className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3">
              <div>
                <label className={labelClass}>Nomor Inventory</label>
                <input
                  value={damagedForm.inventoryNo}
                  onChange={(event) => setDamagedForm({ ...damagedForm, inventoryNo: event.target.value })}
                  placeholder="Masukkan nomor pada label fisik"
                  maxLength={80}
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-ink-muted">Opsional jika unit belum memiliki label nomor inventory.</p>
              </div>
              <div>
                <label className={labelClass}>Tipe</label>
                <input
                  value={damagedForm.type}
                  onChange={(event) => setDamagedForm({ ...damagedForm, type: event.target.value })}
                  placeholder="Contoh: F670L"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Nama Barang *</label>
                <input
                  value={damagedForm.name}
                  onChange={(event) => setDamagedForm({ ...damagedForm, name: event.target.value })}
                  placeholder="Contoh: ONU F670L"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Keterangan</label>
                <input
                  value={damagedForm.reason}
                  onChange={(event) => setDamagedForm({ ...damagedForm, reason: event.target.value })}
                  placeholder="Contoh: Mati / Disconnect"
                  className={inputClass}
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={ghostButton} onClick={() => setDamagedForm(null)} disabled={saving}>
                Batal
              </button>
              <button type="button" className={primaryButton} onClick={handleDamagedSubmit} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Simpan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {numberFormatForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="mt-10 w-full max-w-lg rounded-2xl border border-line bg-surface p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">
                {numberFormatForm.id ? 'Edit Format No. Inventory' : 'Format No. Inventory Baru'}
              </h2>
              <button type="button" onClick={() => setNumberFormatForm(null)} className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3">
              <div>
                <label className={labelClass}>Jenis Barang *</label>
                <input
                  value={numberFormatForm.jenis}
                  onChange={(event) => setNumberFormatForm({ ...numberFormatForm, jenis: event.target.value })}
                  placeholder="Contoh: Modem"
                  maxLength={80}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Pola Nomor *</label>
                <input
                  value={numberFormatForm.pattern}
                  onChange={(event) => setNumberFormatForm({ ...numberFormatForm, pattern: event.target.value })}
                  placeholder="Contoh: MDM-{0000}"
                  maxLength={80}
                  className={`${inputClass} font-mono`}
                />
                <p className="mt-1 text-xs text-ink-muted">
                  Token: <span className="font-mono">{'{0000}'}</span> nomor urut ·{' '}
                  <span className="font-mono">{'{YYYY}'}</span> tahun ·{' '}
                  <span className="font-mono">{'{MM}'}</span> bulan ·{' '}
                  <span className="font-mono">{'{JENIS}'}</span> nama jenis. Pola wajib memuat{' '}
                  <span className="font-mono">{'{0000}'}</span>.
                </p>
              </div>
              <div>
                <label className={labelClass}>Nomor Berjalan</label>
                <input
                  type="number"
                  min={1}
                  value={numberFormatForm.nextNumber}
                  onChange={(event) => setNumberFormatForm({ ...numberFormatForm, nextNumber: event.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="rounded-lg border border-line bg-surface-muted px-3 py-2">
                <span className="text-xs font-semibold text-ink-muted">Contoh nomor berikutnya: </span>
                <span className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-300">
                  {previewNumberFormat(numberFormatForm.pattern, numberFormatForm.jenis, numberFormatForm.nextNumber)}
                </span>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={ghostButton} onClick={() => setNumberFormatForm(null)} disabled={saving}>
                Batal
              </button>
              <button type="button" className={primaryButton} onClick={handleNumberFormatSubmit} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Simpan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {qrPrintItems ? (
        <InventoryQrLabelPrint items={qrPrintItems} onClose={() => setQrPrintItems(null)} />
      ) : null}

      {selectedDeployment ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="mt-6 w-full max-w-2xl rounded-2xl border border-line bg-surface p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{DEPLOYMENT_STATUS_ICONS[selectedDeployment.status] ?? '📦'}</span>
                  <h2 className="text-lg font-bold text-ink">{selectedDeployment.inventoryNo || 'Unit'}</h2>
                </div>
                <p className="text-sm text-ink-muted">{selectedDeployment.itemName ?? '-'}</p>
              </div>
              <button type="button" onClick={() => setSelectedDeployment(null)} className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusColor(selectedDeployment.status).badge}`}>
                {selectedDeployment.statusLabel}
              </span>
              <span className="text-xs text-ink-muted">Diperbarui {selectedDeployment.updatedAt}</span>
            </div>

            <div className="mb-5 grid gap-3 rounded-xl border border-line bg-surface-muted/40 p-3 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-semibold uppercase text-ink-muted">Pemegang</div>
                <div className="text-sm font-medium text-ink">{selectedDeployment.currentHolder || '-'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase text-ink-muted">Lokasi</div>
                <div className="text-sm font-medium text-ink">{selectedDeployment.currentLocation || '-'}</div>
              </div>
              {selectedDeployment.deployedToRef ? (
                <div>
                  <div className="text-[11px] font-semibold uppercase text-ink-muted">Ref Pemasangan</div>
                  <div className="text-sm font-medium text-ink">{selectedDeployment.deployedToRef}</div>
                </div>
              ) : null}
              {selectedDeployment.notes ? (
                <div className="sm:col-span-2">
                  <div className="text-[11px] font-semibold uppercase text-ink-muted">Catatan</div>
                  <div className="text-sm text-ink">{selectedDeployment.notes}</div>
                </div>
              ) : null}
            </div>

            {selectedDeployment.latitude != null && selectedDeployment.longitude != null ? (
              <div className="mb-5">
                <div className="mb-2 text-xs font-semibold text-ink-muted">Lokasi Pemasangan</div>
                <a
                  href={`https://www.google.com/maps?q=${selectedDeployment.latitude},${selectedDeployment.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block h-48 w-full overflow-hidden rounded-xl border border-line"
                >
                  <img
                    src={`https://staticmap.openstreetmap.de/staticmap.php?center=${selectedDeployment.latitude},${selectedDeployment.longitude}&zoom=15&size=600x200&markers=${selectedDeployment.latitude},${selectedDeployment.longitude},red-pushpin`}
                    alt="Peta lokasi"
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                    }}
                  />
                </a>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {selectedDeployment.latitude}, {selectedDeployment.longitude} — klik untuk buka di Google Maps
                </p>
              </div>
            ) : null}

            <div className="mb-5">
              <h3 className="mb-3 text-sm font-bold text-ink">Riwayat Pergerakan</h3>
              <div className="relative space-y-3 border-l-2 border-line pl-4">
                {selectedDeployment.logs.length === 0 ? (
                  <p className="text-sm text-ink-muted">Belum ada riwayat.</p>
                ) : (
                  selectedDeployment.logs.map((log) => {
                    const color = statusColor(log.status)
                    return (
                      <div key={log.id} className="relative">
                        <span className={`absolute -left-[21px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full ring-4 ring-surface ${color.dot}`} />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm">{DEPLOYMENT_STATUS_ICONS[log.status] ?? '📦'}</span>
                          <span className={`text-sm font-semibold ${color.text}`}>{log.statusLabel}</span>
                          <span className="text-xs text-ink-muted">{log.createdAt}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-muted">
                          {log.holder ? `Pemegang: ${log.holder}` : ''}
                          {log.location ? ` • ${log.location}` : ''}
                        </div>
                        {log.note ? <div className="mt-0.5 text-sm text-ink">{log.note}</div> : null}
                      </div>
                    )
                  })
                )}
              </div>
            </div>

            {statusForm ? (
              <div className="rounded-xl border border-line bg-surface-muted/40 p-4">
                <h3 className="mb-3 text-sm font-bold text-ink">Perbarui Status</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>Status</label>
                    <select
                      value={statusForm.status}
                      onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })}
                      className={inputClass}
                    >
                      <option value="GUDANG">Di Gudang</option>
                      <option value="SIAP_KELUAR">Siap Keluar</option>
                      <option value="DALAM_PERJALANAN">Dalam Perjalanan</option>
                      <option value="TERPASANG">Terpasang / Digunakan</option>
                      <option value="DALAM_PERBAIKAN">Dalam Perbaikan</option>
                      <option value="DIPINJAM">Dipinjam</option>
                      <option value="HILANG_RUSAK">Hilang / Rusak</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Pemegang</label>
                    <input
                      type="text"
                      value={statusForm.holder}
                      onChange={(e) => setStatusForm({ ...statusForm, holder: e.target.value })}
                      placeholder="Nama orang/team yang memegang"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Lokasi</label>
                    <input
                      type="text"
                      value={statusForm.location}
                      onChange={(e) => setStatusForm({ ...statusForm, location: e.target.value })}
                      placeholder="Nama area / site"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Latitude (opsional)</label>
                    <input
                      type="text"
                      value={statusForm.latitude}
                      onChange={(e) => setStatusForm({ ...statusForm, latitude: e.target.value })}
                      placeholder="-6.2000"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Longitude (opsional)</label>
                    <input
                      type="text"
                      value={statusForm.longitude}
                      onChange={(e) => setStatusForm({ ...statusForm, longitude: e.target.value })}
                      placeholder="106.8166"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Catatan</label>
                    <input
                      type="text"
                      value={statusForm.note}
                      onChange={(e) => setStatusForm({ ...statusForm, note: e.target.value })}
                      placeholder="Keterangan perubahan status"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" className={ghostButton} onClick={() => setSelectedDeployment(null)}>
                    Tutup
                  </button>
                  <button type="button" className={primaryButton} onClick={handleDeploymentStatusUpdate} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Simpan Perubahan
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {scanTarget ? (
        <InventoryQrScanner onResult={handleScanResult} onClose={() => setScanTarget(null)} />
      ) : null}

      {poleForm ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="mt-8 w-full max-w-lg rounded-2xl border border-line bg-surface p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-ink">
                <MapPin className="h-4 w-4 text-orange-500" />
                {poleForm.id ? 'Edit Tiang' : 'Tambah Tiang Baru'}
              </h2>
              <button type="button" onClick={() => setPoleForm(null)} className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className={labelClass}>Nama Tiang *</label>
                  <input
                    value={poleForm.name}
                    onChange={(event) => setPoleForm({ ...poleForm, name: event.target.value })}
                    placeholder="Contoh: Tiang Jl. Sudirman"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>POP</label>
                  <select
                    value={poleForm.popId}
                    onChange={(event) => setPoleForm({ ...poleForm, popId: event.target.value })}
                    className={inputClass}
                  >
                    <option value="">Tanpa POP</option>
                    {assetPops.map((pop) => (
                      <option key={pop.id} value={pop.id}>
                        {pop.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Kode</label>
                  <input
                    value={poleForm.code}
                    onChange={(event) => setPoleForm({ ...poleForm, code: event.target.value })}
                    placeholder="Opsional"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Status</label>
                  <input
                    value={poleForm.status}
                    onChange={(event) => setPoleForm({ ...poleForm, status: event.target.value })}
                    placeholder="Tegak"
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Latitude</label>
                  <input
                    value={poleForm.latitude}
                    onChange={(event) => setPoleForm({ ...poleForm, latitude: event.target.value })}
                    placeholder="-6.7500"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Longitude</label>
                  <input
                    value={poleForm.longitude}
                    onChange={(event) => setPoleForm({ ...poleForm, longitude: event.target.value })}
                    placeholder="111.0500"
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Lokasi / Alamat</label>
                <input
                  value={poleForm.address}
                  onChange={(event) => setPoleForm({ ...poleForm, address: event.target.value })}
                  placeholder="Opsional"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Catatan</label>
                <input
                  value={poleForm.notes}
                  onChange={(event) => setPoleForm({ ...poleForm, notes: event.target.value })}
                  placeholder="Opsional"
                  className={inputClass}
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className={ghostButton} onClick={() => setPoleForm(null)}>
                Batal
              </button>
              <button type="button" className={primaryButton} onClick={handlePoleSubmit}>
                Simpan
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
