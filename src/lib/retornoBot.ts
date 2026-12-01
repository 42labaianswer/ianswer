// Regreso automático al bot (database/retorno_automatico_bot.sql): una
// conversación en atención humana vuelve al bot tras 24 h sin que nadie del
// equipo escriba, contadas desde lo más reciente entre la pausa y el último
// mensaje del equipo. Aquí se calcula lo mismo para avisarlo en pantalla.

export const HORAS_RETORNO_BOT = 24

/** Fecha (ms) desde la que corre el plazo; null si no hay pausa ni mensajes del equipo. */
export function inicioPlazoRetorno(
  mensajes: { sender?: string | null; created_at?: string | null }[],
  aiPausedAt?: string | null,
): number | null {
  let inicio = aiPausedAt ? Date.parse(aiPausedAt) || 0 : 0
  for (const m of mensajes) {
    if (m.sender !== 'admin' || !m.created_at) continue
    const t = Date.parse(m.created_at)
    if (t > inicio) inicio = t
  }
  return inicio || null
}

/** Horas (redondeadas hacia arriba) para que el bot vuelva solo; 0 si ya venció. */
export function horasParaRetorno(inicio: number | null, ahora = Date.now(), horas = HORAS_RETORNO_BOT): number | null {
  if (!inicio) return null
  const restante = inicio + horas * 3_600_000 - ahora
  return restante > 0 ? Math.ceil(restante / 3_600_000) : 0
}
