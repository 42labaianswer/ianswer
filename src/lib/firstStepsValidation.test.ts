import { describe, expect, it } from 'vitest'
import { contactErrors, contactFieldError } from './firstStepsValidation'

describe('contactFieldError', () => {
  it('pide cada dato si está vacío', () => {
    const e = contactErrors({ doctor_name: ' ', contact_phone: '', contact_email: '', address: '' })
    expect(Object.values(e).every(Boolean)).toBe(true)
  })
  it('teléfono: acepta formatos comunes de México', () => {
    expect(contactFieldError('contact_phone', '+52 999 123 4567')).toBeNull()
    expect(contactFieldError('contact_phone', '(999) 123-4567')).toBeNull()
  })
  it('teléfono: rechaza cortos y letras', () => {
    expect(contactFieldError('contact_phone', '99912')).toMatch(/10 dígitos/)
    expect(contactFieldError('contact_phone', '999 abc 4567')).toMatch(/solo números/)
  })
  it('correo', () => {
    expect(contactFieldError('contact_email', 'hola@clinica.mx')).toBeNull()
    expect(contactFieldError('contact_email', 'hola@clinica')).toMatch(/no es válido/)
  })
  it('nombre y dirección', () => {
    expect(contactFieldError('doctor_name', 'Ana López')).toBeNull()
    expect(contactFieldError('doctor_name', '12345')).toMatch(/letras/)
    expect(contactFieldError('address', 'Calle 60 #123, Mérida')).toBeNull()
    expect(contactFieldError('address', 'Centro')).toMatch(/calle/)
  })
})
