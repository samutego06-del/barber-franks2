(() => {
'use strict';
/* =========================================================================
   CONFIGURACIÓN (EDITA AQUÍ)
   ========================================================================= */
const CONFIG = {
  whatsapp: '522941399288',
  direccion: 'Barber Franks Barber Shop (Ver ubicación en Google Maps)',
  urlMaps: 'https://maps.app.goo.gl/RjzhMD5dBtWUByg9A',
  /* Solo informativo: lo que Frank sabe hacer (no se elige al reservar) */
  catalogo: [
    { nombre: 'Corte Normal', desc: 'Corte clásico limpio a máquina o tijera', tag: '' },
    { nombre: 'Desvanecidos', desc: 'Fade bajo, medio o alto con acabado pulido', tag: '' },
    { nombre: 'Delineado de Barba + Corte', desc: 'Corte completo + perfilado de barba', tag: 'Favorito' },
    { nombre: 'Corte con Navaja', desc: 'Terminado fino a navaja y toalla', tag: '' },
    { nombre: 'Cejas', desc: 'Limpieza y perfilado natural', tag: '' }
  ],
  responsable: 'Franks',          // EDITA: nombre completo de Frank o del negocio
  domicilioAviso: 'https://maps.app.goo.gl/i3NM2y3PwHRpQXx99',   // EDITA: domicilio de la barbería
  galeria: ['fotos/corte1.jpg', 'fotos/corte2.jpg', 'fotos/corte3.jpg'],                           // Ejemplo: ['fotos/corte1.jpg', 'fotos/corte2.jpg'] (6 u 8 fotos, con permiso del cliente)
  logos: ['logo.png'],
  fotos: ['frank.jpg'],
  zonaHoraria: 'America/Mexico_City',
  horaInicio: 7,
  horaFin: 20,
  intervaloMin: 30,
  margenMin: 10,
  diasDescanso: [],       // 0 = domingo ... 6 = sábado. Ejemplo: [0]
  diasVisibles: 30,       // días que se pueden ver y reservar (el servidor acepta hasta 30)
  metaLealtad: 5,
  servicios: [
    { id: 'reservacion', nombre: 'Reservación de Cita', desc: 'Atención prioritaria garantizada', precio: 100, min: 30, tag: 'VIP' }
  ],
  estilos: ['Low Fade', 'Mid Fade', 'High Fade', 'Tijera arriba', 'Barba definida', 'Diseño / Línea']
};

/* Solo se puede elegir uno de estos por cita */
const CORTES = ['corte-normal', 'desvanecidos', 'barba-corte', 'corte-navaja'];

const CLIENTE_KEY = 'barber_franks_cliente_v1';
const IDS_KEY = 'barber_franks_ids';
const VINC_KEY = 'barber_franks_vinculos';

const estado = {
  paso: 0,
  servicios: [CONFIG.servicios[0].id],
  estilos: [],
  fecha: '', fechaElegida: false, hora: '',
  fechaAdmin: '',
  soloLibres: false,
  citas: [],        // citas de este cliente
  agenda: [],       // todas las citas (solo panel de Frank)
  serviciosAdmin: [CONFIG.servicios[0].id],
  reprogramarId: null,   // cita que se cambia (se cancela solo cuando la nueva queda guardada)
  pendiente: null,       // { id, fecha, hora } de una cita enviada que no sabemos si se guardó (para reintentar sin duplicar)
  ocupados: [],     // bloques ocupados: sin datos personales
  paseId: null,
  enviando: false,
  listo: false,     // true cuando ya se conocen los horarios
  falloNube: false,
  ocultas: new Set(),    // citas que el cliente acaba de cancelar y aún puede deshacer
  tabCitas: 'proximas',
  tabAdmin: 'citas',
  franja: 'manana', franjaManual: false,
  espera: [], esperaHora: ''
};

/* ---------- utilidades ---------- */
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dos = (n) => String(n).padStart(2, '0');
const aMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const aHora = (min) => `${dos(Math.floor(min / 60))}:${dos(min % 60)}`;
const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function vibrar(ms = 12) { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} }
/* ---------- interacciones ---------- */
function sacudir(el) {
  if (!el || sinMovimiento()) return;
  el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 340 });
}
const CON_POP = ['hora', 'dia', 'servicio', 'estilo', 'dia-admin', 'servicio-admin', 'bloqueo'];
function pop(el) {
  if (sinMovimiento() || !CON_POP.includes(el.dataset.accion)) return;
  const sel = Object.entries(el.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${String(v).replace(/"/g, '\\"')}"]`).join('');
  let n = el.isConnected ? el : null;
  try { n = n || document.querySelector(sel); } catch (_) {}
  if (n && n.getAttribute('aria-pressed') === 'true') n.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'ease-out' });
}
function entradaEscalonada(num) {
  if (sinMovimiento()) return;
  const sec = $(`paso-${num}`);
  const hijos = [...sec.querySelectorAll(num === 0 ? ':scope > div:first-child > *, :scope > div:last-child > *' : ':scope > div:first-child > *')];
  hijos.forEach((h, i) => h.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: Math.min(i, 8) * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  if (num === 3 && !estado.enviando) $('slider-perilla').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(28px)' }, { transform: 'translateX(0)' }], { duration: 900, delay: 900, easing: 'ease-in-out' });
  /* los sellos se "estampan" uno por uno */
  if (num === 0 || num === 4) {
    document.querySelectorAll(num === 4 ? '#lealtad-sellos-detalle > div' : '#lealtad-sellos-inicio > span').forEach((s, i) => {
      const lleno = /bg-\[#d4af37\]/.test(s.className);
      s.animate(lleno
        ? [{ transform: 'scale(2.2) rotate(-25deg)', opacity: 0 }, { transform: 'scale(.9) rotate(4deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }]
        : [{ opacity: 0 }, { opacity: 1 }], { duration: lleno ? 520 : 300, delay: 350 + i * 110, easing: 'ease-out', fill: 'backwards' });
    });
  }
}
function iniciarOndas() {
  if (sinMovimiento()) return;
  const SEL = '.btn-dorado, [data-accion="hora"], [data-accion="dia"], [data-accion="dia-admin"], [data-accion="servicio"], [data-accion="estilo"], [data-accion="servicio-admin"], [data-accion="calendario"], [data-accion="compartir"], #paso-0 .grid a, #tk-link-wa';
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest(SEL);
    if (!b || b.disabled) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2;
    const o = document.createElement('span');
    o.className = 'ripple';
    o.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.appendChild(o);
    setTimeout(() => o.remove(), 600);
  }, { passive: true });
}

const animaciones = new WeakMap();
function animarNumero(el, valor, prefijo = '') {
  const desde = Number(String(el.textContent).replace(/[^\d.-]/g, '')) || 0;
  cancelAnimationFrame(animaciones.get(el));
  if (sinMovimiento() || desde === valor) { el.textContent = prefijo + valor; return; }
  const t0 = performance.now(), dur = 500;
  const paso = (t) => {
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = prefijo + Math.round(desde + (valor - desde) * e);
    if (k < 1) animaciones.set(el, requestAnimationFrame(paso));
  };
  animaciones.set(el, requestAnimationFrame(paso));
}
function cuentaRegresiva(c) {
  const a = ahora();
  const dias = Math.round((fechaObj(c.fecha) - fechaObj(a.fecha)) / 86400000);
  const min = dias * 1440 + aMin(c.hora) - a.min;
  if (min <= 0) return '¡Es ahora! Pasa con Frank';
  if (min < 60) return `Faltan ${min} min`;
  if (min < 1440) return `Faltan ${Math.floor(min / 60)} h ${min % 60} min`;
  return dias === 1 ? 'Es mañana' : `Faltan ${dias} días`;
}
function iniciarLuz() {
  if (sinMovimiento()) return;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target.closest?.('.btn-dorado, #paso-0 .grid a');
    if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--mx', `${e.clientX - r.left}px`);
    b.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

/* =========================================================================
   INTERACTIVIDAD EXTRA
   ========================================================================= */
const ULTIMA_KEY = 'bf_ultima';
const ESPERA_KEY = 'bf_espera_local';
let suprimirClic = false;
const cancelando = new Map();   // citas que el cliente canceló y todavía se pueden deshacer

/* Botón con spinner mientras corre una tarea */
async function conCarga(btn, tarea) {
  if (!btn || btn.classList.contains('btn-cargando')) return undefined;
  btn.classList.add('btn-cargando');
  btn.insertAdjacentHTML('afterbegin', '<span class="spinner-btn" aria-hidden="true"></span>');
  try { return await tarea(btn); }
  finally { btn.classList.remove('btn-cargando'); btn.querySelector('.spinner-btn')?.remove(); }
}

/* Pestañas con pastilla que se desliza */
function pintarPill(cont) {
  const sel = cont.querySelector('[aria-selected="true"]'), pill = cont.querySelector('.seg-pill');
  if (!sel || !pill || !sel.offsetWidth) return;
  const primera = !pill.dataset.listo;
  if (primera) pill.style.transition = 'none';
  pill.style.left = `${sel.offsetLeft}px`; pill.style.width = `${sel.offsetWidth}px`;
  if (primera) { void pill.offsetWidth; pill.style.transition = ''; pill.dataset.listo = '1'; }
  if (cont.scrollWidth > cont.clientWidth + 2) cont.scrollTo({ left: Math.max(0, sel.offsetLeft - 24), behavior: sinMovimiento() ? 'auto' : 'smooth' });
}
const pintarPills = () => document.querySelectorAll('.segmentos').forEach(pintarPill);
function marcarTab(cont, valor, attr) {
  cont.querySelectorAll('[role="tab"]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset[attr] === valor)));
  pintarPill(cont);
}
/* Línea dorada del menú superior que se mueve entre secciones */
function posicionarNav() {
  const ind = $('nav-indicador'), act = document.querySelector('#nav-principal [aria-current="page"]');
  if (!act || !act.offsetWidth) { ind.style.opacity = '0'; return; }
  ind.style.opacity = '1'; ind.style.left = `${act.offsetLeft}px`; ind.style.width = `${act.offsetWidth}px`;
}

/* Aviso con botón (por ejemplo "Deshacer") */
function notificarAccion(msg, etiqueta, accion) {
  const el = document.createElement('div');
  el.className = 'toast-accion px-4 py-2 rounded-2xl text-xs font-bold text-center shadow-xl border bg-[#151821]/95 border-[#d4af37]/50 text-[#f5d061]';
  const t = document.createElement('span'); t.textContent = msg;
  const b = document.createElement('button'); b.type = 'button'; b.textContent = etiqueta;
  b.addEventListener('click', () => { el.remove(); accion(); });
  el.append(t, b);
  $('toasts').replaceChildren(el);
  if (!sinMovimiento()) el.animate([{ opacity: 0, transform: 'translateY(-12px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' });
  setTimeout(() => el.remove(), 5000);
}

/* Barra fina de conexión */
function barraRed(enLinea) {
  const b = $('barra-red');
  clearTimeout(barraRed.t);
  b.className = `visible ${enLinea ? 'on' : 'off'}`;
  b.textContent = enLinea ? '✅ Conexión recuperada' : '📡 Sin internet. Revisa tu conexión.';
  if (enLinea) barraRed.t = setTimeout(() => b.classList.remove('visible'), 2500);
}

/* Sonido de "cita nueva" para Frank (el navegador exige que antes haya tocado algo: se prepara al entrar) */
let audioCtx = null;
function desbloquearAudio() { try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume?.(); } catch (_) {} }
function pitido() {
  if (!audioCtx) return;
  try {
    [[880, 0], [1175, 0.18]].forEach(([f, d]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(), t0 = audioCtx.currentTime + d;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      o.connect(g); g.connect(audioCtx.destination); o.start(t0); o.stop(t0 + 0.45);
    });
  } catch (_) {}
}

/* ---------- repetir mi última cita ---------- */
function proximaRepetida() {
  const u = leer(ULTIMA_KEY, null);
  if (!u || !u.fecha || !u.hora || !estado.listo) return null;
  const hoy = ahora().fecha, tope = sumarDias(hoy, CONFIG.diasVisibles - 1);
  let f = u.fecha;
  while (f <= hoy) f = sumarDias(f, 7);   // mismo día de la semana, la próxima vez
  let alterna = null;
  for (let k = 0; k < 5; k++) {
    const ff = sumarDias(f, 7 * k);
    if (ff > tope) break;
    const libres = libresDe(ff, 30);
    if (libres.includes(u.hora)) return { fecha: ff, hora: u.hora };
    if (!alterna && libres.length) alterna = { fecha: ff, hora: libres.reduce((a, h) => (Math.abs(aMin(h) - aMin(u.hora)) < Math.abs(aMin(a) - aMin(u.hora)) ? h : a)) };
  }
  return alterna;
}
function renderRepetir() {
  const b = $('btn-repetir'), r = proximaRepetida();
  b.classList.toggle('hidden', !r);
  if (r) $('txt-repetir').textContent = `Repetir mi última cita • ${fechaObj(r.fecha).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' })}, ${hora12(r.hora)}`;
}

/* ---------- teclado en computadora ---------- */
function moverDia(n) {
  const hoy = ahora().fecha;
  let i = Math.round((fechaObj(estado.fecha) - fechaObj(hoy)) / 86400000) + n;
  i = Math.max(0, Math.min(CONFIG.diasVisibles - 1, i));
  const f = sumarDias(hoy, i);
  if (descansa(f) || f === estado.fecha) return;
  estado.fecha = f; estado.fechaElegida = true; estado.hora = ''; estado.franjaManual = false;
  vibrar(); renderDias(); renderHoras();
  $('carrusel-dias').querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function iniciarAtajos() {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (fotoAbierta() || !$('modal-overlay').classList.contains('hidden')) return;
    const t = e.target;
    if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    const p = estado.paso;
    if (p === 2 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      moverDia(e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -7 : 7);
    } else if (e.key === 'Enter' && t === document.body) {
      if (p === 0) irAPaso(1, ['¡VAMOS CON FRANK!', 'ELIGE TU SERVICIO']);
      else if (p === 1) irAPaso(2);
      else if (p === 2 && estado.hora) irAPaso(3);
    }
  });
}

/* ---------- ventanas que se cierran arrastrando hacia abajo (celular) ---------- */
function iniciarSheets() {
  const overlay = $('modal-overlay');
  let box = null, y0 = 0, dy = 0, activo = false;
  overlay.addEventListener('touchstart', (e) => {
    const b = e.target.closest('#modal-overlay > div');
    if (!b || e.touches.length !== 1 || e.target.closest('input, select, textarea') || b.scrollTop > 0) { box = null; return; }
    box = b; y0 = e.touches[0].clientY; dy = 0; activo = false;
  }, { passive: true });
  overlay.addEventListener('touchmove', (e) => {
    if (!box) return;
    const d = e.touches[0].clientY - y0;
    if (d > 8) activo = true;
    if (!activo) return;
    dy = Math.max(0, d);
    box.style.transition = 'none'; box.style.transform = `translateY(${dy}px)`;
    overlay.style.opacity = String(Math.max(0.3, 1 - dy / 400));
  }, { passive: true });
  const fin = () => {
    if (!box) return;
    const b = box; box = null;
    overlay.style.opacity = '';
    b.style.transition = 'transform .22s ease';
    if (activo && dy > 110) {
      b.style.transform = 'translateY(110%)';
      setTimeout(() => { b.style.transition = ''; b.style.transform = ''; cerrarModales(false); }, 200);
    } else { b.style.transform = ''; setTimeout(() => { b.style.transition = ''; }, 240); }
    activo = false; dy = 0;
  };
  overlay.addEventListener('touchend', fin); overlay.addEventListener('touchcancel', fin);
}

/* ---------- deslizar una cita: izquierda cancela, derecha reprograma ---------- */
function iniciarSwipeCitas() {
  const lista = $('lista-mis-citas');
  let card = null, x0 = 0, y0 = 0, dx = 0, id = null, lock = null, aviso = false;
  lista.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    card = e.target.closest('#lista-mis-citas > div');
    if (!card) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; lock = null; aviso = false;
    id = card.querySelector('[data-id]')?.dataset.id || null;
  });
  lista.addEventListener('pointermove', (e) => {
    if (!card) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (lock === null && (Math.abs(mx) > 10 || Math.abs(my) > 10)) {
      lock = Math.abs(mx) > Math.abs(my) * 1.4;
      if (lock) { try { card.setPointerCapture(e.pointerId); } catch (_) {} }
    }
    if (!lock) return;
    dx = Math.max(-140, Math.min(140, mx));
    card.style.transition = 'none'; card.style.transform = `translateX(${dx}px)`;
    const pasa = Math.abs(dx) > 90;
    card.style.borderColor = pasa ? (dx < 0 ? '#f87171' : '#d4af37') : '';
    if (pasa && !aviso) vibrar(10);
    aviso = pasa;
  });
  const soltar = () => {
    if (!card) return;
    const c = card, d = dx, i = id, fue = lock;
    card = null; lock = null; dx = 0; aviso = false;
    c.style.transition = ''; c.style.transform = ''; c.style.borderColor = '';
    if (fue && Math.abs(d) > 90 && i) (d < 0 ? cancelarCita(i) : reprogramarCita(i));
  };
  lista.addEventListener('pointerup', soltar); lista.addEventListener('pointercancel', soltar);
}

/* ---------- jalar hacia abajo para actualizar ---------- */
function iniciarPTR() {
  const ind = $('ptr');
  let y0 = 0, dy = 0, activo = false;
  document.addEventListener('touchstart', (e) => {
    activo = false;
    if (window.scrollY > 0 || e.touches.length !== 1 || ![0, 4, 5].includes(estado.paso) || e.target.closest('#modal-overlay, #lightbox, #slider-confirmar, #adm-grid-horas, input, select')) return;
    y0 = e.touches[0].clientY; dy = 0; activo = true;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!activo) return;
    const d = e.touches[0].clientY - y0;
    if (d <= 0) { ind.style.opacity = '0'; dy = 0; return; }
    dy = Math.min(120, d * 0.5);
    ind.style.transition = 'none'; ind.style.opacity = String(Math.min(1, dy / 50));
    ind.style.transform = `translateY(${dy - 20}px) rotate(${dy * 4}deg)`;
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    if (!activo) return;
    activo = false;
    ind.style.transition = 'transform .25s ease, opacity .25s ease';
    if (dy >= 55) {
      ind.style.transform = 'translateY(30px)';
      ind.innerHTML = '<span class="spinner-btn" style="margin:0"></span>';
      await nube.sincronizar();
      notificar('✅ Agenda actualizada');
      ind.innerHTML = '<i class="fa-solid fa-arrow-down"></i>';
    }
    ind.style.opacity = '0'; ind.style.transform = 'translateY(-60px)'; dy = 0;
  }, { passive: true });
}

/* ---------- visor de fotos: zoom con doble toque, pellizco o rueda ---------- */
const zoom = { s: 1, x: 0, y: 0 };
function aplicarZoom() {
  const img = $('lb-img');
  img.style.transform = zoom.s === 1 ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`;
  img.classList.toggle('zoom', zoom.s > 1);
}
function reiniciarZoom() { zoom.s = 1; zoom.x = zoom.y = 0; aplicarZoom(); }
function alternarZoom(cx, cy) {
  if (zoom.s > 1) return reiniciarZoom();
  const r = $('lb-img').getBoundingClientRect();
  zoom.s = 2.5; zoom.x = (cx - (r.left + r.width / 2)) * (1 - zoom.s); zoom.y = (cy - (r.top + r.height / 2)) * (1 - zoom.s);
  aplicarZoom();
}
function iniciarZoomFoto() {
  const img = $('lb-img'), ptr = new Map();
  let d0 = 0, s0 = 1, ult = 0, mov = 0, ultTactil = 0;
  img.addEventListener('pointerdown', (e) => {
    try { img.setPointerCapture(e.pointerId); } catch (_) {}
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); mov = 0;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; s0 = zoom.s; }
  });
  img.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    mov += Math.abs(dx) + Math.abs(dy); p.x = e.clientX; p.y = e.clientY;
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()];
      zoom.s = Math.max(1, Math.min(4, s0 * Math.hypot(a.x - b.x, a.y - b.y) / d0));
      if (zoom.s === 1) zoom.x = zoom.y = 0;
      aplicarZoom();
    } else if (zoom.s > 1) { zoom.x += dx; zoom.y += dy; aplicarZoom(); }
  });
  const fin = (e) => {
    const tap = ptr.size === 1 && mov < 8 && e.type === 'pointerup' && e.pointerType !== 'mouse';
    ptr.delete(e.pointerId);
    if (!tap) return;
    ultTactil = Date.now();
    if (ultTactil - ult < 300) { alternarZoom(e.clientX, e.clientY); ult = 0; } else ult = ultTactil;
  };
  img.addEventListener('pointerup', fin); img.addEventListener('pointercancel', fin);
  img.addEventListener('dblclick', (e) => { if (Date.now() - ultTactil > 600) alternarZoom(e.clientX, e.clientY); });
  $('lightbox').addEventListener('wheel', (e) => {
    if (!fotoAbierta()) return;
    e.preventDefault();
    zoom.s = Math.max(1, Math.min(4, zoom.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    if (zoom.s === 1) zoom.x = zoom.y = 0;
    aplicarZoom();
  }, { passive: false });
}

/* ---------- panel de Frank: arrastrar sobre horas para bloquear o liberar un rango ---------- */
function iniciarArrastreHoras() {
  const grid = $('adm-grid-horas');
  let arr = null;
  const celdaEn = (x, y) => document.elementFromPoint(x, y)?.closest('[data-accion="bloqueo"]');
  const limpiar = () => grid.querySelectorAll('.arrastrando').forEach((n) => n.classList.remove('arrastrando'));
  grid.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-accion="bloqueo"]');
    if (!b || b.disabled) return;
    arr = { accion: b.getAttribute('aria-pressed') === 'true' ? 'liberar' : 'bloquear', horas: new Set([b.dataset.hora]), activo: false, tactil: e.pointerType !== 'mouse', x: e.clientX, y: e.clientY, timer: null, b };
    if (arr.tactil) arr.timer = setTimeout(() => { if (arr) { arr.activo = true; vibrar(15); arr.b.classList.add('arrastrando'); } }, 350);
  });
  grid.addEventListener('pointermove', (e) => {
    if (!arr) return;
    const lejos = Math.hypot(e.clientX - arr.x, e.clientY - arr.y) > 8;
    if (!arr.activo && lejos) {
      if (arr.tactil) { clearTimeout(arr.timer); arr = null; return; }   // era para desplazar la página
      arr.activo = true; arr.b.classList.add('arrastrando');
    }
    if (!arr.activo) return;
    const c = celdaEn(e.clientX, e.clientY);
    if (c && !c.disabled && (c.getAttribute('aria-pressed') === 'true') === (arr.accion === 'liberar') && !arr.horas.has(c.dataset.hora)) {
      arr.horas.add(c.dataset.hora); c.classList.add('arrastrando'); vibrar(5);
    }
  });
  grid.addEventListener('touchmove', (e) => { if (arr?.activo) e.preventDefault(); }, { passive: false });
  const fin = () => {
    if (!arr) return;
    const a = arr; arr = null; clearTimeout(a.timer); limpiar();
    if (a.activo && a.horas.size > 1) {
      suprimirClic = true; setTimeout(() => { suprimirClic = false; }, 80);
      const f = estado.fechaAdmin, hs = [...a.horas].sort();
      accionAdmin(() => (a.accion === 'liberar' ? datos.liberar(f, hs) : datos.bloquear(f, hs)), `${hs.length} horarios ${a.accion === 'liberar' ? 'liberados' : 'bloqueados'}. ✅`);
    }
  };
  grid.addEventListener('pointerup', fin);
  grid.addEventListener('pointercancel', () => { if (arr) { clearTimeout(arr.timer); arr = null; limpiar(); } });
}

/* ---------- lista de espera (cliente) ---------- */
const esperaLocal = () => leer(ESPERA_KEY, []);
const enMiEspera = (f, h) => esperaLocal().includes(`${f}_${h}`);
function abrirEspera(hora) {
  estado.esperaHora = hora;
  const p = leer(CLIENTE_KEY, {});
  $('esp-nombre').value = p.nombre || ''; $('esp-tel').value = limpiarTel(p.telefono || '');
  $('espera-texto').textContent = `${fechaLegible(estado.fecha)} a las ${hora12(hora)} ya está apartado. Déjanos tu WhatsApp y, si se libera, Frank te avisa. 🔔`;
  abrirModal('modal-espera-box');
}
async function enviarEspera() {
  const cliente = $('esp-nombre').value.trim().replace(/\s+/g, ' '), telefono = limpiarTel($('esp-tel').value);
  if (cliente.length < 2) return notificar('Escribe tu nombre.', 'err');
  if (!telValido(telefono)) return notificar('Tu WhatsApp debe tener 10 dígitos válidos.', 'err');
  const fecha = estado.fecha, hora = estado.esperaHora;
  try {
    await nube.api('esperar', { cliente, telefono, fecha, hora });
    escribir(ESPERA_KEY, [...new Set([...esperaLocal(), `${fecha}_${hora}`])]);
    cerrarModales(); notificar('🔔 Listo. Si se libera, Frank te avisa por WhatsApp.'); renderHoras();
  } catch (e) {
    const msg = { LIBRE: 'Ese horario ya está libre. ¡Resérvalo! 🎉', BLOQUEADO: 'Frank no atiende a esa hora.', PASADO: 'Ese horario ya pasó.', LIMITE: 'Ya tienes 5 avisos activos.', DEMASIADAS: 'Muchas solicitudes. Intenta más tarde.' }[e.message];
    notificar(msg || 'No se pudo guardar. Intenta de nuevo.', 'err');
    if (e.message === 'LIBRE') { cerrarModales(); datos.sincronizar(); }
  }
}

/* ---------- tarjeta de cliente frecuente como imagen ---------- */
function cargarImg(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = encodeURI(src); }); }
async function compartirTarjeta() {
  const meta = CONFIG.metaLealtad, visitas = estado.visitas ?? 0, premio = visitas > 0 && visitas % meta === 0, sellos = premio ? meta : visitas % meta;
  const W = 1080, H = 620, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  try { await document.fonts.load('48px Anton'); } catch (_) {}
  const titulo = '"Anton", Impact, "Arial Narrow", sans-serif', cuerpo = '"Archivo", system-ui, sans-serif';
  g.fillStyle = '#090a0d'; g.fillRect(0, 0, W, H);
  const rg = g.createRadialGradient(W * 0.5, H * 0.1, 40, W * 0.5, H * 0.1, 700); rg.addColorStop(0, 'rgba(212,175,55,.28)'); rg.addColorStop(1, 'rgba(212,175,55,0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(212,175,55,.6)'; g.lineWidth = 4; g.strokeRect(20, 20, W - 40, H - 40);
  try {
    const logo = await cargarImg(CONFIG.logos[0]);
    g.save(); g.beginPath(); g.arc(150, 150, 80, 0, Math.PI * 2); g.clip(); g.drawImage(logo, 70, 70, 160, 160); g.restore();
    g.strokeStyle = '#d4af37'; g.lineWidth = 4; g.beginPath(); g.arc(150, 150, 80, 0, Math.PI * 2); g.stroke();
  } catch (_) {}
  g.fillStyle = '#fff'; g.font = `64px ${titulo}`; g.fillText('BARBER FRANKS', 270, 135);
  g.fillStyle = '#d4af37'; g.font = `700 24px ${cuerpo}`; g.fillText('TARJETA DE CLIENTE FRECUENTE', 272, 180);
  const nombre = (leer(CLIENTE_KEY, {}).nombre || '').trim();
  if (nombre) { g.fillStyle = '#d1d5db'; g.font = `600 30px ${cuerpo}`; g.fillText(nombre, 272, 225); }
  const r = 62, gap = (W - 160 - r * 2 * meta) / (meta - 1);
  for (let i = 0; i < meta; i++) {
    const cx = 80 + r + i * (2 * r + gap), cy = 400, lleno = i < sellos;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
    if (lleno) { const gr = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r); gr.addColorStop(0, '#f5d061'); gr.addColorStop(1, '#d4af37'); g.fillStyle = gr; g.fill(); }
    else { g.fillStyle = 'rgba(255,255,255,.04)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 3; g.setLineDash([8, 8]); g.stroke(); g.setLineDash([]); }
    g.lineWidth = 10; g.lineCap = 'round'; g.lineJoin = 'round';
    if (lleno) { g.strokeStyle = '#090a0d'; g.beginPath(); g.moveTo(cx - 24, cy + 2); g.lineTo(cx - 6, cy + 20); g.lineTo(cx + 26, cy - 18); g.stroke(); }
    else { g.fillStyle = i === meta - 1 ? '#d4af37' : 'rgba(255,255,255,.35)'; g.font = `32px ${titulo}`; g.textAlign = 'center'; g.fillText(i === meta - 1 ? 'PREMIO' : String(i + 1), cx, cy + 12); g.textAlign = 'left'; }
  }
  g.fillStyle = '#fff'; g.font = `44px ${titulo}`; g.fillText(premio ? '¡PREMIO LISTO!' : `${sellos} DE ${meta} VISITAS`, 80, 535);
  g.fillStyle = '#9ca3af'; g.font = `600 24px ${cuerpo}`; g.fillText(`Junta ${meta} visitas y gana arreglo de barba o cejas`, 80, 575);
  cv.toBlob(async (blob) => {
    if (!blob) return notificar('No se pudo crear la imagen.', 'err');
    const archivo = new File([blob], 'tarjeta-barber-franks.png', { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [archivo] })) { await navigator.share({ files: [archivo], title: 'Mi tarjeta Barber Franks' }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'tarjeta-barber-franks.png'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notificar('🖼️ Tarjeta guardada como imagen.');
  }, 'image/png');
}

/* Nuevo sello y premio */
function renderLealtadExtra() {
  const meta = CONFIG.metaLealtad, visitas = estado.visitas ?? 0, premio = visitas > 0 && visitas % meta === 0;
  $('lealtad-badge-premio').classList.toggle('premio-listo', premio);
  const wa = $('btn-premio-wa');
  wa.classList.toggle('hidden', !premio);
  if (premio) wa.href = urlWA(CONFIG.whatsapp, 'Hola Barber Franks 👋 ¡ya junté mis visitas! 🎉 Quiero reclamar mi premio (arreglo de barba o cejas) ✂️');
  if (!estado.listo || estado.visitas === undefined) return;
  const visto = leer('bf_visitas_vistas', null);
  if (visto === visitas) return;
  escribir('bf_visitas_vistas', visitas);
  if (visto !== null && visitas > visto && !premio) setTimeout(() => { lanzarConfeti(); notificar('✂️ ¡Nuevo sello en tu tarjeta!'); vibrar([15, 30, 15]); entradaEscalonada(estado.paso === 4 ? 4 : 0); }, 600);
}

/* ---------- panel de Frank ---------- */
const esperaLibre = (w) => !estado.ocupados.some((o) => o.fecha === w.fecha && o.hora === w.hora);
function tarjetaAdmin(c, conFecha) {
  let tel = String(c.telefono || '').replace(/\D/g, '');
  if (tel.length === 10) tel = '52' + tel;
  const vino = c.estado === 'asistio';
  const recordatorio = `Hola ${c.cliente} 👋, te recordamos tu cita en Barber Franks ✂️ el ${fechaLegible(c.fecha)} a las ${hora12(c.hora)}. Si no puedes asistir, avísanos por favor 🙏`;
  return `<div class="bg-[#13151b] border ${vino ? 'border-emerald-500/40' : 'border-[#232732]'} rounded-2xl p-3 space-y-2">
      <div class="min-w-0">
        <span class="text-[10px] font-extrabold text-[#d4af37]">${conFecha ? `${esc(fechaLegible(c.fecha))} • ` : ''}${hora12(c.hora)} • ${esc(c.codigo)} • ${Number(c.duracion)} min</span>
        <p class="text-xs font-bold text-white break-words">${esc(c.cliente)}</p>
        <p class="text-[11px] text-gray-400 break-words">${esc(textoServicio(c))} • $${Number(c.total)}</p>
        <p class="text-[11px] text-gray-400">${esc(c.telefono || 'Sin teléfono')}</p>
      </div>
      <div class="grid grid-cols-4 gap-1.5 text-[10px] font-bold">
        ${tel ? `<a href="${urlWA(tel, recordatorio)}" target="_blank" rel="noopener noreferrer" class="tactil py-1.5 rounded-xl bg-white/5 border border-white/10 text-center text-gray-200"><i class="fa-brands fa-whatsapp text-emerald-400 mr-1"></i>Recordar</a>
        <a href="tel:+${tel}" class="tactil py-1.5 rounded-xl bg-white/5 border border-white/10 text-center text-gray-200"><i class="fa-solid fa-phone text-[#d4af37] mr-1"></i>Llamar</a>` : `<span style="grid-column:span 2" class="py-1.5 rounded-xl border border-white/5 text-center text-gray-600">Sin teléfono</span>`}
        <button type="button" data-accion="asistio" data-id="${esc(c.id)}" class="tactil py-1.5 rounded-xl border ${vino ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'}">${vino ? '✓ Asistió' : 'Asistió'}</button>
        <button type="button" data-accion="quitar" data-id="${esc(c.id)}" class="tactil py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400">Quitar</button>
      </div></div>`;
}
function renderEspera() {
  const f = estado.fechaAdmin;
  const delDia = estado.espera.filter((w) => w.fecha === f).sort((a, b) => a.hora.localeCompare(b.hora));
  const otras = estado.espera.filter((w) => w.fecha !== f).sort((a, b) => (esperaLibre(b) - esperaLibre(a)) || (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const tarjeta = (w, conFecha) => {
    const libre = esperaLibre(w);
    const msg = `Hola ${w.cliente} 👋, se liberó el horario de las ${hora12(w.hora)} del ${fechaLegible(w.fecha)} en Barber Franks ✂️. ¿Lo quieres? Resérvalo aquí: ${location.origin}/`;
    return `<div class="bg-[#13151b] border ${libre ? 'border-[#d4af37]/60' : 'border-[#232732]'} rounded-2xl p-3 space-y-2">
      <div class="min-w-0">
        <span class="text-[10px] font-extrabold text-[#d4af37]">${conFecha ? `${esc(fechaLegible(w.fecha))} • ` : ''}${hora12(w.hora)} ${libre ? '• ¡SE LIBERÓ!' : '• sigue ocupado'}</span>
        <p class="text-xs font-bold text-white break-words">${esc(w.cliente)}</p>
        <p class="text-[11px] text-gray-400">${esc(w.telefono)}</p>
      </div>
      <div class="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
        <a href="${urlWA('52' + w.telefono, msg)}" target="_blank" rel="noopener noreferrer" class="tactil py-1.5 rounded-xl bg-white/5 border border-white/10 text-center text-gray-200"><i class="fa-brands fa-whatsapp text-emerald-400 mr-1"></i>Avisar por WhatsApp</a>
        <button type="button" data-accion="espera-quitar" data-id="${esc(w.id)}" class="tactil py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400">Quitar</button>
      </div></div>`;
  };
  const items = [...delDia.map((w) => tarjeta(w, false)), ...otras.map((w) => tarjeta(w, true))];
  $('adm-espera').innerHTML = items.length ? `<span class="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block mb-1.5">🔔 Lista de espera</span><div class="space-y-2">${items.join('')}</div>` : '';
}
function renderSemana() {
  if (estado.tabAdmin !== 'semana') return;
  const f = estado.fechaAdmin, dias = Array.from({ length: 7 }, (_, i) => sumarDias(f, i));
  const datosDia = dias.map((d) => {
    const cs = estado.agenda.filter((c) => c.fecha === d && c.estado !== 'cancelada');
    return { d, n: cs.length, total: cs.reduce((a, c) => a + (Number(c.total) || 0), 0) };
  });
  const max = Math.max(1, ...datosDia.map((x) => x.n));
  const nTot = datosDia.reduce((a, x) => a + x.n, 0), tTot = datosDia.reduce((a, x) => a + x.total, 0);
  $('adm-semana').innerHTML = `<div class="bg-[#d4af37]/10 border border-[#d4af37]/40 rounded-2xl p-3 text-center"><span class="text-[10px] font-extrabold uppercase tracking-wider text-[#d4af37] block">7 días desde ${esc(fechaLegible(f))}</span><p class="text-sm font-extrabold text-white mt-0.5">${nTot} ${nTot === 1 ? 'cita' : 'citas'} • $${tTot} estimado</p></div>`
    + datosDia.map((x) => `<button type="button" data-accion="semana-dia" data-fecha="${x.d}" class="tactil w-full text-left bg-[#13151b] border border-[#232732] rounded-2xl p-3">
      <span class="flex items-center justify-between gap-2"><span class="text-xs font-bold text-white">${esc(fechaLegible(x.d))}</span><span class="text-[11px] text-[#d4af37] font-extrabold">${x.n} ${x.n === 1 ? 'cita' : 'citas'} • $${x.total}</span></span>
      <span class="block h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden"><span class="block h-full rounded-full" style="width:${Math.round((x.n / max) * 100)}%;background:linear-gradient(90deg,#9a7b1c,#f5d061)"></span></span></button>`).join('');
}

/* ---------- app instalable, sin internet, compartir ---------- */
let promptInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalar = e; });
window.addEventListener('appinstalled', () => { promptInstalar = null; notificar('📲 ¡App instalada!'); });
function registrarApp() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  window.addEventListener('offline', () => barraRed(false));
  window.addEventListener('online', () => { barraRed(true); nube.sincronizar(); });
  if (!navigator.onLine) barraRed(false);
}
async function instalarApp() {
  if (!promptInstalar) return abrirModal('modal-instalar-box');
  promptInstalar.prompt();
  await promptInstalar.userChoice.catch(() => {});
  promptInstalar = null;
}
async function compartirSitio() {
  const info = { title: 'Barber Franks', text: 'Reserva tu corte con Frank en línea.', url: location.origin + '/' };
  try {
    if (navigator.share) return await navigator.share(info);
    await navigator.clipboard.writeText(info.url);
    notificar('🔗 Enlace copiado.');
  } catch (e) { if (e.name !== 'AbortError') notificar('No se pudo compartir.', 'err'); }
}

/* ---------- visor de fotos ---------- */
const lb = { i: 0 };
function mostrarFoto(dir = 0) {
  const f = CONFIG.galeria, img = $('lb-img');
  reiniciarZoom();
  lb.i = (lb.i + dir + f.length) % f.length;
  img.src = encodeURI(f[lb.i]); img.alt = `Corte ${lb.i + 1} de Barber Franks`;
  $('lb-cont').textContent = `${lb.i + 1} / ${f.length}`;
  if (!sinMovimiento()) img.animate([{ opacity: 0, transform: `translateX(${dir * 40}px)` }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
}
function abrirFoto(i) {
  if (!CONFIG.galeria.length) return;
  lb.i = i % CONFIG.galeria.length;
  const solo = CONFIG.galeria.length < 2;
  document.querySelectorAll('.lb-prev, .lb-next').forEach((b) => { b.style.display = solo ? 'none' : ''; });
  $('lightbox').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  mostrarFoto(0);
  $('lightbox').querySelector('.lb-x').focus();
}
function cerrarFoto() { $('lightbox').classList.add('hidden'); document.body.style.overflow = ''; reiniciarZoom(); }
const fotoAbierta = () => !$('lightbox').classList.contains('hidden');

function leer(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch (_) { return def; } }
function escribir(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
function nuevoId() {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');
}

/* Teléfono: solo 10 dígitos (se quita +52 si el teléfono lo autocompleta) */
function limpiarTel(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('521')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('52')) d = d.slice(2);
  return d.slice(0, 10);
}
const telValido = (t) => /^[2-9]\d{9}$/.test(t) && !/^(\d)\1{9}$/.test(t);
function avisoTelefono(forzar) {
  const inp = $('inp-telefono'), ayuda = $('ayuda-telefono');
  const t = limpiarTel(inp.value);
  if (inp.value !== t) inp.value = t;
  let txt = '', color = '', borde = '';
  if (t.length === 10 && telValido(t)) { txt = '✓ Número correcto'; color = borde = '#34d399'; }
  else if (t.length === 10) { txt = 'Revisa el número: no parece válido.'; color = borde = '#f87171'; }
  else if (t.length || forzar) {
    const f = 10 - t.length;
    txt = t.length ? `Faltan ${f} ${f === 1 ? 'dígito' : 'dígitos'} (son 10 en total).` : 'Escribe tu WhatsApp a 10 dígitos.';
    color = forzar ? '#f87171' : '#fbbf24'; borde = forzar ? '#f87171' : '';
  }
  ayuda.textContent = txt; ayuda.style.color = color; inp.style.borderColor = borde;
}

/* Hora de la barbería, aunque el teléfono del cliente esté en otra zona */
function ahora() {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const fechaObj = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12); };
function sumarDias(iso, n) {
  const d = fechaObj(iso); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}
const descansa = (iso) => CONFIG.diasDescanso.includes(fechaObj(iso).getDay());
const fechaLegible = (iso) => fechaObj(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
function hora12(hhmm) {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3, 5)} ${h >= 12 ? 'PM' : 'AM'}`;
}
const yaPaso = (c) => { const a = ahora(); return c.fecha < a.fecha || (c.fecha === a.fecha && aMin(c.hora) + (c.duracion || 30) <= a.min); };

/* ---------- servicios y horarios ---------- */
const elegidos = () => CONFIG.servicios.filter((s) => estado.servicios.includes(s.id));
const duracion = () => elegidos().reduce((a, s) => a + s.min, 0);
const total = () => elegidos().reduce((a, s) => a + s.precio, 0);

function turnosDelDia() {
  const t = [];
  for (let m = CONFIG.horaInicio * 60; m < CONFIG.horaFin * 60; m += CONFIG.intervaloMin) t.push(aHora(m));
  return t;
}
function bloquesDe(hora, min) {
  const n = Math.max(1, Math.ceil(min / CONFIG.intervaloMin));
  return Array.from({ length: n }, (_, i) => aHora(aMin(hora) + i * CONFIG.intervaloMin));
}
const ocupadosDe = (fecha) => new Set(estado.ocupados.filter((o) => o.fecha === fecha).map((o) => o.hora));
function disponible(fecha, hora, min, ocup = ocupadosDe(fecha)) {
  if (!estado.listo || descansa(fecha)) return false;
  const a = ahora();
  if (fecha < a.fecha) return false;
  if (fecha === a.fecha && aMin(hora) <= a.min + CONFIG.margenMin) return false;
  if (aMin(hora) + min > CONFIG.horaFin * 60) return false;
  return bloquesDe(hora, min).every((b) => !ocup.has(b));
}
function libresDe(fecha, min) {
  const ocup = ocupadosDe(fecha);
  return turnosDelDia().filter((h) => disponible(fecha, h, min, ocup));
}

/* =========================================================================
   DATOS: función de Vercel (/api/agenda) + Upstash Redis
   ========================================================================= */
const nube = {
  token: (() => { try { return sessionStorage.getItem('bf_tk'); } catch (_) { return null; } })(),
  seq: 0,
  fallos: 0,
  authAdmin: { currentUser: null },
  async api(op, datos = {}) {
    const r = await fetch('/api/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, token: this.token || undefined, ...datos }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'ERROR');
    return j;
  },
  ids() { return leer(IDS_KEY, []); },
  conocidas: null, espConocidas: null, tick: 0,
  /* Frank: avisa con sonido cuando entra una cita nueva o alguien se apunta en la lista de espera */
  detectarNuevas(r) {
    const esp = r.espera || [];
    if (this.conocidas) {
      const nuevas = r.agenda.filter((c) => !this.conocidas.has(c.id) && c.estado === 'confirmada');
      const nuevasEsp = esp.filter((w) => !this.espConocidas.has(w.id));
      if (nuevas.length || nuevasEsp.length) {
        pitido(); vibrar([30, 50, 30]);
        notificar(nuevas.length
          ? `🔔 Nueva cita: ${nuevas[0].cliente}, ${hora12(nuevas[0].hora)} (${fechaLegible(nuevas[0].fecha)})${nuevas.length > 1 ? ` y ${nuevas.length - 1} más` : ''}`
          : `🔔 ${nuevasEsp[0].cliente} se apuntó en la lista de espera`);
      }
    }
    this.conocidas = new Set(r.agenda.map((c) => c.id)); this.espConocidas = new Set(esp.map((w) => w.id));
  },
  async cargar() {
    await this.sincronizar();
    /* Frank con el panel abierto se actualiza cada 20 s; los clientes cada 60 s */
    setInterval(() => { if (document.hidden) return; this.tick++; if (this.token || this.tick % 3 === 0) this.sincronizar(); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.sincronizar(); });
  },
  async sincronizar() {
    const mi = ++this.seq;
    try {
      const r = await this.api('estado', { desde: sumarDias(ahora().fecha, -1), ids: this.ids(), vinculos: leer(VINC_KEY, []) });
      if (mi !== this.seq) return;   // llegó antes una respuesta más nueva
      if (this.token && !r.admin) {
        this.guardarToken(null); this.authAdmin.currentUser = null; estado.agenda = [];
        if (estado.paso === 5) { notificar('Sesión de Frank cerrada. Entra de nuevo.', 'err'); irAPaso(0); return; }
      }
      estado.ocupados = r.ocupados;
      estado.citas = r.citas;
      if (r.agenda) { estado.agenda = r.agenda; estado.espera = r.espera || []; this.detectarNuevas(r); }
      if (r.admin) this.authAdmin.currentUser = { uid: 'admin' };
      estado.visitas = r.visitas;
      if (r.vinculosOk) escribir(VINC_KEY, r.vinculosOk);
      estado.listo = true; estado.falloNube = false; this.fallos = 0;
      refrescar();
    } catch (e) {
      if (e.message === 'NO_ADMIN' && this.token) { this.guardarToken(null); this.authAdmin.currentUser = null; }
      /* ya con horarios cargados, avisa hasta el tercer fallo seguido */
      else if (!estado.falloNube && (++this.fallos >= 3 || !estado.listo)) fallo(e);
    }
  },
  async crear(cita, reemplaza) {
    await this.api('crear', { cita, reemplaza: reemplaza || undefined });
    escribir(IDS_KEY, [...new Set([...this.ids(), cita.id])]);
    if (!estado.citas.some((c) => c.id === cita.id)) estado.citas = [...estado.citas, cita];
    this.sincronizar();
  },
  async vincular(telefono, codigo) {
    const r = await this.api('estado', { desde: sumarDias(ahora().fecha, -1), ids: this.ids(), vinculos: [...leer(VINC_KEY, []), { telefono, codigo }], vincular: true });
    if (!r.vinculosOk.some((v) => v.telefono === telefono && v.codigo === codigo)) throw new Error('NO_ENCONTRADO');
    escribir(VINC_KEY, r.vinculosOk);
    await this.sincronizar();
  },
  async cambiarEstado(cita, nuevo, comoAdmin) {
    await this.api('estado-cita', { id: cita.id, estado: nuevo });
    await this.sincronizar();
  },
  async bloquear(fecha, horas) { await this.api('bloquear', { fecha, horas }); await this.sincronizar(); },
  async liberar(fecha, horas) { await this.api('liberar', { fecha, horas }); await this.sincronizar(); },
  guardarToken(t) { this.token = t; try { t ? sessionStorage.setItem('bf_tk', t) : sessionStorage.removeItem('bf_tk'); } catch (_) {} },
  async entrarAdmin(clave) {
    const j = await this.api('login', { clave, token: undefined });
    this.guardarToken(j.token);
    this.authAdmin.currentUser = { uid: 'admin' };
    await this.sincronizar();
  },
  salirAdmin() { this.guardarToken(null); this.authAdmin.currentUser = null; estado.agenda = []; estado.espera = []; this.conocidas = null; this.espConocidas = null; }
};
const datos = nube;

function fallo(e) {
  console.error(e);
  estado.falloNube = true; estado.listo = false;
  refrescar();
  notificar('Sin conexión con la agenda. Reserva por WhatsApp.', 'err');
}

/* =========================================================================
   NAVEGACIÓN
   ========================================================================= */
let timerCortina = null;
function barrer(titulo, sub, medio) {
  const c = $('cortina-barrido');
  if (sinMovimiento() || !c.animate) return medio();
  $('cortina-titulo').textContent = titulo;
  $('cortina-sub').textContent = sub;
  c.style.pointerEvents = 'auto';
  c.animate([
    { transform: 'translateX(105%)' },
    { transform: 'translateX(0%)', offset: 0.42 },
    { transform: 'translateX(0%)', offset: 0.62 },
    { transform: 'translateX(-105%)' }
  ], { duration: 780, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }).onfinish = () => { c.style.pointerEvents = 'none'; };
  timerCortina = setTimeout(medio, 330);
}

function irAPaso(num, cortina) {
  vibrar();
  clearTimeout(timerCortina);
  if ((num === 2 || num === 3) && !estado.servicios.length) { notificar('Elige al menos un servicio.', 'err'); num = 1; }
  if (num === 3 && !(estado.hora && disponible(estado.fecha, estado.hora, duracion()))) num = 2;
  const activar = () => {
    if (estado.paso === 5 && num !== 5) nube.salirAdmin();
    if (num === 0 || num === 4 || num === 5) estado.reprogramarId = null;   // salió del cambio de horario sin confirmar: la cita vieja se queda
    estado.paso = num;
    document.querySelectorAll('.vista-paso').forEach((s) => s.classList.toggle('activa', s.id === `paso-${num}`));
    $('barra-progreso-top').style.width = ['15%', '40%', '68%', '90%', '100%', '100%'][num];
    [['nav-inicio', num === 0], ['nav-reservar', num >= 1 && num <= 3], ['nav-citas', num === 4]].forEach(([id, on]) => {
      $(id).classList.toggle('text-[#d4af37]', on);
      $(id).classList.toggle('text-gray-400', !on);
      if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current');
    });
    if (num === 2) ajustarFecha();
    if (num === 4) $('flip-pase').classList.remove('volteado');
    posicionarNav();
    refrescar();
    window.scrollTo(0, 0);
    entradaEscalonada(num);
  };
  cortina ? barrer(cortina[0], cortina[1], activar) : activar();
}

function ajustarFecha() {
  const hoy = ahora().fecha;
  if (estado.fecha && estado.fecha < hoy) { estado.fecha = ''; estado.fechaElegida = false; }
  if (estado.fechaElegida) return;
  estado.fecha = hoy;
  if (!estado.listo) return;
  for (let i = 0; i < CONFIG.diasVisibles; i++) {
    const f = sumarDias(hoy, i);
    if (libresDe(f, duracion() || 30).length) { estado.fecha = f; break; }
  }
}

function refrescar() {
  renderEstadoVivo();
  renderLealtad();
  renderLealtadExtra();
  renderRepetir();
  renderBadge();
  if (estado.paso === 1) renderServicios();
  if (estado.paso === 2) { ajustarFecha(); renderResumen(); renderDias(); renderHoras(); }
  if (estado.paso === 3) renderRevision();
  if (estado.paso === 4) renderCitas();
  if (estado.paso === 5) renderAdmin();
  pintarPills();
}

/* =========================================================================
   VISTAS
   ========================================================================= */
function renderEstadoVivo() {
  const a = ahora();
  const abre = CONFIG.horaInicio * 60, cierra = CONFIG.horaFin * 60;
  const libres = libresDe(a.fecha, 30).length;
  const abierto = !descansa(a.fecha) && a.min >= abre && a.min < cierra;
  let txt;
  if (estado.falloNube) txt = 'Reserva por WhatsApp';
  else if (!estado.listo) txt = 'Consultando agenda…';
  else if (descansa(a.fecha)) txt = 'Hoy descansamos • Reserva otro día';
  else if (a.min >= cierra) txt = 'Cerrado • Reserva para mañana';
  else if (a.min < abre) txt = `Cerrado • Abrimos a las ${hora12(aHora(abre))}`;
  else txt = libres ? `Abierto • ${libres} turnos hoy` : 'Abierto • Agenda llena hoy';
  $('estado-vivo-barber').textContent = txt;
  $('punto-vivo').className = `w-1.5 h-1.5 rounded-full ${abierto ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500'}`;
}

function renderServicios() {
  $('lista-servicios').innerHTML = CONFIG.servicios.map((s) => {
    const on = estado.servicios.includes(s.id);
    return `<button type="button" data-accion="servicio" data-id="${s.id}" aria-pressed="${on}"
      class="tactil w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${on ? 'bg-[#d4af37]/15 border-[#d4af37] shadow-md' : 'bg-[#13151b] border-[#232732] hover:border-white/20'}">
      <span class="min-w-0 block">
        <span class="flex items-center gap-2 flex-wrap"><span class="font-bold text-sm text-white">${s.nombre}</span>${s.tag ? `<span class="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#d4af37] text-black">${s.tag}</span>` : ''}</span>
        <span class="block text-[11px] text-gray-400 mt-0.5">${s.desc}</span>
      </span>
      <span class="shrink-0 flex items-center gap-2.5">
        <span class="text-right block"><span class="font-extrabold text-sm text-[#d4af37] block">$${s.precio}</span><span class="text-[10px] text-gray-500">${s.min} min</span></span>
        <span class="w-6 h-6 rounded-full flex items-center justify-center border ${on ? 'bg-[#d4af37] border-[#d4af37] text-black' : 'border-white/20 text-transparent'}"><i class="fa-solid fa-check text-[10px]"></i></span>
      </span></button>`;
  }).join('');
  const n = elegidos().length;
  $('btn-paso1-continuar').disabled = !n;
  $('txt-btn-paso1').textContent = n ? `Continuar • $${total()} • ${duracion()} min` : 'Elige un servicio';
}

function renderResumen() {
  $('resumen-p2-serv').textContent = `${estado.reprogramarId ? 'Cambiando horario • ' : ''}${elegidos().map((s) => s.nombre).join(' + ')} • ${duracion()} min`;
}

const DIAS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
function htmlDias(seleccion, accion, bloquearDescanso) {
  const hoy = ahora().fecha;
  /* Huecos al inicio para que en computadora cada día caiga en su columna (DOM a SÁB). En celular no se ven */
  const relleno = '<span class="dia-vacio" aria-hidden="true"></span>'.repeat(fechaObj(hoy).getDay());
  return relleno + Array.from({ length: CONFIG.diasVisibles }, (_, i) => {
    const iso = sumarDias(hoy, i), d = fechaObj(iso), sel = iso === seleccion, off = bloquearDescanso && descansa(iso);
    const libres = accion === 'dia' && estado.listo && !descansa(iso) ? libresDe(iso, duracion() || 30).length : -1;
    const punto = libres < 0 ? '' : `<span aria-hidden="true" style="width:5px;height:5px;border-radius:50%;margin-top:3px;background:${libres > 8 ? '#34d399' : libres > 0 ? '#fbbf24' : '#f87171'}"></span>`;
    return `<button type="button" data-accion="${accion}" data-fecha="${iso}" aria-pressed="${sel}" aria-label="${fechaLegible(iso)}" ${off ? 'disabled' : ''}
      class="tactil shrink-0 w-14 py-2.5 rounded-2xl border flex flex-col items-center ${sel ? 'bg-[#d4af37] border-[#d4af37] text-black font-extrabold shadow-lg' : 'bg-[#13151b] border-[#232732] text-gray-300'} ${off ? 'opacity-30' : ''}">
      <span class="text-[9px] tracking-wider ${sel ? 'text-black/75' : 'text-gray-500'}">${i === 0 ? 'HOY' : DIAS[d.getDay()]}</span>
      <span class="text-base font-extrabold mt-0.5">${d.getDate()}</span>${punto}</button>`;
  }).join('');
}
function pintarCarrusel(id, html) {
  const c = $(id), x = c.scrollLeft;
  c.innerHTML = html;
  c.scrollLeft = x;
}
function renderDias() {
  /* Los 30 días pueden cruzar de mes: se muestra el rango completo */
  const hoy = ahora().fecha, ini = fechaObj(hoy), fin = fechaObj(sumarDias(hoy, CONFIG.diasVisibles - 1));
  const mes = (d, anio) => d.toLocaleDateString('es-MX', anio ? { month: 'long', year: 'numeric' } : { month: 'long' });
  $('etiqueta-mes').textContent = ini.getMonth() === fin.getMonth() && ini.getFullYear() === fin.getFullYear()
    ? mes(ini, true) : `${mes(ini, ini.getFullYear() !== fin.getFullYear())} – ${mes(fin, true)}`;
  pintarCarrusel('carrusel-dias', htmlDias(estado.fecha, 'dia', true));
}

function renderHoras() {
  if (!estado.listo && !estado.falloNube) {
    const sk = (n) => '<div class="esqueleto"></div>'.repeat(n);
    $('horas-manana').innerHTML = sk(6); $('horas-tarde').innerHTML = sk(9);
    ['horas-manana', 'horas-tarde'].forEach((id) => $(id).classList.remove('cargando'));
    $('cuenta-manana').textContent = $('cuenta-tarde').textContent = '';
    $('btn-paso2-continuar').disabled = true;
    $('pie-seleccion-hora').textContent = 'Consultando horarios…';
    return;
  }
  const min = duracion(), ocup = ocupadosDe(estado.fecha), a = ahora();
  if (estado.hora && !disponible(estado.fecha, estado.hora, min, ocup)) estado.hora = '';
  const delDia = estado.ocupados.filter((o) => o.fecha === estado.fecha);
  const conCita = new Set(delDia.filter((o) => o.tipo === 'cita').map((o) => o.hora)), bloq = new Set(delDia.filter((o) => o.tipo === 'bloqueo').map((o) => o.hora));
  const futuro = (h) => !descansa(estado.fecha) && estado.fecha >= a.fecha && !(estado.fecha === a.fecha && aMin(h) <= a.min + CONFIG.margenMin);
  const grupos = ['', ''], libres = [0, 0];
  turnosDelDia().forEach((h) => {
    const ok = disponible(estado.fecha, h, min, ocup), sel = estado.hora === h, g = aMin(h) < 720 ? 0 : 1;
    if (ok) libres[g]++;
    if (estado.soloLibres && !ok) return;
    /* Ocupado por otro cliente: se puede pedir que avisen si se libera */
    if (!ok && estado.listo && conCita.has(h) && !bloq.has(h) && futuro(h)) {
      const ya = enMiEspera(estado.fecha, h);
      grupos[g] += `<button type="button" data-accion="espera" data-hora="${h}" aria-label="${hora12(h)} ocupado. ${ya ? 'Ya te avisaremos si se libera' : 'Avísame si se libera'}"
        class="tactil hora-espera py-2.5 rounded-xl border text-xs font-extrabold bg-white/[0.02] border-white/10 ${ya ? 'text-[#d4af37]' : 'text-gray-500'}"><i class="fa-${ya ? 'solid' : 'regular'} fa-bell mr-1 text-[10px]"></i>${hora12(h)}</button>`;
      return;
    }
    grupos[g] += `<button type="button" data-accion="hora" data-hora="${h}" ${ok ? '' : 'disabled'} aria-pressed="${sel}"
      class="tactil py-2.5 rounded-xl border text-xs font-extrabold ${!ok ? 'bg-white/[0.02] border-white/5 text-gray-600 line-through cursor-not-allowed' : sel ? 'bg-[#d4af37] border-[#d4af37] text-black shadow-md' : 'bg-[#13151b] border-[#232732] text-white hover:border-[#d4af37]/60'}">${hora12(h)}</button>`;
  });
  const vacio = (t) => `<p class="col-span-3 text-[11px] text-gray-500">Sin turnos libres en la ${t}</p>`;
  $('horas-manana').innerHTML = grupos[0] || vacio('mañana');
  $('horas-tarde').innerHTML = grupos[1] || vacio('tarde');
  ['horas-manana', 'horas-tarde'].forEach((id) => $(id).classList.remove('cargando'));
  const total = libres[0] + libres[1];
  $('cuenta-manana').textContent = libres[0] ? `· ${libres[0]}` : ''; $('cuenta-tarde').textContent = libres[1] ? `· ${libres[1]}` : '';
  if (!estado.franjaManual) estado.franja = estado.hora ? (aMin(estado.hora) < 720 ? 'manana' : 'tarde') : libres[0] ? 'manana' : libres[1] ? 'tarde' : 'manana';
  $('grupo-manana').classList.toggle('franja-oculta', estado.franja !== 'manana');
  $('grupo-tarde').classList.toggle('franja-oculta', estado.franja !== 'tarde');
  marcarTab($('tabs-franja'), estado.franja, 'franja');
  $('btn-paso2-continuar').disabled = !estado.hora;
  $('pie-seleccion-hora').textContent = estado.falloNube ? 'Sin conexión. Escríbenos por WhatsApp.'
    : estado.hora ? `${fechaLegible(estado.fecha)} • ${hora12(estado.hora)} a ${hora12(aHora(aMin(estado.hora) + min))}`
    : total ? `Toca un horario disponible • quedan ${total} ${total === 1 ? 'turno' : 'turnos'}` : `No hay espacio de ${min} min este día. Prueba otro.`;
}

function renderRevision() {
  if (!estado.hora) return;
  $('rev-hora-grande').textContent = hora12(estado.hora);
  $('rev-fecha-larga').textContent = fechaLegible(estado.fecha);
  $('rev-servicios').textContent = elegidos().map((s) => s.nombre).join(' + ');
  $('rev-duracion').textContent = `${duracion()} min`;
  animarNumero($('rev-total'), total(), '$');
  $('chips-estilo').innerHTML = CONFIG.estilos.map((e) => {
    const on = estado.estilos.includes(e);
    return `<button type="button" data-accion="estilo" data-estilo="${e}" aria-pressed="${on}" class="tactil px-2.5 py-1 rounded-full text-[11px] font-semibold border ${on ? 'bg-[#d4af37] border-[#d4af37] text-black font-bold' : 'bg-[#13151b] border-[#232732] text-gray-300'}">${e}</button>`;
  }).join('');
  const p = leer(CLIENTE_KEY, null);
  const mostrar = !!(p && p.nombre && !$('inp-nombre').value.trim());
  if (mostrar) $('nombre-frecuente').textContent = p.nombre;
  $('banner-cliente-frecuente').classList.toggle('hidden', !mostrar);
}

/* ---------- confirmar ---------- */
const TEXTO_SLIDER = 'Desliza para confirmar';
async function confirmarReserva() {
  if (estado.enviando) return false;
  const nombre = $('inp-nombre').value.trim().replace(/\s+/g, ' ');
  const telefono = limpiarTel($('inp-telefono').value);
  const error = (msg, campo) => { vibrar([20, 40, 20]); notificar(msg, 'err'); if (campo) { $(campo).focus(); sacudir($(campo)); } return false; };
  if (nombre.length < 2) return error('Escribe tu nombre.', 'inp-nombre');
  if (!telValido(telefono)) { avisoTelefono(true); return error('Tu WhatsApp debe tener 10 dígitos y ser un número válido.', 'inp-telefono'); }
  if (!estado.hora) return error('Selecciona un horario.');

  estado.enviando = true;
  $('txt-btn-confirmar').textContent = 'Confirmando…';
  /* Si el intento anterior se cortó sin saber si se guardó, se reintenta con el mismo id para no duplicar */
  const p = estado.pendiente;
  const id = p && p.fecha === estado.fecha && p.hora === estado.hora ? p.id : nuevoId();
  estado.pendiente = { id, fecha: estado.fecha, hora: estado.hora };
  const cita = {
    id, codigo: 'BF-' + id.slice(0, 5), cliente: nombre, telefono,
    fecha: estado.fecha, hora: estado.hora,
    servicios: elegidos().map((s) => s.nombre), estilos: [...estado.estilos],
    total: total(), duracion: duracion(), bloques: bloquesDe(estado.hora, duracion()),
    estado: 'confirmada', creadoEn: Date.now()
  };
  try {
    estado.paseId = id;
    await datos.crear(cita, estado.reprogramarId);
    escribir(CLIENTE_KEY, { nombre, telefono });
    escribir(ULTIMA_KEY, { servicios: [...estado.servicios], fecha: cita.fecha, hora: cita.hora });
    estado.hora = ''; estado.estilos = []; estado.fechaElegida = false;
    estado.pendiente = null; estado.reprogramarId = null;
    vibrar([20, 35, 30]);
    irAPaso(4, ['¡CITA APARTADA!', 'BARBER FRANKS']);
    setTimeout(lanzarConfeti, 450);
    return true;
  } catch (e) {
    estado.paseId = null;
    if (['OCUPADO', 'PASADO', 'LIMITE', 'DATOS', 'DEMASIADAS'].includes(e.message)) estado.pendiente = null;   // el servidor respondió que no: el próximo intento es nuevo
    if (e.message === 'OCUPADO' || e.message === 'PASADO') { notificar(e.message === 'OCUPADO' ? 'Ese horario se acaba de ocupar. Elige otro.' : 'Ese horario ya pasó. Elige otro.', 'err'); estado.hora = ''; datos.sincronizar(); irAPaso(2); }
    else if (e.message === 'LIMITE') notificar('Ya tienes 3 citas próximas con ese teléfono. Cancela una o escríbenos por WhatsApp.', 'err');
    else if (e.message === 'DEMASIADAS') notificar('Se hicieron muchas citas desde esta conexión. Escríbenos por WhatsApp.', 'err');
    else { console.error(e); notificar('No se pudo confirmar. Revisa tu conexión o usa WhatsApp.', 'err'); }
    return false;
  } finally {
    estado.enviando = false;
    $('txt-btn-confirmar').textContent = TEXTO_SLIDER;
  }
}

/* ---------- pase, citas y lealtad ---------- */
const vigentes = () => estado.citas.filter((c) => c.estado === 'confirmada' && !yaPaso(c) && !estado.ocultas.has(c.id)).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
const citaPase = () => { const v = vigentes(); return v.find((c) => c.id === estado.paseId) || v[0] || null; };
const textoServicio = (c) => c.servicios.join(' + ') + (c.estilos?.length ? ` (${c.estilos.join(', ')})` : '');
const textoCita = (c) => `• 🔖 Código: ${c.codigo}\n• 👤 Cliente: ${c.cliente}\n• 📱 Teléfono: ${c.telefono}\n• 📅 Fecha: ${fechaLegible(c.fecha)}\n• 🕐 Hora: ${hora12(c.hora)}\n• ✂️ Servicio: ${textoServicio(c)}\n• Total: $${c.total}`;
const urlWA = (numero, msg) => `https://wa.me/${numero}?text=${encodeURIComponent(msg)}`;

let qrActual = '';
function pintarQR(c) {
  const texto = `BARBER FRANKS ${c.codigo}\n${c.fecha} ${c.hora}\n${c.servicios.join(' + ')}`;
  if (texto === qrActual) return;
  const cont = $('contenedor-qr');
  if (typeof qrcode !== 'function') { cont.classList.add('hidden'); return; }
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  const q = qrcode(0, 'M'); q.addData(texto); q.make();
  cont.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  qrActual = texto;
}

function renderCitas() {
  const c = citaPase();
  $('bloque-ticket-activo').classList.toggle('hidden', !c);
  if (c) {
    $('tk-estado').textContent = 'Cita agendada';
    $('tk-titulo').textContent = '¡LISTO,';
    $('tk-aviso').textContent = `${cuentaRegresiva(c)}. Toca el ícono QR para ver tu pase.`;
    $('tk-nombre-titulo').textContent = c.cliente.split(' ')[0].toUpperCase();
    $('tk-codigo').textContent = $('tk-codigo-qr').textContent = c.codigo;
    $('tk-hora').textContent = hora12(c.hora);
    $('tk-fecha').textContent = fechaLegible(c.fecha);
    $('tk-detalle').textContent = `${textoServicio(c)} • $${c.total}`;
    $('tk-link-wa').href = urlWA(CONFIG.whatsapp, `Hola Barber Franks 👋, confirmo mi cita:\n${textoCita(c)}`);
    pintarQR(c);
  }
  const v = vigentes();
  $('lista-mis-citas').innerHTML = v.length ? v.map((x) => `
    <div class="bg-[#13151b] border ${c && x.id === c.id ? 'border-[#d4af37]/60' : 'border-[#232732]'} rounded-2xl p-3 flex items-center justify-between gap-2">
      <button type="button" data-accion="ver-pase" data-id="${esc(x.id)}" class="min-w-0 text-left flex-1">
        <span class="text-[10px] font-mono font-bold text-[#d4af37] block">${esc(x.codigo)} • ${hora12(x.hora)}</span>
        <span class="text-xs font-bold text-white block truncate">${fechaLegible(x.fecha)}</span>
        <span class="text-[11px] text-gray-400 block truncate">${esc(x.servicios.join(' + '))} • $${Number(x.total)}</span>
      </button>
      <div class="shrink-0 flex flex-col gap-1.5">
        <button type="button" data-accion="reprogramar" data-id="${esc(x.id)}" class="tactil px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10 text-gray-200 text-[10px] font-bold">Reprogramar</button>
        <button type="button" data-accion="cancelar" data-id="${esc(x.id)}" class="tactil px-2.5 py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-[10px] font-bold">Cancelar</button>
      </div>
    </div>`).join('')
    : `<p class="text-center text-xs text-gray-500 py-6 bg-[#13151b] rounded-2xl border border-[#232732]">No tienes citas próximas.</p>`;
  const hist = estado.citas.filter((x) => !estado.ocultas.has(x.id) && !v.includes(x)).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
  const insignia = (x) => x.estado === 'asistio' ? ['bg-emerald-500/10 border-emerald-500/30 text-emerald-300', 'fa-circle-check', 'Asistió']
    : x.estado === 'cancelada' ? ['bg-red-500/10 border-red-500/30 text-red-400', 'fa-ban', 'Cancelada'] : ['bg-white/5 border-white/10 text-gray-400', 'fa-clock', 'Ya pasó'];
  $('lista-historial').innerHTML = hist.length ? hist.map((x) => { const [cl, ic, tx] = insignia(x); return `
    <div class="bg-[#13151b] border border-[#232732] rounded-2xl p-3 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <span class="text-[10px] font-mono font-bold text-[#d4af37] block">${esc(x.codigo)} • ${hora12(x.hora)}</span>
        <span class="text-xs font-bold text-white block truncate">${fechaLegible(x.fecha)}</span>
        <span class="text-[11px] text-gray-400 block truncate">${esc(x.servicios.join(' + '))} • $${Number(x.total)}</span>
      </div>
      <span class="shrink-0 px-2.5 py-1 rounded-full border text-[10px] font-extrabold ${cl}"><i class="fa-solid ${ic} mr-1"></i>${tx}</span>
    </div>`; }).join('')
    : `<p class="text-center text-xs text-gray-500 py-6 bg-[#13151b] rounded-2xl border border-[#232732]">Aquí verás tus citas pasadas.</p>`;
  $('cuenta-proximas').textContent = v.length ? `· ${v.length}` : ''; $('cuenta-historial').textContent = hist.length ? `· ${hist.length}` : '';
  $('lista-mis-citas').classList.toggle('hidden', estado.tabCitas !== 'proximas');
  $('lista-historial').classList.toggle('hidden', estado.tabCitas !== 'historial');
  $('ayuda-deslizar').classList.toggle('oculto', estado.tabCitas !== 'proximas' || !v.length);
  marcarTab($('tabs-citas'), estado.tabCitas, 'tab');
}

function renderBadge() {
  const n = vigentes().length;
  if ($('badge-citas').textContent !== String(n) && !sinMovimiento()) $('badge-citas').animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
  $('badge-citas').textContent = n;
  $('badge-citas').classList.toggle('hidden', !n);
  posicionarNav();
}

/* Solo cuentan las visitas que Frank marca como "Asistió" */
function renderLealtad() {
  const meta = CONFIG.metaLealtad;
  const visitas = estado.visitas ?? estado.citas.filter((c) => c.estado === 'asistio').length;
  const premio = visitas > 0 && visitas % meta === 0;
  const sellos = premio ? meta : visitas % meta;
  $('lealtad-resumen-inicio').textContent = premio ? '¡Tienes un premio por reclamar!' : `${sellos} / ${meta} visitas para premio`;
  $('lealtad-sellos-inicio').innerHTML = Array.from({ length: meta }, (_, i) => `<span class="w-4 h-4 rounded-full flex items-center justify-center text-[8px] border ${i < sellos ? 'bg-[#d4af37] border-[#d4af37] text-black' : 'border-white/20 text-gray-600'}"><i class="fa-solid fa-scissors"></i></span>`).join('');
  $('lealtad-badge-premio').classList.toggle('hidden', !premio);
  if (premio && estado.listo && leer('bf_premio_avisado', 0) !== visitas) {
    escribir('bf_premio_avisado', visitas);
    setTimeout(() => { lanzarConfeti(); notificar('🎁 ¡Ganaste un premio! Arreglo de barba o cejas.'); }, 700);
  }
  $('lealtad-texto-detalle').textContent = premio ? '¡Felicidades! Reclama tu arreglo de barba o cejas gratis con Frank.' : `Llevas ${sellos} de ${meta} visitas. Junta ${meta} y gana arreglo de barba o cejas.`;
  $('lealtad-sellos-detalle').innerHTML = Array.from({ length: meta }, (_, i) => `<div class="h-11 rounded-xl border flex flex-col items-center justify-center ${i < sellos ? 'bg-[#d4af37]/20 border-[#d4af37] text-[#f5d061]' : 'bg-black/40 border-white/10 text-gray-600'}"><i class="fa-solid ${i === meta - 1 ? 'fa-crown' : 'fa-scissors'} text-xs"></i><span class="text-[9px] font-bold mt-0.5">${i === meta - 1 ? 'PREMIO' : `#${i + 1}`}</span></div>`).join('');
}

async function cancelarCita(id) {
  const c = estado.citas.find((x) => x.id === id);
  if (!c || cancelando.has(id) || !(await preguntar('¿Cancelar tu cita?', `${fechaLegible(c.fecha)}, ${hora12(c.hora)}`, 'Sí, cancelar'))) return;
  /* La cita se oculta ya, pero se cancela de verdad a los 5 segundos para poder deshacer */
  estado.ocultas.add(id); refrescar();
  const enviar = async () => {
    cancelando.delete(id);
    try { await datos.cambiarEstado(c, 'cancelada'); notificar('✅ Cita cancelada y horario liberado.'); }
    catch (e) { console.error(e); notificar('No se pudo cancelar la cita.', 'err'); }
    finally { estado.ocultas.delete(id); datos.sincronizar(); }
  };
  cancelando.set(id, setTimeout(enviar, 5000));
  notificarAccion('Cita cancelada.', 'Deshacer', () => {
    clearTimeout(cancelando.get(id)); cancelando.delete(id); estado.ocultas.delete(id); refrescar();
    notificar('Listo, tu cita sigue en pie. ✂️');
  });
}

function descargarICS() {
  const c = citaPase();
  if (!c) return;
  const marca = (fecha, min) => `${fecha.replace(/-/g, '')}T${aHora(min).replace(':', '')}00`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Barber Franks//ES', 'BEGIN:VEVENT',
    `UID:${c.id}@barberfranks`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${marca(c.fecha, aMin(c.hora))}`, `DTEND:${marca(c.fecha, aMin(c.hora) + c.duracion)}`,
    `SUMMARY:Cita en Barber Franks (${c.servicios.join(' + ')})`, `LOCATION:${CONFIG.urlMaps}`,
    `DESCRIPTION:Código: ${c.codigo} - Total: $${c.total}`,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Tu cita en Barber Franks', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `Cita-Barber-Franks-${c.codigo}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function compartirPase() {
  const c = citaPase();
  if (!c) return;
  const texto = `✂️ Pase Barber Franks (${c.codigo}): ${fechaLegible(c.fecha)} a las ${hora12(c.hora)} • ${c.servicios.join(' + ')} ($${c.total}) • ${CONFIG.urlMaps}`;
  try {
    if (navigator.share) return await navigator.share({ title: 'Cita Barber Franks', text: texto });
    await navigator.clipboard.writeText(texto);
    notificar('📋 Pase copiado.');
  } catch (e) { if (e.name !== 'AbortError') notificar('No se pudo compartir.', 'err'); }
}

/* =========================================================================
   PANEL DE FRANK
   ========================================================================= */
function abrirAdmin() {
  if (nube.authAdmin.currentUser) return irAPaso(5);
  if (!estado.listo) return notificar('Sin conexión todavía. Intenta en un momento.', 'err');
  abrirModal('modal-login-box');
  $('inp-clave').value = '';
  setTimeout(() => $('inp-clave').focus(), 60);
}
async function entrarAdmin() {
  const btn = $('btn-entrar');
  desbloquearAudio();
  btn.disabled = true;
  try {
    await nube.entrarAdmin($('inp-clave').value);
    cerrarModales();
    irAPaso(5, ['MODO BARBERO', 'AGENDA DE FRANK']);
  } catch (e) {
    notificar(e.message === 'NO_ADMIN' ? 'Contraseña incorrecta.' : e.message === 'DEMASIADOS_INTENTOS' ? 'Demasiados intentos. Espera 15 minutos.' : 'No se pudo entrar. Intenta de nuevo.', 'err');
  } finally { btn.disabled = false; }
}

function renderAdmin() {
  if (!estado.fechaAdmin || estado.fechaAdmin < ahora().fecha) estado.fechaAdmin = ahora().fecha;
  const f = estado.fechaAdmin;
  pintarCarrusel('adm-carrusel-dias', htmlDias(f, 'dia-admin', false));
  const citas = estado.agenda.filter((c) => c.fecha === f && c.estado !== 'cancelada').sort((a, b) => a.hora.localeCompare(b.hora));
  const delDia = estado.ocupados.filter((o) => o.fecha === f);
  const bloqueos = new Set(delDia.filter((o) => o.tipo === 'bloqueo').map((o) => o.hora));
  const conCita = new Set(delDia.filter((o) => o.tipo !== 'bloqueo').map((o) => o.hora));
  animarNumero($('adm-stat-citas'), citas.length);
  animarNumero($('adm-stat-ingresos'), citas.reduce((a, c) => a + (Number(c.total) || 0), 0), '$');
  animarNumero($('adm-stat-bloqueos'), bloqueos.size);
  $('adm-grid-horas').innerHTML = turnosDelDia().map((h) => `<button type="button" data-accion="bloqueo" data-hora="${h}" ${conCita.has(h) ? 'disabled' : ''} aria-pressed="${bloqueos.has(h)}"
    class="tactil py-2 rounded-xl border text-[11px] font-bold ${conCita.has(h) ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : bloqueos.has(h) ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-black/40 border-white/10 text-gray-300 hover:border-[#d4af37]'}">${hora12(h).replace(' ', '')}</button>`).join('');
  const hayLibres = turnosDelDia().some((h) => !conCita.has(h) && !bloqueos.has(h));
  $('btn-bloquear-dia').textContent = hayLibres ? 'Cerrar día completo' : 'Reabrir día';
  const prox = f === ahora().fecha ? citas.find((c) => c.estado !== 'asistio' && aMin(c.hora) + (Number(c.duracion) || 30) > ahora().min) : null;
  $('adm-proximo').classList.toggle('hidden', !prox);
  if (prox) $('adm-proximo').innerHTML = `<span class="text-[10px] font-extrabold uppercase tracking-wider text-[#d4af37]">Siguiente cliente</span><p class="text-sm font-bold text-white mt-0.5">${hora12(prox.hora)} • ${esc(prox.cliente)}</p><p class="text-[11px] text-gray-400">${esc(cuentaRegresiva(prox))} • ${esc(textoServicio(prox))}</p>`;
  renderFormAdmin();
  const q = ($('adm-buscar').value || '').trim().toLowerCase(), qd = q.replace(/\D/g, ''), busca = q.length >= 2;
  const lista = busca
    ? estado.agenda.filter((c) => c.estado !== 'cancelada' && (String(c.cliente).toLowerCase().includes(q) || (qd.length >= 3 && String(c.telefono || '').includes(qd)))).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))
    : citas;
  $('adm-titulo-lista').textContent = busca ? `Resultados (${lista.length}) • de hoy en adelante` : 'Clientes del Día';
  $('adm-lista-clientes').innerHTML = lista.length ? lista.map((c) => tarjetaAdmin(c, busca)).join('')
    : `<p class="text-center text-xs text-gray-500 py-4 bg-[#13151b] rounded-2xl border border-[#232732]">${busca ? 'Sin resultados.' : 'Sin clientes agendados en esta fecha.'}</p>`;
  renderEspera(); renderSemana();
  document.querySelectorAll('[data-adm-tab]').forEach((el) => el.classList.toggle('hidden', el.dataset.admTab !== estado.tabAdmin));
  marcarTab($('tabs-admin'), estado.tabAdmin, 'tab');
  const libresEspera = estado.espera.filter(esperaLibre).length;
  $('cuenta-admin-citas').textContent = libresEspera ? ` 🔔${libresEspera}` : '';
}

/* ---------- citas que agrega Frank ---------- */
function renderFormAdmin() {
  const f = estado.fechaAdmin;
  const sel = CONFIG.servicios.filter((s) => estado.serviciosAdmin.includes(s.id));
  $('adm-servicios').innerHTML = CONFIG.servicios.map((s) => {
    const on = estado.serviciosAdmin.includes(s.id);
    return `<button type="button" data-accion="servicio-admin" data-id="${s.id}" aria-pressed="${on}" class="tactil px-2.5 py-1 rounded-full text-[11px] font-semibold border ${on ? 'bg-[#d4af37] border-[#d4af37] text-black font-bold' : 'bg-[#13151b] border-[#232732] text-gray-300'}">${s.nombre}</button>`;
  }).join('');
  const min = sel.reduce((a, s) => a + s.min, 0);
  const ocup = ocupadosDe(f);
  /* Frank sí puede anotar una hora de hoy que ya empezó */
  const libres = min ? turnosDelDia().filter((h) => aMin(h) + min <= CONFIG.horaFin * 60 && bloquesDe(h, min).every((b) => !ocup.has(b))) : [];
  const antes = $('adm-hora').value;
  $('adm-hora').innerHTML = libres.length ? '<option value="">Elige la hora</option>' + libres.map((h) => `<option value="${h}">${hora12(h)}</option>`).join('') : '<option value="">Sin horarios libres</option>';
  if (libres.includes(antes)) $('adm-hora').value = antes;
}
async function guardarCitaAdmin() {
  const nombre = $('adm-nombre').value.trim(), telefono = limpiarTel($('adm-telefono').value), hora = $('adm-hora').value;
  const sel = CONFIG.servicios.filter((s) => estado.serviciosAdmin.includes(s.id));
  const digitos = telefono.replace(/\D/g, '');
  if (nombre.length < 2) return notificar('Escribe el nombre.', 'err');
  if (telefono && !telValido(telefono)) return notificar('El teléfono debe tener 10 dígitos válidos.', 'err');
  if (!sel.length) return notificar('Elige un servicio.', 'err');
  if (!hora) return notificar('Elige la hora.', 'err');
  const id = nuevoId(), btn = $('btn-walkin');
  nube.conocidas?.add(id);   // para que Frank no oiga el aviso de su propia cita
  btn.disabled = true;
  try {
    /* No se usa datos.crear: esa cita no debe quedar en "Mis Citas" del celular de Frank */
    await nube.api('crear', { cita: { id, cliente: nombre, telefono, fecha: estado.fechaAdmin, hora, servicios: sel.map((s) => s.nombre), estilos: [] } });
    $('form-walkin').reset();
    notificar('✅ Cita guardada.');
  } catch (e) {
    console.error(e);
    notificar(e.message === 'OCUPADO' ? 'Ese horario ya está ocupado.' : 'No se pudo guardar la cita.', 'err');
  } finally { btn.disabled = false; await datos.sincronizar(); }
}

async function accionAdmin(tarea, ok) {
  try { await tarea(); if (ok) notificar(ok); refrescar(); }
  catch (e) { console.error(e); notificar('No se pudo guardar el cambio.', 'err'); }
}
function alternarBloqueo(hora) {
  const f = estado.fechaAdmin;
  const esta = estado.ocupados.some((o) => o.fecha === f && o.hora === hora && o.tipo === 'bloqueo');
  accionAdmin(() => (esta ? datos.liberar(f, [hora]) : datos.bloquear(f, [hora])), `${hora12(hora)} ${esta ? 'liberado' : 'bloqueado'}.`);
}
async function alternarDia() {
  const f = estado.fechaAdmin, ocup = ocupadosDe(f);
  const libres = turnosDelDia().filter((h) => !ocup.has(h));
  if (libres.length) {
    if (!(await preguntar('¿Cerrar el día?', fechaLegible(f), 'Sí, cerrar'))) return;
    return accionAdmin(() => datos.bloquear(f, libres), 'Día cerrado. Las citas ya agendadas se conservan.');
  }
  const bloq = estado.ocupados.filter((o) => o.fecha === f && o.tipo === 'bloqueo').map((o) => o.hora);
  if (bloq.length) accionAdmin(() => datos.liberar(f, bloq), 'Día reabierto.');
}
async function quitarCita(id) {
  const c = estado.agenda.find((x) => x.id === id);
  if (!c || !(await preguntar('¿Quitar esta cita?', `${c.cliente} • ${hora12(c.hora)}`, 'Sí, quitar'))) return;
  accionAdmin(() => datos.cambiarEstado(c, 'cancelada', true), 'Cita quitada. Avisa al cliente.');
}
function marcarAsistio(id) {
  const c = estado.agenda.find((x) => x.id === id);
  if (c) accionAdmin(() => datos.cambiarEstado(c, c.estado === 'asistio' ? 'confirmada' : 'asistio', true));
}

/* =========================================================================
   MODALES Y AVISOS
   ========================================================================= */
async function recuperarSellos() {
  const tel = limpiarTel($('vinc-tel').value), cod = $('vinc-cod').value.trim().toUpperCase();
  if (!telValido(tel)) return notificar('Escribe tu teléfono a 10 dígitos.', 'err');
  if (!/^BF-[A-HJ-NP-Z2-9]{5}$/.test(cod)) return notificar('El código se ve así: BF-AB234.', 'err');
  const btn = $('btn-vincular');
  btn.disabled = true;
  try { await nube.vincular(tel, cod); cerrarModales(); notificar('🎉 ¡Listo! Sellos recuperados.'); refrescar(); }
  catch (e) { notificar(e.message === 'NO_ENCONTRADO' ? 'No encontramos esa cita con ese teléfono.' : e.message === 'DEMASIADOS_INTENTOS' ? 'Demasiados intentos. Intenta en una hora.' : 'No se pudo. Intenta de nuevo.', 'err'); }
  finally { btn.disabled = false; }
}
/* Derechos ARCO: Frank borra todo lo de un cliente (citas, archivo y sellos guardados) */
async function borrarCliente() {
  const t = limpiarTel($('adm-borrar-tel').value);
  if (!telValido(t)) return notificar('Escribe el teléfono a 10 dígitos.', 'err');
  if (!(await preguntar('¿Borrar los datos de este cliente?', `Se borran todas sus citas, visitas y sellos del teléfono ${t}. No se puede deshacer.`, 'Sí, borrar'))) return;
  try {
    const r = await nube.api('borrar-cliente', { telefono: t });
    $('adm-borrar-tel').value = '';
    notificar(r.borradas ? `Datos borrados (${r.borradas} registros).` : 'No había citas con ese teléfono.');
    await datos.sincronizar();
  } catch (e) { console.error(e); notificar('No se pudo borrar. Intenta de nuevo.', 'err'); }
}
async function descargarRespaldo() {
  try {
    const datosRespaldo = await nube.api('respaldo');
    const url = URL.createObjectURL(new Blob([JSON.stringify(datosRespaldo, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `respaldo-barber-franks-${ahora().fecha}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    notificar('💾 Respaldo descargado. Guárdalo en un lugar seguro.');
  } catch (e) { console.error(e); notificar('No se pudo descargar el respaldo.', 'err'); }
}

async function reprogramarCita(id) {
  const c = estado.citas.find((x) => x.id === id);
  if (!c || !(await preguntar('¿Cambiar tu horario?', 'Elige otro horario. Tu cita actual se queda hasta que confirmes la nueva.', 'Sí, cambiar'))) return;
  const ids = CONFIG.servicios.filter((s) => c.servicios.includes(s.nombre)).map((s) => s.id);
  if (ids.length) estado.servicios = ids;
  estado.reprogramarId = c.id; estado.pendiente = null;
  estado.hora = ''; estado.fechaElegida = false;
  irAPaso(2);
  notificar('Elige tu nuevo horario.');
}
async function borrarDatos() {
  if (!(await preguntar('¿Borrar tus datos?', 'Se quitan tu nombre, teléfono y citas guardadas de este celular. Las citas ya hechas siguen en la agenda.', 'Sí, borrar'))) return;
  try { [CLIENTE_KEY, IDS_KEY, VINC_KEY, 'bf_premio_avisado', 'bf_visitas_vistas', ULTIMA_KEY, ESPERA_KEY].forEach((k) => localStorage.removeItem(k)); } catch (_) {}
  estado.citas = []; estado.paseId = null; estado.visitas = 0;
  $('inp-nombre').value = ''; $('inp-telefono').value = ''; $('inp-nombre').style.borderColor = ''; avisoTelefono();
  await nube.sincronizar();
  refrescar();
  notificar('Datos borrados de este celular.');
}

let resolver = null, focoPrevio = null;
const CAJAS = ['modal-login-box', 'modal-instalar-box', 'modal-confirmar-box', 'modal-privacidad-box', 'modal-galeria-box', 'modal-vincular-box', 'modal-espera-box'];
function abrirModal(caja) {
  focoPrevio = document.activeElement;
  $('modal-overlay').classList.remove('hidden');
  CAJAS.forEach((id) => $(id).classList.toggle('hidden', id !== caja));
}
function cerrarModales(respuesta = false) {
  $('modal-overlay').classList.add('hidden');
  if (resolver) { resolver(respuesta); resolver = null; }
  focoPrevio?.focus?.();
}
function preguntar(titulo, texto, si) {
  cerrarModales();
  $('conf-titulo').textContent = titulo;
  $('conf-texto').textContent = texto;
  $('conf-si').textContent = si;
  abrirModal('modal-confirmar-box');
  setTimeout(() => $('conf-si').focus(), 30);
  return new Promise((r) => { resolver = r; });
}
function notificar(msg, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `px-4 py-2 rounded-2xl text-xs font-bold text-center shadow-xl border ${tipo === 'err' ? 'bg-red-950/95 border-red-500/50 text-red-200' : 'bg-[#151821]/95 border-[#d4af37]/50 text-[#f5d061]'}`;
  el.textContent = msg;
  $('toasts').replaceChildren(el);
  if (sinMovimiento()) return void setTimeout(() => el.remove(), 3200);
  el.animate([{ opacity: 0, transform: 'translateY(-12px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.22,1,.36,1)' });
  setTimeout(() => { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220 }).onfinish = () => el.remove(); }, 3000);
}

/* =========================================================================
   GESTOS Y EFECTOS
   ========================================================================= */
function iniciarSlider() {
  const pista = $('slider-confirmar'), perilla = $('slider-perilla'), relleno = $('slider-relleno');
  let activo = false, inicio = 0, x = 0, marcaMitad = false;
  const max = () => pista.clientWidth - perilla.offsetWidth - 10;
  const mover = (v, suave) => {
    x = v;
    perilla.style.transition = suave ? 'transform .25s ease' : '';
    relleno.style.transition = suave ? 'width .25s ease' : '';
    perilla.style.transform = `translateX(${v}px)`;
    relleno.style.width = `${v + 52}px`;
    const txt = $('txt-btn-confirmar'), p = Math.min(1, v / Math.max(1, max()));
    txt.style.transition = suave ? 'opacity .25s ease, transform .25s ease' : '';
    txt.style.opacity = suave ? '1' : String(Math.max(0, 1 - p * 1.15));
    txt.style.transform = suave ? '' : `translateX(${p * 16}px)`;
    if (!suave) { if (p >= 0.5 && !marcaMitad) { marcaMitad = true; vibrar(8); } if (p < 0.5) marcaMitad = false; }
  };
  perilla.addEventListener('pointerdown', (e) => {
    if (estado.enviando) return;
    activo = true; inicio = e.clientX;
    perilla.setPointerCapture(e.pointerId);
  });
  perilla.addEventListener('pointermove', (e) => { if (activo) mover(Math.max(0, Math.min(max(), e.clientX - inicio))); });
  perilla.addEventListener('pointerup', async () => {
    if (!activo) return;
    activo = false;
    if (x >= max() * 0.9) { mover(max(), true); await confirmarReserva(); }
    mover(0, true);
  });
  perilla.addEventListener('pointercancel', () => { activo = false; mover(0, true); });
  perilla.addEventListener('click', (e) => { if (e.detail === 0) confirmarReserva(); });
}

function iniciarSwipe() {
  const shell = $('app-shell');
  let x0 = 0, y0 = 0, valido = false;
  shell.addEventListener('touchstart', (e) => {
    valido = e.touches.length === 1 && !e.target.closest('#slider-confirmar, #carrusel-dias, #adm-carrusel-dias, #modal-overlay, #flip-pase, #lista-mis-citas, #adm-grid-horas, #tabs-admin, #tabs-citas, #tabs-franja, #lightbox, input, form');
    if (valido) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }
  }, { passive: true });
  shell.addEventListener('touchend', (e) => {
    if (!valido) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const p = estado.paso;
    if (dx < 0) { if (p === 0 || p === 1) irAPaso(p + 1); else if (p === 2 && estado.hora) irAPaso(3); }
    else if (p >= 1 && p <= 3) irAPaso(p - 1); else if (p === 4) irAPaso(0);
  }, { passive: true });
}

function iniciarTarjetas3D() {
  if (sinMovimiento()) return;
  document.querySelectorAll('.tarjeta-3d').forEach((card) => {
    const fuerza = Number(card.dataset.inclina) || 8;
    const soltar = () => { card.style.transform = ''; card.classList.remove('tocando'); };
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', `${x * 100}%`);
      card.style.setProperty('--my', `${y * 100}%`);
      card.style.transform = `perspective(500px) rotateX(${(0.5 - y) * fuerza}deg) rotateY(${(x - 0.5) * fuerza}deg)`;
      if (e.pointerType !== 'mouse') card.classList.add('tocando');
    });
    ['pointerleave', 'pointerup', 'pointercancel'].forEach((ev) => card.addEventListener(ev, soltar));
  });
}

let confeti = [], animando = false;
function lanzarConfeti() {
  if (sinMovimiento()) return;
  const cv = $('canvas-fondo');
  cv.width = cv.clientWidth; cv.height = cv.clientHeight;
  const tonos = ['#f5d061', '#d4af37', '#ffffff', '#b8860b'];
  for (let i = 0; i < 60; i++) confeti.push({ x: cv.width / 2 + (Math.random() - 0.5) * 90, y: cv.height * 0.3, vx: (Math.random() - 0.5) * 7, vy: -Math.random() * 6 - 2, s: Math.random() * 4 + 2.5, c: tonos[i % 4], vida: 95 });
  if (animando) return;
  animando = true;
  const ctx = cv.getContext('2d');
  (function paso() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    confeti.forEach((p) => { p.x += p.vx; p.y += p.vy; p.vy += 0.22; p.vida--; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s * 0.6); });
    confeti = confeti.filter((p) => p.vida > 0);
    if (confeti.length) requestAnimationFrame(paso);
    else { ctx.clearRect(0, 0, cv.width, cv.height); animando = false; }
  })();
}

/* ---------- imágenes (con logo de respaldo por si falta el archivo) ---------- */
const LOGO_RESPALDO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><circle cx="200" cy="200" r="196" fill="#d4af37"/><circle cx="200" cy="200" r="150" fill="none" stroke="#fff" stroke-width="5"/><text x="200" y="190" text-anchor="middle" fill="#fff" font-family="Georgia,serif" font-weight="bold" font-size="46">BARBER</text><text x="200" y="240" text-anchor="middle" fill="#fff" font-family="Georgia,serif" font-weight="bold" font-size="46">FRANKS</text></svg>');
function cargarImagen(img, rutas, i = 0) {
  if (i >= rutas.length) { img.onerror = null; img.src = LOGO_RESPALDO; return; }
  img.onerror = () => cargarImagen(img, rutas, i + 1);
  img.src = encodeURI(rutas[i]);
}

/* =========================================================================
   EVENTOS Y ARRANQUE
   ========================================================================= */
const ACCIONES = {
  ir: (el) => irAPaso(Number(el.dataset.paso), el.dataset.cortina ? el.dataset.cortina.split('|') : null),
  servicio: (el) => {
    const id = el.dataset.id, i = estado.servicios.indexOf(id);
    if (CONFIG.servicios.length === 1) return;   /* con un solo servicio no se desmarca */
    if (i >= 0) estado.servicios.splice(i, 1);
    else {
      if (CORTES.includes(id)) estado.servicios = estado.servicios.filter((s) => !CORTES.includes(s));
      estado.servicios.push(id);
    }
    vibrar(); renderServicios();
  },
  dia: (el) => { estado.fecha = el.dataset.fecha; estado.fechaElegida = true; estado.hora = ''; estado.franjaManual = false; vibrar(); renderDias(); renderHoras(); $('carrusel-dias').querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: sinMovimiento() ? 'auto' : 'smooth' }); },
  hora: (el) => {
    estado.hora = el.dataset.hora; vibrar(); renderHoras();
    const sig = $('btn-paso2-continuar');
    sig.scrollIntoView({ block: 'nearest', behavior: sinMovimiento() ? 'auto' : 'smooth' });
    if (!sinMovimiento()) sig.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 380, delay: 150 });
  },
  proximo: () => {
    const hoy = ahora().fecha, min = duracion() || 30;
    for (let i = 0; i < CONFIG.diasVisibles; i++) {
      const f = sumarDias(hoy, i), h = libresDe(f, min)[0];
      if (!h) continue;
      estado.fecha = f; estado.fechaElegida = true; estado.hora = h; estado.franjaManual = false; vibrar();
      renderDias(); renderHoras();
      const suave = sinMovimiento() ? 'auto' : 'smooth';
      $('carrusel-dias').querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: suave });
      const bh = document.querySelector('[data-accion="hora"][aria-pressed="true"]');
      bh?.scrollIntoView({ block: 'center', behavior: suave });
      if (!sinMovimiento()) bh?.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 320, delay: 200 });
      return notificar(`Próximo libre: ${fechaLegible(f)}, ${hora12(h)}`);
    }
    notificar('No hay turnos libres por ahora. Escríbenos por WhatsApp.', 'err');
  },
  foto: (el) => abrirFoto(Number(el.dataset.i) || 0),
  'foto-prev': () => mostrarFoto(-1),
  'foto-next': () => mostrarFoto(1),
  'foto-cerrar': cerrarFoto,
  'copiar-codigo': async (el) => {
    vibrar();
    try { await navigator.clipboard.writeText(el.textContent.trim()); notificar('📋 Código copiado.'); } catch (_) { notificar('No se pudo copiar.', 'err'); }
  },
  'solo-libres': (el) => {
    estado.soloLibres = !estado.soloLibres;
    el.setAttribute('aria-pressed', estado.soloLibres);
    el.classList.toggle('activo', estado.soloLibres);
    renderHoras();
  },
  estilo: (el) => {
    const e = el.dataset.estilo, i = estado.estilos.indexOf(e);
    i >= 0 ? estado.estilos.splice(i, 1) : estado.estilos.push(e);
    renderRevision();
  },
  autocompletar: () => {
    const p = leer(CLIENTE_KEY, {});
    $('inp-nombre').value = p.nombre || ''; $('inp-nombre').dispatchEvent(new Event('input'));
    $('inp-telefono').value = limpiarTel(p.telefono); avisoTelefono();
    $('banner-cliente-frecuente').classList.add('hidden');
  },
  voltear: () => $('flip-pase').classList.toggle('volteado'),
  'ver-pase': (el) => { estado.paseId = el.dataset.id; $('flip-pase').classList.remove('volteado'); renderCitas(); $('bloque-ticket-activo').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  cancelar: (el) => cancelarCita(el.dataset.id),
  calendario: descargarICS,
  compartir: compartirPase,
  logo: () => { vibrar([15, 25, 15]); lanzarConfeti(); },
  admin: abrirAdmin,
  instalar: instalarApp,
  privacidad: () => abrirModal('modal-privacidad-box'),
  galeria: () => abrirModal('modal-galeria-box'),
  'vincular-abrir': () => { abrirModal('modal-vincular-box'); setTimeout(() => $('vinc-tel').focus(), 60); },
  respaldo: (el) => conCarga(el, descargarRespaldo),
  'compartir-sitio': compartirSitio,
  reprogramar: (el) => reprogramarCita(el.dataset.id),
  'borrar-datos': borrarDatos,
  cerrar: () => cerrarModales(false),
  si: () => cerrarModales(true),
  'servicio-admin': (el) => {
    const id = el.dataset.id, lista = estado.serviciosAdmin;
    estado.serviciosAdmin = lista.includes(id) ? lista.filter((s) => s !== id) : [...(CORTES.includes(id) ? lista.filter((s) => !CORTES.includes(s)) : lista), id];
    renderFormAdmin();
  },
  'dia-admin': (el) => { estado.fechaAdmin = el.dataset.fecha; renderAdmin(); },
  bloqueo: (el) => alternarBloqueo(el.dataset.hora),
  'bloquear-dia': alternarDia,
  quitar: (el) => quitarCita(el.dataset.id),
  asistio: (el) => marcarAsistio(el.dataset.id),
  repetir: () => {
    const r = proximaRepetida(), u = leer(ULTIMA_KEY, null);
    if (!r || !u) return notificar('No encontré un lugar parecido. Elige otro horario. ✂️', 'err');
    const ids = CONFIG.servicios.filter((x) => (u.servicios || []).includes(x.id)).map((x) => x.id);
    estado.servicios = ids.length ? ids : [CONFIG.servicios[0].id];
    estado.fecha = r.fecha; estado.fechaElegida = true; estado.hora = r.hora; estado.pendiente = null; estado.franjaManual = false;
    irAPaso(3, ['¡OTRA VEZ CON FRANK!', 'REVISA TU CITA']);
  },
  franja: (el) => { estado.franja = el.dataset.franja; estado.franjaManual = true; vibrar(6); renderHoras(); },
  'tab-citas': (el) => { estado.tabCitas = el.dataset.tab; renderCitas(); },
  'tab-admin': (el) => { estado.tabAdmin = el.dataset.tab; renderAdmin(); },
  'semana-dia': (el) => { estado.fechaAdmin = el.dataset.fecha; estado.tabAdmin = 'citas'; renderAdmin(); },
  corte: (el) => { el.setAttribute('aria-expanded', String(el.getAttribute('aria-expanded') !== 'true')); vibrar(6); },
  'ver-trabajos': () => abrirFoto(0),
  'compartir-tarjeta': compartirTarjeta,
  espera: (el) => abrirEspera(el.dataset.hora),
  'espera-quitar': (el) => accionAdmin(async () => { await nube.api('espera-quitar', { id: el.dataset.id }); await datos.sincronizar(); }, 'Quitado de la lista de espera.')
};

function arrancar() {
  document.addEventListener('click', (e) => {
    if (suprimirClic) { suprimirClic = false; e.stopPropagation(); return; }
    if (e.target.id === 'lightbox') return cerrarFoto();
    if (e.target.id === 'modal-overlay') return cerrarModales(false);
    const el = e.target.closest('[data-accion]');
    if (el && !el.disabled) { ACCIONES[el.dataset.accion]?.(el); pop(el); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      const cont = fotoAbierta() ? $('lightbox') : !$('modal-overlay').classList.contains('hidden') ? document.querySelector('#modal-overlay > div:not(.hidden)') : null;
      const f = cont ? [...cont.querySelectorAll('button:not([disabled]), input, a[href]')].filter((n) => n.offsetParent !== null) : [];
      if (f.length) {
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    if (fotoAbierta()) { if (e.key === 'Escape') cerrarFoto(); else if (e.key === 'ArrowLeft') mostrarFoto(-1); else if (e.key === 'ArrowRight') mostrarFoto(1); return; }
    if (e.key === 'Escape') cerrarModales(false);
  });
  $('inp-telefono').addEventListener('input', () => avisoTelefono());
  $('inp-telefono').addEventListener('blur', () => avisoTelefono($('inp-telefono').value.length > 0));
  $('adm-telefono').addEventListener('input', (e) => { const t = limpiarTel(e.target.value); if (e.target.value !== t) e.target.value = t; });
  $('form-confirmar').addEventListener('submit', (e) => { e.preventDefault(); document.activeElement.blur(); });
  $('form-walkin').addEventListener('submit', (e) => { e.preventDefault(); conCarga($('btn-walkin'), guardarCitaAdmin); });
  $('form-login').addEventListener('submit', (e) => { e.preventDefault(); conCarga($('btn-entrar'), entrarAdmin); });
  $('form-borrar-cliente').addEventListener('submit', (e) => { e.preventDefault(); conCarga($('form-borrar-cliente').querySelector('button[type=submit]'), borrarCliente); });
  $('adm-borrar-tel').addEventListener('input', (e) => { const t = limpiarTel(e.target.value); if (e.target.value !== t) e.target.value = t; });
  $('form-vincular').addEventListener('submit', (e) => { e.preventDefault(); conCarga($('form-vincular').querySelector('button[type=submit]'), recuperarSellos); });
  $('inp-nombre').addEventListener('input', (e) => {
    const v = e.target.value.trim().replace(/\s+/g, ' '), bien = v.length >= 2 && /\p{L}/u.test(v), a = $('ayuda-nombre');
    e.target.style.borderColor = bien ? '#34d399' : '';
    a.textContent = !v ? '' : bien ? '✓ Nombre correcto' : 'Escribe tu nombre (mínimo 2 letras).';
    a.style.color = bien ? '#34d399' : '#fbbf24';
  });
  $('form-espera').addEventListener('submit', (e) => { e.preventDefault(); conCarga($('btn-espera'), enviarEspera); });
  $('esp-tel').addEventListener('input', (e) => { const t = limpiarTel(e.target.value); if (e.target.value !== t) e.target.value = t; });
  $('adm-buscar').addEventListener('input', () => renderAdmin());
  $('btn-paso2-continuar').parentElement.addEventListener('click', (e) => {
    const b = $('btn-paso2-continuar');
    if (b.disabled && !e.target.closest('#pie-seleccion-hora')) {
      vibrar([20, 40, 20]); notificar('Primero elige un horario. ⏰');
      if (!sinMovimiento()) b.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 320 });
    }
  });
  window.addEventListener('pagehide', () => {
    cancelando.forEach((t, id) => { clearTimeout(t); try { navigator.sendBeacon('/api/agenda', new Blob([JSON.stringify({ op: 'estado-cita', id, estado: 'cancelada' })], { type: 'application/json' })); } catch (_) {} });
  });
  window.addEventListener('resize', () => { pintarPills(); posicionarNav(); });
  $('catalogo-cortes').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.closest('[data-accion="corte"]')?.click(); } });
  let lbx = 0, lby = 0, lbn = 0;
  $('lightbox').addEventListener('touchstart', (e) => { lbn = e.touches.length; lbx = e.touches[0].clientX; lby = e.touches[0].clientY; }, { passive: true });
  $('lightbox').addEventListener('touchend', (e) => {
    if (lbn !== 1 || zoom.s > 1) return;
    const dx = e.changedTouches[0].clientX - lbx, dy = e.changedTouches[0].clientY - lby;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) mostrarFoto(dx < 0 ? 1 : -1);
    else if (dy > 90 && dy > Math.abs(dx) * 1.5) cerrarFoto();
  }, { passive: true });
  $('vinc-tel').addEventListener('input', (e) => { const t = limpiarTel(e.target.value); if (e.target.value !== t) e.target.value = t; });
  document.querySelectorAll('.logo-marca').forEach((img) => cargarImagen(img, CONFIG.logos));
  document.querySelectorAll('.foto-barbero').forEach((img) => cargarImagen(img, CONFIG.fotos));
  $('link-maps-inicio').href = $('tk-link-maps').href = CONFIG.urlMaps;
  $('tk-direccion').textContent = CONFIG.direccion;
  $('priv-responsable').textContent = CONFIG.responsable;
  if (/^https?:\/\//.test(CONFIG.domicilioAviso)) {
    const a = document.createElement('a');
    a.href = CONFIG.domicilioAviso; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.className = 'underline text-[#d4af37]'; a.textContent = 'esta ubicación en Google Maps';
    $('priv-domicilio').replaceChildren(a);
  } else $('priv-domicilio').textContent = CONFIG.domicilioAviso;
  $('priv-wa').href = `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent('Hola, quiero ejercer mis derechos sobre mis datos personales')}`;
  $('catalogo-cortes').innerHTML = CONFIG.catalogo.map((c) => `<div data-accion="corte" role="button" tabindex="0" aria-expanded="false"><b>${esc(c.nombre)}${c.tag ? `<em>${esc(c.tag)}</em>` : ''}</b><span>${esc(c.desc)}</span><span class="mas">Es informativo: pídelo con Frank al llegar.${CONFIG.galeria.length ? ' <u data-accion="ver-trabajos">Ver trabajos</u>' : ''}</span></div>`).join('');
  if (CONFIG.galeria.length) {
    const fotos = CONFIG.galeria.map((f, i) => `<img src="${esc(encodeURI(f))}" alt="Corte ${i + 1} de Barber Franks" data-accion="foto" data-i="${i}" />`).join('');
    const c = $('carrusel-fotos');
    c.firstElementChild.innerHTML = fotos + fotos;   /* se repite para que el giro no tenga saltos */
    c.firstElementChild.style.setProperty('--dur', `${CONFIG.galeria.length * 6}s`);
    c.classList.remove('hidden');
    $('galeria-fotos').innerHTML = CONFIG.galeria.map((f, i) => `<img src="${esc(encodeURI(f))}" alt="Corte ${i + 1} de Barber Franks" loading="lazy" />`).join('');
  }
  iniciarSlider(); iniciarSwipe(); iniciarTarjetas3D(); iniciarOndas(); iniciarLuz(); registrarApp();
  iniciarSheets(); iniciarSwipeCitas(); iniciarPTR(); iniciarArrastreHoras(); iniciarZoomFoto(); iniciarAtajos();
  $('nav-inicio').setAttribute('aria-current', 'page'); posicionarNav();
  document.fonts?.ready?.then(() => { posicionarNav(); pintarPills(); });
  renderServicios();
  refrescar();
  /* Pantalla de carga: se quita al conocer la agenda (mínimo 1.4 s, máximo 5 s) */
  const inicioCarga = Date.now();
  let quitada = false;
  const quitarCarga = () => {
    if (quitada) return; quitada = true;
    const resto = Math.max(0, 1400 - (Date.now() - inicioCarga));
    setTimeout(() => {
      $('pantalla-carga').querySelector('.lleno').classList.add('listo');
      setTimeout(() => { $('pantalla-carga').classList.add('fuera'); setTimeout(() => $('pantalla-carga').remove(), 700); }, 450);
    }, resto);
  };
  setTimeout(quitarCarga, 5000);
  nube.cargar().then(quitarCarga, quitarCarga);
  // La hora avanza: refrescar turnos aunque la página quede abierta
  setInterval(() => { if (estado.paso <= 2) refrescar(); }, 30000);
}
arrancar();
})();
  