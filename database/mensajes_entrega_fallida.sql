-- ============================================================================
-- mensajes_entrega_fallida.sql
--
-- Meta acepta una plantilla (devuelve un wamid) y minutos después puede avisar
-- por el webhook que no la entregó, p. ej. 131042 cuando la cuenta de WhatsApp
-- Business no tiene moneda o tarjeta configurada en Meta.
-- campanas_envios_fallidos.sql ya lo resolvía para las campañas; esto lo
-- extiende a los mensajes del chat:
--
--   * messages.delivery_status / delivery_error: el chat muestra el mensaje
--     como "No entregado" con el motivo.
--   * messages.template_name: plantilla con la que salió el mensaje (la llena
--     /api/messages/template). Si una plantilla no se entrega, vuelve al saldo.
--   * mark_campaign_message_failed(wamid, error) marca ambos casos y devuelve
--     true si encontró el mensaje en alguno. n8n la llama con el mismo nombre.
--
-- Requiere campanas_envios_fallidos.sql. Idempotente. Se corre en pruebas y
-- en producción.
-- ============================================================================

BEGIN;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS delivery_status text,
  ADD COLUMN IF NOT EXISTS delivery_error  text,
  ADD COLUMN IF NOT EXISTS template_name   text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_delivery_status_check') THEN
    ALTER TABLE public.messages
      ADD CONSTRAINT messages_delivery_status_check CHECK (delivery_status IS NULL OR delivery_status IN ('failed'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.mark_campaign_message_failed(p_wa_message_id text, p_error text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error text := left(coalesce(nullif(p_error, ''), 'Meta no entregó el mensaje'), 500);
  v_rec   public.campaign_recipients%ROWTYPE;
  v_msg   public.messages%ROWTYPE;
  v_start timestamptz;
  v_found boolean := false;
BEGIN
  -- Campaña: cuenta el envío como fallido y lo devuelve al saldo.
  UPDATE public.campaign_recipients
  SET status = 'failed', error = v_error
  WHERE wa_message_id = p_wa_message_id AND status = 'sent'
  RETURNING * INTO v_rec;

  IF FOUND THEN
    v_found := true;
    UPDATE public.campaigns
    SET sent_count   = greatest(sent_count - 1, 0),
        failed_count = failed_count + 1,
        status       = CASE WHEN sent_count - 1 <= 0 THEN 'failed' ELSE status END
    WHERE id = v_rec.campaign_id;

    -- Solo se devuelve al saldo si el envío fue en el periodo actual.
    SELECT period_start INTO v_start FROM public.company_billing_period(v_rec.company_id);
    IF v_start IS NOT NULL AND v_rec.sent_at >= v_start THEN
      PERFORM public.release_campaign_messages(v_rec.company_id, v_start, 1);
    END IF;
  END IF;

  -- Chat: el mensaje queda marcado como no entregado. Si Meta repite el
  -- aviso, la segunda vez no hace nada.
  UPDATE public.messages
  SET delivery_status = 'failed', delivery_error = v_error
  WHERE whatsapp_mid = p_wa_message_id AND delivery_status IS DISTINCT FROM 'failed'
  RETURNING * INTO v_msg;

  IF FOUND THEN
    v_found := true;
    -- Una plantilla mandada desde el chat también vuelve al saldo.
    IF v_msg.template_name IS NOT NULL AND v_rec.id IS NULL THEN
      SELECT period_start INTO v_start FROM public.company_billing_period(v_msg.company_id);
      IF v_start IS NOT NULL AND v_msg.created_at >= v_start THEN
        PERFORM public.release_campaign_messages(v_msg.company_id, v_start, 1);
      END IF;
    END IF;
  END IF;

  RETURN v_found;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_campaign_message_failed(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_campaign_message_failed(text, text) TO service_role;

COMMIT;

-- Verificación (no cambia nada si el wamid no existe):
-- select public.mark_campaign_message_failed('wamid.no-existe', 'prueba');  -- false
