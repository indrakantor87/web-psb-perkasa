import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeInventoryStock,
  isEmptyOrValidInventoryDate,
  parseInventoryCategoryInput,
  parseInventoryItemInput,
  parseInventoryMovementInput,
  parseInventoryRequestInput,
} from '@/lib/inventory'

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

test('tanggal kalender inventory menolak format tidak valid', () => {
  assert.equal(isEmptyOrValidInventoryDate('2026-02-28'), true)
  assert.equal(isEmptyOrValidInventoryDate('2026-02-30'), false)
  assert.equal(isEmptyOrValidInventoryDate(''), false)
})
