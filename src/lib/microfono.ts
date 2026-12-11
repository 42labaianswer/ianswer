// Acceso al micrófono para las notas de voz de Mensajes.
//
// - Antes de que el navegador pregunte, la app explica para qué lo quiere
//   (estado "prompt"); si ya está bloqueado ("denied") solo se puede indicar
//   cómo activarlo: una página web no puede abrir los ajustes del navegador.
// - Windows a veces deja como predeterminado un micrófono virtual (p. ej.
//   "Steam Streaming Microphone") que siempre graba silencio. Si es uno de los
//   conocidos se usa uno real; si aun así no entra sonido, se detecta en los
//   primeros segundos y el usuario elige otro, que se recuerda en este navegador.

const CLAVE_MICROFONO = 'ianswer:microfono'

export type EstadoPermiso = 'granted' | 'prompt' | 'denied' | 'desconocido'

export interface Microfono {
  deviceId: string
  label: string
}

export async function estadoPermisoMicrofono(): Promise<EstadoPermiso> {
  try {
    const r = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    return r.state
  } catch {
    return 'desconocido'
  }
}

export function microfonoGuardado(): string | null {
  try {
    return localStorage.getItem(CLAVE_MICROFONO)
  } catch {
    return null
  }
}

export function guardarMicrofono(deviceId: string | null) {
  try {
    if (deviceId) localStorage.setItem(CLAVE_MICROFONO, deviceId)
    else localStorage.removeItem(CLAVE_MICROFONO)
  } catch { /* almacenamiento no disponible: se usa el predeterminado */ }
}

/**
 * Micrófonos virtuales que graban silencio salvo que otro programa les mande
 * audio. Solo los que casi nadie elige a propósito para hablar; Voicemeeter,
 * NVIDIA Broadcast o Krisp se dejan porque sí se usan como micrófono.
 */
const MICROFONO_VIRTUAL = /steam streaming|vb-audio|cable output/i

export function esMicrofonoVirtual(label: string): boolean {
  return MICROFONO_VIRTUAL.test(label)
}

/**
 * Abre el micrófono guardado; si ya no existe (se desconectó) lo olvida y abre
 * el predeterminado. Si el predeterminado es un micrófono virtual y hay uno
 * real, abre el real. Los errores de permiso se propagan tal cual.
 */
export async function abrirMicrofono(): Promise<MediaStream> {
  const guardado = microfonoGuardado()
  if (guardado) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: guardado } } })
    } catch (e) {
      const nombre = (e as DOMException)?.name
      if (nombre !== 'OverconstrainedError' && nombre !== 'NotFoundError') throw e
      guardarMicrofono(null)
    }
  }
  const predeterminado = await navigator.mediaDevices.getUserMedia({ audio: true })
  if (!esMicrofonoVirtual(predeterminado.getAudioTracks()[0]?.label ?? '')) return predeterminado

  const real = (await listarMicrofonos()).find(m => m.deviceId !== 'default' && !esMicrofonoVirtual(m.label))
  if (!real) return predeterminado
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: real.deviceId } } })
    predeterminado.getTracks().forEach(t => t.stop())
    return stream
  } catch {
    return predeterminado
  }
}

/**
 * Llama a onSilencio si en los primeros `ms` no entra sonido por el stream.
 * Devuelve la función que detiene la vigilancia.
 */
export function vigilarSilencio(stream: MediaStream, picoMinimo: number, ms: number, onSilencio: () => void): () => void {
  let ctx: AudioContext
  try {
    ctx = new AudioContext()
  } catch {
    return () => {}
  }
  const analizador = ctx.createAnalyser()
  ctx.createMediaStreamSource(stream).connect(analizador)
  const muestras = new Float32Array(analizador.fftSize)
  let pico = 0
  const inicio = Date.now()
  const intervalo = setInterval(() => {
    analizador.getFloatTimeDomainData(muestras)
    for (const s of muestras) pico = Math.max(pico, Math.abs(s))
    if (pico >= picoMinimo) return detener()
    if (Date.now() - inicio >= ms) {
      detener()
      onSilencio()
    }
  }, 100)
  let detenido = false
  function detener() {
    if (detenido) return
    detenido = true
    clearInterval(intervalo)
    void ctx.close()
  }
  return detener
}

/** Micrófonos disponibles. Los nombres solo vienen si ya hay permiso. */
export async function listarMicrofonos(): Promise<Microfono[]> {
  const dispositivos = await navigator.mediaDevices.enumerateDevices()
  return dispositivos
    // Chrome repite el dispositivo de "Comunicaciones" de Windows como otra entrada.
    .filter(d => d.kind === 'audioinput' && d.deviceId !== 'communications')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Micrófono ${i + 1}` }))
}

export function esPermisoDenegado(e: unknown): boolean {
  const nombre = (e as DOMException)?.name
  return nombre === 'NotAllowedError' || nombre === 'SecurityError'
}
