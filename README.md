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
