-- ============================================================================
-- campanas_cobro_meta.sql
--
-- Meta le cobra cada plantilla (campañas y mensajes después de 24 h) a la
-- cuenta de WhatsApp Business del cliente. Para no cobrarle dos veces:
--
--   * Los paquetes de mensajes de marketing se ocultan de la tienda (no se
--     borran: el saldo que alguien ya compró sigue valiendo hasta que vence).
--   * El plan Pro ya no regala 500 mensajes: incluye Campañas, y Meta cobra
--     cada envío. max_campaign_messages_per_month queda como límite de
--     seguridad mensual (10,000) para cuidar la calidad del número.
--   * Antes de mandar plantillas, la empresa confirma que agregó su método de
--     pago en Meta y acepta que Meta le cobra directo (companies.meta_billing_*).
--
-- Idempotente. Se corre en pruebas y en producción.
-- ============================================================================

BEGIN;

UPDATE public.addons
SET is_active = false
WHERE id IN ('marketing_500', 'marketing_1000', 'marketing_2000', 'marketing_5000', 'marketing_10000');

UPDATE public.plans
SET max_campaign_messages_per_month = 10000,
    features = replace(
      features,
      '500 mensajes de marketing de regalo',
      'Campañas de WhatsApp (Meta cobra cada mensaje directo a tu cuenta)'
    ),
    updated_at = now()
WHERE slug = 'scale';

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS meta_billing_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS meta_billing_accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.companies.meta_billing_accepted_at IS
  'Cuándo la empresa confirmó que tiene método de pago en Meta y aceptó que Meta le cobra cada plantilla. Sin esto no se mandan campañas ni plantillas.';

COMMIT;

-- Verificación
-- select id, is_active from addons where id like 'marketing_%';
-- select slug, max_campaign_messages_per_month, features from plans where slug = 'scale';
-- Quién tiene saldo de marketing comprado sin usar (se respeta hasta que vence):
-- select company_id, amount, used, expires_at from usage_credits
--  where metric = 'campaign_messages' and amount > used and expires_at > now();
