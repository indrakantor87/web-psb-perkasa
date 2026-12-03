import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mapCsDailyReportImportHeader,
  parseCsDailyReportImportDate,
  parseCsDailyReportInput,
} from '@/lib/cs-daily-report'

const validReport = {
  date: '2026-12-03',
  totalChat: 20,
  totalCalls: 4,
  paymentLink: 2,
  productInquiry: 3,
  passwordChange: 1,
  issue: 5,
  dataChange: 1,
  dismantleOpen: 2,
  dismantleClose: 1,
  psbOpen: 3,
  psbClose: 2,
  telegramPsbPercent: 98.5,
  operationalFormPercent: 100,
  notes: 'Monitoring harian',
}

test('CS daily report accepts valid counts, percentages, and notes', () => {
  assert.deepEqual(parseCsDailyReportInput(validReport), validReport)
})

test('CS daily report rejects invalid dates and negative counts', () => {
  assert.equal(parseCsDailyReportInput({ ...validReport, date: '2026-02-30' }), null)
  assert.equal(parseCsDailyReportInput({ ...validReport, totalChat: -1 }), null)
  assert.equal(parseCsDailyReportInput({ ...validReport, totalCalls: 1.5 }), null)
})

test('CS daily report constrains percentages and note length', () => {
  assert.equal(parseCsDailyReportInput({ ...validReport, telegramPsbPercent: 100.1 }), null)
  assert.equal(parseCsDailyReportInput({ ...validReport, operationalFormPercent: -1 }), null)
  assert.equal(parseCsDailyReportInput({ ...validReport, notes: 'x'.repeat(2001) }), null)
})

test('CS daily report import maps exported and grouped spreadsheet headers', () => {
  assert.equal(mapCsDailyReportImportHeader('Tanggal/Bulan/Tahun'), 'date')
  assert.equal(mapCsDailyReportImportHeader('Tanya Produk / Pemasangan'), 'productInquiry')
  assert.equal(mapCsDailyReportImportHeader('Ticket Dismantle Open'), 'dismantleOpen')
  assert.equal(mapCsDailyReportImportHeader('Ticket PSB Close'), 'psbClose')
  assert.equal(mapCsDailyReportImportHeader('Data Telegram PSB (%)'), 'telegramPsbPercent')
  assert.equal(mapCsDailyReportImportHeader('Keterangan'), 'notes')
})

test('CS daily report import accepts ISO, Indonesian, and Excel serial dates', () => {
  assert.equal(parseCsDailyReportImportDate('2026-12-03'), '2026-12-03')
  assert.equal(parseCsDailyReportImportDate('03/12/2026'), '2026-12-03')
  assert.equal(parseCsDailyReportImportDate(46359), '2026-12-03')
  assert.equal(parseCsDailyReportImportDate('31/02/2026'), null)
})
