-- ============================================================================
-- Regreso automático al bot tras 24 h sin respuesta del equipo
--
-- Cuando el cliente pide una persona, el bot se pausa (ai_active = false) y
-- solo vuelve con "Finalizar atención humana". Si nadie lo pulsa, la
-- conversación se quedaba en pausa para siempre. Esta función devuelve al bot
-- las conversaciones en pausa donde nadie del equipo ha escrito en 24 h,
-- contadas desde lo más reciente entre:
--   - ai_paused_at (cuándo se pausó),
--   - el último mensaje del equipo (messages.sender = 'admin').
-- Si no hay ninguno de los dos (pausas viejas, antes de ai_paused_at), se usa
-- el último mensaje de la conversación.
--
-- No se tocan las empresas sin respuestas de IA disponibles: ai_reply_gate las
-- pausaría otra vez en el siguiente mensaje y mandaría otro aviso.
--
-- La actividad se mide con messages y no con contacts.last_outbound_at porque
-- track_message_activity busca el contacto con contacts.id = messages.patient_id,
-- pero patient_id guarda el external_id (teléfono/PSID), así que no encuentra
-- el contacto y ese campo no es confiable.
--
-- Al reactivar, set_ai_paused_by limpia ai_paused_by y ai_paused_at, y
-- notify_human_request no avisa (solo avisa al pausar).
--
-- Pasos: 0 (diagnóstico) → 1 (función) → 2 (vista previa) → 3 (programar).
-- Primero pruebas, luego producción.
-- ============================================================================

-- ── Paso 0: ¿está pg_cron? ──────────────────────────────────────────────────
 Si no devuelve fila, activarlo en Database → Extensions → pg_cron, o:
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT extname, extversion FROM pg_extension WHERE extname = 'pg_cron';

-- ── Paso 1: función ─────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.chats_humanos_inactivos(p_horas integer DEFAULT 24)
RETURNS TABLE (contact_id text, company_id uuid, nombre text, ultima_actividad timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.company_id, coalesce(nullif(trim(c.name), ''), c.external_id), act.ultima
  FROM public.contacts c
  CROSS JOIN LATERAL (
    SELECT coalesce(
      greatest(
        c.ai_paused_at,
        (SELECT max(m.created_at) FROM public.messages m
          WHERE m.company_id = c.company_id
            AND m.patient_id = c.external_id
            AND m.sender = 'admin')
      ),
      (SELECT max(m.created_at) FROM public.messages m
        WHERE m.company_id = c.company_id
          AND m.patient_id = c.external_id)
    ) AS ultima
  ) act
  WHERE c.ai_active = false
    AND act.ultima IS NOT NULL
    AND act.ultima < now() - make_interval(hours => p_horas)
    AND NOT EXISTS (
      SELECT 1
      WHERE public.company_usage_limit(c.company_id, 'ai_replies') > 0
        AND public.usage_used(c.company_id, 'ai_replies')
            >= public.company_usage_limit(c.company_id, 'ai_replies')
    );
$$;

CREATE OR REPLACE FUNCTION public.devolver_chats_inactivos_al_bot(p_horas integer DEFAULT 24)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total integer;
BEGIN
  UPDATE public.contacts
     SET ai_active = true
   WHERE id IN (SELECT contact_id FROM public.chats_humanos_inactivos(p_horas));
  GET DIAGNOSTICS v_total = ROW_COUNT;
  RETURN v_total;
END;
$$;

-- Solo para el cron (corre como postgres), no para los usuarios de la app.
REVOKE ALL ON FUNCTION public.chats_humanos_inactivos(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.devolver_chats_inactivos_al_bot(integer) FROM PUBLIC, anon, authenticated;

-- ── Paso 2: vista previa (mandar el resultado antes de programar) ──────────
-- La primera vez puede traer pausas viejas que se quedaron olvidadas: todas
-- esas volverían al bot en la primera corrida.
--
SELECT * FROM public.chats_humanos_inactivos(24) ORDER BY ultima_actividad;

-- ── Paso 3: programar cada 15 minutos ──────────────────────────────────────
DO $$
BEGIN
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'devolver-chats-al-bot';
   PERFORM cron.schedule(
     'devolver-chats-al-bot',
     '*/15 * * * *',
     'SELECT public.devolver_chats_inactivos_al_bot(24)'
   );
 END $$;

-- Verificación:
SELECT jobname, schedule, command, active FROM cron.job WHERE jobname = 'devolver-chats-al-bot';
SELECT status, return_message, start_time FROM cron.job_run_details
WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'devolver-chats-al-bot')
ORDER BY start_time DESC LIMIT 5;
