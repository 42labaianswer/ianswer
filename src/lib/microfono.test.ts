import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  abrirMicrofono, esPermisoDenegado, estadoPermisoMicrofono, guardarMicrofono, listarMicrofonos, microfonoGuardado,
  vigilarSilencio,
} from './microfono'

const STREAM = { getAudioTracks: () => [{ label: 'Micrófono (Realtek(R) Audio)' }], getTracks: () => [] }
const error = (name: string) => Object.assign(new Error(name), { name })

let almacen: Record<string, string>
beforeEach(() => {
  almacen = {}
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => almacen[k] ?? null,
    setItem: (k: string, v: string) => { almacen[k] = v },
    removeItem: (k: string) => { delete almacen[k] },
  })
})
afterEach(() => vi.unstubAllGlobals())

const stubMedia = (getUserMedia: (c: MediaStreamConstraints) => Promise<unknown>, devices: Partial<MediaDeviceInfo>[] = []) => {
  const gum = vi.fn(getUserMedia)
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: gum, enumerateDevices: async () => devices },
    permissions: { query: async () => ({ state: 'prompt' }) },
  })
  return gum
}

describe('abrirMicrofono', () => {
  it('sin micrófono guardado abre el predeterminado', async () => {
    const gum = stubMedia(async () => STREAM)
    await expect(abrirMicrofono()).resolves.toBe(STREAM)
    expect(gum).toHaveBeenCalledWith({ audio: true })
  })

  it('usa el micrófono guardado', async () => {
    guardarMicrofono('mic-usb')
    const gum = stubMedia(async () => STREAM)
    await abrirMicrofono()
    expect(gum).toHaveBeenCalledWith({ audio: { deviceId: { exact: 'mic-usb' } } })
  })

  it('si el guardado ya no existe lo olvida y abre el predeterminado', async () => {
    guardarMicrofono('mic-desconectado')
    const gum = stubMedia(async (c) => {
      if (c.audio !== true) throw error('OverconstrainedError')
      return STREAM
    })
    await expect(abrirMicrofono()).resolves.toBe(STREAM)
    expect(gum).toHaveBeenCalledTimes(2)
    expect(microfonoGuardado()).toBeNull()
  })

  it('un permiso denegado no se esconde con el respaldo', async () => {
    guardarMicrofono('mic-usb')
    stubMedia(async () => { throw error('NotAllowedError') })
    await expect(abrirMicrofono()).rejects.toThrow('NotAllowedError')
    expect(microfonoGuardado()).toBe('mic-usb')
  })
})

describe('micrófonos virtuales', () => {
  const pista = (label: string) => {
    const stop = vi.fn()
    return { stream: { label, getAudioTracks: () => [{ label }], getTracks: () => [{ stop }] }, stop }
  }

  it('reconoce los virtuales conocidos y deja pasar los demás', async () => {
    const { esMicrofonoVirtual } = await import('./microfono')
    expect(esMicrofonoVirtual('Micrófono (Steam Streaming Microphone)')).toBe(true)
    expect(esMicrofonoVirtual('CABLE Output (VB-Audio Virtual Cable)')).toBe(true)
    expect(esMicrofonoVirtual('Micrófono (Realtek(R) Audio)')).toBe(false)
    expect(esMicrofonoVirtual('Micrófono (NVIDIA Broadcast)')).toBe(false)
  })

  it('si el predeterminado es virtual abre el primer micrófono real', async () => {
    const steam = pista('Micrófono (Steam Streaming Microphone)')
    const realtek = pista('Micrófono (Realtek(R) Audio)')
    const gum = stubMedia(async (c) => (c.audio === true ? steam.stream : realtek.stream), [
      { kind: 'audioinput', deviceId: 'default', label: 'Predeterminado - Micrófono (Realtek(R) Audio)' },
      { kind: 'audioinput', deviceId: 'steam', label: 'Micrófono (Steam Streaming Microphone)' },
      { kind: 'audioinput', deviceId: 'realtek', label: 'Micrófono (Realtek(R) Audio)' },
    ])
    expect(await abrirMicrofono()).toBe(realtek.stream)
    expect(gum).toHaveBeenLastCalledWith({ audio: { deviceId: { exact: 'realtek' } } })
    expect(steam.stop).toHaveBeenCalled()
    expect(microfonoGuardado()).toBeNull()
  })

  it('si solo hay virtuales se queda con el predeterminado', async () => {
    const steam = pista('Micrófono (Steam Streaming Microphone)')
    stubMedia(async () => steam.stream, [
      { kind: 'audioinput', deviceId: 'steam', label: 'Micrófono (Steam Streaming Microphone)' },
    ])
    expect(await abrirMicrofono()).toBe(steam.stream)
    expect(steam.stop).not.toHaveBeenCalled()
  })

  it('si el real no se puede abrir se queda con el predeterminado', async () => {
    const steam = pista('Micrófono (Steam Streaming Microphone)')
    stubMedia(async (c) => {
      if (c.audio === true) return steam.stream
      throw error('NotReadableError')
    }, [
      { kind: 'audioinput', deviceId: 'realtek', label: 'Micrófono (Realtek(R) Audio)' },
    ])
    expect(await abrirMicrofono()).toBe(steam.stream)
    expect(steam.stop).not.toHaveBeenCalled()
  })
})

describe('microfonoGuardado', () => {
  it('sin localStorage devuelve null y guardar no truena', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(microfonoGuardado()).toBeNull()
    expect(() => guardarMicrofono('mic-usb')).not.toThrow()
  })
})

describe('vigilarSilencio', () => {
  let nivel: number
  let close: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    nivel = 0
    close = vi.fn(async () => {})
    vi.stubGlobal('AudioContext', class {
      createAnalyser() {
        return { fftSize: 4, getFloatTimeDomainData: (m: Float32Array) => m.fill(nivel) }
      }
      createMediaStreamSource() {
        return { connect: () => {} }
      }
      close = close
    })
  })
  afterEach(() => vi.useRealTimers())

  const stream = {} as MediaStream

  it('avisa si no entra sonido en el tiempo dado', () => {
    const onSilencio = vi.fn()
    vigilarSilencio(stream, 0.01, 1000, onSilencio)
    vi.advanceTimersByTime(900)
    expect(onSilencio).not.toHaveBeenCalled()
    vi.advanceTimersByTime(200)
    expect(onSilencio).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2000)
    expect(onSilencio).toHaveBeenCalledTimes(1)
  })

  it('deja de vigilar en cuanto entra sonido', () => {
    const onSilencio = vi.fn()
    vigilarSilencio(stream, 0.01, 1000, onSilencio)
    nivel = -0.5
    vi.advanceTimersByTime(100)
    expect(close).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2000)
    expect(onSilencio).not.toHaveBeenCalled()
  })

  it('la función devuelta detiene la vigilancia una sola vez', () => {
    const onSilencio = vi.fn()
    const detener = vigilarSilencio(stream, 0.01, 1000, onSilencio)
    detener()
    detener()
    vi.advanceTimersByTime(2000)
    expect(close).toHaveBeenCalledTimes(1)
    expect(onSilencio).not.toHaveBeenCalled()
  })

  it('sin Web Audio no vigila', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no soportado') } })
    const onSilencio = vi.fn()
    const detener = vigilarSilencio(stream, 0.01, 1000, onSilencio)
    vi.advanceTimersByTime(2000)
    expect(() => detener()).not.toThrow()
    expect(onSilencio).not.toHaveBeenCalled()
  })
})

describe('listarMicrofonos', () => {
  it('solo entradas de audio, sin el duplicado de Comunicaciones', async () => {
    stubMedia(async () => null, [
      { kind: 'audioinput', deviceId: 'default', label: 'Predeterminado - Steam Streaming Microphone' },
      { kind: 'audioinput', deviceId: 'communications', label: 'Comunicaciones - Realtek' },
      { kind: 'audioinput', deviceId: 'abc', label: '' },
      { kind: 'audiooutput', deviceId: 'out', label: 'Bocinas' },
    ])
    expect(await listarMicrofonos()).toEqual([
      { deviceId: 'default', label: 'Predeterminado - Steam Streaming Microphone' },
      { deviceId: 'abc', label: 'Micrófono 2' },
    ])
  })
})

describe('estadoPermisoMicrofono y esPermisoDenegado', () => {
  it('lee el estado del permiso', async () => {
    stubMedia(async () => null)
    expect(await estadoPermisoMicrofono()).toBe('prompt')
  })

  it('sin Permissions API devuelve "desconocido"', async () => {
    vi.stubGlobal('navigator', {})
    expect(await estadoPermisoMicrofono()).toBe('desconocido')
  })

  it('distingue permiso denegado de otros errores', () => {
    expect(esPermisoDenegado(error('NotAllowedError'))).toBe(true)
    expect(esPermisoDenegado(error('NotReadableError'))).toBe(false)
  })
})
