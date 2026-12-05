import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mapNocDailyReportImportHeader,
  normalizeNocDailyReportRow,
  parseNocDailyReportImportDate,
  parseNocDailyReportInput,
} from '@/lib/noc-daily-report'

const validInput = {
  date: '2026-11-01',
  statusMetroPercent: 99.5,
  activationPsb: 2,
  activationLainnya: 0,
  troubleshootOpen: 14,
  troubleshootClose: 7,
  troubleshootPending: 3,
  troubleshootOverdue: 1,
  troubleshootBerulang: 0,
  troubleshootJalurPutus: 2,
  preventiveOpen: 4,
  preventiveClose: 1,
  preventivePending: 0,
  preventiveOverdue: 0,
  checkingJumlah: 6,
  checkingRusak: 1,
  hapusUser: 2,
  keterangan: 'Cek modem dan jalur',
}

test('NOC daily report accepts valid percentage and integer counts', () => {
  assert.deepEqual(parseNocDailyReportInput(validInput), validInput)
})

test('NOC daily report rejects invalid dates, fractional counts, and out-of-range percentage', () => {
  assert.equal(parseNocDailyReportInput({ ...validInput, date: '2026-02-30' }), null)
  assert.equal(parseNocDailyReportInput({ ...validInput, troubleshootOpen: 1.5 }), null)
  assert.equal(parseNocDailyReportInput({ ...validInput, statusMetroPercent: 100.1 }), null)
  assert.equal(parseNocDailyReportInput({ ...validInput, keterangan: 'x'.repeat(2001) }), null)
})

test('NOC daily report normalizes database numeric values', () => {
  assert.deepEqual(
    normalizeNocDailyReportRow({ ...validInput, statusMetroPercent: '99.50', activationPsb: '2' }),
    { ...validInput, statusMetroPercent: 99.5, activationPsb: 2 }
  )
})

test('NOC daily report import maps exported and grouped spreadsheet headers', () => {
  assert.equal(mapNocDailyReportImportHeader('Tanggal/Bulan/Tahun'), 'date')
  assert.equal(mapNocDailyReportImportHeader('Hari'), null)
  assert.equal(mapNocDailyReportImportHeader('Status Metro (%)'), 'statusMetroPercent')
  assert.equal(mapNocDailyReportImportHeader('Aktivasi PSB'), 'activationPsb')
  assert.equal(mapNocDailyReportImportHeader('Aktivasi Lainnya'), 'activationLainnya')
  assert.equal(mapNocDailyReportImportHeader('Ticket Troubleshoots Open'), 'troubleshootOpen')
  assert.equal(mapNocDailyReportImportHeader('Ticket Troubleshoots Jumlah TT Jalur Putus'), 'troubleshootJalurPutus')
  assert.equal(mapNocDailyReportImportHeader('Ticket Preventive Close'), 'preventiveClose')
  assert.equal(mapNocDailyReportImportHeader('Pengecekan Jumlah'), 'checkingJumlah')
  assert.equal(mapNocDailyReportImportHeader('Pengecekan Rusak'), 'checkingRusak')
  assert.equal(mapNocDailyReportImportHeader('Hapus User'), 'hapusUser')
  assert.equal(mapNocDailyReportImportHeader('Keterangan'), 'keterangan')
  assert.equal(mapNocDailyReportImportHeader('Aksi'), null)
})

test('NOC daily report import accepts ISO, Indonesian, and Excel serial dates', () => {
  assert.equal(parseNocDailyReportImportDate('2026-11-01'), '2026-11-01')
  assert.equal(parseNocDailyReportImportDate('01/11/2026'), '2026-11-01')
  assert.equal(parseNocDailyReportImportDate(46327), '2026-11-01')
  assert.equal(parseNocDailyReportImportDate('31/02/2026'), null)
})
