'use client'

import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Loader2, Upload } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { HEADER_MEDIA_FILES, headerMediaFileError } from '../../lib/campaigns'
import { FieldError, fieldBorderClass } from '../FormFieldState'

const MEDIA_LABEL: Record<'IMAGE' | 'VIDEO' | 'DOCUMENT', string> = { IMAGE: 'imagen', VIDEO: 'video', DOCUMENT: 'documento' }

// Archivo del encabezado: se sube a Storage (bucket público whatsapp-media) y
// Meta lo descarga de ese enlace al mandar cada mensaje. También se puede
// pegar un enlace propio.
export default function HeaderMediaInput({ format, url, onChange, onBlur, error = null, valid = false }: {
  format: 'IMAGE' | 'VIDEO' | 'DOCUMENT'
  url: string
  onChange: (url: string) => void
  onBlur?: () => void
  /** Motivo por el que el archivo o enlace no sirve (ya filtrado por "tocado"). */
  error?: string | null
  valid?: boolean
}) {
  const rule = HEADER_MEDIA_FILES[format]
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  const [pasteLink, setPasteLink] = useState(false)

  const pick = async (file: File | undefined) => {
    if (!file) return
    const error = headerMediaFileError(format, file)
    if (error) { toast.error(error); return }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'bin'
      const path = `campaign/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('whatsapp-media').upload(path, file, { contentType: file.type })
      if (upErr) throw upErr
      onChange(supabase.storage.from('whatsapp-media').getPublicUrl(path).data.publicUrl)
      setFileName(file.name)
    } catch {
      toast.error('No se pudo subir el archivo. Intenta de nuevo.')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <p className="block text-xs text-slate-600 mb-1">
        {MEDIA_LABEL[format].charAt(0).toUpperCase() + MEDIA_LABEL[format].slice(1)} del encabezado ({rule.label}, hasta {rule.maxMb} MB)
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={rule.accept.join(',')}
        className="hidden"
        onChange={e => void pick(e.target.files?.[0])}
      />
      {pasteLink ? (
        <input
          value={url}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder="https://"
          aria-invalid={!!error}
          className={`w-full px-3 py-2 text-sm rounded-xl outline-none transition-colors ${fieldBorderClass(error, valid)}`}
        />
      ) : (
        <div className="flex items-center gap-3">
          {format === 'IMAGE' && url && (
            <img src={url} alt="" className="h-14 w-14 rounded-lg object-cover border border-slate-200" />
          )}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className={`inline-flex items-center gap-2 px-3 py-2 text-sm font-bold rounded-xl text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors ${fieldBorderClass(error, valid)}`}
          >
            {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {uploading ? 'Subiendo…' : url ? 'Cambiar archivo' : `Elegir ${MEDIA_LABEL[format]}`}
          </button>
          {fileName && <span className="text-xs text-slate-500 truncate">{fileName}</span>}
        </div>
      )}
      <button
        type="button"
        onClick={() => { setPasteLink(v => !v); onChange(''); setFileName(null) }}
        className="mt-1.5 text-[11px] font-semibold text-indigo-600 hover:underline"
      >
        {pasteLink ? 'Mejor subir un archivo' : 'O pega un enlace'}
      </button>
      <FieldError error={error} />
    </div>
  )
}
