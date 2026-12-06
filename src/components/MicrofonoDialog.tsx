'use client'

import { useEffect, useState } from 'react'
import { Mic, MicOff, Check } from 'lucide-react'
import { listarMicrofonos, microfonoGuardado, type Microfono } from '../lib/microfono'

export type ModoMicrofono = 'permiso' | 'bloqueado' | 'mudo'

interface Props {
  modo: ModoMicrofono
  /** Nombre del micrófono con el que se grabó, para marcarlo en la lista. */
  microfonoActual?: string
  onCerrar: () => void
  /** "permiso": el usuario aceptó, se pide el permiso al navegador. */
  onContinuar: () => void
  /** "mudo": el usuario eligió otro micrófono. */
  onElegir: (deviceId: string) => void
}

const TEXTOS: Record<ModoMicrofono, { titulo: string; cuerpo: string }> = {
  permiso: {
    titulo: 'Permite el micrófono',
    cuerpo: 'Para enviar un mensaje de voz, permite que iAnswer acceda al micrófono de tu dispositivo.',
  },
  bloqueado: {
    titulo: 'Micrófono bloqueado',
    cuerpo: 'Actívalo desde el candado junto a la dirección de la página y vuelve a intentarlo.',
  },
  mudo: {
    titulo: 'No se escuchó nada',
    cuerpo: 'Elige el micrófono que quieres usar y vuelve a grabar.',
  },
}

export default function MicrofonoDialog({ modo, microfonoActual, onCerrar, onContinuar, onElegir }: Props) {
  const [microfonos, setMicrofonos] = useState<Microfono[]>([])
  const [elegido, setElegido] = useState<string | null>(null)

  useEffect(() => {
    if (modo !== 'mudo') return
    let vigente = true
    listarMicrofonos().then(lista => {
      if (!vigente) return
      setMicrofonos(lista)
      const actual = lista.find(m => m.deviceId === microfonoGuardado())
        ?? lista.find(m => m.label === microfonoActual)
      setElegido(actual?.deviceId ?? null)
    }).catch(() => setMicrofonos([]))
    return () => { vigente = false }
  }, [modo, microfonoActual])

  const { titulo, cuerpo } = TEXTOS[modo]
  const Icono = modo === 'permiso' ? Mic : MicOff

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-200"
      onClick={(e) => { if (e.target === e.currentTarget) onCerrar() }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="microfono-dialog-title"
    >
      <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-2xl p-6">
        <div className="h-11 w-11 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-4">
          <Icono size={22} />
        </div>
        <h2 id="microfono-dialog-title" className="text-base font-bold text-slate-900">{titulo}</h2>
        <p className="text-sm text-slate-600 mt-1">{cuerpo}</p>

        {modo === 'mudo' && (
          <div className="mt-4 space-y-1.5 max-h-56 overflow-y-auto">
            {microfonos.length === 0 && (
              <p className="text-xs text-slate-400">No se encontraron micrófonos.</p>
            )}
            {microfonos.map(m => (
              <button
                key={m.deviceId}
                onClick={() => setElegido(m.deviceId)}
                className={`w-full flex items-center gap-2 text-left text-sm px-3 py-2 rounded-lg border transition-colors ${
                  elegido === m.deviceId
                    ? 'border-purple-500 bg-purple-50 text-purple-900'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="flex-1 truncate">{m.label}</span>
                {elegido === m.deviceId && <Check size={15} className="text-purple-600 shrink-0" />}
              </button>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 mt-6">
          {modo === 'bloqueado' ? (
            <button onClick={onCerrar} className="px-4 py-2 rounded-lg text-sm font-bold bg-purple-600 text-white hover:bg-purple-700">
              Entendido
            </button>
          ) : (
            <>
              <button onClick={onCerrar} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-100">
                Ahora no
              </button>
              <button
                onClick={() => (modo === 'permiso' ? onContinuar() : elegido && onElegir(elegido))}
                disabled={modo === 'mudo' && !elegido}
                className="px-4 py-2 rounded-lg text-sm font-bold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {modo === 'permiso' ? 'Continuar' : 'Usar este'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
