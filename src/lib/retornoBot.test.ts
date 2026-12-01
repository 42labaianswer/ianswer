import { describe, expect, it } from 'vitest'
import { horasParaRetorno, inicioPlazoRetorno } from './retornoBot'

const H = 3_600_000

describe('inicioPlazoRetorno', () => {
  it('usa la pausa si el equipo no ha escrito', () => {
    expect(inicioPlazoRetorno([{ sender: 'patient', created_at: '2026-12-01T12:00:00Z' }], '2026-12-01T10:00:00Z'))
      .toBe(Date.parse('2026-12-01T10:00:00Z'))
  })

  it('toma el último mensaje del equipo si es posterior a la pausa', () => {
    const mensajes = [
      { sender: 'admin', created_at: '2026-12-01T11:00:00Z' },
      { sender: 'asistente', created_at: '2026-12-01T13:00:00Z' },
      { sender: 'admin', created_at: '2026-12-01T12:00:00Z' },
    ]
    expect(inicioPlazoRetorno(mensajes, '2026-12-01T10:00:00Z')).toBe(Date.parse('2026-12-01T12:00:00Z'))
  })

  it('devuelve null sin pausa ni mensajes del equipo', () => {
    expect(inicioPlazoRetorno([{ sender: 'patient', created_at: '2026-12-01T12:00:00Z' }], null)).toBeNull()
  })
})

describe('horasParaRetorno', () => {
  const inicio = Date.parse('2026-12-01T10:00:00Z')

  it('cuenta las horas que faltan, hacia arriba', () => {
    expect(horasParaRetorno(inicio, inicio + 1.5 * H)).toBe(23)
  })

  it('devuelve 0 cuando ya pasaron las 24 h', () => {
    expect(horasParaRetorno(inicio, inicio + 25 * H)).toBe(0)
  })

  it('devuelve null sin fecha de inicio', () => {
    expect(horasParaRetorno(null)).toBeNull()
  })
})
