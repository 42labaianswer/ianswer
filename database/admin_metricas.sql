-- ============================================================================
-- admin_metricas.sql
--
-- admin_metrics_overview(): métricas de todos los clientes para la pestaña
-- "Métricas" del panel admin, en un solo jsonb. Solo admins de la plataforma.
--
--   * kpis: MRR estimado (precios de lista sin IVA: plan activo, el anual
--     entre 12, más add-ons recurrentes activos), empresas por estado,
--     conversión de prueba a pago, altas de 30 días, activas en 7 y 30 días,
--     conversaciones y traspasos a humano de 30 días, empresas cerca del
--     límite de su plan.
--   * by_plan, by_industry, signups_by_month (6 meses), messages_30d por
--     remitente, channels_30d, addons (recurrentes activos) y packs (paquetes
--     comprados en 90 días).
--
-- Idempotente. Se corre en pruebas y en producción.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_metrics_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kpis        jsonb;
  v_by_plan     jsonb;
  v_by_industry jsonb;
  v_signups     jsonb;
  v_messages    jsonb;
  v_channels    jsonb;
  v_addons      jsonb;
  v_packs       jsonb;
  v_near_limit  integer;
BEGIN
  IF coalesce(auth.role(), '') IN ('authenticated', 'anon') AND NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  -- Empresas que en su periodo actual llevan 80% o más de algún límite.
  SELECT count(*) INTO v_near_limit
  FROM public.admin_usage_period() u
  WHERE (u.ai_replies_limit > 0 AND u.ai_replies_used >= u.ai_replies_limit * 0.8)
     OR (u.reminders_limit  > 0 AND u.reminders_used  >= u.reminders_limit  * 0.8)
     OR (u.marketing_limit  > 0 AND u.marketing_used  >= u.marketing_limit  * 0.8);

  WITH co AS (
    SELECT c.id, c.created_at, c.subscription_status, c.trial_ends_at,
           coalesce(c.plan_slug, c.selected_plan_slug) AS plan_slug,
           coalesce(c.billing_cycle, 'monthly') AS billing_cycle
    FROM public.companies c
  ),
  plan_mrr AS (
    SELECT co.id,
           CASE
             WHEN co.billing_cycle = 'yearly' AND coalesce(p.price_yearly_cents, 0) > 0 THEN p.price_yearly_cents / 12.0
             ELSE coalesce(p.price_monthly_cents, 0)
           END AS cents
    FROM co LEFT JOIN public.plans p ON p.slug = co.plan_slug
    WHERE co.subscription_status = 'active'
  ),
  addon_mrr AS (
    SELECT coalesce(sum(a.price_monthly_cents * ca.quantity), 0) AS cents
    FROM public.company_addons ca
    JOIN public.addons a ON a.id = ca.addon_id AND a.is_recurring
    JOIN co ON co.id = ca.company_id AND co.subscription_status = 'active'
    WHERE ca.status = 'active'
  ),
  inbound_30 AS (
    SELECT m.company_id, m.patient_id, m.created_at
    FROM public.messages m
    WHERE m.sender = 'patient' AND m.created_at >= now() - interval '30 days'
  )
  SELECT jsonb_build_object(
    'mrr_cents',            round((SELECT coalesce(sum(cents), 0) FROM plan_mrr) + (SELECT cents FROM addon_mrr)),
    'companies_total',      (SELECT count(*) FROM co),
    'companies_active',     (SELECT count(*) FROM co WHERE subscription_status = 'active'),
    'companies_trialing',   (SELECT count(*) FROM co WHERE subscription_status = 'trialing'),
    'companies_past_due',   (SELECT count(*) FROM co WHERE subscription_status = 'past_due'),
    'companies_canceled',   (SELECT count(*) FROM co WHERE subscription_status = 'canceled'),
    'trials_ended',         (SELECT count(*) FROM co WHERE trial_ends_at < now()),
    'trials_converted',     (SELECT count(*) FROM co WHERE trial_ends_at < now() AND subscription_status IN ('active', 'past_due')),
    'signups_30d',          (SELECT count(*) FROM co WHERE created_at >= now() - interval '30 days'),
    'active_companies_7d',  (SELECT count(DISTINCT company_id) FROM inbound_30 WHERE created_at >= now() - interval '7 days'),
    'active_companies_30d', (SELECT count(DISTINCT company_id) FROM inbound_30),
    'conversations_30d',    (SELECT count(*) FROM (SELECT DISTINCT company_id, patient_id FROM inbound_30) x),
    'handoffs_30d',         (SELECT count(*) FROM public.notifications n
                              WHERE n.type = 'human_request' AND n.created_at >= now() - interval '30 days'),
    'near_limit',           v_near_limit
  ) INTO v_kpis;

  SELECT coalesce(jsonb_agg(x ORDER BY x.display_order, x.slug), '[]'::jsonb) INTO v_by_plan
  FROM (
    SELECT coalesce(c.plan_slug, c.selected_plan_slug, 'sin plan') AS slug,
           coalesce(p.name, coalesce(c.plan_slug, c.selected_plan_slug, 'Sin plan')) AS name,
           coalesce(p.display_order, 999) AS display_order,
           count(*) FILTER (WHERE c.subscription_status = 'active')   AS active,
           count(*) FILTER (WHERE c.subscription_status = 'trialing') AS trialing,
           round(coalesce(sum(
             CASE WHEN c.subscription_status <> 'active' THEN 0
                  WHEN coalesce(c.billing_cycle, 'monthly') = 'yearly' AND coalesce(p.price_yearly_cents, 0) > 0 THEN p.price_yearly_cents / 12.0
                  ELSE coalesce(p.price_monthly_cents, 0) END), 0)) AS mrr_cents
    FROM public.companies c
    LEFT JOIN public.plans p ON p.slug = coalesce(c.plan_slug, c.selected_plan_slug)
    WHERE c.subscription_status IN ('active', 'trialing')
    GROUP BY 1, 2, 3
  ) x;

  SELECT coalesce(jsonb_agg(x ORDER BY x.companies DESC, x.name), '[]'::jsonb) INTO v_by_industry
  FROM (
    SELECT coalesce(t.name, 'Sin industria') AS name, count(*) AS companies
    FROM public.companies c
    LEFT JOIN public.company_templates ct ON ct.company_id = c.id AND ct.is_primary
    LEFT JOIN public.templates t ON t.id = ct.template_id
    WHERE c.subscription_status IN ('active', 'trialing', 'past_due')
    GROUP BY 1
  ) x;

  SELECT coalesce(jsonb_agg(x ORDER BY x.month), '[]'::jsonb) INTO v_signups
  FROM (
    SELECT to_char(m.month, 'YYYY-MM') AS month,
           count(c.id) AS signups,
           count(c.id) FILTER (WHERE c.subscription_status IN ('active', 'past_due')) AS paying_now
    FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') AS m(month)
    LEFT JOIN public.companies c ON date_trunc('month', c.created_at) = m.month
    GROUP BY m.month
  ) x;

  SELECT coalesce(jsonb_object_agg(sender, n), '{}'::jsonb) INTO v_messages
  FROM (
    SELECT sender, count(*) AS n
    FROM public.messages
    WHERE created_at >= now() - interval '30 days'
    GROUP BY sender
  ) x;

  SELECT coalesce(jsonb_agg(x ORDER BY x.messages DESC), '[]'::jsonb) INTO v_channels
  FROM (
    SELECT coalesce(nullif(channel, ''), 'whatsapp') AS channel, count(*) AS messages
    FROM public.messages
    WHERE sender = 'patient' AND created_at >= now() - interval '30 days'
    GROUP BY 1
  ) x;

  SELECT coalesce(jsonb_agg(x ORDER BY x.mrr_cents DESC, x.companies DESC), '[]'::jsonb) INTO v_addons
  FROM (
    SELECT a.id, coalesce(a.short_name, a.name) AS name,
           count(DISTINCT ca.company_id) AS companies,
           sum(a.price_monthly_cents * ca.quantity) AS mrr_cents
    FROM public.company_addons ca
    JOIN public.addons a ON a.id = ca.addon_id AND a.is_recurring
    WHERE ca.status = 'active'
    GROUP BY a.id, a.short_name, a.name
  ) x;

  SELECT coalesce(jsonb_agg(x ORDER BY x.revenue_cents DESC, x.purchases DESC), '[]'::jsonb) INTO v_packs
  FROM (
    SELECT a.id, a.name,
           count(DISTINCT coalesce(uc.stripe_checkout_session_id, uc.id::text)) AS purchases,
           count(DISTINCT coalesce(uc.stripe_checkout_session_id, uc.id::text)) * a.price_one_time_cents AS revenue_cents
    FROM public.usage_credits uc
    JOIN public.addons a ON a.id = uc.addon_id
    WHERE uc.created_at >= now() - interval '90 days'
    GROUP BY a.id, a.name, a.price_one_time_cents
  ) x;

  RETURN jsonb_build_object(
    'generated_at',     now(),
    'kpis',             v_kpis,
    'by_plan',          v_by_plan,
    'by_industry',      v_by_industry,
    'signups_by_month', v_signups,
    'messages_30d',     v_messages,
    'channels_30d',     v_channels,
    'addons',           v_addons,
    'packs_90d',        v_packs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_metrics_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_metrics_overview() TO authenticated, service_role;

COMMIT;

-- Verificación (como admin desde la app, o en el editor SQL):
-- select jsonb_pretty(admin_metrics_overview());
