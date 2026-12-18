/* Ortobel · Toma de medidas rellenada en la app (alternativa a la hoja de papel + foto).
 * Mismos campos que la hoja impresa. Se guarda sola mientras se escribe: en el móvil al momento (sirve sin
 * cobertura) y en la carpeta del trabajo ("Toma <ID>.json") a los pocos segundos, para verla desde cualquier móvil.
 * Claude solo la usa cuando está enviada.
 */
'use strict';

const TOMA_MEDIDAS = [
  ['A', 'Hombro a cabeza', 'reposacabezas'], ['B', 'Asiento a hombro', 'altura respaldo'],
  ['C', 'Asiento a axila', 'controles laterales'], ['D', 'Asiento a codo', 'reposabrazos'],
  ['E', 'Profundidad', 'espalda a corva'], ['F', 'Corva a suelo', 'reposapiés'],
  ['K', 'Longitud del pie', 'plataformas'], ['G', 'Ancho de hombros', ''],
  ['H', 'Ancho de tórax', 'a la altura de la axila'], ['I', 'Ancho de cintura', ''], ['J', 'Ancho de cadera', 'ancho de asiento']
];
const TOMA_CLAVE = ['B', 'E', 'F', 'J']; // sin estas no se puede proponer silla

// Dónde va el recuadro de cada letra en el dibujo (centro, en % del dibujo). Sacado de hoja-medidas.pdf;
// B y C algo separadas para que quepan los recuadros grandes del móvil.
const TOMA_DIBUJO = {
  lado: { img: 'medidas-lado.png', ancho: 268, alto: 242, letras: { A: [11.2, 15.0], B: [11.2, 36], C: [25.4, 57], D: [65.7, 51.4], E: [52.3, 73.7], F: [90.3, 78.7], K: [64.9, 91.1] } },
  frente: { img: 'medidas-frente.png', ancho: 140, alto: 220, letras: { G: [50, 30.6], H: [50, 46.1], I: [50, 65.2], J: [50, 87.9] } }
};

// [id, etiqueta, opciones, varias]
const TOMA_DATOS = [
  ['paciente', 'Paciente', ['Adulto', 'Niño en crecimiento']],
  ['mueve', 'Quién mueve la silla', ['El paciente', 'Acompañante', 'Los dos', 'No puede: eléctrica']],
  ['impulsa', 'Se impulsa con', ['Las dos manos', 'Una mano (hemi)', 'Mano y pie', 'Joystick / mando']],
  ['uso', 'Uso', ['Interior', 'Exterior', 'Los dos']],
  ['horas', 'Horas sentado al día', ['Menos de 4', '4 a 8', 'Más de 8']],
  ['tronco', 'Control de tronco', ['Bueno', 'Regular', 'Malo']],
  ['cabeza', 'Control de cabeza', ['Bueno', 'Regular', 'Malo']],
  ['basculacion', 'Basculación / descanso', ['No necesita', 'Necesita']],
  ['ulceras', 'Riesgo de úlceras', ['No', 'Sí']],
  ['piernas', 'Piernas', ['Normales', 'Necesita elevarlas', 'Contracturas / rigidez', 'Amputación izq.', 'Amputación dcha.'], true],
  ['transferencias', 'Transferencias', ['Solo', 'Con ayuda', 'Con grúa']],
  ['transporte', 'Transporte en coche', ['No', 'Plegada en maletero', 'Viaja sentado en la silla']],
  ['casa', 'Casa', ['Ascensor', 'Escalones'], true],
  ['sillaActualVa', 'Su silla actual', ['Le va bien', 'Le va mal']]
];
const TOMA_PREFS = [
  ['chasis', 'Chasis', ['Plegable', 'Fijo']],
  ['ruedasTraseras', 'Ruedas traseras', ['12"', '16"', '20"', '22"', '24"']],
  ['cubiertas', 'Cubiertas', ['Macizas', 'Neumáticas']],
  ['ruedasDelanteras', 'Ruedas delanteras', ['4"', '5"', '6"', '7"', '8"']],
  ['reposabrazos', 'Reposabrazos', ['Largos', 'Escritorio', 'Abatibles', 'Regulables en altura', 'Hemi'], true],
  ['frenos', 'Frenos', ['Usuario', 'Acompañante (pedal)'], true],
  ['basculacionTipo', 'Basculación', ['Gatillo', 'Pedal', 'Eléctrica']],
  ['reposapies', 'Reposapiés', ['70º', '80º', '90º', 'Elevables', 'Plataforma única', 'Cinchas taloneras'], true],
  ['respaldo', 'Respaldo / asiento', ['Tapicería', 'Rígido', 'A medida (taller)', 'Reposacabezas', 'Cojín antiescaras'], true],
  ['sujeciones', 'Sujeciones', ['Cinturón', 'Chaleco', 'Pelvi-loc', 'Controles laterales', 'Anclajes vehículo'], true]
];

const toma = { id: null, datos: null };
const claveToma = id => 'ortobel_toma_' + id;

function tomaVacia() { return { medidas: {}, datos: {}, prefs: {}, otros: {}, observaciones: '', enviada: '', pendienteSubir: false, modificada: '' }; }

/** Datos que se guardan en Drive (sin los campos de control del móvil). */
function tomaServidor(t, d, enviada) {
  return { trabajo: t.id, iniciales: t.iniciales, origen: 'app', modificada: d.modificada || new Date().toISOString(),
    enviada: !!enviada, enviadaEl: d.enviada || '', medidas: d.medidas, datos: d.datos, preferencias: d.prefs, otros: d.otros, observaciones: d.observaciones };
}

/** Pasa una toma leída de Drive al formato del móvil. */
function tomaDesdeServidor(x) {
  return { medidas: x.medidas || {}, datos: x.datos || {}, prefs: x.preferencias || {}, otros: x.otros || {}, observaciones: x.observaciones || '',
    enviada: x.enviada ? (x.enviadaEl || 'sí') : '', pendienteSubir: false, modificada: x.modificada || x.guardada || '' };
}

/** Trae la versión de Drive y se queda con la más reciente. Devuelve true si ha cambiado algo. */
async function sincronizarToma(t) {
  if (!t) return false;
  let x = null;
  try { x = (await api('leerToma', { id: t.id })).toma; } catch (e) { return false; }
  const local = leerTomaLocal(t.id);
  if (local && local.pendienteSubir) { // lo del móvil aún no ha subido: manda lo del móvil
    try { await api('guardarToma', { id: t.id, toma: tomaServidor(t, local, !!local.enviada) }); local.pendienteSubir = false; guardarTomaLocal(t.id, local); } catch (e) { /* sigue pendiente */ }
    return false;
  }
  if (!x) return false;
  if (local && String(local.modificada || '') >= String(x.modificada || '')) return false;
  guardarTomaLocal(t.id, tomaDesdeServidor(x));
  return true;
}

function leerTomaLocal(id) {
  try { return JSON.parse(almacen.leer(claveToma(id), 'null')); } catch (e) { return null; }
}
function guardarTomaLocal(id, d) { almacen.guardar(claveToma(id), JSON.stringify(d)); }

function chips(grupo, id, opciones, varias, valor) {
  const sel = varias ? (valor || []) : [valor];
  return `<div class="chips" data-grupo="${grupo}" data-id="${id}" data-varias="${varias ? 1 : 0}">` +
    opciones.map(o => `<button type="button" class="${sel.indexOf(o) >= 0 ? 'on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('') + '</div>';
}

function abrirToma(t, repintando) {
  const id = t ? t.id : 'nuevo';
  toma.id = id;
  toma.datos = leerTomaLocal(id) || tomaVacia();
  const d = toma.datos;
  const m = d.medidas, o = d.otros;
  const campo = (k, etiqueta, unidad, extra = '') =>
    `<label class="num"><span>${etiqueta}</span><input inputmode="decimal" data-otro="${k}" value="${esc(o[k] || '')}" ${extra}><em>${unidad}</em></label>`;
  $('vToma').innerHTML = `
    <div class="panel">
      <h2>Toma de medidas ${t ? '· ' + esc(t.iniciales) : ''}</h2>
      <p class="aviso" style="margin-top:0">Lo mismo que la hoja de papel. Se guarda solo en el móvil mientras escribes, aunque no haya cobertura. Rellena lo que tengas: lo demás lo puedes completar después.</p>
      <div class="fila3">${campo('peso', 'Peso', 'kg')}${campo('estatura', 'Estatura', 'cm')}${campo('edad', 'Edad', 'años')}</div>
    </div>
    <div class="panel">
      <h2>Medidas (cm)</h2>
      <div class="medida-actual" id="medidaActual">Toca un recuadro del dibujo y escribe la medida en cm</div>
      <div class="dibujo-medidas">${['lado', 'frente'].map(f => {
        const fig = TOMA_DIBUJO[f];
        return `<div class="fig-${f}" style="aspect-ratio:${fig.ancho}/${fig.alto}"><img src="${fig.img}" alt="Dibujo ${f === 'lado' ? 'de lado' : 'de frente'}" draggable="false">${
          Object.entries(fig.letras).map(([k, [x, y]]) => `<label class="caja${TOMA_CLAVE.indexOf(k) >= 0 ? ' clave' : ''}" style="left:${x}%;top:${y}%"><b>${k}</b><input class="${m[k] !== '' && m[k] != null ? 'llena' : ''}" inputmode="decimal" enterkeyhint="next" placeholder="cm" aria-label="${k} ${esc(TOMA_MEDIDAS.find(z => z[0] === k)[1])}" data-med="${k}" value="${esc(m[k] || '')}"></label>`).join('')}</div>`;
      }).join('')}</div>
      <div class="leyenda-medidas">${TOMA_MEDIDAS.map(([k, n, s]) => `
        <button type="button" data-ir="${k}"${TOMA_CLAVE.indexOf(k) >= 0 ? ' class="clave"' : ''}><b>${k}</b><span>${n}${s ? `<small>${s}</small>` : ''}</span><i data-valor="${k}">${m[k] !== '' && m[k] != null ? esc(m[k]) : '–'}</i></button>`).join('')}
      </div>
      <div class="sub-chips"><span>F medido</span>${chips('otros', 'calzado', ['Calzado', 'Descalzo'], false, o.calzado)}</div>
      <div class="sub-chips"><span>Medido en</span>${chips('otros', 'medidoEn', ['Su silla', 'Silla / sillón', 'Cama'], false, o.medidoEn)}</div>
      <p class="aviso" id="tomaAvisos"></p>
    </div>
    <div class="panel">
      <h2>Datos del usuario</h2>
      ${TOMA_DATOS.map(([k, n, ops, v]) => `<div class="sub-chips"><span>${n}</span>${chips('datos', k, ops, v, d.datos[k])}</div>`).join('')}
      <div class="fila">${campo('puerta', 'Puerta más estrecha', 'cm')}<label class="num"><span>Silla actual</span><input data-otro="sillaActual" value="${esc(o.sillaActual || '')}" placeholder="Modelo"></label></div>
    </div>
    <div class="panel">
      <h2>Preferencias <small>(solo si ya se saben)</small></h2>
      <label class="num"><span>Silla pensada</span><input data-otro="sillaPensada" value="${esc(o.sillaPensada || '')}" placeholder="Vacío = que Claude recomiende"></label>
      ${TOMA_PREFS.map(([k, n, ops, v]) => `<div class="sub-chips"><span>${n}</span>${chips('prefs', k, ops, v, d.prefs[k])}</div>`).join('')}
      <label class="num"><span>Color</span><input data-otro="color" value="${esc(o.color || '')}"></label>
    </div>
    <div class="panel">
      <h2>Observaciones</h2>
      <textarea id="tomaObs" placeholder="Lo que escribirías al margen de la hoja">${esc(d.observaciones || '')}</textarea>
    </div>
    <button class="btn btn-p" id="btnEnviarToma">${t ? 'Guardar y enviar a Claude' : 'Guardar (se envía al crear el trabajo)'}</button>
    <p class="aviso" style="text-align:center" id="tomaEstado">${esc(estadoTomaTexto(d))}</p>`;

  const v = $('vToma');
  const cab = $('medidaActual'), fijarCab = () => { const h = document.querySelector('header'); cab.style.top = (h ? h.offsetHeight : 0) + 'px'; };
  fijarCab();
  v.querySelectorAll('input[data-med]').forEach(i => {
    const k = i.dataset.med;
    i.addEventListener('input', () => {
      d.medidas[k] = numero(i.value);
      i.classList.toggle('llena', i.value.trim() !== '');
      const val = v.querySelector(`[data-valor="${k}"]`); if (val) val.textContent = i.value.trim() || '–';
      cambiada();
    });
    i.addEventListener('focus', () => { fijarCab(); marcarMedida(k); });
    i.addEventListener('blur', () => setTimeout(() => { if (!document.activeElement || !document.activeElement.dataset.med) marcarMedida(null); }, 0));
    i.addEventListener('keydown', e => { // "Siguiente" en el teclado: pasa a la letra siguiente
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const orden = TOMA_MEDIDAS.map(z => z[0]), sig = orden[orden.indexOf(k) + 1];
      if (sig) v.querySelector(`input[data-med="${sig}"]`).focus(); else i.blur();
    });
  });
  v.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => {
    const i = v.querySelector(`input[data-med="${b.dataset.ir}"]`);
    i.scrollIntoView({ block: 'center', behavior: 'smooth' }); i.focus({ preventScroll: true });
  }));
  v.querySelectorAll('input[data-otro]').forEach(i => i.addEventListener('input', () => {
    d.otros[i.dataset.otro] = ['peso', 'estatura', 'edad', 'puerta'].indexOf(i.dataset.otro) >= 0 ? numero(i.value) : i.value.trim(); cambiada();
  }));
  $('tomaObs').addEventListener('input', e => { d.observaciones = e.target.value; cambiada(); });
  v.querySelectorAll('.chips').forEach(c => c.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const grupo = c.dataset.grupo, k = c.dataset.id, varias = c.dataset.varias === '1';
    if (varias) {
      b.classList.toggle('on');
      d[grupo][k] = [...c.querySelectorAll('button.on')].map(x => x.dataset.v);
    } else {
      const ya = b.classList.contains('on');
      c.querySelectorAll('button').forEach(x => x.classList.remove('on'));
      if (!ya) b.classList.add('on');
      d[grupo][k] = ya ? '' : b.dataset.v;
    }
    cambiada();
  }));
  $('btnEnviarToma').addEventListener('click', () => enviarToma(t));
  avisosToma();
  if (!repintando) {
    history.pushState({ toma: true }, '');
    mostrar('vToma');
    $('titulo').textContent = 'Toma de medidas';
    if (t) sincronizarToma(t).then(cambio => {
      if (cambio && toma.id === t.id && !$('vToma').classList.contains('oculto')) { abrirToma(t, true); toast('Toma actualizada con la última versión'); }
    });
  }
}

/** Resalta la letra que se está escribiendo en el dibujo y en la leyenda, y dice arriba qué es. */
function marcarMedida(k) {
  const v = $('vToma');
  v.querySelectorAll('.leyenda-medidas button').forEach(b => b.classList.toggle('activa', b.dataset.ir === k));
  const z = TOMA_MEDIDAS.find(x => x[0] === k), cab = $('medidaActual');
  if (!cab) return;
  cab.classList.toggle('activa', !!z);
  cab.innerHTML = z ? `<b>${z[0]}</b> ${esc(z[1])}${z[2] ? ` <small>· ${esc(z[2])}</small>` : ''}` : 'Toca un recuadro del dibujo y escribe la medida en cm';
}

function numero(s) {
  const n = String(s || '').replace(',', '.').trim();
  return n === '' ? '' : (isNaN(Number(n)) ? s : Number(n));
}

let tomaTimer, tomaTimerServidor;
function cambiada() {
  toma.datos.modificada = new Date().toISOString();
  clearTimeout(tomaTimer);
  tomaTimer = setTimeout(() => { guardarTomaLocal(toma.id, toma.datos); avisosToma(); }, 300);
  if (toma.id === 'nuevo') return;
  toma.datos.pendienteSubir = true;
  clearTimeout(tomaTimerServidor);
  tomaTimerServidor = setTimeout(guardarEnDrive, 4000);
}

async function guardarEnDrive() {
  const id = toma.id, d = toma.datos;
  const t = estado.trabajos.find(x => x.id === id);
  if (!t) return;
  try {
    await api('guardarToma', { id, toma: tomaServidor(t, d, !!d.enviada) });
    d.pendienteSubir = false;
  } catch (e) { d.pendienteSubir = true; }
  guardarTomaLocal(id, d);
  const st = $('tomaEstado');
  if (st && toma.id === id) st.textContent = estadoTomaTexto(d);
}

function estadoTomaTexto(d) {
  return (d.enviada ? 'Enviada a Claude el ' + d.enviada : 'Sin enviar a Claude todavía') +
    (d.pendienteSubir ? ' · guardada en este móvil, se subirá con cobertura' : ' · guardada para todos los móviles');
}

/** Avisos suaves: medidas clave vacías y números que parecen raros. */
function avisosToma() {
  const d = toma.datos, m = d.medidas, av = [];
  const faltan = TOMA_CLAVE.filter(k => m[k] === '' || m[k] == null);
  if (faltan.length) av.push('Faltan ' + faltan.join(', ') + ': sin ellas no se puede recomendar silla.');
  TOMA_MEDIDAS.forEach(([k, n]) => {
    const x = m[k];
    if (x !== '' && x != null && (typeof x !== 'number' || x < 5 || x > 120)) av.push(`${k} (${n}) = ${x}: ¿seguro?`);
  });
  const p = d.otros.peso;
  if (p !== '' && p != null && (typeof p !== 'number' || p < 5 || p > 250)) av.push(`Peso ${p} kg: ¿seguro?`);
  if (typeof m.J === 'number' && typeof m.G === 'number' && m.J > 0 && (m.G / m.J > 2 || m.J / m.G > 2)) av.push('Hombros y cadera muy distintos: revisa G y J.');
  $('tomaAvisos').textContent = av.join(' ');
  $('tomaAvisos').classList.toggle('alerta-suave', av.length > 0);
}

async function subirToma(t, d) {
  const a = new Date();
  const enviada = `${String(a.getDate()).padStart(2, '0')}/${String(a.getMonth() + 1).padStart(2, '0')} ${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`;
  d.modificada = d.modificada || a.toISOString();
  await api('guardarToma', { id: t.id, toma: tomaServidor(t, Object.assign({}, d, { enviada }), true) });
  d.enviada = enviada;
  d.pendienteSubir = false;
}

async function enviarToma(t) {
  guardarTomaLocal(toma.id, toma.datos);
  const d = toma.datos;
  if (!t) { toast('Guardada. Se enviará al crear el trabajo.'); history.back(); return; }
  const faltan = TOMA_CLAVE.filter(k => d.medidas[k] === '' || d.medidas[k] == null);
  if (faltan.length && !confirm(`Faltan ${faltan.join(', ')}. ¿La envías igualmente?`)) return;
  cargando(true);
  try {
    await subirToma(t, d);
    guardarTomaLocal(t.id, d);
    toast('Toma enviada a Claude');
    history.back();
  } catch (e) {
    const a = new Date();
    d.enviada = `${String(a.getDate()).padStart(2, '0')}/${String(a.getMonth() + 1).padStart(2, '0')} ${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`;
    d.pendienteSubir = true;
    guardarTomaLocal(t.id, d);
    toast('Sin conexión: queda guardada y se enviará sola cuando haya cobertura');
    history.back();
  } finally {
    cargando(false);
  }
}

/** Al crear un trabajo con la toma ya rellenada, se pasa a su ID y se sube. */
async function tomaTrasCrear(t) {
  const d = leerTomaLocal('nuevo');
  if (!d) return;
  almacen.borrar(claveToma('nuevo'));
  toma.id = t.id; toma.datos = d;
  guardarTomaLocal(t.id, d);
  try { await subirToma(t, d); } catch (e) { d.pendienteSubir = true; }
  guardarTomaLocal(t.id, d);
}

/** Reintenta las tomas que no se pudieron subir (se llama al cargar la lista). */
async function reintentarTomas() {
  for (const t of estado.trabajos) {
    const d = leerTomaLocal(t.id);
    if (!d || !d.pendienteSubir) continue;
    try {
      await api('guardarToma', { id: t.id, toma: tomaServidor(t, d, !!d.enviada) });
      d.pendienteSubir = false; guardarTomaLocal(t.id, d);
      if (d.enviada) toast('Toma de ' + t.iniciales + ' enviada');
    } catch (e) { return; }
  }
}

function resumenToma(t) {
  const d = leerTomaLocal(t ? t.id : 'nuevo');
  if (!d) return '';
  const n = Object.values(d.medidas || {}).filter(x => x !== '' && x != null).length;
  return `${n} medida${n === 1 ? '' : 's'} · ${d.enviada ? 'enviada ' + d.enviada : 'sin enviar'}${d.pendienteSubir ? ' · se subirá con cobertura' : ''}`;
}
