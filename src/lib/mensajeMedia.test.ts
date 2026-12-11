import { describe, expect, it } from 'vitest'
import { tipoArchivoOtro } from './mensajeMedia'

describe('tipoArchivoOtro', () => {
  const url = 'https://x/storage/v1/object/public/whatsapp-media/video/1/2.mp4'
  it('reconoce sticker, video y documento', () => {
    expect(tipoArchivoOtro('other', url, '[Sticker]')).toBe('sticker')
    expect(tipoArchivoOtro('other', url, '🎥 [Video]')).toBe('video')
    expect(tipoArchivoOtro('other', url, '📄 [Documento]')).toBe('documento')
  })
  it('sin archivo o con otro tipo se muestra como texto', () => {
    expect(tipoArchivoOtro('other', null, '[Sticker]')).toBeNull()
    expect(tipoArchivoOtro('other', '', '🎥 [Video]')).toBeNull()
    expect(tipoArchivoOtro('image', url, '[Sticker]')).toBeNull()
    expect(tipoArchivoOtro('other', url, '[Reacción]')).toBeNull()
  })
})
