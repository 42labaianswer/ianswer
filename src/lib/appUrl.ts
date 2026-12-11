// ============================================================================
// src/lib/appUrl.ts
// ----------------------------------------------------------------------------
// URL pública de la app para armar enlaces que salen por correo (recuperar
// contraseña, avisos de plan, etc.).
//
// - Acepta cualquiera de las 3 variables: en Vercel solo existe
//   NEXT_PUBLIC_SITE_URL.
// - Quita la "/" final (NEXT_PUBLIC_SITE_URL en Vercel termina en "/", lo que
//   arma "https://www.ianswer.pro//reset-password").
// - En producción nunca devuelve localhost ni un dominio *.vercel.app: esos
//   deployments están detrás de Deployment Protection y el cliente caería en
//   el login de Vercel. Fuera de producción se respetan tal cual, para que los
//   correos de preview apunten a su propio entorno.
// - El fallback de producción es www.ianswer.pro y no el apex, que responde
//   308 hacia www.
//
// No se usa el Host/Origin del request a propósito: en un flujo de recuperación
// de contraseña eso permite que alguien fuerce un enlace a otro dominio (host
// header injection).
// ============================================================================

const PRODUCTION_FALLBACK = 'https://www.ianswer.pro'
const DEV_FALLBACK = 'http://localhost:3000'

const NOT_PUBLIC_IN_PRODUCTION = /\/\/(localhost|127\.0\.0\.1|[^/]+\.vercel\.app)(:|\/|$)/i

export function getAppBaseUrl(): string {
  const isProduction = process.env.VERCEL_ENV === 'production'
  const candidates = [
    process.env.NEXT_PUBLIC_BASE_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
  ]

  for (const raw of candidates) {
    const url = raw?.trim().replace(/\/+$/, '')
    if (!url || !/^https?:\/\//.test(url)) continue
    if (isProduction && NOT_PUBLIC_IN_PRODUCTION.test(url)) continue
    return url
  }

  return isProduction ? PRODUCTION_FALLBACK : DEV_FALLBACK
}
