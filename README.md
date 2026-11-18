# Setter — asistentes, Instagram y WhatsApp

Aplicación React/Vite con API Hono en Cloudflare Workers, autenticación Better Auth, base de datos D1 y un Durable Object privado por cliente.

## Alcance

- Landing con espacio reservado para el vídeo del producto y llamada a agendar.
- Registro público cerrado en la interfaz y en Better Auth. Acceso de clientes existentes por login.
- Formulario Contacto → Negocio → Reserva, con respuestas persistidas en D1 y atribución UTM.
- Solicitudes comerciales e invitaciones de un solo uso gestionadas por administradores.
- Sesiones con cookie HttpOnly; Secure en HTTPS y SameSite=Lax. El rol y el estado se consultan en D1 en cada operación protegida.
- Panel cliente con identidad real, entrenamiento privado, contactos, embudo comercial y métricas de ventas registradas.
- Panel de administración con clientes, detalle, fecha de alta, estado del asistente, conversaciones y activación/suspensión.
- Suspender una cuenta revoca sus sesiones y bloquea nuevos accesos.
- Durable Object SQLite independiente por cliente, con estado inicial `not_configured` y cero conversaciones.

El área `/app` utiliza datos reales de cada cuenta. Las cuentas nuevas empiezan sin contactos ni ingresos. Instagram y WhatsApp se conectan desde **Canales** con credenciales oficiales de Meta. Incluye webhooks firmados, bandeja privada, propuestas de Claude Sonnet 4.6, envío manual y modo automático. Consulta [Configuración de Meta y Claude](docs/integraciones.md) para preparar las claves, permisos y suscripciones. La agenda queda fuera de este cambio.

## Espacio de cliente y entrenamiento

- `/app`: ingresos registrados, ventas ganadas, tasa de cierre y ticket medio con filtros de 7, 30 y 90 días (persistidos en la URL). Los ingresos se calculan a partir de oportunidades ganadas por fecha de cierre en UTC; la tasa de cierre es ganadas / (ganadas + perdidas) del periodo. El valor del embudo abierto es el total actual, independientemente del periodo. Los importes son declarados manualmente, no cobros verificados ni atribución automática a la IA. La exportación CSV incluye las oportunidades cerradas del periodo y neutraliza fórmulas en los campos de texto.
- `/app/contactos`: crear, editar, buscar, filtrar y eliminar contactos con canal, notas privadas, estado e importe en céntimos de euro. Vistas de lista y embudo. Cada registro representa una oportunidad comercial, con un máximo de 500 por cuenta. Marcar como ganada/perdida registra la fecha de cierre; editar notas conserva esa fecha y reabrir la oportunidad la elimina.
- `/app/entrenamiento`: nombre y contexto de marca, cliente ideal, productos/precios, políticas, personalidad, idioma, longitud, ejemplos, hasta 12 preguntas frecuentes y condiciones de derivación. El «entrenamiento» es contexto e instrucciones para el modelo, no ajuste de pesos. Máximo 12 KB de contexto. Los cambios requieren guardar y se conservan al navegar entre secciones del panel. Hay advertencia al salir con cambios pendientes.
- `/app/automatizaciones`: instrucciones de bienvenida y cualificación y selección de modo copiloto/automático. Se aplican al guardar a nuevos mensajes en canales verificados. La derivación humana siempre pausa la IA. La cualificación guía la conversación; no modifica contactos ni ventas.
- `/app/probar`: chat privado mediante Anthropic Messages API, con `ANTHROPIC_API_KEY` exclusivamente en el servidor y `ANTHROPIC_MODEL=claude-sonnet-4-6`. Sonnet 3.5 fue retirado y no se usa. Devuelve 503 explícito si falta configuración o falla el proveedor. Límite de 5 peticiones/minuto, 100/día y 8 intercambios. No crea contactos ni ventas. El contexto guardado y el historial se envían a Anthropic al solicitar la respuesta.
- `/app/canales`: validación de cuentas con Meta, credenciales cifradas, URL de webhook propia, estado de verificación, renovación de credenciales y desconexión. Configuración manual de API, sin OAuth ni Embedded Signup.
- `/app/conversaciones`: mensajes de texto, borradores de Claude, envío manual y pausa/reanudación de IA. Guarda antes de confirmar cada webhook y procesa con alarmas duraderas. Ignora duplicados y ecos. Aplica una ventana de 24 horas y no reenvía automáticamente envíos de resultado incierto. “Aceptado por Meta” no confirma entrega. Adjuntos requieren revisión humana.

La configuración y los contactos persisten en tablas SQLite del Durable Object privado del cliente, creadas automáticamente en su constructor; no requieren una nueva migración D1. El identificador del propietario procede de la sesión. Las escrituras validan campos, origen, rol y versión; una edición obsoleta devuelve 409 para evitar sobrescribir cambios de otra sesión. Las rutas antiguas de asistente/negocio/integraciones siguen mostrando la nueva sección correspondiente.

Endpoints del espacio: `GET /api/client/workspace`, `PUT /api/client/config`, `PUT /api/client/opportunities/:id`, `DELETE /api/client/opportunities/:id` y `POST /api/client/preview`. Todos requieren una cuenta de cliente activa.

## Desarrollo local

Se recomienda Node.js 22.12 o posterior compatible con la versión instalada de Wrangler. Instala las dependencias y prepara D1:

```bash
npm ci
npm run setup:local
npm run types:worker
npm run build
```

`setup:local` crea `.dev.vars` con un secreto aleatorio y aplica las migraciones **locales**. Si el archivo ya existe, conserva sus variables y añade únicamente la clave de cifrado de integraciones cuando falta. Ningún secreto se guarda en Git. Añade `ANTHROPIC_API_KEY` a `.dev.vars` para probar Claude; no la incluyas en variables Vite.

Inicia la API en una terminal:

```bash
npm run dev:worker
```

Y React con recarga automática en otra:

```bash
npm run dev
```

Abre la dirección que muestre Vite, normalmente `http://localhost:5173`. Vite envía `/api/*` y `/agents/*` al Worker local en el puerto 8787, manteniendo frontend y API en el mismo origen para el navegador.

También puedes abrir `http://localhost:8787` para ver el último frontend compilado, servido directamente por el Worker. Después de editar el frontend, recompila si usas esta dirección. El setup permite los puertos 5173, 5174 y 8787 en localhost/127.0.0.1. Si eliges otro origen, actualiza `BETTER_AUTH_URL` y `TRUSTED_ORIGINS` en `.dev.vars` y reinicia el Worker.

## Primer administrador

Si ya tienes una cuenta activa, el comando existente permite promoverla:

```bash
npm run admin:create -- tu-correo@empresa.com --local
```

Para una instalación nueva, después de aplicar las migraciones, genera una invitación interna:

```bash
npm run admin:invite -- tu-correo@empresa.com "Tu nombre" "Tu empresa" http://localhost:5173 --local
```

Abre el enlace privado que imprime el comando, establece tu contraseña e inicia sesión. Para producción usa el origen HTTPS real y `--remote`. El enlace caduca en 72 horas y solo se puede utilizar una vez. No se envía por email. El comando no modifica contraseñas ni roles de cuentas existentes; usa `admin:create` para una cuenta ya creada.

## Captación, vídeo y agenda

- `/agendar` guarda los datos de contacto primero y después las respuestas sobre el negocio. El borrador se conserva en `sessionStorage` de la pestaña, incluyendo el token que permite editar únicamente esa solicitud. El servidor valida todos los campos. La pregunta sobre otros ingresos solo se exige por debajo de 3.000 €; nadie queda excluido por sus respuestas.
- La migración `0003_sales_funnel.sql` añade solicitudes, invitaciones y límites de peticiones. Aplica `npm run db:migrate:local` en desarrollo y las migraciones remotas antes de publicar.
- `PRODUCT_VIDEO_URL` y `CLOSER_CALENDAR_URL` son variables públicas del Worker, inicialmente vacías, configurables en `wrangler.jsonc` o en `.dev.vars` para desarrollo. El vídeo debe ser una URL HTTPS directa reproducible por `<video>` (MP4/WebM), no una página de YouTube. Al configurarlo se reproducirá con `autoplay`, silenciado, `playsInline`, controles y botón para activar sonido. Mientras falte, se muestra únicamente su recuadro. Un fallo de reproducción mantiene una alternativa visible.
- La agenda debe ser una URL HTTPS de reserva que permita incrustación. También se ofrece un enlace para abrirla en otra pestaña. Hasta configurarla, el formulario guarda la solicitud y explica que aún no hay una cita reservada.
- En `/admin/solicitudes` se ven los últimos 500 contactos, respuestas y origen de campaña. El administrador marca la reserva después de verificarla en su agenda y marca la llamada como realizada cuando termine. Abrir el calendario o enviar el formulario nunca marca una reserva como confirmada. La sincronización automática de reservas y cancelaciones queda pendiente de elegir proveedor y conectar su webhook.
- Tras la llamada, el administrador indica la empresa y crea una invitación. Se muestra un enlace para compartir manualmente; todavía no hay servicio de envío de email conectado. Crear otra invitación invalida las anteriores del mismo correo. Los tokens se guardan como SHA-256; el enlace usa un fragmento para que el secreto no entre en URLs HTTP o referrers. La activación transaccional crea la cuenta y consume la invitación una sola vez, incluso ante solicitudes concurrentes.
- Las invitaciones normales solo crean clientes. La invitación de administrador solo se genera con el comando interno y acceso a D1. Crear una solicitud, reservar o declarar un rol en una petición nunca concede acceso.

## Rutas y permisos

| Ruta | Acceso |
| --- | --- |
| `/` | Landing pública |
| `/login` | Inicio de sesión para clientes existentes |
| `/registro` | Redirige a `/agendar` |
| `/agendar` | Contacto, negocio y reserva |
| `/invitacion` | Activación con token privado en el fragmento |
| `/admin/solicitudes` | Administrador: solicitudes, estado comercial e invitaciones |
| `/app/*` | Cliente activo |
| `/admin` | Administrador global activo |
| `/api/auth/sign-up/email` | Cerrado; devuelve 404 |
| `/api/public/config` | GET: URL pública de vídeo y agenda |
| `/api/public/leads` | POST: crear/actualizar contacto con token propio |
| `/api/public/leads/:id/business` | PUT: guardar respuestas con token propio |
| `/api/public/activate` | POST: activar una invitación |
| `/api/admin/sales/leads` | GET: solicitudes (solo administrador) |
| `/api/admin/sales/leads/:id` | PATCH: estado comercial |
| `/api/admin/sales/leads/:id/invite` | POST: generar invitación tras la llamada |
| `/api/auth/sign-in/email` | POST: inicio de sesión |
| `/api/auth/sign-out` | POST: cierre de sesión |
| `/api/auth/get-session` | GET: sesión de Better Auth |
| `/api/me` | GET: identidad y perfil de la sesión |
| `/api/client/assistant` | GET: resumen del asistente propio |
| `/api/admin/clients` | GET: clientes reales y estado |
| `/api/admin/clients/:id` | GET: detalle; PATCH: activar o suspender cliente |
| `/agents/:clientId` | GET: resumen privado, solo propietario o administrador |

La API rechaza operaciones sin sesión, accesos a otros clientes, roles enviados al registro y escrituras de orígenes no autorizados. Las respuestas privadas no se almacenan en cachés compartidas. El estado de cada asistente se obtiene mediante RPC al Durable Object; no se expone un encaminador genérico ni un WebSocket público.

## Comprobaciones

```bash
npm run build
npm test
npm run deploy:check
```

`build` comprueba los tipos del frontend y Worker y compila React. `test` arranca un Worker HTTPS local con D1 y Durable Objects en almacenamiento temporal aislado; prueba el cierre del registro, cookies, sesiones, roles, aislamiento, suspensión, reactivación, CSRF, formularios e invitaciones sin modificar la base local de desarrollo ni la remota. `deploy:check` empaqueta el Worker sin publicarlo.

## Configuración para Cloudflare

`wrangler.jsonc` debe apuntar al Worker `chatbot`, a su URL pública y a la base D1 remota correcta antes de desplegar.

1. Inicia sesión en Cloudflare con Wrangler y crea o selecciona la base D1:
   `npx wrangler d1 create setter-db`.
2. Copia el ID real en el binding `DB` de `wrangler.jsonc`.
3. Ajusta el nombre del Worker y `BETTER_AUTH_URL` al origen HTTPS final. Mantén `ENVIRONMENT=production`. Si frontend y API están en el mismo dominio, `TRUSTED_ORIGINS` puede quedar vacío.
4. Define un secreto aleatorio de al menos 32 caracteres mediante el prompt seguro:
   `npx wrangler secret put BETTER_AUTH_SECRET`.
5. Aplica las migraciones remotas: `npm run db:migrate:remote`.
6. Comprueba el empaquetado: `npm run deploy:check`.
7. Publica cuando decidas hacerlo: `npm run deploy`.

El frontend compilado se sirve con Workers Static Assets. `/api/*` y `/agents/*` siempre pasan primero por el Worker. Las migraciones de D1 están en `migrations/`; la migración de la clase SQLite `SetterAgent` está declarada en Wrangler.

Para un despliegue conectado a GitHub, configura `npm run build` como build y `npx wrangler deploy` como comando de despliegue, después de preparar D1 y los secretos. Un push por sí solo no crea esos recursos ni aplica sus migraciones.

## Archivos principales

- `src/router/AppRouter.tsx`: rutas públicas, cliente y administrador.
- `src/context/AuthContext.tsx`: sesión del navegador y login/logout.
- `src/pages/auth/`: formularios y validaciones.
- `src/pages/admin/AdminDashboardPage.tsx`: administración de clientes.
- `worker/auth.ts`: configuración de Better Auth.
- `worker/middleware/`: sesión, rol y origen.
- `worker/routes/`: API de identidad, cliente y administración.
- `worker/agents/SetterAgent.ts`: estado SQLite independiente por cliente.
- `scripts/setup-local.mjs`: secretos y configuración local.
- `scripts/create-admin.mjs`: promoción interna de una cuenta.
- `scripts/create-admin-invitation.mjs`: invitación interna para el primer administrador.
- `worker/routes/sales.ts`: API comercial y activación por invitación.
- `src/pages/BookingPage.tsx`: formulario de contacto, negocio y agenda.
