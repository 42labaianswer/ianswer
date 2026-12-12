-- ============================================================================
-- campanas_envios_fallidos.sql
--
-- Meta acepta el envío de una plantilla (devuelve un wamid) y minutos después
-- puede avisar por el webhook que no la entregó (status "failed"; p. ej.
-- 131042: la cuenta de WhatsApp no tiene método de pago). n8n (Asistente Pro,
-- rama de estados) llama a mark_campaign_message_failed con ese wamid para
-- que la campaña lo cuente como fallido y el mensaje vuelva al saldo.
--
-- Requiere add_campaigns.sql y addons_paquetes_nov_2026.sql. Idempotente.
-- Se corre en pruebas y en producción.
-- ============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_campaign_recipients_wa_message
  ON public.campaign_recipients (wa_message_id)
  WHERE wa_message_id IS NOT NULL;

-- Devuelve true si el wamid era de una campaña y se marcó como fallido.
-- Si Meta repite el aviso, la segunda vez no hace nada.
CREATE OR REPLACE FUNCTION public.mark_campaign_message_failed(p_wa_message_id text, p_error text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec   public.campaign_recipients%ROWTYPE;
  v_start timestamptz;
BEGIN
  UPDATE public.campaign_recipients
  SET status = 'failed', error = left(coalesce(p_error, 'Meta no entregó el mensaje'), 500)
  WHERE wa_message_id = p_wa_message_id AND status = 'sent'
  RETURNING * INTO v_rec;

  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.campaigns
  SET sent_count   = greatest(sent_count - 1, 0),
      failed_count = failed_count + 1,
      status       = CASE WHEN sent_count - 1 <= 0 THEN 'failed' ELSE status END
  WHERE id = v_rec.campaign_id;

  -- Solo se devuelve al saldo si el envío fue en el periodo actual: el de un
  -- periodo ya cerrado no cambia nada.
  SELECT period_start INTO v_start FROM public.company_billing_period(v_rec.company_id);
  IF v_start IS NOT NULL AND v_rec.sent_at >= v_start THEN
    PERFORM public.release_campaign_messages(v_rec.company_id, v_start, 1);
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_campaign_message_failed(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_campaign_message_failed(text, text) TO service_role;

COMMIT;

-- Verificación (no cambia nada si el wamid no existe):
-- select public.mark_campaign_message_failed('wamid.no-existe', 'prueba');  -- false
