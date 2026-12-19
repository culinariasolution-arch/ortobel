/* Ortobel · web app (v14: circuito con Claude — propuesta de silla, protocolo, conforme y borrador) */
'use strict';

const API_URL = 'https://script.google.com/macros/s/AKfycbzwnZwcvBrm2xpeF_soX53DeZrkcUZ3FqM3wILd6iAX4LW--yaItr_L7NRWmrV30qIHZA/exec';
const ESTADOS = ['Medidas subidas', 'Propuesta de silla', 'Silla elegida', 'Por revisar', 'Cambios pedidos', 'Borrador preparado',
  'Enviado', 'Recibido', 'Entregado'];
const ANTES_DE_ENVIO = ESTADOS.slice(0, 6);
const TURNO_ISABEL = ['Propuesta de silla', 'Por revisar', 'Borrador preparado'];
const TURNO_CLAUDE = ['Medidas subidas', 'Silla elegida', 'Cambios pedidos'];
const ESTADOS_ANTIGUOS = { 'Medidas tomadas': 'Medidas subidas', 'Pendiente de elecciones': 'Medidas subidas', 'Listo para revisar': 'Por revisar' };
const CLASE_ESTADO = {
  'Medidas subidas': 'e-claude', 'Silla elegida': 'e-claude', 'Cambios pedidos': 'e-claude',
  'Propuesta de silla': 'e-isabel', 'Por revisar': 'e-isabel', 'Borrador preparado': 'e-isabel',
  'Enviado': 'e-enviado', 'Recibido': 'e-recibido', 'Entregado': 'e-entregado'
};
const estadoDe = t => ESTADOS_ANTIGUOS[t.estado] || t.estado;

// localStorage puede no estar disponible (modo privado, vistas incrustadas): nunca debe romper la app
const almacen = {
  leer(k, def) { try { const v = localStorage.getItem(k); return v === null ? def : v; } catch (e) { return def; } },
  guardar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  borrar(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

const estado = {
  codigo: almacen.leer('ortobel_codigo', ''),
  trabajos: JSON.parse(almacen.leer('ortobel_cache', '[]')),
  ajustes: JSON.parse(almacen.leer('ortobel_ajustes', '{"diasAviso":5,"diasPlazo":7,"correoOficina":""}')),
  catalogo: JSON.parse(almacen.leer('ortobel_catalogo', '[]')),
  filtro: 'activos',
  busqueda: '',
  actual: null, // trabajo abierto en la ficha (null = nuevo)
  fotosPendientes: [], // fotos elegidas antes de crear el trabajo
  fotosDemo: {}, // en modo prueba, las fotos viven solo en memoria
  propuestas: JSON.parse(almacen.leer('ortobel_propuestas', '{}')), // estado de la propuesta por trabajo
  modelosConFicha: JSON.parse(almacen.leer('ortobel_modelos', '[]')), // modelos que la app sabe rellenar
  revision: null // { trabajo, propuesta, ficha } en la pantalla de revisión
};

const $ = id => document.getElementById(id);

// ─────────────── API ───────────────

async function api(accion, datos = {}) {
  if (estado.codigo === 'demo') return apiDemo(accion, datos);
  let r;
  try {
    r = await fetch(API_URL, {
      method: 'POST',
      body: JSON.stringify(Object.assign({ token: estado.codigo, accion }, datos)) // text/plain: sin preflight CORS
    });
  } catch (e) {
    throw new Error('No se puede contactar con el script (' + e.message + '). Revisa que la implementación tenga acceso "Cualquier usuario".');
  }
  const texto = await r.text();
  let j;
  try { j = JSON.parse(texto); } catch (e) {
    throw new Error(`El script no ha devuelto datos (HTTP ${r.status}). ` +
      (/accounts\.google|ServiceLogin|iniciar sesión|sign in/i.test(texto) ? 'Pide iniciar sesión: la implementación debe tener acceso "Cualquier usuario".' : 'Respuesta: ' + texto.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)));
  }
  if (!j.ok) throw new Error(j.error || 'Error desconocido');
  return j;
}

// ─────────────── Modo prueba (código "demo") ───────────────
// Datos de ejemplo que viven solo en este móvil. No tocan la hoja de Google.

function isoHace(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) + 'T00:00:00';
}

function datosDemo() {
  const base = { fechaEnvio: '', fechaRecepcion: '', fechaEntrega: '', pendienteDe: '', preferencias: '', notas: '', carpeta: '' };
  return [
    Object.assign({}, base, { id: 'ORT-0001', iniciales: 'PCH', producto: 'Silla de ruedas', proveedor: '', modelo: '', estado: 'Propuesta de silla', fechaToma: isoHace(3), preferencias: 'Usa la silla en casa y en la calle', actualizado: isoHace(0) }),
    Object.assign({}, base, { id: 'ORT-0002', iniciales: 'AB', producto: 'DAFO', proveedor: 'Cascade Dafo', modelo: 'DAFO 4', estado: 'Medidas subidas', fechaToma: isoHace(1), actualizado: isoHace(0) }),
    Object.assign({}, base, { id: 'ORT-0003', iniciales: 'PS', producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Quickie QS5 X', estado: 'Por revisar', fechaToma: isoHace(5), actualizado: isoHace(0) }),
    Object.assign({}, base, { id: 'ORT-0004', iniciales: 'MGR', producto: 'Manga', proveedor: '', modelo: 'Manga a medida', estado: 'Enviado', fechaToma: isoHace(10), fechaEnvio: isoHace(4), actualizado: isoHace(4) }),
    Object.assign({}, base, { id: 'ORT-0007', iniciales: 'MRG', producto: 'Respaldo a medida', proveedor: 'Taller', modelo: 'Respaldo a medida', estado: 'Silla elegida', fechaToma: isoHace(1), vinculado: 'ORT-0006', actualizado: isoHace(0) }),
    Object.assign({}, base, { id: 'ORT-0006', iniciales: 'MRG', producto: 'Silla de ruedas', proveedor: 'Reha Girona', modelo: 'Leggero Enzo', estado: 'Silla elegida', fechaToma: isoHace(1), pendienteDe: 'Revisar propuesta del protocolo', actualizado: isoHace(0) }),
    Object.assign({}, base, { id: 'ORT-0005', iniciales: 'CFT', producto: 'Asiento a medida', proveedor: '', modelo: 'Asiento y respaldo', estado: 'Entregado', fechaToma: isoHace(30), fechaEnvio: isoHace(25), fechaRecepcion: isoHace(12), fechaEntrega: isoHace(9), actualizado: isoHace(9) })
  ];
}

// Los datos de prueba viven en memoria y, si el navegador lo permite, también se guardan en el dispositivo
let demoBd = null, demoCat = null, demoProp = null;

function propuestaDemo() {
  const L = c => 'LEG-3101-' + c;
  return {
    id: 'ORT-0006', modelo: 'Leggero Enzo', estado: 'Leída', fecha: isoHace(0),
    resumen: 'Niño de 1,20 m que siempre lleva un adulto. Silla plegable de 30,5 cm, ruedas Hub Lock de 16" con frenos de pie y basculación de mano.',
    medidas: { J: 27, E: 38, F: 35, G: 32, C: 23, cojin: '5 cm', respaldo: '5 cm', calzado: 'descalzo' },
    seleccion: {
      codigos: [L('0111-F'), L('0111-D'), L('0214'), L('2095'), L('3010'), L('5003'), L('5008'), L('7012'), L('2008-2'), L('2013-06'), L('6002'), L('6004')],
      anchoFijado: { chasis: L('0214'), ancho: '30,5' }, longitudReposapies: { parte: 'larga', extension: 'estándar' },
      alturaAsiento: { trasera: 'Hub Lock 16"', delantera: '6"', altura: 43 }
    },
    avisos: [
      { nivel: 'azul', texto: 'Profundidad A = 40 cm (sacro-poplíteo 38 − 3 + respaldo 5). Apúntalo en observaciones.' },
      { nivel: 'azul', texto: 'La capota viene de serie: no hay que pedirla.' },
      { nivel: 'amarillo', apartado: 'reposapies', texto: 'Reposapiés a 80°: confírmalo, en la toma no estaba marcado el ángulo.' }
    ]
  };
}

function propuestaSillaDemo() {
  return {
    id: 'ORT-0001', modelo: '', estado: 'Leída', fecha: isoHace(0), cambios: [], pdf: '', analisis: '',
    resumen: 'Adulto de 110 kg, cadera 51 cm, no se impulsa solo y usa la silla en casa y en la calle. Necesita eléctrica con asiento ancho.',
    recomendada: 'Quickie Q200 R',
    candidatas: [
      { modelo: 'Quickie Q200 R', proveedor: 'Sunrise Medical', encaje: 'Encaja', motivo: 'Admite asiento de 50–52 cm con la unidad de 48, hasta 136 kg y es compacta (58 cm) para moverse por casa.' },
      { modelo: 'Quickie Q400 M/F/R Sedeo Lite', proveedor: 'Sunrise Medical', encaje: 'Encaja con un cambio', motivo: 'Más potente para la calle, pero el ancho máximo es 48,5 cm; el de 51 es la versión para más de 130 kg.' },
      { modelo: 'Action 4 NG', proveedor: 'Invacare', encaje: 'No encaja', motivo: 'Manual: no se impulsa solo y el ancho máximo es 48 cm.' }
    ]
  };
}

function propuestaRevisarDemo() {
  return {
    id: 'ORT-0003', modelo: 'Quickie QS5 X', estado: 'PDF generado', fecha: isoHace(0), candidatas: [], cambios: [],
    resumen: 'QS5 X de 42 × 44 cm, ruedas de 24" y reposapiés fijos a 85°. Todo lo elegido y por qué está en el análisis.',
    pdf: 'https://example.com/protocolo-demo.pdf', analisis: 'https://example.com/analisis-demo.pdf'
  };
}

function propuestaTallerDemo() {
  return {
    id: 'ORT-0007', modelo: 'Respaldo a medida', estado: 'Leída', fecha: isoHace(0),
    resumen: 'Respaldo a medida para la Leggero Enzo de 30,5. Pierna medida descalzo; respaldo de 5 cm.',
    medidas: {},
    seleccion: {
      valores: { alturaTotal: 54, alturaAxila: 23, alturaCintura: 10, alturaAsiento: 7, anchoHombros: 32, anchoAxilas: 23, anchoCintura: 19, anchoCadera: 27,
        anchoMusloDrch: 21, anchoMusloIzda: 21, sacroPopliteo: 38, pierna: 35, alturaMitadPierna: 3 },
      opciones: { piezas: ['Asiento', 'Respaldo'], uso: 'Para silla de ruedas' },
      indicaciones: 'Altura de espalda 35. Grosor del respaldo 5 cm. Taco abductor.'
    },
    avisos: [{ nivel: 'amarillo', texto: 'No está marcado el material ni el forro: elígelos antes de pasarlo al taller.' }]
  };
}

function apiDemo(accion, d) {
  if (!demoBd) demoBd = JSON.parse(almacen.leer('ortobel_demo', 'null')) || datosDemo();
  const bd = demoBd;
  const ajustes = { diasAviso: 5, diasPlazo: 7, correoOficina: 'oficina@ejemplo.es', correoTaller: 'taller@ejemplo.es', estados: ESTADOS };
  if (!demoCat && almacen.leer('ortobel_demo_v', '') !== '14') { // datos de prueba de la v13: se empiezan de nuevo
    ['ortobel_demo', 'ortobel_demo_prop', 'ortobel_demo_catalogo'].forEach(k => almacen.borrar(k)); almacen.guardar('ortobel_demo_v', '14');
  }
  const guardarBd = () => almacen.guardar('ortobel_demo', JSON.stringify(bd));
  const buscar = id => { const t = bd.find(x => x.id === id); if (!t) throw new Error('No existe el trabajo ' + id); return t; };
  const ahora = () => new Date().toISOString();
  if (!demoCat) demoCat = JSON.parse(almacen.leer('ortobel_demo_catalogo', 'null')) || [
    { producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Quickie Iris SE' },
    { producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Quickie QS5 X' },
    { producto: 'DAFO', proveedor: 'Cascade Dafo', modelo: 'DAFO 4' },
    { producto: 'Silla de ruedas', proveedor: 'Reha Girona', modelo: 'Leggero Enzo' },
    { producto: 'Respaldo', proveedor: 'Reha Girona', modelo: 'Respaldo Vario Elipse' },
    { producto: 'Asiento a medida', proveedor: 'Taller', modelo: 'Asiento a medida' },
    { producto: 'Respaldo a medida', proveedor: 'Taller', modelo: 'Respaldo a medida' },
    { producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Quickie Q400 M/F/R Sedeo Lite' },
    { producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Quickie Q200 R' },
    { producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Zippie Iris SE' },
    { producto: 'Silla de ruedas', proveedor: 'Invacare', modelo: 'Action 4 NG' }
  ];
  const cat = demoCat;
  const aprender = t => {
    if (!t.producto || !t.proveedor || !t.modelo) return;
    const ya = cat.some(c => [c.producto, c.proveedor, c.modelo].join('|').toLowerCase() === [t.producto, t.proveedor, t.modelo].join('|').toLowerCase());
    if (!ya) { cat.push({ producto: t.producto, proveedor: t.proveedor, modelo: t.modelo }); almacen.guardar('ortobel_demo_catalogo', JSON.stringify(cat)); }
  };
  if (!demoProp) demoProp = JSON.parse(almacen.leer('ortobel_demo_prop', 'null')) || [propuestaDemo(), propuestaTallerDemo(), propuestaSillaDemo(), propuestaRevisarDemo()];
  if (!Array.isArray(demoProp)) demoProp = [demoProp, propuestaTallerDemo()];
  const fichas = { 'Leggero Enzo': window.ORTOBEL_FICHA_DEMO, 'Respaldo a medida': window.ORTOBEL_FICHA_TALLER, 'Asiento a medida': window.ORTOBEL_FICHA_TALLER };
  const guardarProp = () => almacen.guardar('ortobel_demo_prop', JSON.stringify(demoProp));
  const prop = id => demoProp.find(p => p.id === id) || null;
  if (accion === 'listar') {
    guardarBd();
    const props = {};
    demoProp.forEach(p => { props[p.id] = p.estado; });
    return { ok: true, trabajos: bd, ajustes, catalogo: cat, propuestas: props, modelosConFicha: Object.keys(fichas).filter(m => fichas[m]) };
  }
  if (accion === 'propuesta') { const p = prop(d.id); return { ok: true, propuesta: p, ficha: p ? fichas[p.modelo] || null : null }; }
    if (accion === 'guardarRevision') { const p = prop(d.id); p.seleccion = d.seleccion; if (p.estado !== 'PDF generado') p.estado = 'Revisada'; guardarProp(); return { ok: true, propuesta: p }; }
  if (accion === 'crear') {
    if (!d.datos.iniciales) throw new Error('Faltan las iniciales del paciente');
    const num = bd.reduce((m, t) => Math.max(m, Number(t.id.slice(4))), 0) + 1;
    const t = Object.assign({ fechaEnvio: '', fechaRecepcion: '', fechaEntrega: '', carpeta: '' }, d.datos, {
      id: 'ORT-' + String(num).padStart(4, '0'), estado: 'Medidas subidas',
      fechaToma: (d.datos.fechaToma || hoyISO()) + 'T00:00:00', actualizado: ahora()
    });
    bd.push(t); aprender(t); guardarBd(); return { ok: true, trabajo: t };
  }
  if (accion === 'actualizar') {
    const t = buscar(d.id);
    Object.keys(d.datos).forEach(k => { t[k] = k === 'fechaToma' ? d.datos[k] + 'T00:00:00' : d.datos[k]; });
    t.actualizado = ahora(); aprender(t); guardarBd(); return { ok: true, trabajo: t };
  }
  if (accion === 'cambiarEstado') {
    const t = buscar(d.id);
    t.estado = d.estado;
    const campo = { 'Enviado': 'fechaEnvio', 'Recibido': 'fechaRecepcion', 'Entregado': 'fechaEntrega' }[d.estado];
    if (campo && !t[campo]) t[campo] = hoyISO() + 'T00:00:00';
    if ((d.estado === 'Recibido' || d.estado === 'Entregado') && !t.fechaEnvio) t.fechaEnvio = hoyISO() + 'T00:00:00';
    t.actualizado = ahora(); guardarBd(); return { ok: true, trabajo: t };
  }
  if (accion === 'subirFoto') {
    buscar(d.id);
    const f = { nombre: d.nombre, url: 'data:' + d.mime + ';base64,' + d.datos, miniatura: 'data:' + d.mime + ';base64,' + d.datos, fecha: ahora() };
    (estado.fotosDemo[d.id] = estado.fotosDemo[d.id] || []).push(f);
    return { ok: true, foto: f };
  }
  if (accion === 'leerToma') return { ok: true, toma: (estado.tomasDemo || {})[d.id] || null };
  if (accion === 'guardarToma') { (estado.tomasDemo = estado.tomasDemo || {})[d.id] = Object.assign({}, d.toma, { guardada: ahora() }); return { ok: true, toma: { guardada: ahora(), enviada: !!d.toma.enviada } }; }
  if (accion === 'listarFotos') return { ok: true, fotos: (estado.fotosDemo[d.id] || []).filter(f => /^data:image/.test(f.url)) };
  const pasar = (t, e) => { t.estado = e; t.actualizado = ahora(); guardarBd(); return { ok: true, trabajo: t }; };
  if (accion === 'elegirSilla') {
    const t = buscar(d.id); t.modelo = d.modelo; t.proveedor = d.proveedor || t.proveedor; aprender(t);
    const p = prop(d.id); if (p) { p.modelo = d.modelo; p.eleccion = { modelo: d.modelo, comentario: d.comentario || '' }; guardarProp(); }
    return pasar(t, 'Silla elegida');
  }
  if (accion === 'pedirCambios') {
    const t = buscar(d.id), p = prop(d.id);
    if (p) { (p.cambios = p.cambios || []).push({ fecha: ahora(), texto: d.texto }); guardarProp(); }
    return pasar(t, 'Cambios pedidos');
  }
  if (accion === 'conforme') return Object.assign(pasar(buscar(d.id), 'Borrador preparado'), { para: ajustes.correoOficina });
  throw new Error('Acción desconocida');
}

function reiniciarDemo() {
  demoBd = null; demoCat = null; demoProp = null; estado.fotosDemo = {};
  almacen.borrar('ortobel_demo_prop');
  almacen.borrar('ortobel_demo');
  almacen.borrar('ortobel_demo_catalogo');
  cargar().then(() => toast('Datos de prueba reiniciados'));
}

async function cargar(mostrarSpinner = true) {
  if (mostrarSpinner) cargando(true);
  try {
    const j = await api('listar');
    estado.trabajos = j.trabajos;
    estado.ajustes = j.ajustes;
    estado.catalogo = j.catalogo || [];
    estado.propuestas = j.propuestas || {};
    estado.modelosConFicha = j.modelosConFicha || [];
    almacen.guardar('ortobel_propuestas', JSON.stringify(estado.propuestas));
    almacen.guardar('ortobel_modelos', JSON.stringify(estado.modelosConFicha));
    almacen.guardar('ortobel_catalogo', JSON.stringify(estado.catalogo));
    almacen.guardar('ortobel_cache', JSON.stringify(j.trabajos));
    almacen.guardar('ortobel_ajustes', JSON.stringify(j.ajustes));
    $('avisoOffline').classList.add('oculto');
    $('avisoOffline').textContent = 'Sin conexión. Estás viendo los datos de la última vez.';
    reintentarTomas();
    return true;
  } catch (e) {
    if (/Código de acceso/.test(e.message)) { salir(); toast('La contraseña no es correcta'); return false; }
    $('avisoOffline').textContent = 'No se han podido cargar los datos: ' + e.message;
    $('avisoOffline').classList.remove('oculto');
    return false;
  } finally {
    cargando(false);
    pintarLista();
  }
}

// ─────────────── Utilidades ───────────────

function cargando(si) { $('cargando').classList.toggle('oculto', !si); }

let toastTimer;
function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3000);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function hoyISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function fechaCorta(iso) {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

/** Días desde la toma, calculados en el móvil para que estén al día aunque la hoja no se haya recargado. */
function diasDesdeToma(t) {
  if (!t.fechaToma) return null;
  const inicio = new Date(String(t.fechaToma).slice(0, 10) + 'T00:00:00');
  const fin = t.fechaEnvio ? new Date(String(t.fechaEnvio).slice(0, 10) + 'T00:00:00') : new Date(hoyISO() + 'T00:00:00');
  return Math.round((fin - inicio) / 86400000);
}

function claseDias(t, dias) {
  if (dias === null || ANTES_DE_ENVIO.indexOf(t.estado) === -1) return '';
  if (dias >= estado.ajustes.diasPlazo) return 'rojo';
  if (dias >= estado.ajustes.diasAviso) return 'ambar';
  return '';
}

// ─────────────── Navegación ───────────────

const PESTANAS = { inicio: 'Inicio', trabajos: 'Trabajos', hoja: 'Hoja de medidas', mas: 'Más' };
const VISTA_PESTANA = { inicio: 'vLista', trabajos: 'vLista', hoja: 'vHoja', mas: 'vMas' };
estado.pestana = estado.pestana || 'inicio';

function mostrar(vista) {
  if (vista === 'vLista' && VISTA_PESTANA[estado.pestana] !== 'vLista') vista = VISTA_PESTANA[estado.pestana];
  const raiz = ['vLista', 'vHoja', 'vMas'].indexOf(vista) >= 0;
  ['vLogin', 'vLista', 'vFicha', 'vRevision', 'vProtocolo', 'vToma', 'vHoja', 'vMas'].forEach(v => $(v).classList.toggle('oculto', v !== vista));
  $('fab').classList.add('oculto');
  $('barra').classList.toggle('oculto', !raiz);
  document.querySelector('header').classList.toggle('compacto', !raiz);
  document.querySelector('header').classList.toggle('oculto', vista === 'vLogin');
  $('btnAtras').classList.toggle('oculto', raiz || vista === 'vLogin');
  $('btnRecargar').classList.toggle('oculto', vista !== 'vLista');
  if (raiz) $('titulo').textContent = PESTANAS[estado.pestana];
  else if (vista !== 'vFicha') $('titulo').textContent = 'Ortobel';
  $('bannerDemo').classList.toggle('oculto', estado.codigo !== 'demo' || vista === 'vLogin');
  permitirZoom(vista === 'vToma');
  window.scrollTo(0, 0);
}

// Sin zoom en toda la app (como una app nativa), salvo en la toma de medidas
const VIEWPORT_SIN_ZOOM = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
const VIEWPORT_CON_ZOOM = 'width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes, viewport-fit=cover';
function permitirZoom(si) {
  if (!si && document.body.classList.contains('con-zoom')) {
    // Al salir de la toma se deshace el zoom que hubiera
    $('metaViewport').setAttribute('content', VIEWPORT_SIN_ZOOM.replace('maximum-scale=1', 'maximum-scale=1.0001'));
  }
  document.body.classList.toggle('con-zoom', si);
  $('metaViewport').setAttribute('content', si ? VIEWPORT_CON_ZOOM : VIEWPORT_SIN_ZOOM);
}
// Safari en iPhone a veces ignora user-scalable=no: se bloquea el gesto de pellizco a mano
['gesturestart', 'gesturechange'].forEach(ev => document.addEventListener(ev, e => {
  if (!document.body.classList.contains('con-zoom')) e.preventDefault();
}, { passive: false }));
document.addEventListener('touchmove', e => {
  if (e.touches.length > 1 && !document.body.classList.contains('con-zoom')) e.preventDefault();
}, { passive: false });

function irPestana(p) {
  estado.pestana = p;
  document.querySelectorAll('#barra button[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === p));
  if (VISTA_PESTANA[p] === 'vLista') pintarLista();
  mostrar(VISTA_PESTANA[p]);
}

function salir() {
  almacen.borrar('ortobel_codigo');
  estado.codigo = '';
  mostrar('vLogin');
}

window.addEventListener('popstate', () => {
  if (!$('vToma').classList.contains('oculto')) {
    mostrar('vFicha');
    $('titulo').textContent = estado.actual ? `${estado.actual.iniciales} · ${estado.actual.id}` : 'Nuevo trabajo';
    pintarResumenToma();
    return;
  }
  if (!$('vRevision').classList.contains('oculto') || !$('vProtocolo').classList.contains('oculto')) {
    mostrar('vFicha');
    if (estado.actual) { $('titulo').textContent = `${estado.actual.iniciales} · ${estado.actual.id}`; pintarPanelProtocolo(estado.actual); }
  } else if (!$('vFicha').classList.contains('oculto')) { pintarLista(); mostrar('vLista'); }
});

// ─────────────── Lista ───────────────

// Panel: lo que le toca a Isabel arriba, luego lo que está con Claude, enviados y entregados.
// Dentro de cada bloque, del más antiguo al más nuevo. Sin colores de alarma.

const BLOQUES = [
  { id: 'isabel', titulo: 'Te toca a ti', estados: TURNO_ISABEL },
  { id: 'claude', titulo: 'Está con Claude', estados: TURNO_CLAUDE },
  { id: 'enviados', titulo: 'Enviados', estados: ['Enviado', 'Recibido'] },
  { id: 'entregados', titulo: 'Entregados', estados: ['Entregado'] }
];

const QUE_HACER = {
  'Propuesta de silla': 'Elige la silla',
  'Por revisar': 'Revisa el protocolo',
  'Borrador preparado': 'Envía el correo desde Gmail',
  'Medidas subidas': 'Claude prepara la propuesta',
  'Silla elegida': 'Claude rellena el protocolo',
  'Cambios pedidos': 'Claude hace los cambios',
  'Enviado': 'Pendiente de recibir',
  'Recibido': 'Pendiente de entregar',
  'Entregado': ''
};

function tarjeta(t) {
  const e = estadoDe(t);
  const dias = diasDesdeToma(t);
  return `
      <div class="tarjeta" data-id="${esc(t.id)}">
        <div class="info">
          <div class="titulo">${esc(t.iniciales)} · ${esc(t.modelo || t.producto)}</div>
          <div class="sub">${esc([t.producto, t.proveedor].filter(Boolean).join(' · '))}${t.vinculado ? ` · <span class="vinc">para ${esc(t.vinculado)}</span>` : ''}</div>
          <span class="estado ${CLASE_ESTADO[e] || ''}">${esc(e)}</span>${QUE_HACER[e] ? `<span class="que">${esc(QUE_HACER[e])}</span>` : ''}
          <div class="id">${esc(t.id)} · toma ${fechaCorta(t.fechaToma)}${dias !== null && ANTES_DE_ENVIO.indexOf(e) >= 0 ? ` · hace ${dias} día${dias === 1 ? '' : 's'}` : ''}</div>
        </div>
      </div>`;
}

function pintarLista() {
  const q = estado.busqueda.trim().toLowerCase();
  const trabajos = estado.trabajos.filter(t => !q || [t.id, t.iniciales, t.modelo, t.proveedor, t.producto].join(' ').toLowerCase().includes(q));
  const antiguedad = (a, b) => String(a.fechaToma).localeCompare(String(b.fechaToma)) || String(a.id).localeCompare(String(b.id));

  if (estado.ajustes && estado.ajustes.urlHoja) $('lnkHojaDatos').href = estado.ajustes.urlHoja;
  const inicio = estado.pestana === 'inicio';
  $('resumen').classList.toggle('oculto', !inicio);
  $('saludo').classList.toggle('oculto', !inicio);
  $('inBuscar').classList.toggle('oculto', inicio);
  const mios = estado.trabajos.filter(t => TURNO_ISABEL.indexOf(estadoDe(t)) >= 0).length;
  $('badgeInicio').textContent = mios;
  $('badgeInicio').classList.toggle('oculto', !mios);
  const h = new Date().getHours();
  $('saludo').textContent = (h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches') + ', Isabel. ' +
    (mios ? `Tienes ${mios} cosa${mios === 1 ? '' : 's'} pendiente${mios === 1 ? '' : 's'}.` : 'No tienes nada pendiente.');
  $('resumen').innerHTML = BLOQUES.slice(0, 3).map(bq => {
    const n = estado.trabajos.filter(t => bq.estados.indexOf(estadoDe(t)) >= 0).length;
    return `<a href="#bloque-${bq.id}"${bq.id === 'enviados' ? ' data-tab="trabajos"' : ''}><b>${n}</b><span>${bq.titulo.toLowerCase()}</span></a>`;
  }).join('');

  if (!estado.trabajos.length) {
    $('lista').innerHTML = '<div class="vacio">Todavía no hay trabajos.<br>Pulsa Nuevo para añadir el primero.</div>';
    return;
  }
  const bloques = inicio ? BLOQUES.slice(0, 2) : BLOQUES;
  const html = bloques.map(bq => {
    let lista = trabajos.filter(t => bq.estados.indexOf(estadoDe(t)) >= 0).sort(antiguedad);
    if (bq.id === 'entregados') lista = lista.reverse().slice(0, q ? 100 : 15); // los entregados, los últimos primero
    if (!lista.length) return bq.id === 'isabel' && !q ? `<h3 class="bloque" id="bloque-${bq.id}">${bq.titulo}</h3><div class="vacio corto">Nada pendiente. 👌</div>` : '';
    return `<h3 class="bloque" id="bloque-${bq.id}">${bq.titulo} <span>${lista.length}</span></h3>` + lista.map(tarjeta).join('');
  }).join('');
  $('lista').innerHTML = html || '<div class="vacio">No hay trabajos con esa búsqueda.</div>';
}

function insigniaPropuesta(t) {
  const p = estado.propuestas[t.id];
  if (p === 'Leída') return '<span class="propuesta lista">Propuesta lista</span>';
  if (p === 'Revisada') return '<span class="propuesta">Propuesta revisada</span>';
  if (p === 'PDF generado') return `<span class="propuesta">${esTaller(t) ? 'Hoja de taller hecha' : 'Protocolo hecho'}</span>`;
  return '';
}

// ─────────────── Ficha ───────────────

// Desplegables encadenados: Producto → Proveedor → Modelo, filtrados con el catálogo
const OTRO = '__otro';

function opcionesCatalogo(campo, filtro) {
  const igual = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  const fuentes = estado.catalogo.concat(estado.trabajos.filter(t => t.proveedor && t.modelo));
  const valores = fuentes
    .filter(c => Object.keys(filtro).every(k => igual(c[k], filtro[k])))
    .map(c => String(c[campo]).trim())
    .filter(Boolean);
  const unicos = [];
  valores.forEach(v => { if (!unicos.some(u => igual(u, v))) unicos.push(v); });
  return unicos.sort((a, b) => a.localeCompare(b, 'es'));
}

function pintarSelect(idSel, idInput, lista, valor, textoVacio, textoOtro) {
  const sel = $(idSel), input = $(idInput);
  const v = String(valor || '').trim();
  if (v && !lista.some(x => x.toLowerCase() === v.toLowerCase())) lista = lista.concat([v]);
  sel.innerHTML = `<option value="">${esc(textoVacio)}</option>` +
    lista.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('') +
    `<option value="${OTRO}">${esc(textoOtro)}</option>`;
  // Si solo hay una opción y no hay nada elegido, se elige sola
  const elegido = v || (lista.length === 1 ? lista[0] : '');
  sel.value = elegido ? (lista.find(x => x.toLowerCase() === elegido.toLowerCase()) || elegido) : '';
  input.value = sel.value;
  input.classList.add('oculto');
}

function actualizarProveedores(valor) {
  const producto = $('fProducto').value;
  const lista = opcionesCatalogo('proveedor', { producto });
  pintarSelect('fProveedorSel', 'fProveedor', lista, valor, lista.length ? 'Elige proveedor' : 'Sin proveedores guardados', '+ Otro proveedor…');
}

function actualizarModelos(valor) {
  const producto = $('fProducto').value, proveedor = $('fProveedor').value.trim();
  const lista = proveedor ? opcionesCatalogo('modelo', { producto, proveedor }) : [];
  pintarSelect('fModeloSel', 'fModelo', lista, valor,
    !proveedor ? 'Elige antes el proveedor' : (lista.length ? 'Elige modelo' : 'Sin modelos guardados'), '+ Otro modelo…');
  const n = lista.length;
  $('avisoCatalogo').textContent = proveedor && n ? `${n} modelo${n === 1 ? '' : 's'} de ${proveedor} para ${producto.toLowerCase()}` : '';
}

function alElegir(idSel, idInput, despues) {
  const sel = $(idSel), input = $(idInput);
  if (sel.value === OTRO) {
    input.value = '';
    input.classList.remove('oculto');
    input.focus();
  } else {
    input.value = sel.value;
    input.classList.add('oculto');
  }
  if (despues) despues();
}

function abrirFicha(t, padre) {
  estado.actual = t || null;
  estado.nuevoVinculado = !t && padre ? padre.id : '';
  const nuevo = !t;
  history.pushState({ ficha: true }, '');

  $('titulo').textContent = nuevo ? 'Nuevo trabajo' : `${t.iniciales} · ${t.id}`;
  $('fichaCabecera').innerHTML = '';
  $('fIniciales').value = nuevo ? (padre ? padre.iniciales : '') : t.iniciales;
  $('fFechaToma').value = nuevo ? (padre ? String(padre.fechaToma || '').slice(0, 10) || hoyISO() : hoyISO()) : String(t.fechaToma || '').slice(0, 10);
  $('fProducto').value = nuevo ? (padre ? 'Respaldo' : 'Silla de ruedas') : (t.producto || 'Otro');
  actualizarProveedores(nuevo ? '' : t.proveedor);
  actualizarModelos(nuevo ? '' : t.modelo);
  $('fPendiente').value = nuevo ? '' : (t.pendienteDe || '');
  $('fPreferencias').value = nuevo ? '' : (t.preferencias || '');
  $('fNotas').value = nuevo ? '' : (t.notas || '');

  $('panelEstado').classList.toggle('oculto', nuevo);
  $('panelEnvio').classList.add('oculto'); // v14: el correo lo deja el conforme en Borradores de Gmail
  $('btnCarpeta').classList.toggle('oculto', nuevo || !t.carpeta);
  if (!nuevo && t.carpeta) $('btnCarpeta').href = t.carpeta;
  $('btnGuardar').textContent = nuevo ? 'Crear trabajo' : 'Guardar cambios';

  if (!nuevo) pintarEstado(t);
  pintarVinculos(t);
  pintarPanelEnvio(t);
  if (nuevo && padre) $('titulo').textContent = 'Nueva pieza para ' + padre.id;
  estado.fotosPendientes = [];
  cargarFotos(t);
  pintarResumenToma();
  pintarPanelProtocolo(t);
  pintarCircuito(t);
  mostrar('vFicha');
  if (nuevo) setTimeout(() => $('fIniciales').focus(), 100);
}

// ─────────────── Circuito con Claude (v14) ───────────────
// Propuesta de silla → elección → protocolo + análisis → conforme o cambios → borrador en Gmail.

const sillasDelCatalogo = () => estado.catalogo.filter(c => /silla/i.test(c.producto));

async function pintarCircuito(t) {
  const panel = $('panelCircuito');
  if (!t) { panel.classList.add('oculto'); return; }
  panel.classList.remove('oculto');
  const e = estadoDe(t);
  const cab = (titulo, texto) => `<h2>${esc(titulo)}</h2>${texto ? `<p class="aviso" style="margin-top:0">${texto}</p>` : ''}`;
  if (TURNO_CLAUDE.indexOf(e) >= 0) {
    const textos = {
      'Medidas subidas': 'Claude lee la hoja de medidas y te propone la silla. La tendrás aquí en menos de una hora.',
      'Silla elegida': 'Claude está rellenando el protocolo de la silla elegida y preparando el análisis. Te avisará cuando esté.',
      'Cambios pedidos': 'Claude está haciendo los cambios que has pedido. Te avisará cuando esté.'
    };
    panel.innerHTML = cab('Está con Claude', textos[e] + (e === 'Medidas subidas' ? ' Si aún no has subido la foto de la hoja o rellenado la toma en la app, hazlo abajo.' : ''));
    return;
  }
  if (['Enviado', 'Recibido', 'Entregado'].indexOf(e) >= 0) {
    panel.innerHTML = cab(e, e === 'Entregado' ? 'Trabajo terminado.' : 'Marca abajo cuando lo recibas y cuando lo entregues.');
    cargarDocumentos(t, panel, false);
    return;
  }
  if (e === 'Borrador preparado') {
    panel.innerHTML = cab('Envía el correo', 'El correo a la oficina está en tus <b>Borradores de Gmail</b> con el protocolo adjunto. Revísalo y envíalo: la app lo marcará como enviado sola.') +
      '<a class="btn btn-p" href="https://mail.google.com/mail/u/0/#drafts" target="_blank" rel="noopener">Abrir Borradores de Gmail</a>' +
      '<button class="btn btn-s" id="cDeNuevo">Volver a revisar el protocolo</button>';
    $('cDeNuevo').onclick = () => accionCircuito('cambiarEstado', { id: t.id, estado: 'Por revisar' }, 'Vuelve a revisarlo');
    cargarDocumentos(t, panel, false);
    return;
  }
  // Propuesta de silla y Por revisar necesitan la propuesta
  panel.innerHTML = cab(e === 'Propuesta de silla' ? 'Elige la silla' : 'Revisa el protocolo', 'Cargando…');
  let p = null;
  try { p = (await api('propuesta', { id: t.id })).propuesta; } catch (err) { panel.innerHTML = cab('Sin conexión', 'No se ha podido cargar la propuesta: ' + esc(err.message)); return; }
  if (!estado.actual || estado.actual.id !== t.id) return;
  if (e === 'Propuesta de silla') pintarEleccion(t, p || {}, panel);
  else pintarRevisar(t, p || {}, panel);
}

function pintarEleccion(t, p, panel) {
  const cand = p.candidatas || [];
  const recomendada = p.recomendada || (cand[0] && cand[0].modelo) || '';
  const tarjetas = cand.map(c => `
    <div class="cand ${c.modelo === recomendada ? 'reco' : ''}">
      ${c.modelo === recomendada ? '<div class="etiq">Recomendada</div>' : ''}
      <b>${esc(c.modelo)}</b> <small>${esc(c.proveedor || '')}</small>
      ${c.encaje ? `<div class="encaje">${esc(c.encaje)}</div>` : ''}
      <p>${esc(c.motivo || '')}</p>
      <button class="btn ${c.modelo === recomendada ? 'btn-p' : 'btn-s'}" data-elegir="${esc(c.modelo)}" data-prov="${esc(c.proveedor || '')}">Elegir ${esc(c.modelo)}</button>
    </div>`).join('');
  const otras = sillasDelCatalogo().filter(c => !cand.some(x => x.modelo === c.modelo));
  panel.innerHTML = `<h2>Elige la silla</h2>
    ${p.resumen ? `<p class="resumen-p">${esc(p.resumen)}</p>` : ''}
    ${tarjetas || '<p class="aviso">Claude no ha dejado candidatas. Elige una del catálogo.</p>'}
    <details class="otra"><summary>Prefiero otra silla</summary>
      <select id="cOtra">${otras.map(c => `<option value="${esc(c.modelo)}" data-prov="${esc(c.proveedor)}">${esc(c.modelo)} · ${esc(c.proveedor)}</option>`).join('')}</select>
      <button class="btn btn-s" id="cElegirOtra">Elegir esta</button>
    </details>
    <label for="cComentario">Algo que deba saber Claude (opcional)</label>
    <textarea id="cComentario" placeholder="Ruedas traseras de 22, color azul…"></textarea>`;
  panel.querySelectorAll('[data-elegir]').forEach(b => b.onclick = () => elegir(t, b.dataset.elegir, b.dataset.prov));
  const sel = $('cOtra');
  $('cElegirOtra').onclick = () => { const o = sel.options[sel.selectedIndex]; if (o) elegir(t, o.value, o.dataset.prov); };
}

function elegir(t, modelo, proveedor) {
  if (!confirm(`¿Elegir ${modelo}? Claude rellenará su protocolo.`)) return;
  accionCircuito('elegirSilla', { id: t.id, modelo, proveedor, comentario: $('cComentario') ? $('cComentario').value.trim() : '' }, 'Silla elegida: ' + modelo);
}

function pintarRevisar(t, p, panel) {
  const historial = (p.cambios || []).map(c => `<li><small>${fechaCorta(c.fecha)}</small> ${esc(c.texto)}${c.respuesta ? `<br><i>${esc(c.respuesta)}</i>` : ''}</li>`).join('');
  panel.innerHTML = `<h2>Revisa el protocolo</h2>
    ${p.resumen ? `<p class="resumen-p">${esc(p.resumen)}</p>` : ''}
    <div class="docs">
      ${p.pdf ? `<a class="btn btn-s" href="${esc(p.pdf)}" target="_blank" rel="noopener">Ver protocolo</a>` : ''}
      ${p.analisis ? `<a class="btn btn-s" href="${esc(p.analisis)}" target="_blank" rel="noopener">Ver análisis</a>` : ''}
    </div>
    <button class="btn btn-p" id="cConforme"${p.pdf ? '' : ' disabled'}>Conforme: preparar correo a oficina</button>
    <label for="cCambios">¿Cambiarías algo?</label>
    <textarea id="cCambios" placeholder="Pon reposapiés elevables, cambia el color a azul…"></textarea>
    <button class="btn btn-s" id="cPedir">Pedir cambios</button>
    ${historial ? `<details class="otra"><summary>Cambios pedidos antes</summary><ul class="anotaciones">${historial}</ul></details>` : ''}`;
  $('cConforme').onclick = async () => {
    if (!confirm('¿Conforme? Se dejará el correo a la oficina en tus Borradores de Gmail, con el protocolo adjunto. No se envía nada.')) return;
    const j = await accionCircuito('conforme', { id: t.id }, 'Correo preparado en Borradores');
    if (j && j.para) toast('Borrador para ' + j.para + ' listo en Gmail');
  };
  $('cPedir').onclick = () => {
    const texto = $('cCambios').value.trim();
    if (!texto) { toast('Escribe qué hay que cambiar'); $('cCambios').focus(); return; }
    accionCircuito('pedirCambios', { id: t.id, texto }, 'Cambios enviados a Claude');
  };
}

/** Enlaces al protocolo y al análisis en los pasos finales. */
async function cargarDocumentos(t, panel) {
  if (estado.codigo === 'demo' && !(demoProp || []).length) return;
  try {
    const p = (await api('propuesta', { id: t.id })).propuesta;
    if (!p || !estado.actual || estado.actual.id !== t.id) return;
    const enlaces = [p.pdf ? `<a class="btn btn-s" href="${esc(p.pdf)}" target="_blank" rel="noopener">Ver protocolo</a>` : '',
      p.analisis ? `<a class="btn btn-s" href="${esc(p.analisis)}" target="_blank" rel="noopener">Ver análisis</a>` : ''].join('');
    if (enlaces) panel.insertAdjacentHTML('beforeend', `<div class="docs">${enlaces}</div>`);
  } catch (e) { /* sin conexión: los documentos siguen en la carpeta del trabajo */ }
}

async function accionCircuito(accion, datos, mensaje) {
  cargando(true);
  try {
    const j = await api(accion, datos);
    if (j.trabajo) { sustituir(j.trabajo); guardarCache(); estado.actual = j.trabajo; pintarEstado(j.trabajo); pintarCircuito(j.trabajo); }
    toast(mensaje);
    return j;
  } catch (e) {
    toast('No se ha podido: ' + e.message);
    return null;
  } finally {
    cargando(false);
  }
}

// ─────────────── Piezas vinculadas a una silla ───────────────

const trabajoPorId = id => estado.trabajos.find(x => x.id === id);
const piezasDe = t => t ? estado.trabajos.filter(x => x.vinculado === t.id) : [];
const esTaller = t => !!t && String(t.proveedor || '').toLowerCase() === 'taller';

function pintarVinculos(t) {
  const panel = $('panelVinculo');
  const padreId = t ? t.vinculado : estado.nuevoVinculado;
  const padre = padreId ? trabajoPorId(padreId) : null;
  const piezas = piezasDe(t);
  const esSilla = t && t.producto === 'Silla de ruedas';
  if (!padreId && !piezas.length && !esSilla) { panel.classList.add('oculto'); return; }
  panel.classList.remove('oculto');
  const enlace = x => `<button type="button" class="enlace-trabajo" data-abrir="${esc(x.id)}"><b>${esc(x.id)}</b> · ${esc(x.modelo || x.producto)}<span>${esc(x.estado)}</span></button>`;
  let html = '';
  if (padreId) html += `<h2>Va con la silla</h2>${padre ? enlace(padre) : `<p class="aviso">${esc(padreId)}</p>`}`;
  if (esSilla) {
    html += `<h2>Piezas de esta silla</h2>${piezas.length ? piezas.map(enlace).join('') : '<p class="aviso" style="margin-top:0">Respaldo, asiento, cojín, reposacabezas… que vayan con esta silla.</p>'}
      <button class="btn btn-s" id="btnAnadirPieza" type="button">+ Añadir pieza a esta silla</button>`;
  }
  panel.innerHTML = html;
  panel.querySelectorAll('[data-abrir]').forEach(b => b.addEventListener('click', () => {
    const x = trabajoPorId(b.dataset.abrir);
    if (x) { history.back(); setTimeout(() => abrirFicha(x), 50); }
  }));
  const bp = $('btnAnadirPieza');
  if (bp) bp.addEventListener('click', () => { const padreT = t; history.back(); setTimeout(() => abrirFicha(null, padreT), 50); });
}

function pintarPanelEnvio(t) {
  const taller = esTaller(t);
  $('tituloEnvio').textContent = taller ? 'Enviar al taller' : 'Enviar a oficina';
  $('btnEnviarOficina').textContent = taller ? 'Preparar correo al taller' : 'Preparar correo a oficina';
  $('avisoEnvio').textContent = taller
    ? 'Se abre tu correo con el taller y el asunto puestos. Adjunta la hoja de taller y envía: la app lo marcará como enviado sola.'
    : 'Se abre tu correo con el destinatario y el asunto puestos. Adjunta el protocolo y envía: la app lo marcará como enviado sola.';
}

function pintarEstado(t) {
  const actual = estadoDe(t);
  const i = ESTADOS.indexOf(actual);
  $('pasos').innerHTML = ESTADOS.map((_, k) => `<div class="${k <= i ? 'hecho' : ''}"></div>`).join('');
  $('estadoActual').innerHTML = `<span class="estado ${CLASE_ESTADO[actual] || ''}">${esc(actual)}</span>`;
  // A mano solo se marcan los pasos que pasan fuera de la app
  const manuales = ['Enviado', 'Recibido', 'Entregado'];
  $('estados').innerHTML = manuales.map(e =>
    `<button data-estado="${esc(e)}" class="${e === actual ? 'actual' : ''}">${esc(e)}</button>`).join('');
  const dias = diasDesdeToma(t);
  const filas = [
    ['Toma de medidas', t.fechaToma],
    ['Enviado', t.fechaEnvio],
    ['Recibido', t.fechaRecepcion],
    ['Entregado', t.fechaEntrega]
  ].filter(f => f[1]).map(f => `<div><span>${f[0]}:</span> ${fechaCorta(f[1])}</div>`);
  if (dias !== null && ANTES_DE_ENVIO.indexOf(actual) >= 0) filas.push(`<div><span>Días desde la toma:</span> ${dias}</div>`);
  $('fechas').innerHTML = filas.join('');
}

function leerFormulario() {
  return {
    iniciales: $('fIniciales').value.trim().toUpperCase(),
    fechaToma: $('fFechaToma').value || hoyISO(),
    producto: $('fProducto').value,
    proveedor: $('fProveedor').value.trim(),
    modelo: $('fModelo').value.trim(),
    pendienteDe: $('fPendiente').value.trim(),
    preferencias: $('fPreferencias').value.trim(),
    notas: $('fNotas').value.trim(),
    vinculado: estado.actual ? (estado.actual.vinculado || '') : (estado.nuevoVinculado || '')
  };
}

async function guardar() {
  const datos = leerFormulario();
  if (!datos.iniciales) { toast('Pon las iniciales del paciente'); $('fIniciales').focus(); return; }
  cargando(true);
  try {
    if (estado.actual) {
      const j = await api('actualizar', { id: estado.actual.id, datos });
      sustituir(j.trabajo);
      toast('Cambios guardados');
    } else {
      const j = await api('crear', { datos });
      estado.trabajos.push(j.trabajo);
      toast(`Trabajo ${j.trabajo.id} creado`);
      const fotos = estado.fotosPendientes;
      estado.fotosPendientes = [];
      if (fotos.length) subirFotos(j.trabajo.id, fotos); // sigue en segundo plano
      tomaTrasCrear(j.trabajo); // si se rellenó la toma en la app antes de crear el trabajo
    }
    guardarCache();
    history.back();
  } catch (e) {
    toast('No se ha podido guardar: ' + e.message);
  } finally {
    cargando(false);
  }
}

async function cambiarEstado(nuevo) {
  const t = estado.actual;
  if (!t || nuevo === t.estado) return;
  cargando(true);
  try {
    // Guarda también lo que se haya escrito en el formulario
    await api('actualizar', { id: t.id, datos: leerFormulario() });
    const j = await api('cambiarEstado', { id: t.id, estado: nuevo });
    sustituir(j.trabajo);
    guardarCache();
    estado.actual = j.trabajo;
    pintarEstado(j.trabajo);
    pintarCircuito(j.trabajo);
    toast('Estado: ' + nuevo);
  } catch (e) {
    toast('No se ha podido cambiar: ' + e.message);
  } finally {
    cargando(false);
  }
}

function sustituir(trabajo) {
  const i = estado.trabajos.findIndex(x => x.id === trabajo.id);
  if (i >= 0) estado.trabajos[i] = trabajo; else estado.trabajos.push(trabajo);
}

function guardarCache() {
  almacen.guardar('ortobel_cache', JSON.stringify(estado.trabajos));
  pintarLista();
}

/** Código de pedido de un trabajo (respaldos por talla…), si tiene. */
async function codigoDeTrabajo(t) {
  if (!estado.propuestas[t.id] || !tieneFicha(t)) return '';
  try {
    const j = await api('propuesta', { id: t.id });
    return (j.propuesta && j.propuesta.seleccion && j.propuesta.seleccion.codigoPedido) || '';
  } catch (e) { return ''; } // sin conexión: se envía sin el código
}

async function enviarAOficina() {
  const t = estado.actual;
  if (!t) return;
  const taller = esTaller(t);
  // Silla y piezas que aún no se han enviado y van al mismo sitio: se ofrecen en el mismo correo
  const familia = [t.vinculado ? trabajoPorId(t.vinculado) : null].concat(piezasDe(t), t.vinculado ? piezasDe(trabajoPorId(t.vinculado)) : [])
    .filter(x => x && x.id !== t.id && ANTES_DE_ENVIO.indexOf(x.estado) >= 0 && esTaller(x) === taller)
    .filter((x, i, a) => a.findIndex(y => y.id === x.id) === i);
  let juntos = [t];
  if (familia.length && confirm(`¿Lo envías en el mismo correo que ${familia.map(x => x.id + ' (' + (x.modelo || x.producto) + ')').join(', ')}?`)) juntos = juntos.concat(familia);
  const lineas = [];
  for (const x of juntos) {
    const codigo = await codigoDeTrabajo(x);
    lineas.push(`· ${x.modelo || x.producto}${codigo ? ': ' + (x.proveedor ? x.proveedor + ' · ' : '') + codigo : ''} [${x.id}]`);
  }
  const ids = juntos.map(x => x.id).join('] [');
  const nombre = juntos.length > 1 ? juntos.map(x => x.modelo || x.producto).join(' + ') : (t.modelo || t.producto);
  const asunto = `${taller ? 'Taller' : 'Pedido'} ${t.iniciales} – ${nombre} [${ids}]`;
  const cuerpo = taller
    ? `Hola,\n\nOs paso para fabricar, del paciente ${t.iniciales}:\n\n${lineas.join('\n')}\n\nOs adjunto la hoja de taller con las medidas.\n\nUn saludo.`
    : `Hola,\n\nPor favor, pedid para el paciente ${t.iniciales}:\n\n${lineas.join('\n')}\n\nOs adjunto ${juntos.length > 1 ? 'los protocolos' : 'el protocolo'}.\n\nUn saludo.`;
  const para = (taller ? estado.ajustes.correoTaller : estado.ajustes.correoOficina) || '';
  if (!para) toast(taller ? 'Falta el correo del taller en la pestaña Ajustes de la hoja' : 'Falta el correo de la oficina en la pestaña Ajustes de la hoja');
  else toast('Abriendo el correo para ' + para + '…');
  window.location.href = `mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

// ─────────────── Fotos ───────────────
// Se reducen en el móvil (lado mayor 2000 px) para que suban rápido con poca cobertura y sigan siendo legibles.

function reducirFoto(archivo) {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onerror = () => mal(new Error('No se ha podido leer la foto'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => mal(new Error('El archivo no es una imagen válida'));
      img.onload = () => {
        const max = 2000;
        const escala = Math.min(1, max / Math.max(img.width, img.height));
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.round(img.width * escala);
        lienzo.height = Math.round(img.height * escala);
        lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
        const url = lienzo.toDataURL('image/jpeg', 0.85);
        ok({ url, datos: url.split(',')[1], mime: 'image/jpeg' });
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}

function nombreFoto(id, n) {
  const d = new Date();
  const dos = x => String(x).padStart(2, '0');
  return `${id} toma ${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}-${dos(d.getMinutes())}-${dos(d.getSeconds())}${n ? ' (' + n + ')' : ''}.jpg`;
}

function pintarGaleria(fotos, subiendo = []) {
  const html = fotos.map(f => `<a href="${esc(f.url)}" target="_blank" rel="noopener">${f.miniatura
      ? `<img src="${esc(f.miniatura)}" alt="${esc(f.nombre)}">`
      : `<span class="sin">${esc(f.nombre)}</span>`}</a>`)
    .concat(subiendo.map(f => `<div><img src="${esc(f.url)}" alt=""><span class="subiendo">Subiendo…</span></div>`))
    .concat(estado.fotosPendientes.map(f => `<div><img src="${esc(f.url)}" alt=""></div>`))
    .join('');
  $('galeria').innerHTML = html;
  const total = fotos.length + subiendo.length + estado.fotosPendientes.length;
  $('avisoFotos').textContent = estado.actual
    ? (total ? `${total} foto${total === 1 ? '' : 's'} en la carpeta del trabajo` : 'Haz una foto a la hoja de medidas para no perderla.')
    : (estado.fotosPendientes.length ? 'Se subirán al crear el trabajo.' : 'Haz una foto a la hoja de medidas para no perderla.');
}

let fotosActuales = [];

async function cargarFotos(t) {
  fotosActuales = [];
  pintarGaleria([]);
  if (!t) return;
  $('avisoFotos').textContent = 'Cargando fotos…';
  try {
    const j = await api('listarFotos', { id: t.id });
    if (estado.actual && estado.actual.id === t.id) { fotosActuales = j.fotos; pintarGaleria(fotosActuales); }
  } catch (e) {
    $('avisoFotos').textContent = 'No se han podido cargar las fotos.';
  }
}

async function subirFotos(id, reducidas) {
  let fallos = 0;
  const pendientes = reducidas.slice();
  if (estado.actual && estado.actual.id === id) pintarGaleria(fotosActuales, pendientes);
  for (let i = 0; i < reducidas.length; i++) {
    try {
      const j = await api('subirFoto', { id, nombre: nombreFoto(id, reducidas.length > 1 ? i + 1 : 0), mime: reducidas[i].mime, datos: reducidas[i].datos });
      if (!j.foto.miniatura) j.foto.miniatura = reducidas[i].url; // mientras Drive prepara la miniatura
      if (estado.actual && estado.actual.id === id) fotosActuales.push(j.foto);
    } catch (e) { fallos++; }
    pendientes.shift();
    if (estado.actual && estado.actual.id === id) pintarGaleria(fotosActuales, pendientes);
  }
  if (fallos) toast(`${fallos} foto${fallos === 1 ? '' : 's'} no se ha${fallos === 1 ? '' : 'n'} podido subir. Prueba otra vez con cobertura.`);
  else toast(reducidas.length === 1 ? 'Foto guardada' : `${reducidas.length} fotos guardadas`);
}

async function alElegirFotos(e) {
  const archivos = Array.from(e.target.files || []);
  e.target.value = '';
  if (!archivos.length) return;
  let reducidas;
  try { reducidas = await Promise.all(archivos.map(reducirFoto)); }
  catch (err) { toast(err.message); return; }
  if (estado.actual) {
    subirFotos(estado.actual.id, reducidas);
  } else {
    estado.fotosPendientes.push(...reducidas);
    pintarGaleria([]);
  }
}

// ─────────────── Protocolo del proveedor (fase 2) ───────────────

function tieneFicha(t) {
  return !!t && estado.modelosConFicha.some(m => m.toLowerCase() === String(t.modelo || '').toLowerCase());
}

function pintarPanelProtocolo(t) {
  const panel = $('panelProtocolo');
  panel.classList.add('oculto'); // v14: lo sustituye el panel del circuito
  if (!estado.revisionAMano || !t || !tieneFicha(t)) return;
  panel.classList.remove('oculto');
  const p = estado.propuestas[t.id];
  const taller = esTaller(t);
  $('tituloProtocolo').textContent = taller ? 'Hoja de taller' : 'Protocolo del proveedor';
  $('btnVerProtocolo').textContent = taller ? 'Abrir hoja de taller' : 'Abrir protocolo generado';
  $('btnRevisar').classList.toggle('oculto', !p || p === 'No se puede leer');
  $('btnVerProtocolo').classList.add('oculto');
  if (p === 'PDF generado') mostrarEnlaceProtocolo(t);
  const textos = {
    'Leída': 'La propuesta está lista. Revísala antes de generar el protocolo.',
    'Revisada': 'Propuesta revisada. Cuando quieras, genera el protocolo.',
    'PDF generado': taller ? 'Hoja de taller generada y guardada en la carpeta del trabajo.' : 'Protocolo generado y guardado en la carpeta del trabajo.',
    'No se puede leer': 'La foto no se ha podido leer. Haz otra foto con la hoja entera, recta y con buena luz.'
  };
  $('textoProtocolo').textContent = textos[p] ||
    'En cuanto subas la foto de la plantilla, la propuesta estará lista en menos de una hora (de lunes a sábado, de 8 a 21 h).';
  $('btnRevisar').textContent = p === 'PDF generado' ? 'Ver o cambiar la propuesta' : 'Revisar propuesta';
}

/** Busca el PDF generado para poder abrirlo siempre desde la ficha. */
async function mostrarEnlaceProtocolo(t) {
  const b = $('btnVerProtocolo');
  if (estado.codigo === 'demo') {
    if (window.ORTOBEL_PAGINAS_DEMO || esTaller(t)) { b.removeAttribute('href'); b.classList.remove('oculto'); }
    return;
  }
  try {
    const j = await api('propuesta', { id: t.id });
    if (estado.actual && estado.actual.id === t.id && j.propuesta && j.propuesta.pdf) {
      b.href = j.propuesta.pdf;
      b.classList.remove('oculto');
    }
  } catch (e) { /* sin conexión: el PDF sigue en la carpeta del trabajo */ }
}

/** Vista previa del protocolo marcado (modo prueba): páginas del PDF con las X encima. */
function verProtocoloDemo(ficha, sel) {
  const paginas = window.ORTOBEL_PAGINAS_DEMO;
  if (!paginas) { toast('En el modo prueba no se genera el PDF, pero así quedaría la propuesta.'); return; }
  const W = ficha.tamano ? ficha.tamano[0] : 595.276, H = ficha.tamano ? ficha.tamano[1] : 841.89;
  const marcas = posicionesMarcas(ficha, sel);
  $('protTitulo').textContent = `Protocolo ${ficha.modelo} · ${marcas.length} opciones marcadas`;
  $('protNota').textContent = 'Las X azules son las opciones marcadas. Desliza para ver todas las páginas.';
  $('protPaginas').innerHTML = paginas.map((src, i) => {
    const xs = marcas.filter(m => m.pag === i + 1).map(m =>
      m.tipo === 'recuadro' ? `<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" fill="none" stroke="#1733bf" stroke-width="1.8"/>`
      : m.tipo === 'texto' ? `${m.tapar ? `<rect x="${m.tapar.x}" y="${m.tapar.y}" width="${m.tapar.w}" height="${m.tapar.h}" fill="#fff"/>` : ''}<text x="${m.x}" y="${m.y}" font-size="${m.tamano || 10}" font-weight="700" font-family="Helvetica,Arial" fill="#1733bf">${esc(m.texto)}</text>`
      : `<g stroke="#1733bf" stroke-width="1.6" stroke-linecap="round"><line x1="${m.x - 4}" y1="${m.y - 4}" x2="${m.x + 4}" y2="${m.y + 4}"/><line x1="${m.x - 4}" y1="${m.y + 4}" x2="${m.x + 4}" y2="${m.y - 4}"/></g>`).join('');
    return `<div class="pag"><img src="${src}" alt="Página ${i + 1}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${xs}</svg></div>`;
  }).join('');
  history.pushState({ protocolo: true }, '');
  mostrar('vProtocolo');
  $('titulo').textContent = 'Protocolo · ' + (estado.actual ? estado.actual.iniciales : '');
  window.scrollTo(0, 0);
}

async function abrirRevision() {
  const t = estado.actual;
  if (!t) return;
  cargando(true);
  try {
    const j = await api('propuesta', { id: t.id });
    if (!j.propuesta || !j.ficha) { toast('Todavía no hay propuesta para este trabajo'); return; }
    estado.revision = { trabajo: t, propuesta: j.propuesta, ficha: j.ficha };
    $('revMedidas').classList.remove('oculto');
    $('btnGenerar').textContent = j.ficha.tipo === 'taller' ? 'Generar hoja de taller' : 'Generar protocolo';
    history.pushState({ revision: true }, '');
    pintarRevision();
    mostrar('vRevision');
    $('titulo').textContent = 'Revisar · ' + t.iniciales;
  } catch (e) {
    toast('No se ha podido abrir la propuesta: ' + e.message);
  } finally {
    cargando(false);
  }
}

const NOMBRE_MEDIDA = {
  A: 'A · Hombro a cabeza', B: 'B · Asiento a hombro', C: 'C · Asiento a axila', D: 'D · Asiento a codo',
  E: 'E · Profundidad (espalda–corva)', F: 'F · Corva a suelo', K: 'K · Longitud del pie',
  G: 'G · Ancho hombros', H: 'H · Ancho tórax', I: 'I · Ancho cintura', J: 'J · Ancho cadera',
  peso: 'Peso', estatura: 'Estatura', cojin: 'Grosor cojín', respaldo: 'Grosor respaldo', calzado: 'Pierna medida'
};

function pintarRevision() {
  const { trabajo: t, propuesta: p, ficha: f } = estado.revision;
  const sel = p.seleccion || { codigos: [] };
  const elegidos = new Set(sel.codigos || []);
  $('revCabecera').innerHTML = `<b style="font-size:17px">${esc(f.modelo)}</b><br><span class="aviso">${esc(t.iniciales)} · ${esc(t.id)} · leída ${fechaCorta(p.fecha)}</span>
    ${p.resumen ? `<p style="margin:8px 0 0;font-size:14px">${esc(p.resumen)}</p>` : ''}`;

  // Medidas leídas de la foto
  const m = Object.assign({}, p.medidas || {});
  const notas = [].concat(m.anotaciones || []).filter(Boolean);
  delete m.anotaciones;
  const filas = Object.keys(m).filter(k => m[k] !== '' && m[k] !== null)
    .map(k => `<div><span>${esc(NOMBRE_MEDIDA[k] || k)}:</span> <b>${esc(m[k])}</b></div>`).join('');
  $('revMedidas').innerHTML = '<h2>Medidas leídas de la foto</h2>' + (filas ? `<div class="medidas">${filas}</div>` : '<p class="aviso">Sin medidas.</p>')
    + (notas.length ? `<h2 style="margin-top:14px">Anotaciones a mano</h2><ul class="anotaciones">${notas.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '');

  // Avisos: los de la lectura + los que calcula la app
  pintarAvisosRevision();

  if (f.tipo === 'talla') { pintarTallas(); return; }
  if (f.tipo === 'taller') { pintarTaller(); return; }

  // Apartados
  const porApartado = {};
  (p.avisos || []).forEach(a => { if (a.apartado) porApartado[a.apartado] = a.nivel; });
  $('revApartados').innerHTML = f.apartados.map(ap => {
    const marca = porApartado[ap.id] ? (porApartado[ap.id] === 'rojo' ? 'rojo' : 'marcado') : '';
    const cab = `<h2>${esc(ap.titulo)}${ap.obligatorio ? '' : ' <span style="font-weight:400">(opcional)</span>'}</h2>${ap.nota ? `<p class="nota-ap">${esc(ap.nota)}</p>` : ''}`;
    if (ap.tipo === 'uno') {
      const actual = ap.opciones.find(o => elegidos.has(o.codigo));
      return `<div class="panel ${marca}" data-ap="${esc(ap.id)}">${cab}
        <select data-uno="${esc(ap.id)}"><option value="">— Sin elegir —</option>${ap.opciones.map(o =>
          `<option value="${esc(o.codigo)}" ${actual && actual.codigo === o.codigo ? 'selected' : ''}>${esc(o.texto)} · ${esc(o.codigo.replace('LEG-3101-', ''))}${o.estandar ? ' ◆' : ''}${o.precio && o.precio !== 'incl.' ? ' (' + esc(o.precio) + ')' : ''}</option>`).join('')}</select></div>`;
    }
    return `<div class="panel ${marca}" data-ap="${esc(ap.id)}">${cab}${ap.opciones.map(o =>
      `<label class="opc"><input type="checkbox" data-varios="${esc(ap.id)}" value="${esc(o.codigo)}" ${elegidos.has(o.codigo) ? 'checked' : ''}>
        <span>${esc(o.texto)}<small>${esc(o.codigo)}${o.precio ? ' · ' + esc(o.precio) : ''}</small></span></label>`).join('')}</div>`;
  }).join('') + pintarExtras(sel);

  $('revApartados').querySelectorAll('select,input').forEach(el => el.addEventListener('change', () => {
    if (el.dataset.uno === 'chasis' || el.dataset.uno === 'ruedas') {
      // El ancho fijado y la altura dependen del chasis y de las ruedas
      const s = leerSeleccionRevision();
      estado.revision.propuesta.seleccion = s;
      pintarRevision();
    } else {
      pintarAvisosRevision();
    }
  }));
}

// ── Productos que se piden por talla (respaldos, cojines…): se elige una casilla de la tabla ──
function codigoPedido(f, talla) {
  return talla ? String(f.codigo_pedido || '{talla}').replace('{talla}', talla) : '';
}

function pintarTallas() {
  const f = estado.revision.ficha, sel = estado.revision.propuesta.seleccion || {};
  const elegida = sel.talla || '';
  const anchos = [...new Set(f.tallas.map(t => t.ancho))].sort((a, b) => a - b);
  const altos = [...new Set(f.tallas.map(t => t.alto))].sort((a, b) => a - b);
  const celda = (an, al) => {
    const t = f.tallas.find(x => x.ancho === an && x.alto === al);
    if (!t) return '<td></td>';
    return `<td><button type="button" class="talla ${t.codigo === elegida ? 'sel' : ''}" data-talla="${esc(t.codigo)}">${esc(t.codigo)}${t.precio !== '885 €' && t.precio ? '<small>' + esc(t.precio) + '</small>' : ''}</button></td>`;
  };
  $('revApartados').innerHTML = `<div class="panel ${elegida ? '' : 'marcado'}"><h2>Talla</h2>${f.nota ? `<p class="nota-ap">${esc(f.nota)}</p>` : ''}
    <div class="tabla-tallas"><table><tr><th>Alto \\ Ancho</th>${anchos.map(a => `<th>${a}</th>`).join('')}</tr>
    ${altos.map(al => `<tr><th>${al}</th>${anchos.map(an => celda(an, al)).join('')}</tr>`).join('')}</table></div>
    <p style="margin:10px 0 0">Código para la oficina:<br><b id="revCodigo" style="font-size:17px">${esc(codigoPedido(f, elegida) || '— elige una talla —')}</b></p></div>`;
  $('revApartados').querySelectorAll('[data-talla]').forEach(b => b.addEventListener('click', () => {
    estado.revision.propuesta.seleccion = { talla: b.dataset.talla, codigos: [], codigoPedido: codigoPedido(f, b.dataset.talla) };
    pintarTallas();
    pintarAvisosRevision();
  }));
}

// ── Trabajos a medida para el taller: medidas editables + materiales ──
function pintarTaller() {
  const { trabajo: t, ficha: f } = estado.revision;
  const sel = estado.revision.propuesta.seleccion || {};
  const v = sel.valores || {}, o = sel.opciones || {};
  const silla = t.vinculado ? trabajoPorId(t.vinculado) : null;
  const grupos = [...new Set(f.campos.map(c => c.grupo))];
  $('revMedidas').innerHTML = silla ? `<h2>Va con la silla</h2><p style="margin:0">${esc(silla.id)} · ${esc(silla.modelo || silla.producto)}</p>` : '';
  $('revMedidas').classList.toggle('oculto', !silla);
  $('revApartados').innerHTML = grupos.map(g => `<div class="panel"><h2>${esc(g)}</h2><div class="medidas-edit">${f.campos.filter(c => c.grupo === g).map(c =>
      `<label><span>${esc(c.etiqueta)}</span><input inputmode="decimal" data-campo="${esc(c.id)}" value="${esc(v[c.id] ?? '')}"></label>`).join('')}</div></div>`).join('')
    + `<div class="panel"><h2>Fabricación</h2>${f.opciones.map(op => op.varias
      ? `<label>${esc(op.etiqueta)}</label>${op.valores.map(val => `<label class="opc"><input type="checkbox" data-opcion="${esc(op.id)}" value="${esc(val)}" ${(o[op.id] || []).includes(val) ? 'checked' : ''}><span>${esc(val)}</span></label>`).join('')}`
      : `<label>${esc(op.etiqueta)}</label><select data-opcion="${esc(op.id)}"><option value="">— Sin elegir —</option>${op.valores.map(val => `<option ${o[op.id] === val ? 'selected' : ''}>${esc(val)}</option>`).join('')}</select>`).join('')}
      <label for="revIndicaciones">Otras indicaciones para el taller</label><textarea id="revIndicaciones">${esc(sel.indicaciones || '')}</textarea></div>`;
  $('revApartados').querySelectorAll('input,select,textarea').forEach(el => el.addEventListener('change', pintarAvisosRevision));
  $('btnGenerar').textContent = 'Generar hoja de taller';
  pintarAvisosRevision();
}

function leerSeleccionTaller() {
  const valores = {}, opciones = {};
  document.querySelectorAll('#revApartados [data-campo]').forEach(i => { const x = i.value.trim(); if (x) valores[i.dataset.campo] = x; });
  document.querySelectorAll('#revApartados select[data-opcion]').forEach(s => { if (s.value) opciones[s.dataset.opcion] = s.value; });
  document.querySelectorAll('#revApartados input[data-opcion]:checked').forEach(c => (opciones[c.dataset.opcion] = opciones[c.dataset.opcion] || []).push(c.value));
  return { valores, opciones, indicaciones: ($('revIndicaciones') ? $('revIndicaciones').value.trim() : ''), codigos: [] };
}

/** Contenido de la hoja de taller (lo usan el PDF y la vista previa). */
function contenidoHojaTaller(t, f, sel) {
  const silla = t.vinculado ? trabajoPorId(t.vinculado) : null;
  const v = sel.valores || {}, o = sel.opciones || {};
  const secciones = [...new Set(f.campos.map(c => c.grupo))].map(g => ({
    titulo: g, filas: f.campos.filter(c => c.grupo === g && v[c.id] !== undefined && v[c.id] !== '').map(c => [c.etiqueta, v[c.id] + ' cm'])
  })).filter(s => s.filas.length);
  const fab = f.opciones.map(op => [op.etiqueta, Array.isArray(o[op.id]) ? o[op.id].join(', ') : (o[op.id] || '—')]);
  if (silla) fab.push(['Silla', `${silla.modelo || silla.producto}${silla.proveedor ? ' (' + silla.proveedor + ')' : ''} · ${silla.id}`]);
  secciones.push({ titulo: 'Fabricación', filas: fab });
  return {
    titulo: `${t.modelo || t.producto} · ${t.iniciales}`,
    sub: `${t.id} · toma de medidas ${fechaCorta(t.fechaToma)}`,
    secciones, indicaciones: sel.indicaciones || ''
  };
}

function verHojaTaller(t, f, sel) {
  const c = contenidoHojaTaller(t, f, sel);
  $('protTitulo').textContent = 'Hoja de taller';
  $('protNota').textContent = 'Así le llega al taller: solo las medidas tomadas, con letra grande.';
  $('protPaginas').innerHTML = `<div class="hoja-taller"><h3>${esc(c.titulo)}</h3><p class="aviso">${esc(c.sub)}</p>
    ${c.secciones.map(s => `<h4>${esc(s.titulo)}</h4><table>${s.filas.map(r => `<tr><td>${esc(r[0])}</td><td><b>${esc(r[1])}</b></td></tr>`).join('')}</table>`).join('')}
    ${c.indicaciones ? `<h4>Otras indicaciones</h4><p>${esc(c.indicaciones)}</p>` : ''}</div>`;
  history.pushState({ protocolo: true }, '');
  mostrar('vProtocolo');
  $('titulo').textContent = 'Hoja de taller · ' + t.iniciales;
  window.scrollTo(0, 0);
}

/** Crea el PDF de la hoja de taller desde cero, en A4 y con letra grande. */
async function pdfHojaTaller(t, f, sel) {
  const c = contenidoHojaTaller(t, f, sel);
  const doc = await PDFLib.PDFDocument.create();
  const normal = await doc.embedFont(PDFLib.StandardFonts.Helvetica), negrita = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const turquesa = PDFLib.rgb(0.05, 0.49, 0.45), gris = PDFLib.rgb(0.35, 0.35, 0.35);
  const latin = s => String(s).replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '');
  let pag = doc.addPage([595.28, 841.89]), y = 790;
  const nueva = () => { pag = doc.addPage([595.28, 841.89]); y = 790; };
  pag.drawText('HOJA DE TALLER', { x: 50, y, size: 11, font: negrita, color: turquesa }); y -= 26;
  pag.drawText(latin(c.titulo), { x: 50, y, size: 20, font: negrita }); y -= 20;
  pag.drawText(latin(c.sub), { x: 50, y, size: 11, font: normal, color: gris }); y -= 30;
  c.secciones.forEach(s => {
    if (y < 90 + 20 * Math.min(s.filas.length, 2)) nueva(); // el título nunca se queda solo al final
    pag.drawText(latin(s.titulo.toUpperCase()), { x: 50, y, size: 11, font: negrita, color: turquesa }); y -= 8;
    pag.drawLine({ start: { x: 50, y }, end: { x: 545, y }, thickness: 0.8, color: turquesa }); y -= 18;
    s.filas.forEach(r => {
      if (y < 60) nueva();
      pag.drawText(latin(r[0]), { x: 56, y, size: 12, font: normal });
      pag.drawText(latin(r[1]), { x: 330, y, size: 13, font: negrita });
      y -= 20;
    });
    y -= 10;
  });
  if (c.indicaciones) {
    if (y < 80) nueva();
    pag.drawText('OTRAS INDICACIONES', { x: 50, y, size: 11, font: negrita, color: turquesa }); y -= 20;
    let linea = '';
    latin(c.indicaciones).split(/\s+/).forEach(w => {
      if (normal.widthOfTextAtSize(linea + ' ' + w, 12) > 490) { pag.drawText(linea, { x: 56, y, size: 12, font: normal }); y -= 17; linea = w; if (y < 60) nueva(); }
      else linea = linea ? linea + ' ' + w : w;
    });
    if (linea) pag.drawText(linea, { x: 56, y, size: 12, font: normal });
  }
  return doc.save();
}

function pintarExtras(sel) {
  const f = estado.revision.ficha, x = f.casillas_extra || {};
  let html = '';
  const chasis = (sel.codigos || []).find(c => (f.chasis_con_ancho_fijado || []).includes(c));
  if (x.ancho_fijado && chasis) {
    const ops = x.ancho_fijado.filter(a => a.chasis === chasis);
    const v = sel.anchoFijado && sel.anchoFijado.ancho;
    html += `<div class="panel"><h2>2. Ancho fijado del chasis plegable</h2><select id="revAnchoFijado"><option value="">— Sin elegir —</option>${ops.map(a =>
      `<option value="${esc(a.ancho)}" ${v === a.ancho ? 'selected' : ''}>${esc(a.ancho)} cm</option>`).join('')}</select></div>`;
  }
  if (x.longitud_reposapies) {
    const v = sel.longitudReposapies ? sel.longitudReposapies.parte + '|' + sel.longitudReposapies.extension : '';
    html += `<div class="panel"><h2>5. Longitud del reposapiés (medida F)</h2><select id="revLongitud"><option value="">— Sin elegir —</option>${x.longitud_reposapies.map(a => {
      const k = a.parte + '|' + a.extension;
      return `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>Parte superior ${esc(a.parte)}, extensión ${esc(a.extension)}: ${esc(a.rango)} cm</option>`;
    }).join('')}</select></div>`;
  }
  if (x.altura_asiento) {
    const ruedas = (sel.codigos || []).find(c => f.ruedas_altura && f.ruedas_altura[c]);
    const r = ruedas && f.ruedas_altura[ruedas];
    const ops = r ? x.altura_asiento.filter(a => a.trasera === r.trasera && a.delantera === r.delantera) : [];
    const v = sel.alturaAsiento && Number(sel.alturaAsiento.altura);
    html += `<div class="panel"><h2>7.1 Altura de asiento</h2>${r ? `<p class="nota-ap">Con ruedas ${esc(r.trasera)} y delanteras de ${esc(r.delantera)}</p>` : ''}
      <select id="revAltura" ${r ? '' : 'disabled'}><option value="">${r ? '— Sin elegir —' : 'Elige antes las ruedas'}</option>${ops.map(a =>
      `<option value="${a.altura}" ${v === a.altura ? 'selected' : ''}>${a.altura} cm</option>`).join('')}</select></div>`;
  }
  return html;
}

function leerSeleccionRevision() {
  const f = estado.revision.ficha;
  if (f.tipo === 'taller') return leerSeleccionTaller();
  if (f.tipo === 'talla') {
    const t = (estado.revision.propuesta.seleccion || {}).talla || '';
    return { talla: t, codigos: [], codigoPedido: codigoPedido(f, t) };
  }
  const codigos = [];
  document.querySelectorAll('#revApartados select[data-uno]').forEach(s => { if (s.value) codigos.push(s.value); });
  document.querySelectorAll('#revApartados input[data-varios]:checked').forEach(c => codigos.push(c.value));
  const sel = { codigos };
  const chasis = codigos.find(c => (f.chasis_con_ancho_fijado || []).includes(c));
  if (chasis && $('revAnchoFijado') && $('revAnchoFijado').value) sel.anchoFijado = { chasis, ancho: $('revAnchoFijado').value };
  if ($('revLongitud') && $('revLongitud').value) {
    const [parte, extension] = $('revLongitud').value.split('|');
    sel.longitudReposapies = { parte, extension };
  }
  const ruedas = codigos.find(c => f.ruedas_altura && f.ruedas_altura[c]);
  if (ruedas && $('revAltura') && $('revAltura').value) {
    const r = f.ruedas_altura[ruedas];
    sel.alturaAsiento = { trasera: r.trasera, delantera: r.delantera, altura: Number($('revAltura').value) };
  }
  return sel;
}

/** Comprobaciones que hace la propia app (además de los avisos de la lectura). */
function avisosLocales(sel) {
  const f = estado.revision.ficha;
  const res = [];
  if (f.tipo === 'taller') {
    const o = sel.opciones || {};
    if (!Object.keys(sel.valores || {}).length) res.push({ nivel: 'amarillo', texto: 'No hay ninguna medida' });
    if (!(o.piezas || []).length) res.push({ nivel: 'amarillo', texto: 'Falta marcar las piezas a fabricar' });
    (o.piezas || []).forEach(p => {
      if (p === 'Asiento' && !o.materialAsiento) res.push({ nivel: 'amarillo', texto: 'Falta el material del asiento' });
      if (p === 'Respaldo' && !o.materialRespaldo) res.push({ nivel: 'amarillo', texto: 'Falta el material del respaldo' });
    });
    if (!o.forro) res.push({ nivel: 'amarillo', texto: 'Falta el tipo de forro' });
    return res;
  }
  if (f.tipo === 'talla') {
    if (!sel.talla) return [{ nivel: 'amarillo', texto: 'Falta elegir la talla' }];
    const t = f.tallas.find(x => x.codigo === sel.talla);
    const anchoSilla = Number(String((estado.revision.propuesta.medidas || {}).anchoSilla || '').replace(',', '.'));
    if (t && anchoSilla && Math.abs(t.ancho - anchoSilla) > 1.5)
      res.push({ nivel: 'rojo', texto: `El ancho ${t.ancho} no va con la silla de ${anchoSilla} cm: el respaldo debe ir con el ancho de la silla` });
    return res;
  }
  const tiene = c => sel.codigos.includes(c);
  // Incompatibilidades del proveedor (NC): con lo elegido y con lo que va de serie si no se cambia
  const porCodigo = {};
  f.apartados.forEach(ap => ap.opciones.forEach(o => { porCodigo[o.codigo] = Object.assign({ ap }, o); }));
  const deSerie = [];
  f.apartados.forEach(ap => { if (ap.tipo === 'uno' && ap.defecto && !ap.opciones.some(o => tiene(o.codigo))) deSerie.push(...ap.defecto); });
  const efectivos = sel.codigos.concat(deSerie);
  const choca = (a, b) => ((porCodigo[a] || {}).nc || []).includes(b) || ((porCodigo[b] || {}).nc || []).includes(a);
  const vistos = new Set();
  sel.codigos.forEach(a => efectivos.forEach(b => {
    if (a === b || !choca(a, b)) return;
    const clave = [a, b].sort().join('|');
    if (vistos.has(clave)) return;
    vistos.add(clave);
    const A = porCodigo[a] || { texto: a }, B = porCodigo[b] || { texto: b };
    if (deSerie.includes(b)) res.push({ nivel: 'amarillo', apartado: B.ap && B.ap.id, texto: `${A.texto} (${a}) no es compatible con la opción de serie ${B.texto} (${b}): elige otra en «${B.ap ? B.ap.titulo : ''}».` });
    else res.push({ nivel: 'rojo', apartado: A.ap && A.ap.id, texto: `No compatibles: ${A.texto} (${a}) y ${B.texto} (${b}).` });
  }));
  f.apartados.forEach(ap => {
    if (ap.tipo === 'uno' && ap.defecto && !ap.opciones.some(o => tiene(o.codigo))) {
      const d = ap.opciones.find(o => o.codigo === ap.defecto[0]);
      res.push({ nivel: 'amarillo', apartado: ap.id, texto: `Sin marcar: ${ap.titulo}. Si va la de serie (${d ? d.texto : ap.defecto[0]}), elígela para que quede marcada.` });
    }
    if (ap.obligatorio && !ap.opciones.some(o => tiene(o.codigo)))
      res.push({ nivel: 'amarillo', apartado: ap.id, texto: `Falta elegir: ${ap.titulo.replace(/^\d+(\.\d+)?\.\s*/, '')}` });
  });
  const chasis = sel.codigos.find(c => (f.chasis_con_ancho_fijado || []).includes(c));
  if (chasis && !sel.anchoFijado) res.push({ nivel: 'amarillo', texto: 'Falta el ancho fijado del chasis plegable' });
  (f.extras_obligatorios || []).forEach(e => {
    if (e === 'longitud_reposapies' && !sel.longitudReposapies) res.push({ nivel: 'amarillo', texto: 'Falta la longitud del reposapiés' });
    if (e === 'altura_asiento' && !sel.alturaAsiento) res.push({ nivel: 'amarillo', texto: 'Falta la altura de asiento (si no se marca, viene la de serie)' });
  });
  return res;
}

function pintarAvisosRevision() {
  const p = estado.revision.propuesta;
  const sel = $('revApartados').children.length ? leerSeleccionRevision() : (p.seleccion || { codigos: [] });
  const todos = (p.avisos || []).concat(avisosLocales(sel));
  const titulo = { rojo: 'Importante', amarillo: 'Revisa', azul: 'Nota' };
  $('revAvisos').innerHTML = todos.length
    ? todos.map(a => `<div class="av ${esc(a.nivel || 'amarillo')}"><b>${titulo[a.nivel] || 'Revisa'}</b>${esc(a.texto)}</div>`).join('')
    : '<div class="av azul"><b>Todo en orden</b>No hay avisos. Revisa la propuesta y genera el protocolo.</div>';
}

async function guardarRevision(silencioso) {
  const sel = leerSeleccionRevision();
  const j = await api('guardarRevision', { id: estado.revision.trabajo.id, seleccion: sel });
  estado.revision.propuesta = Object.assign(estado.revision.propuesta, { seleccion: sel, estado: j.propuesta.estado });
  estado.propuestas[estado.revision.trabajo.id] = j.propuesta.estado;
  almacen.guardar('ortobel_propuestas', JSON.stringify(estado.propuestas));
  if (!silencioso) toast('Revisión guardada');
  return sel;
}

function cargarScript(url) {
  return new Promise((ok, mal) => {
    if (document.querySelector(`script[src="${url}"]`)) return ok();
    const s = document.createElement('script');
    s.src = url; s.onload = ok; s.onerror = () => mal(new Error('No se ha podido cargar ' + url));
    document.head.appendChild(s);
  });
}

function base64ABytes(b64) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesABase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Marcador: pone una X en la posición de cada opción elegida (mismo código probado con la Enzo)
const posicionesMarcas = (ficha, seleccion) => OrtobelRelleno.posicionesMarcas(ficha, seleccion);

async function generarProtocolo() {
  const { trabajo: t, ficha: f } = estado.revision;
  if (estado.codigo === 'demo') {
    const sel = await guardarRevision(true);
    const p = demoProp.find(x => x.id === t.id);
    if (p) p.estado = 'PDF generado';
    almacen.guardar('ortobel_demo_prop', JSON.stringify(demoProp));
    estado.propuestas[t.id] = 'PDF generado';
    if (f.tipo === 'taller') verHojaTaller(t, f, sel); else verProtocoloDemo(f, sel);
    return;
  }
  const pendientes = avisosLocales(leerSeleccionRevision());
  if (pendientes.length) toast(`Ojo: quedan ${pendientes.length} aviso${pendientes.length === 1 ? '' : 's'} sin resolver. Se genera igualmente.`);
  cargando(true);
  try {
    const sel = await guardarRevision(true);
    await cargarScript('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
    if (f.tipo === 'taller') {
      const bytesT = await pdfHojaTaller(t, f, sel);
      const jt = await api('guardarProtocolo', { id: t.id, nombre: `Hoja de taller ${t.iniciales} - ${t.modelo || t.producto} [${t.id}].pdf`, datos: bytesABase64(bytesT) });
      await terminarGeneracion(t, jt);
      return;
    }
    const base = await api('protocoloBase', { modelo: f.modelo });
    const doc = await PDFLib.PDFDocument.load(base64ABytes(base.datos));
    // Cabecera (iniciales · nº de trabajo, fecha, peso), campos de texto (p. ej. medidas en mm) y marcas
    const peso = (estado.revision.propuesta.medidas || {}).peso;
    const valores = OrtobelRelleno.valoresCabecera(t, peso);
    await OrtobelRelleno.rellenarProtocolo(PDFLib, doc, f, posicionesMarcas(f, sel), valores, sel.textos || {});
    const bytes = await doc.save();
    const nombre = `Protocolo ${t.iniciales} - ${f.modelo} [${t.id}].pdf`;
    const j = await api('guardarProtocolo', { id: t.id, nombre, datos: bytesABase64(bytes) });
    await terminarGeneracion(t, j);
  } catch (e) {
    toast('No se ha podido generar: ' + e.message);
  } finally {
    cargando(false);
  }
}

async function terminarGeneracion(t, j) {
  estado.propuestas[t.id] = 'PDF generado';
  {
    await cargar(false);
    estado.actual = estado.trabajos.find(x => x.id === t.id) || estado.actual;
    toast(esTaller(t) ? 'Hoja de taller generada y guardada' : 'Protocolo generado y guardado');
    history.back();
    setTimeout(() => {
      pintarPanelProtocolo(estado.actual);
      $('btnVerProtocolo').href = j.archivo.url;
      $('btnVerProtocolo').classList.remove('oculto');
      if (estado.actual) pintarEstado(estado.actual);
    }, 200);
  }
}

// ─────────────── Eventos ───────────────

$('btnEntrar').addEventListener('click', async () => {
  const c = $('inCodigo').value.trim();
  if (!c) { toast('Escribe la contraseña'); return; }
  estado.codigo = c;
  const ok = await cargar();
  if (ok) {
    almacen.guardar('ortobel_codigo', c);
    mostrar('vLista');
  }
});
$('inCodigo').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnEntrar').click(); });

$('btnSalirDemo').addEventListener('click', salir);
$('btnReiniciarDemo').addEventListener('click', reiniciarDemo);
$('btnProbar').addEventListener('click', () => { $('inCodigo').value = 'demo'; $('btnEntrar').click(); });
$('btnRecargar').addEventListener('click', async () => { if (await cargar()) toast('Actualizado'); });
$('btnAtras').addEventListener('click', () => history.back());
$('fab').addEventListener('click', () => abrirFicha(null));
$('btnNuevo').addEventListener('click', () => abrirFicha(null));
$('btnNuevoDesdeHoja').addEventListener('click', () => abrirFicha(null));
$('resumen').addEventListener('click', e => { const a = e.target.closest('a[data-tab]'); if (a) { e.preventDefault(); irPestana(a.dataset.tab); setTimeout(() => { const b = $('bloque-enviados'); if (b) b.scrollIntoView(); }, 50); } });
$('barra').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) irPestana(b.dataset.tab); });
$('btnMasActualizar').addEventListener('click', async () => { if (await cargar()) toast('Actualizado'); });
$('btnMasSalir').addEventListener('click', () => { if (confirm('¿Cerrar sesión en este móvil?')) salir(); });
$('btnGuardar').addEventListener('click', guardar);
$('inFoto').addEventListener('change', alElegirFotos);
$('btnToma').addEventListener('click', () => abrirToma(estado.actual));

function pintarResumenToma(sinSincronizar) {
  const t = estado.actual;
  const r = resumenToma(t);
  $('resumenToma').textContent = r ? 'Toma en la app: ' + r : '';
  $('btnToma').textContent = r ? 'Ver o completar la toma en la app' : 'Rellenar la toma en la app';
  // Trae la toma de Drive por si se rellenó en otro móvil
  if (t && !sinSincronizar) sincronizarToma(t).then(c => { if (c && estado.actual && estado.actual.id === t.id) pintarResumenToma(true); });
}
$('btnRevisar').addEventListener('click', abrirRevision);
$('btnGuardarRevision').addEventListener('click', () => guardarRevision().catch(e => toast('No se ha podido guardar: ' + e.message)));
$('btnGenerar').addEventListener('click', generarProtocolo);
$('btnVerProtocolo').addEventListener('click', async e => {
  if (estado.codigo !== 'demo') return; // en la app real abre el PDF de Drive
  e.preventDefault();
  try {
    const j = await api('propuesta', { id: estado.actual.id });
    if (j.ficha.tipo === 'taller') verHojaTaller(estado.actual, j.ficha, j.propuesta.seleccion);
    else verProtocoloDemo(j.ficha, j.propuesta.seleccion);
  } catch (err) { toast(err.message); }
});
$('btnEnviarOficina').addEventListener('click', enviarAOficina);
$('btnMarcarEnviado').addEventListener('click', () => cambiarEstado('Enviado'));

$('lista').addEventListener('click', e => {
  const tarjeta = e.target.closest('.tarjeta');
  if (!tarjeta) return;
  const t = estado.trabajos.find(x => x.id === tarjeta.dataset.id);
  if (t) abrirFicha(t);
});

$('estados').addEventListener('click', e => {
  const b = e.target.closest('button[data-estado]');
  if (b) cambiarEstado(b.dataset.estado);
});

$('filtros').addEventListener('click', e => {
  const b = e.target.closest('button[data-f]');
  if (!b) return;
  estado.filtro = b.dataset.f;
  document.querySelectorAll('#filtros button').forEach(x => x.classList.toggle('activo', x === b));
  pintarLista();
});

$('fProducto').addEventListener('change', () => {
  const prov = $('fProveedor').value.trim();
  const sigue = opcionesCatalogo('proveedor', { producto: $('fProducto').value }).some(p => p.toLowerCase() === prov.toLowerCase());
  actualizarProveedores(sigue ? prov : '');
  actualizarModelos('');
});
$('fProveedorSel').addEventListener('change', () => alElegir('fProveedorSel', 'fProveedor', () => actualizarModelos('')));
$('fModeloSel').addEventListener('change', () => alElegir('fModeloSel', 'fModelo'));
// Al escribir un proveedor nuevo, los modelos se vacían (aún no hay ninguno guardado para él)
$('fProveedor').addEventListener('input', () => { if ($('fProveedorSel').value === OTRO) actualizarModelos(''); });
$('inBuscar').addEventListener('input', e => { estado.busqueda = e.target.value; pintarLista(); });

// Al volver a la app, recarga en segundo plano para ver lo que haya cambiado (p. ej. un envío detectado)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && estado.codigo && !$('vLista').classList.contains('oculto')) cargar(false);
});

// ─────────────── Arranque ───────────────

if (window.ORTOBEL_SOLO_DEMO) { estado.codigo = 'demo'; $('btnSalirDemo').classList.add('oculto'); }

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

if (estado.codigo) {
  mostrar('vLista');
  pintarLista();
  cargar(estado.trabajos.length === 0);
} else {
  mostrar('vLogin');
}
