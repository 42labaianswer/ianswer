-- ============================================================================
-- Tiempo real para la bandeja de Mensajes: contacts y messages
--
-- La bandeja escucha INSERT en messages (chat nuevo, chat que sube arriba,
-- mensaje en el chat abierto) y cambios en contacts (cliente nuevo, el bot
-- pasa la conversación a una persona). En la base de pruebas ninguna de las
-- dos tablas estaba en la publicación supabase_realtime: Supabase rechazaba la
-- suscripción ("Unable to subscribe to changes ... check Realtime is enabled")
-- y la pantalla solo se actualizaba al recargar.
--
-- contacts ya tiene REPLICA IDENTITY FULL (schema.sql), necesario para que el
-- UPDATE traiga el valor anterior de ai_active.
--
-- Correr primero en pruebas y luego en producción. Es idempotente.
-- ============================================================================

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['contacts', 'messages'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

-- Verificación: debe devolver contacts, messages y notifications
-- select tablename from pg_publication_tables
-- where pubname = 'supabase_realtime'
--   and tablename in ('contacts', 'messages', 'notifications');
