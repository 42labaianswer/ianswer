import { describe, expect, it } from 'vitest'
import { formatMxn, messageSplit, monthLabel, pct } from './adminMetrics'

describe('adminMetrics', () => {
  it('pct sin base es null', () => {
    expect(pct(3, 0)).toBeNull()
    expect(pct(1, 3)).toBe(33)
  })
  it('formatMxn', () => {
    expect(formatMxn(799900)).toBe((7999).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }))
  })
  it('monthLabel', () => {
    expect(monthLabel('2026-12')).toBe('dic 26')
    expect(monthLabel('x')).toBe('x')
  })
  it('messageSplit separa IA y equipo', () => {
    expect(messageSplit({ patient: 10, asistente: 6, admin: 2 })).toEqual({ clientes: 10, ia: 6, equipo: 2, respuestas: 8, iaPct: 75 })
    expect(messageSplit({}).iaPct).toBeNull()
  })
})
