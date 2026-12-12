// Validación del paso de contacto del FirstStepsWizard. Devuelve el motivo en
// palabras del cliente, o null si el dato está bien.

export type ContactField = 'doctor_name' | 'contact_phone' | 'contact_email' | 'address'
export type ContactData = Record<ContactField, string>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function contactFieldError(field: ContactField, raw: string): string | null {
  const value = raw.trim()
  switch (field) {
    case 'doctor_name':
      if (!value) return 'Escribe el nombre de la persona responsable.'
      if (value.length < 3) return 'El nombre es muy corto.'
      if (!/\p{L}/u.test(value)) return 'El nombre debe tener letras.'
      return null
    case 'contact_phone': {
      if (!value) return 'Escribe un teléfono.'
      if (/[^\d\s()+-]/.test(value)) return 'Usa solo números, espacios, guiones o +.'
      const digits = value.replace(/\D/g, '')
      if (digits.length < 10) return 'El teléfono debe tener al menos 10 dígitos.'
      if (digits.length > 15) return 'El teléfono tiene demasiados dígitos.'
      return null
    }
    case 'contact_email':
      if (!value) return 'Escribe un correo.'
      if (!EMAIL_RE.test(value)) return 'El correo no es válido. Ej. contacto@tunegocio.com'
      return null
    case 'address':
      if (!value) return 'Escribe la dirección.'
      if (value.length < 8) return 'Agrega calle, número y ciudad.'
      return null
  }
}

export function contactErrors(data: ContactData): Record<ContactField, string | null> {
  return {
    doctor_name: contactFieldError('doctor_name', data.doctor_name),
    contact_phone: contactFieldError('contact_phone', data.contact_phone),
    contact_email: contactFieldError('contact_email', data.contact_email),
    address: contactFieldError('address', data.address),
  }
}
