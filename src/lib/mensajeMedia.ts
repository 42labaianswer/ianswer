// Tipo de archivo de un mensaje "other" que trae media_url. n8n guarda
// message_type = 'other' para stickers, videos y documentos; el tipo real se
// distingue por la etiqueta con la que empieza el contenido.

export type ArchivoOtro = 'sticker' | 'video' | 'documento'

export function tipoArchivoOtro(
  messageType: string | null | undefined,
  mediaUrl: string | null | undefined,
  content: string | null | undefined,
): ArchivoOtro | null {
  if (messageType !== 'other' || !mediaUrl) return null
  const c = (content || '').trim()
  if (/^\[Sticker\]/.test(c)) return 'sticker'
  if (/\[Video\]/.test(c)) return 'video'
  if (/\[Documento\]/.test(c)) return 'documento'
  return null
}
