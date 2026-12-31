import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseLatitude,
  parseLongitude,
  parseRedamanDbm,
  validateCloseMeasurements,
} from '@/lib/trouble-ticket-close-validation'

test('parseRedamanDbm hanya menerima rentang -40 s/d 0 dBm', () => {
  assert.equal(parseRedamanDbm('-24.5'), -24.5)
  assert.equal(parseRedamanDbm(-8), -8)
  assert.equal(parseRedamanDbm('0'), 0)
  assert.equal(parseRedamanDbm(-40), -40)

  assert.equal(parseRedamanDbm(''), null)
  assert.equal(parseRedamanDbm('   '), null)
  assert.equal(parseRedamanDbm(null), null)
  assert.equal(parseRedamanDbm(undefined), null)
  assert.equal(parseRedamanDbm('abc'), null)
  assert.equal(parseRedamanDbm('5'), null)
  assert.equal(parseRedamanDbm(-41), null)
})

test('parseLatitude dan parseLongitude memvalidasi batas koordinat', () => {
  assert.equal(parseLatitude('-6.2'), -6.2)
  assert.equal(parseLatitude(90), 90)
  assert.equal(parseLatitude(-90), -90)
  assert.equal(parseLatitude(90.1), null)
  assert.equal(parseLatitude(''), null)
  assert.equal(parseLatitude('x'), null)

  assert.equal(parseLongitude('106.8'), 106.8)
  assert.equal(parseLongitude(180), 180)
  assert.equal(parseLongitude(-180), -180)
  assert.equal(parseLongitude(180.5), null)
  assert.equal(parseLongitude(null), null)
})

test('validateCloseMeasurements menolak redaman yang tidak valid', () => {
  assert.deepEqual(validateCloseMeasurements({ redaman: '', closeLat: '-6.2', closeLng: '106.8' }), {
    ok: false,
    error: 'Redaman optik wajib diisi (-40 s/d 0 dBm)',
  })
  assert.deepEqual(validateCloseMeasurements({ redaman: '5' }), {
    ok: false,
    error: 'Redaman optik wajib diisi (-40 s/d 0 dBm)',
  })
})

test('validateCloseMeasurements menerima titik lokasi kosong sebagai null (GPS opsional)', () => {
  assert.deepEqual(validateCloseMeasurements({ redaman: '-20', closeLat: '', closeLng: '106.8' }), {
    ok: true,
    value: { redaman: -20, closeLat: null, closeLng: 106.8 },
  })
  assert.deepEqual(validateCloseMeasurements({ redaman: '-20', closeLat: '-6.2', closeLng: '' }), {
    ok: true,
    value: { redaman: -20, closeLat: -6.2, closeLng: null },
  })
  assert.deepEqual(validateCloseMeasurements({ redaman: '-20' }), {
    ok: true,
    value: { redaman: -20, closeLat: null, closeLng: null },
  })
})

test('validateCloseMeasurements menolak titik lokasi yang terisi namun tidak valid', () => {
  assert.deepEqual(validateCloseMeasurements({ redaman: '-20', closeLat: 'x', closeLng: '106.8' }), {
    ok: false,
    error: 'Titik lokasi (latitude) tidak valid',
  })
  assert.deepEqual(validateCloseMeasurements({ redaman: '-20', closeLat: '-6.2', closeLng: 'x' }), {
    ok: false,
    error: 'Titik lokasi (longitude) tidak valid',
  })
})

test('validateCloseMeasurements mengembalikan nilai tervalidasi bila lengkap', () => {
  assert.deepEqual(validateCloseMeasurements({ redaman: '-21.3', closeLat: '-6.234', closeLng: '106.812' }), {
    ok: true,
    value: { redaman: -21.3, closeLat: -6.234, closeLng: 106.812 },
  })
})
