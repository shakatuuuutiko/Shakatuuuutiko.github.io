# Configuración del modo multijugador

GitHub Pages continúa sirviendo el cliente estático. Supabase proporciona Auth, PostgreSQL, Realtime y las Edge Functions que autorizan las acciones. Sin las variables públicas de Supabase, el juego conserva el modo local existente.

## Preparar el proyecto

1. Crea un proyecto Supabase y habilita Auth por correo y contraseña. Configura la confirmación de correo y las URL de redirección para el dominio de GitHub Pages.
2. Instala Supabase CLI y ejecuta `supabase link --project-ref <project-ref>` seguido de `supabase db push` desde la raíz del repositorio.
3. Configura los secretos de las Edge Functions en Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WORLD_CLOCK_SECRET` y `APP_ORIGIN` (el origen exacto del sitio desplegado). La clave de servicio y el secreto del reloj nunca deben exponerse como variables `VITE_*`.
4. Despliega las funciones con `supabase functions deploy world-api` y `supabase functions deploy advance-world --no-verify-jwt`. `world-api` requiere el JWT del usuario; `advance-world` valida `x-world-clock-secret`.
5. Añade dos variables de repositorio para el workflow de Pages: `SUPABASE_URL` y `SUPABASE_ANON_KEY`. La clave anónima/pública puede estar en el cliente; el acceso a tablas queda limitado por RLS.
6. Configura Supabase Cron para invocar `https://<project-ref>.supabase.co/functions/v1/advance-world` cada minuto. El POST debe incluir `x-world-clock-secret` leído desde Supabase Vault y un cuerpo JSON vacío. Habilita `pg_cron`, `pg_net` y Vault si aún no están disponibles en el proyecto.

## Modelo y reglas

- `worlds.state` conserva el estado compartido sin el personaje activo. Cada cuenta tiene hasta tres personajes vivos por mundo; los personajes muertos se conservan como historial.
- El dueño de un mundo comparte un código de ocho caracteres. Un usuario que lo conoce se convierte en miembro; la pertenencia y la propiedad de personajes se comprueban en servidor.
- Las tablas tienen RLS y no permiten mutaciones directas de clientes. Las Edge Functions validan la sesión y escriben mediante operaciones privilegiadas. Las acciones usan versión optimista y transacción para evitar sobrescribir acciones simultáneas.
- El reloj empieza con una hora de juego por cada 300 segundos reales. Cron procesa como máximo 24 horas de juego por mundo en cada ejecución y 100 mundos por lote; si queda retraso, los siguientes lotes continúan desde el ancla persistida.
- El cliente se suscribe a cambios de su mundo y personaje. Si la suscripción cae, el estado se vuelve a leer al regresar al mundo.
- Los guardados locales no se borran al iniciar sesión: el botón «Continuar en modo local» conserva acceso al guardado de ese navegador. No se envían automáticamente al servidor; el portal ofrece importarlos de forma explícita a un mundo nuevo y conserva la copia local.

La cadencia es un valor de partida configurable por mundo, no una conclusión sobre consenso de jugadores. La búsqueda disponible no produjo una muestra pública representativa; ajustar `real_seconds_per_game_hour` después de playtests.
