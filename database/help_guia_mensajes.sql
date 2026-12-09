-- Artículo del centro de ayuda al que enlaza el icono de información junto a
-- "El bot está atendiendo esta conversación." en Mensajes.
-- El slug debe coincidir con GUIA_MENSAJES_SLUG en src/app/dashboard/inbox/page.tsx.
-- Correr en pruebas y en producción.

INSERT INTO public.help_articles
  (title, slug, category, category_icon, is_public, summary, reading_time_minutes, content)
VALUES (
  'Mensajes: todo lo que debes saber',
  'guia-mensajes',
  'Mensajes',
  'MessageCircle',
  true,
  'Cómo trabajan juntos el bot y tu equipo en Mensajes, cuándo puedes escribir tú y qué hacer si el cliente no ha escrito en 24 horas.',
  4,
  $html$
<p>En <strong>Mensajes</strong> ves todas las conversaciones de tus clientes por WhatsApp, Instagram y Messenger. El bot contesta solo, y tu equipo entra cuando el cliente necesita a una persona.</p>

<h2>Quién responde: el bot o tu equipo</h2>
<ul>
  <li><strong>El bot atiende por defecto.</strong> Mientras lo hace, verás debajo del chat el texto <em>"El bot está atendiendo esta conversación."</em> y la caja para escribir aparece desactivada. Así el cliente no recibe respuestas cruzadas del bot y de una persona.</li>
  <li><strong>El chat pasa a tu equipo cuando hace falta una persona:</strong> cuando el cliente lo pide, o cuando manda algo que el bot no puede revisar (por ejemplo, un video o un documento). El bot le avisa al cliente que lo pasa con alguien del equipo y la conversación cambia a <strong>Atención humana</strong>.</li>
  <li><strong>Recibirás un aviso</strong> cuando un cliente pida hablar con una persona. Esas conversaciones aparecen en el filtro <strong>Requieren atención</strong> de la lista de chats.</li>
  <li><strong>Cuando termines,</strong> usa <strong>Finalizar atención humana</strong> en la parte de arriba del chat para que el bot vuelva a responder.</li>
  <li><strong>Si nadie del equipo responde en 24 horas,</strong> el bot retoma la conversación solo. Arriba del chat verás cuántas horas faltan.</li>
</ul>

<h2>La ventana de 24 horas</h2>
<p>WhatsApp, Instagram y Messenger solo entregan tus mensajes si el cliente te escribió en las últimas 24 horas. Pasado ese tiempo, la caja para escribir se desactiva y verás debajo <em>"Pasaron más de 24 h desde su último mensaje."</em></p>
<ul>
  <li><strong>En WhatsApp</strong> puedes volver a contactarlo con <strong>Enviar mensaje con plantilla de Meta</strong>. Las plantillas son mensajes aprobados por Meta; cuando el cliente conteste, se abre otra vez la ventana y puedes escribir normal.</li>
  <li><strong>En Instagram y Messenger</strong> no hay plantillas: espera a que el cliente vuelva a escribir.</li>
</ul>

<h2>Enviar fotos y notas de voz</h2>
<ul>
  <li><strong>Fotos:</strong> usa el clip para adjuntar una imagen de hasta 5 MB. Puedes agregarle un texto antes de enviarla.</li>
  <li><strong>Notas de voz:</strong> usa el micrófono. La primera vez, el navegador te pedirá permiso para usarlo. Si no se capta sonido, iAnswer te deja elegir otro micrófono y lo recuerda para la próxima vez.</li>
</ul>

<h2>Lo que mandan tus clientes</h2>
<ul>
  <li><strong>Fotos, stickers, videos y documentos</strong> se ven directamente en el chat.</li>
  <li><strong>Notas de voz:</strong> se pueden escuchar y, si tu plan lo incluye, verás también su transcripción y el bot podrá responderlas.</li>
  <li><strong>Imágenes:</strong> si tu plan incluye análisis de imágenes, el bot las revisa y responde; si no, pasa la conversación a tu equipo.</li>
</ul>

<h2>Organizar tus conversaciones</h2>
<ul>
  <li><strong>Filtros:</strong> en la lista de chats puedes ver todos los activos, solo los que requieren atención o los de cada etapa (por ejemplo, Nueva orden o Confirmada).</li>
  <li><strong>Etapa del cliente:</strong> cámbiala desde el selector en la parte de arriba del chat.</li>
  <li><strong>Ver ficha:</strong> abre los datos del cliente para completarlos o revisarlos.</li>
  <li><strong>Nuevo chat:</strong> busca a un cliente por nombre o teléfono para abrir su conversación.</li>
</ul>

<p>¿Te quedó alguna duda? Escríbenos desde el asistente de esta página.</p>
$html$
)
ON CONFLICT (slug) WHERE slug IS NOT NULL DO UPDATE SET
  title                = EXCLUDED.title,
  category             = EXCLUDED.category,
  category_icon        = EXCLUDED.category_icon,
  is_public            = EXCLUDED.is_public,
  summary              = EXCLUDED.summary,
  reading_time_minutes = EXCLUDED.reading_time_minutes,
  content              = EXCLUDED.content;
