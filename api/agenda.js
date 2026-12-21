import { Redis } from '@upstash/redis';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const redis = Redis.fromEnv();
/* Permite responder al cliente sin esperar el correo. Si el paquete no está, se espera el correo como antes */
let waitUntil = null;
try { ({ waitUntil } = await import('@vercel/functions')); } catch (_) { /* sin @vercel/functions */ }

const KEY_CITAS = 'bf_citas';
const KEY_BLOQUEOS = 'bf_bloqueos';
const KEY_CANDADO = 'bf_candado';
const KEY_ARCHIVO = 'bf_archivo';
const KEY_ESPERA = 'bf_espera';     // lista de espera: personas que quieren un horario ocupado
const KEY_VISITAS = 'bf_visitas';   // { telefono: visitas "asistió" ya archivadas }
const DIAS_ARCHIVO = 90;            // canceladas o sin asistencia pasan al archivo
const DIAS_ASISTIO = 180;           // las visitas viejas pasan al archivo, pero siguen contando para los sellos
const DIAS_PURGA = 365;             // el archivo se borra pasado un año

/* Si cambias precios, duraciones u horarios en index.html, cámbialos aquí también */
const SERVICIOS = {
  'Corte Normal': { precio: 100, min: 30 },
  'Desvanecidos': { precio: 100, min: 30 },
  'Delineado de Barba + Corte': { precio: 100, min: 30 },
  'Corte con Navaja': { precio: 100, min: 30 },
  'Cejas': { precio: 100, min: 30 },
  'Reservación de Cita': { precio: 100, min: 30 }
};
/* Lo único que puede reservar un cliente desde la página (Frank sí puede anotar cualquiera) */
const SERVICIO_CLIENTE = 'Reservación de Cita';
/* Solo uno de estos por cita */
const CORTES = ['Corte Normal', 'Desvanecidos', 'Delineado de Barba + Corte', 'Corte con Navaja'];
const ESTILOS = ['Low Fade', 'Mid Fade', 'High Fade', 'Tijera arriba', 'Barba definida', 'Diseño / Línea'];
const HORA_INICIO = 7;
const HORA_FIN = 20;
const INTERVALO = 30;
const MARGEN = 10;
const DIAS_DESCANSO = [];   // 0 = domingo ... 6 = sábado
const MAX_DIAS = 30;
const MAX_CREAR = 10;       // citas nuevas por IP cada hora (Frank no tiene límite)
const MAX_CREAR_DIA = 30;   // citas nuevas por IP cada 24 horas
const MAX_VINCULOS = 10;    // intentos fallidos de recuperar sellos por IP cada hora
const MAX_ESPERA = 10;      // solicitudes de lista de espera por IP cada hora
const MAX_ESPERA_TEL = 5;   // solicitudes activas por teléfono
const MAX_FALLOS = 10;      // contraseñas incorrectas por IP cada 15 minutos

/* Compara contraseñas sin dar pistas por el tiempo de respuesta */
const igual = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
/* Pase de sesión para Frank: firmado con su contraseña, dura 12 horas y no se puede inventar */
const DURACION_SESION = 12 * 3600 * 1000;
const firmar = (exp) => createHmac('sha256', createHash('sha256').update('bf|' + (process.env.ADMIN_PASSWORD || '')).digest()).update(String(exp)).digest('hex');
const crearToken = () => { const exp = Date.now() + DURACION_SESION; return `${exp}.${firmar(exp)}`; };
function tokenValido(t) {
  if (!process.env.ADMIN_PASSWORD || typeof t !== 'string') return false;
  const [exp, f] = t.split('.');
  return Number(exp) > Date.now() && Boolean(f) && igual(f, firmar(exp));
}
const tel10 = (v) => String(v || '').replace(/\D/g, '').slice(-10);
const dos = (n) => String(n).padStart(2, '0');
const aMin = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const aHora = (m) => `${dos(Math.floor(m / 60))}:${dos(m % 60)}`;
const soloDigitos = (v) => String(v || '').replace(/\D/g, '');
const esFecha = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f)) && new Date(f).toISOString().startsWith(f);
const esHora = (h) => typeof h === 'string' && /^\d{2}:(00|30)$/.test(h) && aMin(h) >= HORA_INICIO * 60 && aMin(h) < HORA_FIN * 60;
const fechaMenos = (iso, dias) => new Date(Date.parse(iso) - dias * 86400000).toISOString().slice(0, 10);
const esId = (v) => typeof v === 'string' && /^[A-Z2-9]{10}$/.test(v);

function ahora() {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

/* Evita que dos cambios al mismo tiempo se pisen */
const SCRIPT_LIBERAR = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
async function liberarCandado(marca) {
  try { await redis.eval(SCRIPT_LIBERAR, [KEY_CANDADO], [marca]); }
  catch (_) { if ((await redis.get(KEY_CANDADO)) === marca) await redis.del(KEY_CANDADO); }
}
async function conCandado(tarea) {
  const marca = `${Date.now()}-${Math.random()}`;
  for (let i = 0; i < 40; i++) {
    if (await redis.set(KEY_CANDADO, marca, { nx: true, px: 8000 })) {
      try { return await tarea(); }
      finally { await liberarCandado(marca); }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('OCUPADO_EL_SERVIDOR');
}

/* Aviso a Frank por correo (Resend). Solo funciona si existen RESEND_API_KEY y NOTIFY_EMAIL en Vercel */
async function avisar(titulo, c, extra = '') {
  const key = process.env.RESEND_API_KEY, para = process.env.NOTIFY_EMAIL;
  if (!key || !para) return;
  const fecha = new Date(c.fecha + 'T12:00:00Z').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const text = `💈 ${titulo}\n\n👤 Cliente: ${c.cliente}\n📱 Teléfono: ${c.telefono || 'sin teléfono'}\n📅 Fecha: ${fecha}\n🕐 Hora: ${c.hora} h\n✂️ Servicio: ${(c.servicios || []).join(' + ')}\n💵 Total: $${c.total}\n🔖 Código: ${c.codigo}${extra}`;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: process.env.MAIL_FROM || 'Barber Franks <onboarding@resend.dev>', to: [para], subject: `💈 ${titulo}: ${c.hora} h, ${c.fecha}`, text }),
      signal: AbortSignal.timeout(4000)
    });
    if (!r.ok) console.error('Resend respondió', r.status);
  } catch (e) { console.error('No se pudo enviar el correo:', e.name); }
}
const textoEspera = (lista) => (lista.length ? `\n\n🔔 En lista de espera para ese horario:\n${lista.map((w) => `- ${w.cliente} (${w.telefono}) a las ${w.hora} h`).join('\n')}` : '');
/* Con Vercel responde al cliente de inmediato y el correo sale por detrás */
const lanzarAviso = (titulo, c, extra) => {
  const p = avisar(titulo, c, extra);
  if (waitUntil) { waitUntil(p); return undefined; }
  return p;
};

/* Arma la cita en el servidor: nunca se guarda tal cual llega del celular */
function armarCita(c, deFrank) {
  if (!c || typeof c !== 'object' || [c.id, c.cliente, c.fecha, c.hora].some((v) => typeof v !== 'string') || (c.telefono != null && typeof c.telefono !== 'string')) return { error: 'DATOS' };
  const nombre = String(c.cliente || '').trim().replace(/\s+/g, ' ');
  const telefono = String(c.telefono || '').trim();
  const pedidos = Array.isArray(c.servicios) && c.servicios.every((x) => typeof x === 'string') ? [...new Set(c.servicios)] : [];
  /* Un cliente solo puede reservar "Reservación de Cita": no puede apartar más tiempo del que le toca */
  const servicios = deFrank ? pedidos : (pedidos.length === 1 && pedidos[0] === SERVICIO_CLIENTE ? pedidos : []);
  const estilos = Array.isArray(c.estilos) ? [...new Set(c.estilos)].filter((e) => ESTILOS.includes(e)) : [];
  if (!esId(c.id) || nombre.length < 2 || nombre.length > 60) return { error: 'DATOS' };
  const sinTelefono = deFrank && !telefono;
  /* El teléfono debe ser exactamente 10 dígitos, sin símbolos ni lada */
  if (!sinTelefono && (!/^[2-9]\d{9}$/.test(telefono) || /^(\d)\1{9}$/.test(telefono))) return { error: 'DATOS' };
  if (!servicios.length || !servicios.every((s) => Object.hasOwn(SERVICIOS, s))) return { error: 'DATOS' };
  if (servicios.filter((s) => CORTES.includes(s)).length > 1) return { error: 'DATOS' };
  if (!esFecha(c.fecha) || !esHora(c.hora)) return { error: 'DATOS' };

  const duracion = servicios.reduce((a, s) => a + SERVICIOS[s].min, 0);
  const total = servicios.reduce((a, s) => a + SERVICIOS[s].precio, 0);
  const inicio = aMin(c.hora);
  if (inicio + duracion > HORA_FIN * 60) return { error: 'DATOS' };

  const a = ahora();
  if (c.fecha < a.fecha || (!deFrank && c.fecha === a.fecha && inicio <= a.min + MARGEN)) return { error: 'PASADO' };
  const dias = (Date.parse(c.fecha) - Date.parse(a.fecha)) / 86400000;
  if (dias > MAX_DIAS || DIAS_DESCANSO.includes(new Date(c.fecha).getUTCDay())) return { error: 'DATOS' };

  const bloques = Array.from({ length: Math.ceil(duracion / INTERVALO) }, (_, i) => aHora(inicio + i * INTERVALO));
  return {
    cita: {
      id: c.id, codigo: 'BF-' + c.id.slice(0, 5), cliente: nombre, telefono,
      fecha: c.fecha, hora: c.hora, servicios, estilos, total, duracion, bloques,
      estado: 'confirmada', creadoEn: Date.now()
    }
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'METODO' });

  const { op, clave, token, ...datos } = req.body || {};
  const adminClave = process.env.ADMIN_PASSWORD;

  const ip = String(req.headers['x-forwarded-for'] || 'sin-ip').split(',')[0].trim();
  try {
    const esAdmin = tokenValido(token);

    if (op === 'login') {
      const llave = `bf_fallos:${ip}`;
      if (Number(await redis.get(llave)) >= MAX_FALLOS) return res.status(429).json({ error: 'DEMASIADOS_INTENTOS' });
      if (!(adminClave && clave && igual(clave, adminClave))) {
        await redis.incr(llave);
        await redis.expire(llave, 900);   // siempre, para que el contador nunca se quede para siempre
        return res.status(401).json({ error: 'NO_ADMIN' });
      }
      return res.status(200).json({ ok: true, token: crearToken() });
    }

    if (op === 'estado') {
      const [citasR, bloqueosR, visitasR, esperaR] = await redis.mget(KEY_CITAS, KEY_BLOQUEOS, KEY_VISITAS, KEY_ESPERA);
      const citas = citasR || [];
      const bloqueos = bloqueosR || [];
      const archivadas = visitasR || {};
      const desde = esFecha(datos.desde) ? datos.desde : ahora().fecha;
      const ids = new Set(Array.isArray(datos.ids) ? datos.ids.slice(-200) : []);
      const ocupados = [
        ...citas.filter((c) => c.fecha >= desde && c.estado !== 'cancelada')
          .flatMap((c) => (c.bloques || [c.hora]).map((h) => ({ fecha: c.fecha, hora: h, tipo: 'cita' }))),
        ...bloqueos.filter((b) => b.fecha >= desde).map((b) => ({ fecha: b.fecha, hora: b.hora, tipo: 'bloqueo' }))
      ];
      /* Sellos por teléfono: cuentan las visitas "asistió" de los números ligados a este celular */
      const tels = new Set(citas.filter((c) => ids.has(c.id)).map((c) => tel10(c.telefono)));
      const vinculosOk = [];
      for (const v of (Array.isArray(datos.vinculos) ? datos.vinculos.slice(0, 3) : [])) {
        if (!v || typeof v.telefono !== 'string' || typeof v.codigo !== 'string') continue;
        const t = tel10(v.telefono), cod = v.codigo.trim().toUpperCase();
        if (t.length === 10 && citas.some((c) => tel10(c.telefono) === t && c.codigo === cod)) { tels.add(t); vinculosOk.push({ telefono: t, codigo: cod }); }
        else {
          /* Todo intento fallido cuenta, sin importar lo que mande el celular */
          const k = `bf_vinc:${ip}`, n = await redis.incr(k);
          if (n === 1) await redis.expire(k, 3600);
          if (n > MAX_VINCULOS) return res.status(429).json({ error: 'DEMASIADOS_INTENTOS' });
        }
      }
      tels.delete('');
      const visitas = citas.filter((c) => c.estado === 'asistio' && tels.has(tel10(c.telefono))).length
        + [...tels].reduce((a, t) => a + (Number(archivadas[t]) || 0), 0);
      return res.status(200).json({
        ocupados, visitas, vinculosOk,
        citas: citas.filter((c) => ids.has(c.id)),
        admin: esAdmin,
        agenda: esAdmin ? citas.filter((c) => c.fecha >= desde) : undefined,
        espera: esAdmin ? (esperaR || []).filter((w) => w.fecha >= desde) : undefined
      });
    }

    if (op === 'crear') {
      const llaveHora = `bf_crear:${ip}`, llaveDia = `bf_creard:${ip}`;
      if (!esAdmin && (Number(await redis.get(llaveHora)) >= MAX_CREAR || Number(await redis.get(llaveDia)) >= MAX_CREAR_DIA)) return res.status(429).json({ error: 'DEMASIADAS' });
      const { cita, error } = armarCita(datos.cita, esAdmin);
      if (error) return res.status(400).json({ error });
      /* Reprogramar: la cita vieja se cancela en el mismo paso en que se guarda la nueva */
      const reemplaza = !esAdmin && esId(datos.reemplaza) ? datos.reemplaza : null;

      const [codigo, cuerpo, extra] = await conCandado(async () => {
        const citas = (await redis.get(KEY_CITAS)) || [];
        let bloqueos = (await redis.get(KEY_BLOQUEOS)) || [];
        const espera = (await redis.get(KEY_ESPERA)) || [];
        const tel = soloDigitos(cita.telefono).slice(-10);

        /* Si el celular reintenta una cita que ya se guardó, se responde que está bien y no se duplica */
        const previa = citas.find((c) => c.id === cita.id);
        if (previa) {
          const misma = previa.cliente === cita.cliente && previa.fecha === cita.fecha && previa.hora === cita.hora && tel10(previa.telefono) === tel;
          return misma ? [200, { ok: true }, 'repetida'] : [400, { error: 'DATOS' }, ''];
        }

        let anterior = null;
        if (reemplaza) {
          anterior = citas.find((c) => c.id === reemplaza && c.estado === 'confirmada' && tel10(c.telefono) === tel) || null;
          if (anterior) anterior.estado = 'cancelada';   // solo se guarda si la nueva cita también se guarda
        }

        const ocupadas = new Set([
          ...citas.filter((c) => c.fecha === cita.fecha && c.estado !== 'cancelada').flatMap((c) => c.bloques || [c.hora]),
          ...bloqueos.filter((b) => b.fecha === cita.fecha).map((b) => b.hora)
        ]);
        if (cita.bloques.some((b) => ocupadas.has(b))) return [409, { error: 'OCUPADO' }, ''];

        /* Solo cuentan las citas que todavía no pasan */
        const hoy = ahora().fecha;
        const proximas = citas.filter((c) => c.estado === 'confirmada' && c.fecha >= hoy && soloDigitos(c.telefono).slice(-10) === tel);
        if (!esAdmin && proximas.length >= 3) return [429, { error: 'LIMITE' }, ''];

        citas.push(cita);
        /* Limpieza: canceladas o sin asistencia a los 90 días y visitas a los 180 pasan al archivo.
           Las visitas archivadas se siguen contando para los sellos. El archivo se borra al año. */
        const limite = fechaMenos(hoy, DIAS_ARCHIVO), limiteVisita = fechaMenos(hoy, DIAS_ASISTIO), limitePurga = fechaMenos(hoy, DIAS_PURGA);
        const esVieja = (c) => (c.estado === 'asistio' ? c.fecha < limiteVisita : c.fecha < limite);
        const viejas = citas.filter(esVieja);
        const archivo = (await redis.get(KEY_ARCHIVO)) || [];
        const archivoNuevo = [...archivo, ...viejas].filter((c) => c.fecha >= limitePurga);
        if (viejas.length) {
          const conteo = (await redis.get(KEY_VISITAS)) || {};
          viejas.filter((c) => c.estado === 'asistio').forEach((c) => { const t = tel10(c.telefono); if (t) conteo[t] = (Number(conteo[t]) || 0) + 1; });
          await redis.set(KEY_VISITAS, conteo);
        }
        if (viejas.length || archivoNuevo.length !== archivo.length) await redis.set(KEY_ARCHIVO, archivoNuevo);
        const bloqueosVigentes = bloqueos.filter((b) => b.fecha >= hoy);
        if (bloqueosVigentes.length !== bloqueos.length) { bloqueos = bloqueosVigentes; await redis.set(KEY_BLOQUEOS, bloqueos); }
        /* La lista de espera se limpia: fechas pasadas y quien ya reservó ese horario */
        const esperaNueva = espera.filter((w) => w.fecha >= hoy && !(w.telefono === tel && w.fecha === cita.fecha && w.hora === cita.hora));
        if (esperaNueva.length !== espera.length) await redis.set(KEY_ESPERA, esperaNueva);
        await redis.set(KEY_CITAS, citas.filter((c) => !esVieja(c)));
        const enEspera = anterior ? espera.filter((w) => w.fecha === anterior.fecha && (anterior.bloques || [anterior.hora]).includes(w.hora)) : [];
        return [200, { ok: true }, anterior ? `\n\n(Reprogramada: antes era el ${anterior.fecha} a las ${anterior.hora} h, código ${anterior.codigo})${textoEspera(enEspera)}` : ''];
      });
      if (codigo === 200 && cuerpo.ok && extra !== 'repetida') {
        if (!esAdmin) {
          for (const k of [llaveHora, llaveDia]) { const n = await redis.incr(k); if (n === 1) await redis.expire(k, k === llaveHora ? 3600 : 86400); }
          await lanzarAviso(extra ? 'Cita reprogramada' : 'Nueva cita', cita, extra);
        }
      }
      return res.status(codigo).json(cuerpo);
    }

    /* Lista de espera: "avísame si se libera". Frank ve la lista en su panel y le llega en el correo de cancelación */
    if (op === 'esperar') {
      const llave = `bf_espera:${ip}`;
      if (Number(await redis.get(llave)) >= MAX_ESPERA) return res.status(429).json({ error: 'DEMASIADAS' });
      const nombre = typeof datos.cliente === 'string' ? datos.cliente.trim().replace(/\s+/g, ' ') : '';
      const telefono = typeof datos.telefono === 'string' ? datos.telefono.trim() : '';
      if (nombre.length < 2 || nombre.length > 60 || !/^[2-9]\d{9}$/.test(telefono) || /^(\d)\1{9}$/.test(telefono) || !esFecha(datos.fecha) || !esHora(datos.hora)) return res.status(400).json({ error: 'DATOS' });
      const a = ahora();
      if (datos.fecha < a.fecha || (datos.fecha === a.fecha && aMin(datos.hora) <= a.min + MARGEN)) return res.status(400).json({ error: 'PASADO' });
      if ((Date.parse(datos.fecha) - Date.parse(a.fecha)) / 86400000 > MAX_DIAS) return res.status(400).json({ error: 'DATOS' });
      const [codigo, cuerpo] = await conCandado(async () => {
        const [citasR, bloqueosR, esperaR] = await redis.mget(KEY_CITAS, KEY_BLOQUEOS, KEY_ESPERA);
        const citas = citasR || [], bloqueos = bloqueosR || [], espera = esperaR || [];
        if (bloqueos.some((b) => b.fecha === datos.fecha && b.hora === datos.hora)) return [409, { error: 'BLOQUEADO' }];
        const ocupa = citas.some((c) => c.fecha === datos.fecha && c.estado !== 'cancelada' && (c.bloques || [c.hora]).includes(datos.hora));
        if (!ocupa) return [409, { error: 'LIBRE' }];
        if (espera.some((w) => w.telefono === telefono && w.fecha === datos.fecha && w.hora === datos.hora)) return [200, { ok: true }];
        if (espera.filter((w) => w.telefono === telefono && w.fecha >= a.fecha).length >= MAX_ESPERA_TEL) return [429, { error: 'LIMITE' }];
        espera.push({ id: randomBytes(5).toString('hex'), cliente: nombre, telefono, fecha: datos.fecha, hora: datos.hora, creadoEn: Date.now() });
        await redis.set(KEY_ESPERA, espera);
        return [200, { ok: true }];
      });
      if (codigo === 200) { const n = await redis.incr(llave); if (n === 1) await redis.expire(llave, 3600); }
      return res.status(codigo).json(cuerpo);
    }

    if (op === 'espera-quitar') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      if (typeof datos.id !== 'string') return res.status(400).json({ error: 'DATOS' });
      return await conCandado(async () => {
        const espera = (await redis.get(KEY_ESPERA)) || [];
        await redis.set(KEY_ESPERA, espera.filter((w) => w.id !== datos.id));
        return res.status(200).json({ ok: true });
      });
    }

    if (op === 'estado-cita') {
      const nuevo = datos.estado;
      if (!['confirmada', 'asistio', 'cancelada'].includes(nuevo)) return res.status(400).json({ error: 'DATOS' });
      if (nuevo !== 'cancelada' && !esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });

      let cancelada = null, enEspera = [];
      const [codigo, cuerpo] = await conCandado(async () => {
        const citas = (await redis.get(KEY_CITAS)) || [];
        const cita = citas.find((c) => c.id === datos.id);
        if (!cita) return [404, { error: 'NO_EXISTE' }];
        /* Una cita cancelada no revive, y el cliente no puede borrar una visita ya marcada */
        if (cita.estado === 'cancelada' || (!esAdmin && cita.estado !== 'confirmada')) return [409, { error: 'ESTADO' }];
        cita.estado = nuevo;
        await redis.set(KEY_CITAS, citas);
        if (nuevo === 'cancelada' && !esAdmin) {
          cancelada = cita;
          const espera = (await redis.get(KEY_ESPERA)) || [];
          enEspera = espera.filter((w) => w.fecha === cita.fecha && (cita.bloques || [cita.hora]).includes(w.hora));
        }
        return [200, { ok: true }];
      });
      if (cancelada) await lanzarAviso('Cita cancelada', cancelada, textoEspera(enEspera));
      return res.status(codigo).json(cuerpo);
    }

    /* Respaldo completo de la agenda: solo Frank */
    if (op === 'respaldo') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      return res.status(200).json({
        generado: new Date().toISOString(),
        citas: (await redis.get(KEY_CITAS)) || [],
        bloqueos: (await redis.get(KEY_BLOQUEOS)) || [],
        archivo: (await redis.get(KEY_ARCHIVO)) || [],
        visitasArchivadas: (await redis.get(KEY_VISITAS)) || {},
        espera: (await redis.get(KEY_ESPERA)) || []
      });
    }

    /* Derechos ARCO: Frank borra todo lo que hay de un cliente (agenda, archivo y visitas archivadas) */
    if (op === 'borrar-cliente') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      const t = tel10(datos.telefono);
      if (!/^[2-9]\d{9}$/.test(t)) return res.status(400).json({ error: 'DATOS' });
      return await conCandado(async () => {
        const citas = (await redis.get(KEY_CITAS)) || [];
        const resto = citas.filter((c) => tel10(c.telefono) !== t);
        await redis.set(KEY_CITAS, resto);
        const archivo = (await redis.get(KEY_ARCHIVO)) || [];
        const archivoResto = archivo.filter((c) => tel10(c.telefono) !== t);
        if (archivoResto.length !== archivo.length) await redis.set(KEY_ARCHIVO, archivoResto);
        const conteo = (await redis.get(KEY_VISITAS)) || {};
        if (t in conteo) { delete conteo[t]; await redis.set(KEY_VISITAS, conteo); }
        const espera = (await redis.get(KEY_ESPERA)) || [];
        const esperaResto = espera.filter((w) => w.telefono !== t);
        if (esperaResto.length !== espera.length) await redis.set(KEY_ESPERA, esperaResto);
        return res.status(200).json({ ok: true, borradas: citas.length - resto.length + archivo.length - archivoResto.length + espera.length - esperaResto.length });
      });
    }

    if (op === 'bloquear' || op === 'liberar') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      const { fecha } = datos;
      const horas = Array.isArray(datos.horas) ? datos.horas.filter(esHora) : [];
      if (!esFecha(fecha) || !horas.length) return res.status(400).json({ error: 'DATOS' });

      return await conCandado(async () => {
        let bloqueos = (await redis.get(KEY_BLOQUEOS)) || [];
        if (op === 'liberar') bloqueos = bloqueos.filter((b) => !(b.fecha === fecha && horas.includes(b.hora)));
        else {
          const ya = new Set(bloqueos.map((b) => `${b.fecha}_${b.hora}`));
          horas.forEach((hora) => { if (!ya.has(`${fecha}_${hora}`)) bloqueos.push({ fecha, hora }); });
        }
        await redis.set(KEY_BLOQUEOS, bloqueos);
        return res.status(200).json({ ok: true });
      });
    }

    return res.status(400).json({ error: 'OP_INVALIDA' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'SERVIDOR' });
  }
}
