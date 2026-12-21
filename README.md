# Barber Franks

## Variables en Vercel (Settings → Environment Variables)
- `ADMIN_PASSWORD`: contraseña de Frank (14+ caracteres, que no uses en otro lado).
- `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`: datos de tu base en Upstash
  (si usas la integración de Vercel, se llaman `KV_REST_API_URL` y `KV_REST_API_TOKEN`; también funcionan).

## Cómo subirlo
1. Sube **el contenido** de esta carpeta a tu repositorio (que `index.html` quede en la raíz y `agenda.js` dentro de `api/`).
2. Vercel lo publica solo. Si cambias las variables, haz "Redeploy".
3. Prueba: reserva una cita, entra con "Acceso Frank" y márcala como "Asistió".

## Si cambias precios u horarios
Hazlo en `app.js` (bloque CONFIG) y también en `api/agenda.js`.

## Aviso por correo a Frank (opcional, gratis)
1. Crea cuenta en resend.com y copia tu API key.
2. En Vercel agrega: `RESEND_API_KEY` y `NOTIFY_EMAIL` (el correo con el que te registraste en Resend).
3. Haz "Redeploy". Cada cita nueva o cancelada le llegará por correo.
   (Para enviar a otros correos, verifica tu dominio en Resend y agrega `MAIL_FROM`.)

## Cambios de esta versión
- El paquete `@vercel/functions` (ya está en `package.json`) hace que el cliente no espere el correo. Vercel lo instala solo al publicar.
- Un cliente solo puede reservar "Reservación de Cita". Frank, desde su panel, puede anotar cualquier servicio.
- "Reprogramar" ya no cancela la cita hasta que la nueva queda guardada.
- Límites por IP: 10 citas por hora y 30 por día. Para evitar citas falsas de verdad haría falta verificar el teléfono (por ejemplo, que el cliente confirme por WhatsApp).
- La página consulta la agenda cada 60 segundos (antes 30) y con un solo comando a Upstash (antes dos).
- Limpieza automática: las citas canceladas o sin asistencia pasan al archivo a los 90 días; las visitas a los 180 (siguen contando para los sellos como un conteo por teléfono); el archivo se borra al año.

## Interactividad nueva (versión 3)
Sin cambiar el diseño: sólo se añadió comportamiento.

**Para clientes**
- Menú inferior con indicador dorado que se desliza; botones con spinner mientras cargan.
- Horarios con pestañas Mañana/Tarde en celular (en PC se ven juntas), esqueletos de carga y "quedan N turnos".
- **Lista de espera** 🔔: en una hora ocupada aparece una campana; el cliente deja su WhatsApp y Frank lo ve en su panel (máx. 5 por teléfono).
- "Repetir mi última cita", flechas ← → para cambiar de día y Enter para continuar (PC).
- Mis Citas con pestañas Próximas / Historial; deslizar la tarjeta a la izquierda cancela y a la derecha reprograma.
- Cancelar tiene botón **Deshacer** durante 5 segundos.
- Jalar hacia abajo para actualizar; deslizar una ventana hacia abajo la cierra.
- Catálogo de cortes desplegable, zoom en las fotos (doble toque, pellizco o rueda), validación del nombre en vivo.
- Tarjeta de sellos compartible como imagen, confeti al ganar un sello, botón de WhatsApp al completar el premio.
- Aviso de falta de internet y emojis en avisos y textos de WhatsApp.

**Para Frank**
- Pestañas Citas / Semana / Horarios / Nueva cita / Ajustes, buscador de clientes, vista de la semana con totales.
- Botón Llamar, lista de espera con "Avisar por WhatsApp", pitido y aviso cuando entra una cita o alguien a la espera.
- Bloquear horarios arrastrando (mouse, o mantener presionado y arrastrar en celular).
- El correo de aviso lleva emojis e indica quién estaba en espera cuando se libera un horario.

**No incluido:** notificaciones push con la app cerrada (requieren un servicio externo de envío).

## Borrar los datos de un cliente (derechos ARCO)
En el panel de Frank, al final, "Borrar datos de un cliente": escribe su teléfono y se borran sus citas, el archivo y sus sellos.

## Respaldo
En el panel de Frank hay un botón "Descargar respaldo de la agenda". Descárgalo una vez por semana.
El archivo trae nombres y teléfonos: guárdalo en un lugar privado. Activa también los respaldos de Upstash si tu plan los incluye.

## Sellos por teléfono
Las visitas ya se cuentan por número de teléfono. Si un cliente cambia de celular, en "Mis Citas" usa
"Recupera tus sellos" con su teléfono y el código de cualquier cita suya (BF-XXXXX).

## Agregar fotos a la galería
1. Pon las fotos en la carpeta `fotos/` (JPG, de unos 900 px de ancho, menos de 200 KB cada una).
2. Agrega sus nombres en `app.js`, en `galeria: [...]` dentro de CONFIG.

## Dominio propio
Vercel → tu proyecto → Settings → Domains. Después cambia la dirección en `index.html`
(og:url, og:image y el bloque de datos de Google) por tu dominio nuevo.

## App instalable
La página se puede instalar como app (Android: aparece el botón "Instalar en celular"; iPhone: Safari → Compartir → "Agregar a inicio").
Archivos: `sw.js` (funciona sin internet para ver la página) e `icon-*.png`. Las citas siempre se consultan en línea.
Si cambias `app.js` o `index.html`, el celular recibe la versión nueva al abrir con internet.
