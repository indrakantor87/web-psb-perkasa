import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import {
  buildInventoryNumber,
  computeInventoryStock,
  isEmptyOrValidInventoryDate,
  parseInventoryCategoryInput,
  parseInventoryItemInput,
  parseInventoryMovementInput,
  parseInventoryNumberFormatInput,
  parseInventoryRequestInput,
} from '@/lib/inventory'
import { parseInventoryImportSheet, buildBalanceMovements } from '@/lib/inventory-import'

test('kategori inventory menerima nama yang valid dan menolak yang kosong', () => {
  assert.deepEqual(parseInventoryCategoryInput({ name: '  Perangkat Jaringan ' }), {
    name: 'Perangkat Jaringan',
  })
  assert.equal(parseInventoryCategoryInput({ name: '   ' }), null)
  assert.equal(parseInventoryCategoryInput({ name: 'x'.repeat(121) }), null)
  assert.equal(parseInventoryCategoryInput(null), null)
})

test('master barang inventory memvalidasi kode, nama, dan stok minimum', () => {
  const parsed = parseInventoryItemInput({
    code: ' ONT-001 ',
    name: 'ONT ZTE',
    unit: '',
    categoryId: '3',
    minStock: '5',
    notes: 'Barang baru',
  })
  assert.deepEqual(parsed, {
    code: 'ONT-001',
    name: 'ONT ZTE',
    unit: 'pcs',
    categoryId: 3,
    minStock: 5,
    notes: 'Barang baru',
    pic: '',
    location: '',
    condition: '',
    purchaseDate: null,
    issueDate: null,
    price: null,
    needsTracking: false,
  })

  assert.equal(parseInventoryItemInput({ code: '', name: 'ONT', minStock: 0 }), null)
  assert.equal(parseInventoryItemInput({ code: 'ONT-001', name: '', minStock: 0 }), null)
  assert.equal(parseInventoryItemInput({ code: 'ONT-001', name: 'ONT', minStock: -1 }), null)
  assert.equal(parseInventoryItemInput({ code: 'ONT-001', name: 'ONT', minStock: 0, categoryId: 'abc' }), null)
})

test('master barang memperbolehkan kategori kosong', () => {
  const parsed = parseInventoryItemInput({ code: 'KBL-01', name: 'Kabel FO', minStock: 0, categoryId: '' })
  assert.equal(parsed?.categoryId, null)
})

test('mutasi stok memvalidasi jenis, jumlah, dan tanggal', () => {
  const parsed = parseInventoryMovementInput({
    itemId: 4,
    type: 'out',
    quantity: '2',
    date: '2026-01-15',
    code: '.018',
    partyName: 'Syamsul',
    note: 'Pengambilan',
  })
  assert.deepEqual(parsed, {
    itemId: 4,
    type: 'OUT',
    quantity: 2,
    date: '2026-01-15',
    code: '.018',
    partyName: 'Syamsul',
    note: 'Pengambilan',
  })

  assert.equal(parseInventoryMovementInput({ itemId: 4, type: 'SIDE', quantity: 2 }), null)
  assert.equal(parseInventoryMovementInput({ itemId: 4, type: 'IN', quantity: 0 }), null)
  assert.equal(parseInventoryMovementInput({ itemId: 0, type: 'IN', quantity: 1 }), null)
  assert.equal(parseInventoryMovementInput({ itemId: 4, type: 'IN', quantity: 1, date: '2026-13-40' }), null)
})

test('permintaan barang membutuhkan pemohon dan jumlah positif', () => {
  const parsed = parseInventoryRequestInput({
    itemId: 2,
    quantity: 3,
    requesterName: 'Budi',
    requesterDivision: 'Teknisi',
    note: '',
  })
  assert.deepEqual(parsed, {
    itemId: 2,
    quantity: 3,
    requesterName: 'Budi',
    requesterDivision: 'Teknisi',
    note: '',
  })

  assert.equal(parseInventoryRequestInput({ itemId: 2, quantity: 3, requesterName: '' }), null)
  assert.equal(parseInventoryRequestInput({ itemId: 2, quantity: 0, requesterName: 'Budi' }), null)
})

test('saldo stok dihitung dari mutasi masuk dan keluar', () => {
  assert.equal(
    computeInventoryStock([
      { type: 'IN', quantity: 10 },
      { type: 'OUT', quantity: 4 },
      { type: 'IN', quantity: '6' },
    ]),
    12,
  )
  assert.equal(computeInventoryStock([]), 0)
})

test('saldo harian diambil dari kolom tanggal terakhir per barang', () => {
  const movements = buildBalanceMovements([
    { itemName: 'Adaptor 1,5A', date: '2026-09-01', value: 25, unit: 'pcs' },
    { itemName: 'Adaptor 1,5A', date: '2026-09-30', value: 9, unit: 'pcs' },
    { itemName: 'Adaptor 1,5A', date: '2026-10-01', value: 200, unit: 'pcs' },
    { itemName: 'Adaptor 1,5A', date: '2026-10-31', value: 42, unit: 'pcs' },
  ])
  const stock = movements.reduce((sum, m) => sum + (m.type === 'IN' ? m.quantity : -m.quantity), 0)
  // Hanya satu catatan stok awal sebesar saldo terakhir (42), tanpa riwayat harian.
  assert.equal(movements.length, 1)
  assert.equal(stock, 42)
  assert.equal(movements[0].date, '2026-10-31')
  assert.equal(movements[0].quantity, 42)
})

test('saldo harian tidak minus walau stok turun sampai habis', () => {
  const movements = buildBalanceMovements([
    { itemName: 'Sepatu Uk 44', date: '2026-11-01', value: 3, unit: 'pcs' },
    { itemName: 'Sepatu Uk 44', date: '2026-11-02', value: 0, unit: 'pcs' },
  ])
  const stock = movements.reduce((sum, m) => sum + (m.type === 'IN' ? m.quantity : -m.quantity), 0)
  assert.equal(stock, 0)
})

test('tanggal kalender inventory menolak format tidak valid', () => {
  assert.equal(isEmptyOrValidInventoryDate('2026-02-28'), true)
  assert.equal(isEmptyOrValidInventoryDate('2026-02-30'), false)
  assert.equal(isEmptyOrValidInventoryDate(''), false)
})

test('parser mengenali format daftar barang rusak', () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['F670L'],
    ['No', 'Nama Modem', 'Keterangan'],
    [1, 'F670L', 'Disconnect'],
    [2, ' ONU F670L ', 'Mati'],
    [3, 'F670L', ''],
    ['TOTAL', '', ''],
  ])
  const parsed = parseInventoryImportSheet(sheet, XLSX.utils, 'F670L')
  assert.deepEqual(parsed.damaged, [
    { inventoryNo: '', type: 'F670L', name: 'F670L', reason: 'Disconnect' },
    { inventoryNo: '', type: 'F670L', name: 'ONU F670L', reason: 'Mati' },
    { inventoryNo: '', type: 'F670L', name: 'F670L', reason: '' },
  ])
  assert.equal(parsed.movements.length, 0)
  assert.equal(parsed.assets.length, 0)
})

test('sheet ringkasan barang rusak dilewati agar tidak dobel', () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['DATA SEMENTARA MODEM RUSAK'],
    [],
    ['No', 'Type Modem', 'Total', 'Keterangan'],
    [1, 'F670L', 1, 'Disconnect'],
    ['TOTAL MODEM RUSAK', '', '', 966],
  ])
  const parsed = parseInventoryImportSheet(sheet, XLSX.utils, 'TOTAL MODEM RUSAKN')
  assert.equal(parsed.damaged.length, 0)
})

test('parser mengambil nomor hanya dari kolom nomor inventory eksplisit', () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['No', 'Nama Modem', 'Nomor Inventory', 'Keterangan'],
    [1, 'ONU F670L', 'INV-001', 'Mati'],
  ])
  const parsed = parseInventoryImportSheet(sheet, XLSX.utils, 'F670L')
  assert.deepEqual(parsed.damaged, [
    { inventoryNo: 'INV-001', type: 'F670L', name: 'ONU F670L', reason: 'Mati' },
  ])
})

test('format No. Inventory memvalidasi jenis, pola, dan nomor berjalan', () => {
  assert.deepEqual(parseInventoryNumberFormatInput({ jenis: ' Modem ', pattern: ' MDM-{0000} ', nextNumber: '5' }), {
    jenis: 'Modem',
    pattern: 'MDM-{0000}',
    nextNumber: 5,
  })

  // Pola tanpa token nomor urut ditolak.
  assert.equal(parseInventoryNumberFormatInput({ jenis: 'Modem', pattern: 'MDM', nextNumber: 1 }), null)
  // Token tak dikenal ditolak agar salah ketik tidak lolos.
  assert.equal(parseInventoryNumberFormatInput({ jenis: 'Modem', pattern: 'MDM-{XXXX}', nextNumber: 1 }), null)
  assert.equal(parseInventoryNumberFormatInput({ jenis: '', pattern: 'MDM-{0000}', nextNumber: 1 }), null)
  assert.equal(parseInventoryNumberFormatInput({ jenis: 'Modem', pattern: 'MDM-{0000}', nextNumber: 0 }), null)
  assert.equal(parseInventoryNumberFormatInput(null), null)
})

test('buildInventoryNumber mengisi token sesuai pola dan urutan', () => {
  const date = new Date('2026-03-09T10:00:00.000Z')
  assert.equal(buildInventoryNumber('MDM-{0000}', 'Modem', 7, date), 'MDM-0007')
  assert.equal(buildInventoryNumber('{JENIS}-{YYYY}{MM}-{0000}', 'Modem', 12, date), 'MODEM-202603-0012')
  // Nomor urut lebih besar dari jumlah digit tetap tampil utuh.
  assert.equal(buildInventoryNumber('INV-{00}', 'Kabel', 123, date), 'INV-123')
  // Jenis dengan spasi/simbol dinormalisasi menjadi kode.
  assert.equal(buildInventoryNumber('{JENIS}-{0000}', 'Kabel FO', 1, date), 'KABEL-FO-0001')
})
