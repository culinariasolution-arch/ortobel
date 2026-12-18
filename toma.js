/* Ortobel · Toma de medidas rellenada en la app (alternativa a la hoja de papel + foto).
 * Mismos campos que la hoja impresa. Se guarda sola en el móvil mientras se escribe (sirve sin cobertura)
 * y, al enviarla, se sube a la carpeta del trabajo como "Toma <ID> <fecha>.json" para que Claude la lea.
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

function tomaVacia() { return { medidas: {}, datos: {}, prefs: {}, otros: {}, observaciones: '', enviada: '', pendienteSubir: false }; }

function leerTomaLocal(id) {
  try { return JSON.parse(almacen.leer(claveToma(id), 'null')); } catch (e) { return null; }
}
function guardarTomaLocal(id, d) { almacen.guardar(claveToma(id), JSON.stringify(d)); }

function chips(grupo, id, opciones, varias, valor) {
  const sel = varias ? (valor || []) : [valor];
  return `<div class="chips" data-grupo="${grupo}" data-id="${id}" data-varias="${varias ? 1 : 0}">` +
    opciones.map(o => `<button type="button" class="${sel.indexOf(o) >= 0 ? 'on' : ''}" data-v="${esc(o)}">${esc(o)}</button>`).join('') + '</div>';
}

function abrirToma(t) {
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
      <div class="medidas-toma">${TOMA_MEDIDAS.map(([k, n, s]) => `
        <label class="num${TOMA_CLAVE.indexOf(k) >= 0 ? ' clave' : ''}"><b>${k}</b><span>${n}${s ? `<small>${s}</small>` : ''}</span>
          <input inputmode="decimal" data-med="${k}" value="${esc(m[k] || '')}"><em>cm</em></label>`).join('')}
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
    <p class="aviso" style="text-align:center" id="tomaEstado">${d.enviada ? 'Enviada el ' + esc(d.enviada) + (d.pendienteSubir ? ' · pendiente de subir' : '') : 'Sin enviar todavía'}</p>`;

  const v = $('vToma');
  v.querySelectorAll('input[data-med]').forEach(i => i.addEventListener('input', () => { d.medidas[i.dataset.med] = numero(i.value); cambiada(); }));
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
  history.pushState({ toma: true }, '');
  mostrar('vToma');
  $('titulo').textContent = 'Toma de medidas';
}

function numero(s) {
  const n = String(s || '').replace(',', '.').trim();
  return n === '' ? '' : (isNaN(Number(n)) ? s : Number(n));
}

let tomaTimer;
function cambiada() {
  clearTimeout(tomaTimer);
  tomaTimer = setTimeout(() => { guardarTomaLocal(toma.id, toma.datos); avisosToma(); }, 300);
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

function tomaParaEnviar(t) {
  const d = toma.datos;
  return Object.assign({ trabajo: t ? t.id : '', iniciales: t ? t.iniciales : '', fecha: new Date().toISOString(), origen: 'app' },
    { medidas: d.medidas, datos: d.datos, preferencias: d.prefs, otros: d.otros, observaciones: d.observaciones });
}

async function subirToma(t, d) {
  const json = JSON.stringify(tomaParaEnviar(t), null, 1);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  const ahora = new Date();
  const sello = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')} ${String(ahora.getHours()).padStart(2, '0')}-${String(ahora.getMinutes()).padStart(2, '0')}`;
  await api('subirFoto', { id: t.id, nombre: `Toma ${t.id} ${sello}.json`, mime: 'application/json', datos: b64 });
  d.enviada = `${sello.slice(8, 10)}/${sello.slice(5, 7)} ${sello.slice(11).replace('-', ':')}`;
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
    d.enviada = d.enviada || 'sin cobertura'; d.pendienteSubir = true;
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
    toma.id = t.id; toma.datos = d;
    try { await subirToma(t, d); guardarTomaLocal(t.id, d); toast('Toma de ' + t.iniciales + ' enviada'); } catch (e) { return; }
  }
}

function resumenToma(t) {
  const d = leerTomaLocal(t ? t.id : 'nuevo');
  if (!d) return '';
  const n = Object.values(d.medidas || {}).filter(x => x !== '' && x != null).length;
  return `${n} medida${n === 1 ? '' : 's'} · ${d.enviada ? (d.pendienteSubir ? 'pendiente de subir' : 'enviada ' + d.enviada) : 'sin enviar'}`;
}
