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
