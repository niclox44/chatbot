# Pruebas de autenticación e integraciones

Ejecuta `npm test` después de instalar las dependencias. No necesita una cuenta de Cloudflare, credenciales remotas ni un despliegue previo.

La suite arranca el código real del Worker con Wrangler, aplica las migraciones reales sobre D1 local y utiliza los Durable Objects locales. Crea un directorio temporal, un identificador de base de datos aleatorio, un secreto aleatorio y un puerto libre para cada ejecución. Al terminar cierra únicamente su proceso de Wrangler y elimina su estado temporal. No utiliza `.dev.vars` ni `.wrangler/state` del proyecto.

Se usa HTTPS local con `ENVIRONMENT=production` para comprobar las cookies `Secure`, `HttpOnly` y `SameSite=Lax` emitidas por Better Auth. El cliente de pruebas acepta el certificado autofirmado únicamente para su servidor `127.0.0.1`; no desactiva globalmente la verificación TLS.

La suite comprueba el bloqueo del registro público, validación, sesión persistente, rechazo de cookies manipuladas, logout, aislamiento de clientes, permisos de administrador, CSRF, suspensión, revocación y reactivación. Las cuentas iniciales y la promoción del administrador se preparan mediante SQL únicamente en la base temporal. La suite también comprueba los formularios, los permisos sobre solicitudes, la cualificación sin exclusiones, la caducidad y sustitución de invitaciones, el consumo concurrente de un enlace una sola vez y el login de la cuenta invitada. Los datos del listado y los detalles de clientes proceden de esa base y de sus Durable Objects.

Los límites de peticiones de producción permanecen habilitados. La suite comprueba el rechazo `429` y espera el tiempo indicado en `X-Retry-After` (o `Retry-After`) antes de continuar. Por eso la ejecución completa tarda algo más de un minuto.

## Espacio privado del cliente

La suite también verifica el guardado y aislamiento del contexto de marca, validación estricta de los campos, control de versiones, aislamiento y ciclo de vida de oportunidades (incluida la fecha de cierre), rechazo de mensajes de sistema en el chat de prueba y el error explícito cuando no hay modelo disponible. La cuenta de pruebas nunca llama a proveedores reales.

`workspace.metrics.test.mjs` comprueba los límites UTC, la atribución por fecha de cierre, la diferencia entre conversión desconocida y cero, ventas de importe cero y la ausencia de dobles conteos en los periodos de 7, 30 y 90 días. `npm test` ejecuta todas las suites.

## Meta y Claude

`integrations.test.mjs` usa un punto de entrada exclusivo de tests (`helpers/provider-worker.ts`) que intercepta las peticiones a Meta y Anthropic dentro de workerd. La aplicación, las rutas, D1, el cifrado, las alarmas y los Durable Objects son reales; no requiere tokens reales ni genera cargos. Este punto de entrada no se importa desde el Worker de producción.

Comprueba permisos y CSRF, cifrado y ausencia de secretos en las respuestas, validación de credenciales, unicidad de cuentas, webhook challenge, firma HMAC del cuerpo original, rechazo de manipulaciones, duplicados, ecos, activos incorrectos, aislamiento entre clientes, configuración de Sonnet 4.6, errores del proveedor, borradores, envíos concurrentes, modo automático, derivación humana, ventana de 24 horas, envíos inciertos, suspensión y desconexión. No sustituye una prueba real con una aplicación de Meta aprobada y credenciales del entorno de despliegue.
