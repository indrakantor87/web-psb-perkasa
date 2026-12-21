import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isSessionAllowedAt,
  isValidCoordinate,
  jakartaStartOfDay,
  jakartaStartOfDayFromKey,
  parseCheckpointSession,
} from '@/lib/field-checkpoint'

test('parseCheckpointSession menerima pagi/sore (case-insensitive) dan menolak lainnya', () => {
  assert.equal(parseCheckpointSession('pagi'), 'PAGI')
  assert.equal(parseCheckpointSession('SORE'), 'SORE')
  assert.equal(parseCheckpointSession(' siang '), null)
  assert.equal(parseCheckpointSession(null), null)
})

test('jendela sesi mengikuti jam WIB: pagi sebelum 12:00, sore mulai 12:00', () => {
  // 05:00 WIB === 22:00 UTC hari sebelumnya
  const pagi = new Date('2026-12-21T05:00:00+07:00')
  // 13:00 WIB
  const sore = new Date('2026-12-21T13:00:00+07:00')
  // tepat 12:00 WIB
  const tengah = new Date('2026-12-21T12:00:00+07:00')

  assert.equal(isSessionAllowedAt('PAGI', pagi), true)
  assert.equal(isSessionAllowedAt('SORE', pagi), false)
  assert.equal(isSessionAllowedAt('PAGI', tengah), false)
  assert.equal(isSessionAllowedAt('SORE', tengah), true)
  assert.equal(isSessionAllowedAt('SORE', sore), true)
})

test('jakartaStartOfDay memetakan instan 05:00 WIB ke awal hari WIB', () => {
  const instant = new Date('2026-12-21T05:00:00+07:00')
  assert.equal(jakartaStartOfDay(instant).toISOString(), '2026-12-20T17:00:00.000Z')
})

test('jakartaStartOfDayFromKey memvalidasi tanggal ISO dan menolak yang tidak valid', () => {
  assert.equal(jakartaStartOfDayFromKey('2026-12-21')?.toISOString(), '2026-12-20T17:00:00.000Z')
  assert.equal(jakartaStartOfDayFromKey('2026-02-30'), null)
  assert.equal(jakartaStartOfDayFromKey('21-12-2026'), null)
  assert.equal(jakartaStartOfDayFromKey(''), null)
})

test('isValidCoordinate membatasi rentang lintang/bujur', () => {
  assert.equal(isValidCoordinate(-6.2, 106.8), true)
  assert.equal(isValidCoordinate('-6.2', '106.8'), true)
  assert.equal(isValidCoordinate(91, 106.8), false)
  assert.equal(isValidCoordinate(-6.2, 200), false)
  assert.equal(isValidCoordinate('abc', 106.8), false)
})
