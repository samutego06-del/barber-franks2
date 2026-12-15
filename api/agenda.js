import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();
const KEY_CITAS = 'bf_citas';
const KEY_BLOQUEOS = 'bf_bloqueos';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'METODO' });

  const { op, clave, ...datos } = req.body || {};
  const adminClave = process.env.ADMIN_PASSWORD || 'frank123';
  const esAdmin = Boolean(clave && clave === adminClave);

  try {
    let citas = (await redis.get(KEY_CITAS)) || [];
    let bloqueos = (await redis.get(KEY_BLOQUEOS)) || [];

    if (op === 'login') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      return res.status(200).json({ ok: true });
    }

    if (op === 'estado') {
      const { desde = '', ids = [] } = datos;
      const vigentes = citas.filter((c) => c.fecha >= desde && c.estado !== 'cancelada');
      const ocupados = [
        ...vigentes.flatMap((c) => (c.bloques || [c.hora]).map((h) => ({ fecha: c.fecha, hora: h, tipo: 'cita' }))),
        ...bloqueos.filter((b) => b.fecha >= desde).map((b) => ({ fecha: b.fecha, hora: b.hora, tipo: 'bloqueo' }))
      ];
      const misCitas = citas.filter((c) => ids.includes(c.id));
      return res.status(200).json({
        ocupados,
        citas: misCitas,
        admin: esAdmin,
        agenda: esAdmin ? citas.filter((c) => c.fecha >= desde) : undefined
      });
    }

    if (op === 'crear') {
      const { cita } = datos;
      if (!cita || !cita.fecha || !cita.hora) return res.status(400).json({ error: 'DATOS' });

      const bloques = cita.bloques || [cita.hora];
      const ocupadas = new Set([
        ...citas.filter((c) => c.fecha === cita.fecha && c.estado !== 'cancelada').flatMap((c) => c.bloques || [c.hora]),
        ...bloqueos.filter((b) => b.fecha === cita.fecha).map((b) => b.hora)
      ]);
      if (bloques.some((b) => ocupadas.has(b))) return res.status(409).json({ error: 'OCUPADO' });

      const telLimpio = String(cita.telefono || '').replace(/\D/g, '');
      const activasTel = citas.filter((c) => c.estado === 'confirmada' && String(c.telefono || '').replace(/\D/g, '') === telLimpio);
      if (activasTel.length >= 3) return res.status(429).json({ error: 'LIMITE' });

      citas.push(cita);
      await redis.set(KEY_CITAS, citas);
      return res.status(200).json({ ok: true });
    }

    if (op === 'estado-cita') {
      const idx = citas.findIndex((c) => c.id === datos.id);
      if (idx === -1) return res.status(404).json({ error: 'NO_EXISTE' });
      if (datos.estado === 'asistio' && !esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });

      citas[idx].estado = datos.estado;
      await redis.set(KEY_CITAS, citas);
      return res.status(200).json({ ok: true });
    }

    if (op === 'bloquear') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      const { fecha, horas = [] } = datos;
      const setExistente = new Set(bloqueos.map((b) => `${b.fecha}_${b.hora}`));
      horas.forEach((hora) => {
        if (!setExistente.has(`${fecha}_${hora}`)) bloqueos.push({ fecha, hora });
      });
      await redis.set(KEY_BLOQUEOS, bloqueos);
      return res.status(200).json({ ok: true });
    }

    if (op === 'liberar') {
      if (!esAdmin) return res.status(401).json({ error: 'NO_ADMIN' });
      const { fecha, horas = [] } = datos;
      bloqueos = bloqueos.filter((b) => !(b.fecha === fecha && horas.includes(b.hora)));
      await redis.set(KEY_BLOQUEOS, bloqueos);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'OP_INVALIDA' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'SERVIDOR' });
  }
}
