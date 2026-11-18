# Configurar Instagram, WhatsApp y Claude

La integración usa Instagram API **con Instagram Login**, WhatsApp **Cloud API** y Anthropic **Messages API**. El modelo por defecto es `claude-sonnet-4-6`, configurable en `wrangler.jsonc`. Anthropic [retiró Sonnet 3.5 el 28 de octubre de 2025](https://platform.claude.com/docs/en/about-claude/model-deprecations).

## Preparación del servidor

1. Ejecuta `npm run setup:local` para crear las claves locales que falten y aplicar las migraciones, incluida `0004_meta_integrations.sql`. Las conversaciones se guardan en SQLite del Durable Object y sus tablas se crean automáticamente.
2. Añade `ANTHROPIC_API_KEY` a `.dev.vars`. Usa `.dev.vars.example` como referencia. No pegues secretos en el frontend, variables `VITE_*`, Git ni capturas.
3. `INTEGRATION_ENCRYPTION_KEY` debe contener 64 caracteres hexadecimales aleatorios (32 bytes). `setup:local` genera una clave local. El servidor cifra token de acceso, App Secret y token de verificación con AES-256-GCM, vinculados al propietario, canal y conexión. Conserva la clave: cambiarla sin migrar las credenciales impide descifrarlas; si se pierde, habrá que desconectar y volver a configurar los canales.
4. Para recibir webhooks necesitas una URL HTTPS pública que sirva el Worker. Define `BETTER_AUTH_URL` con ese origen, también en un entorno de desarrollo expuesto mediante túnel. `localhost` no es accesible desde Meta.
5. Antes del despliegue, configura los secretos remotos mediante prompts seguros:

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put INTEGRATION_ENCRYPTION_KEY
   npm run db:migrate:remote
   npm run deploy:check
   ```

   Conserva también `BETTER_AUTH_SECRET`, ya requerido por la autenticación. No uses la clave local como clave de producción. Publica con `npm run deploy` cuando el entorno esté preparado. Ninguno de estos cambios despliega ni crea aplicaciones de Meta automáticamente.

## Conexión de cada canal

En **Canales**, introduce el identificador del activo, un token de acceso autorizado, el **App Secret** de la aplicación que emitirá los webhooks y un token de verificación elegido por ti. El formulario propone uno aleatorio. «Verificar cuenta y guardar» consulta Meta antes de almacenar las credenciales. Un activo solo puede pertenecer a un cliente de Setter.

Después de guardar, copia la URL `https://tu-dominio/api/webhooks/meta/CONNECTION_ID` y el token de verificación al panel de Meta. Completa la verificación y suscribe el campo `messages`. El token de verificación vuelve a mostrarse solo durante esa edición: si lo pierdes, actualiza las credenciales y vuelve a verificar.

Esta implementación tiene **un webhook por conexión**. Utiliza una aplicación de Meta dedicada a la conexión, o una configuración de Meta que permita asignarle su propio callback. No sobrescribas el callback compartido de una aplicación que ya atienda otros clientes. OAuth, Instagram Login interactivo y WhatsApp Embedded Signup no están implementados: el alta de la aplicación, generación de tokens, revisión de permisos y suscripción del activo se realizan en Meta.

### Instagram

- Cuenta profesional Business o Creator y una aplicación configurada para **Instagram API with Instagram Login**.
- Token de Instagram con `instagram_business_basic` e `instagram_business_manage_messages`. Los tokens de Facebook Login/Page corresponden a otra integración y no se admiten aquí.
- Instagram User ID: el `user_id` devuelto por `GET https://graph.instagram.com/v25.0/me?fields=user_id,username`, usando el token en `Authorization: Bearer …`.
- Tras verificar el callback y seleccionar `messages`, suscribe la cuenta a tu aplicación: `POST https://graph.instagram.com/v25.0/me/subscribed_apps` con `subscribed_fields=messages` y el token autorizado. Este paso se realiza en las herramientas de Meta, no desde Setter.
- El destinatario debe iniciar la conversación. Prueba enviando un DM desde otra cuenta; los ecos del propio negocio se ignoran.

Documentación: [Instagram Login y mensajería](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api), [colección oficial de Meta](https://www.postman.com/meta/instagram/collection/6yqw8pt/instagram-api).

### WhatsApp

- Cuenta de WhatsApp Business (WABA) y número registrado para Cloud API.
- Token de usuario del sistema o token de pruebas autorizado para el activo, con `whatsapp_business_messaging` y `whatsapp_business_management`. Los tokens temporales deben sustituirse al caducar.
- **Phone Number ID**, no el número de teléfono ni el WABA ID. Setter lo valida con `GET /PHONE_NUMBER_ID?fields=id,display_phone_number,verified_name`.
- Tras verificar el callback de WhatsApp y seleccionar `messages`, suscribe la aplicación a la WABA mediante `POST https://graph.facebook.com/v25.0/WABA_ID/subscribed_apps` con el token autorizado.
- En modo de prueba, autoriza los destinatarios de prueba en Meta. Para usuarios reales, completa el registro, los permisos y la revisión que corresponda a la aplicación.

Documentación: [WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started), [colección oficial de Meta](https://www.postman.com/meta/whatsapp-business-platform/collection/wlk6lh4/whatsapp-cloud-api).

`META_GRAPH_VERSION=v25.0` se fija en configuración; para actualizarla revisa primero la compatibilidad de ambos productos.

## Uso y alcance

- Guarda el nombre y la descripción de la marca en **Entrenar mi IA**. El contexto y hasta ocho turnos recientes se envían a Anthropic para elaborar la respuesta. No hay entrenamiento de pesos.
- **Copiloto** genera borradores y no los envía. En la bandeja puedes editarlos, enviarlos o responder sin IA. Enviar manualmente pausa la IA en esa conversación.
- **Automático** responde a nuevos mensajes de texto con el contexto guardado. Cambiar entrenamiento, pausar la conversación o recibir un mensaje más reciente durante la generación impide enviar la propuesta obsoleta. La reanudación se aplica a próximos mensajes.
- La IA señala las condiciones de derivación y las peticiones de una persona; esos mensajes pausan la conversación. Adjuntos y textos de más de 4.000 caracteres se marcan para revisión en el canal original. No se descargan ni transcriben archivos.
- Las preferencias de bienvenida y cualificación son instrucciones al modelo. La derivación es siempre obligatoria. No se crean contactos, ventas, reservas ni cobros automáticamente.
- Límite por cliente: 20 generaciones/minuto y 500/día para mensajes; el chat de prueba conserva sus límites separados de 5/minuto y 100/día. Al alcanzar el límite se requiere atención manual.
- Los envíos de texto se limitan a las 24 horas posteriores al último mensaje entrante, también en modo manual. No hay plantillas, campañas salientes ni mensajes fuera de esa ventana.
- La bandeja muestra las 100 conversaciones más recientes y los últimos 50 mensajes de cada una; no incluye búsqueda de historial antiguo. La respuesta se asocia al último mensaje recibido y solo admite un envío confirmado por mensaje.
- «Aceptado por Meta» significa que el proveedor devolvió un identificador. Los callbacks de entrega/lectura no se reflejan todavía. Si falla la red después de iniciar el envío, queda «sin confirmar» y no se reintenta para evitar duplicados; compruébalo en el canal original. En un reinicio, el watchdog marca del mismo modo los envíos interrumpidos.
- La desconexión elimina las credenciales y bloquea futuros webhooks/envíos; conserva el historial. No revoca el token en Meta ni puede cancelar una petición ya enviada al proveedor. Revoca el token también en Meta si deseas retirarlo por completo.
- La suspensión de un cliente bloquea el procesamiento y envío, además de revocar sus sesiones.

## Rutas y verificación

`GET /api/client/integrations`, `PUT/DELETE /api/client/integrations/:channel`, `GET /api/client/conversations`, `GET/PATCH /api/client/conversations/:id` y `POST /api/client/conversations/:id/reply` requieren un cliente activo. Las escrituras conservan CSRF y validación de origen. Ninguna respuesta devuelve el token de acceso ni el App Secret.

Solo `/api/webhooks/meta/:id` admite solicitudes sin sesión ni `Origin`: GET valida el token de verificación y POST valida `X-Hub-Signature-256` sobre el cuerpo original. Se comprueba el activo de destino y se persiste antes de responder 200. Los mensajes se deduplican por conexión y ID de Meta. El trabajo de IA se ejecuta mediante alarmas duraderas con reclamaciones persistentes y recuperación de generaciones interrumpidas.

Ejecuta `npm run build`, `npm test` y `npm run deploy:check`. Las pruebas usan un Worker y almacenamiento locales reales con proveedores simulados. Antes de activar el modo automático en producción, realiza una prueba de recepción, borrador y envío con tus credenciales reales desde otra cuenta: las pruebas aisladas no verifican permisos efectivos, aprobación de Meta ni la validez de tus claves.
