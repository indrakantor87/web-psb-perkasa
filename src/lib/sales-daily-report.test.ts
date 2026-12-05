import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mapSalesDailyReportImportHeader,
  parseSalesDailyReportDate,
} from '@/lib/sales-daily-report'

test('sales daily report import maps flat and grouped spreadsheet headers', () => {
  assert.equal(mapSalesDailyReportImportHeader('Tanggal/Bulan/Tahun'), 'date')
  assert.equal(mapSalesDailyReportImportHeader('Hari'), null)
  assert.equal(mapSalesDailyReportImportHeader('Jumlah Flyer'), 'flyer')
  assert.equal(mapSalesDailyReportImportHeader('Jumlah Prospek & Database'), 'prospekDatabase')
  assert.equal(mapSalesDailyReportImportHeader('Area Produktif'), 'areaProduktif')
  assert.equal(mapSalesDailyReportImportHeader('Kendala Yang Dialami'), 'kendala')
  assert.equal(mapSalesDailyReportImportHeader('Event Komunitas'), 'eventName')
  assert.equal(mapSalesDailyReportImportHeader('Event Desa'), 'komunitas')
  assert.equal(mapSalesDailyReportImportHeader('Perijinan Desa'), 'perijinanDesa')
  assert.equal(mapSalesDailyReportImportHeader('Perijinan Status'), 'perijinanStatus')
  assert.equal(mapSalesDailyReportImportHeader('Jumlah RT Tercover'), 'rtTercover')
  assert.equal(mapSalesDailyReportImportHeader('Pengawalan Onsite'), 'pengawalanOnsite')
  assert.equal(mapSalesDailyReportImportHeader('Pengawalan Onchat'), 'pengawalanOnchat')
  assert.equal(mapSalesDailyReportImportHeader('Pengawalan Tidak'), 'pengawalanTidak')
  assert.equal(mapSalesDailyReportImportHeader('Aksi'), null)
})

test('sales daily report import accepts ISO, Indonesian, named-month, and Excel serial dates', () => {
  assert.equal(parseSalesDailyReportDate('2026-11-01'), '2026-11-01')
  assert.equal(parseSalesDailyReportDate('01/11/2026'), '2026-11-01')
  assert.equal(parseSalesDailyReportDate('01 November 2026'), '2026-11-01')
  assert.equal(parseSalesDailyReportDate('2 Desember 2026'), '2026-12-02')
  assert.equal(parseSalesDailyReportDate(46327), '2026-11-01')
  assert.equal(parseSalesDailyReportDate('31 Februari 2026'), null)
})
