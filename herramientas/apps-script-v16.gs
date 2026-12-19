/**
 * ORTOBEL — Cerebro de la app (Google Apps Script)
 * Va dentro de la hoja "Ortobel - Datos" (Extensiones > Apps Script).
 *
 * Hace cinco cosas:
 *  1. API para la web app: listar, crear y actualizar trabajos.
 *  2. Circuito con Claude: propuesta de silla → elección → protocolo + análisis → conforme o cambios.
 *  3. Con el conforme, deja el correo a la oficina en Borradores de Gmail con el protocolo adjunto.
 *  4. Detección automática de protocolos enviados (correos con código ORT-0000 en Enviados).
 *  5. Notificaciones (push con Firebase si está configurado; si no, correo) y resumen diario.
 *
 * Primera vez: ejecutar la función `configurar` desde el editor y aceptar permisos.
 * Al pasar de la versión 13 a la 14: ejecutar UNA vez `migrarA14` (cambia los estados antiguos por los nuevos).
 * v15: la toma de medidas rellenada en la app se guarda en la carpeta del trabajo (Toma ORT-0000.json) y se ve en cualquier móvil.
 * v16: instalación en otra cuenta desde el menú Ortobel › Instalar (crea carpetas, pestañas y copia las fichas de las sillas).
 */

// ───────────────────────── Configuración ─────────────────────────

const HOJA_TRABAJOS = 'Trabajos';
const HOJA_AJUSTES = 'Ajustes';
const HOJA_DISPOSITIVOS = 'Dispositivos';
const HOJA_CATALOGO = 'Catálogo';
const HOJA_PROPUESTAS = 'Propuestas';
// Las carpetas de esta cuenta las apunta la instalación (Propiedades del script). Si no hay, se usan las de la versión de prueba.
const CARPETA_MODELOS_ID = PropertiesService.getScriptProperties().getProperty('CARPETA_MODELOS') || '1kTfo61rJJi-h7mg_zWFcnO5qhA0llMCj';
const CARPETA_TRABAJOS_ID = PropertiesService.getScriptProperties().getProperty('CARPETA_TRABAJOS') || '1mgbckIfdSGATKAj-eeJQGrhtX-cJ7coo';
// De dónde copia la instalación (la versión de prueba de Antonio, compartida con Isabel en modo lector)
const ORIGEN_HOJA_ID = '1ZjkKKm5CSjaS5LbnnE7SouEMcCUlDHB_BOJHmpayxvg';
const ORIGEN_MODELOS_ID = '1kTfo61rJJi-h7mg_zWFcnO5qhA0llMCj';
// Cuenta con la que trabaja Claude (la tarea programada lee y escribe en la hoja y en Drive)
const CUENTA_CLAUDE = 'administracion@tabian.es';
const ETIQUETA_PROCESADO = 'Ortobel-procesado';

// Columnas de la pestaña Trabajos (1 = A)
const COL = {
  id: 1, iniciales: 2, producto: 3, proveedor: 4, modelo: 5, estado: 6,
  fechaToma: 7, fechaEnvio: 8, fechaRecepcion: 9, fechaEntrega: 10,
  dias: 11, // calculada por fórmula, no se escribe nunca
  pendienteDe: 12, preferencias: 13, notas: 14, carpeta: 15, actualizado: 16,
  vinculado: 17 // ID del trabajo principal (la silla) al que va esta pieza
};
const NCOL = 17;

// Circuito (v14). Turno de Claude: Medidas subidas, Silla elegida, Cambios pedidos.
// Turno de Isabel: Propuesta de silla, Por revisar, Borrador preparado.
const ESTADOS = ['Medidas subidas', 'Propuesta de silla', 'Silla elegida', 'Por revisar', 'Cambios pedidos', 'Borrador preparado',
  'Enviado', 'Recibido', 'Entregado'];
const ESTADOS_ANTES_DE_ENVIO = ESTADOS.slice(0, 6);
const TURNO_ISABEL = ['Propuesta de silla', 'Por revisar', 'Borrador preparado'];
const TURNO_CLAUDE = ['Medidas subidas', 'Silla elegida', 'Cambios pedidos'];
// Estados de la versión 13 y su equivalente
const ESTADOS_ANTIGUOS = { 'Medidas tomadas': 'Medidas subidas', 'Pendiente de elecciones': 'Medidas subidas', 'Listo para revisar': 'Por revisar' };

// Campos que la app puede modificar directamente
const CAMPOS_EDITABLES = ['iniciales', 'producto', 'proveedor', 'modelo', 'pendienteDe', 'preferencias', 'notas', 'fechaToma', 'vinculado'];

// Celdas de la pestaña Ajustes (columna B)
const AJUSTE = { diasAviso: 'B2', diasPlazo: 'B3', correoOficina: 'B4', horaResumen: 'B5', siguienteId: 'B6', correoTaller: 'B7' };

// ───────────────────────── Puesta en marcha ─────────────────────────

/** Ejecutar UNA vez desde el editor. Crea el token de acceso y los activadores. */
function configurar() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('API_TOKEN')) {
    props.setProperty('API_TOKEN', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  }
  crearHojaDispositivos_();
  reiniciarActivadores_();
  Logger.log('Listo. Código de acceso para la app (guárdalo):\n' + props.getProperty('API_TOKEN'));
}

function reiniciarActivadores_() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  const hora = Number(leerAjuste_('horaResumen')) || 8;
  ScriptApp.newTrigger('resumenDiario').timeBased().everyDays(1).atHour(hora).inTimezone('Europe/Madrid').create();
  ScriptApp.newTrigger('detectarEnvios').timeBased().everyMinutes(15).create();
}

function crearHojaDispositivos_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(HOJA_DISPOSITIVOS)) {
    const h = ss.insertSheet(HOJA_DISPOSITIVOS);
    h.getRange(1, 1, 1, 3).setValues([['Token del dispositivo', 'Registrado', 'Descripción']]).setFontWeight('bold');
  }
}

// ───────────────────────── Instalación en una cuenta nueva (v16) ─────────────────────────

/** Menú "Ortobel" en la hoja. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Ortobel')
    .addItem('Instalar', 'instalar')
    .addItem('Cambiar contraseña', 'cambiarContrasena')
    .addToUi();
}

function pedir_(ui, titulo, texto, comprobar) {
  while (true) {
    const r = ui.prompt(titulo, texto, ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) throw new Error('Instalación cancelada');
    const v = r.getResponseText().trim();
    const error = comprobar ? comprobar(v) : '';
    if (!error) return v;
    ui.alert(error);
  }
}

const comprobarContrasena_ = v => v.length < 10 ? 'Tiene que tener al menos 10 caracteres.' :
  (!/[a-zA-Z]/.test(v) || !/\d/.test(v)) ? 'Mezcla letras y números.' : '';
const comprobarCorreo_ = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? '' : 'Ese correo no parece válido.';

/**
 * Monta Ortobel en la cuenta que lo ejecuta, dentro de esta hoja:
 * carpetas Ortobel/Modelos y Ortobel/Trabajos, pestañas copiadas de la versión de prueba (vacías de trabajos),
 * fichas y protocolos de las sillas, contraseña, correos, activadores y acceso para Claude.
 */
function instalar() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('INSTALADO')) {
    if (ui.alert('Ortobel ya está instalado aquí', '¿Volver a instalarlo? Se crearán carpetas nuevas.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  const contrasena = pedir_(ui, 'Contraseña de la app (1 de 3)', 'La que pondrá Isabel para entrar. Mínimo 10 caracteres, con letras y números.', comprobarContrasena_);
  const oficina = pedir_(ui, 'Correo de la oficina (2 de 3)', 'A quién va el correo de cada protocolo.', comprobarCorreo_);
  const taller = pedir_(ui, 'Correo del taller (3 de 3)', 'A quién van las hojas de los trabajos a medida.', comprobarCorreo_);

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.toast('Instalando… tarda un minuto', 'Ortobel', 120);

  // 1. Carpetas
  const raiz = DriveApp.createFolder('Ortobel');
  const modelos = raiz.createFolder('Modelos');
  const trabajos = raiz.createFolder('Trabajos');
  DriveApp.getFileById(ss.getId()).moveTo(raiz);

  // 2. Pestañas: copia de la versión de prueba
  const origen = SpreadsheetApp.openById(ORIGEN_HOJA_ID);
  const viejas = ss.getSheets().map(h => h.getSheetId());
  origen.getSheets().forEach(h => {
    const existente = ss.getSheetByName(h.getName());
    if (existente) existente.setName(existente.getName() + ' (vieja)');
    h.copyTo(ss).setName(h.getName());
  });
  ss.getSheets().forEach(h => { if (viejas.indexOf(h.getSheetId()) >= 0) ss.deleteSheet(h); });
  ss.setActiveSheet(ss.getSheetByName(HOJA_TRABAJOS));
  ss.moveActiveSheet(1);

  // 3. Sin trabajos de prueba
  const ht = ss.getSheetByName(HOJA_TRABAJOS);
  if (ht.getMaxRows() > 1) {
    ht.getRange(2, 1, ht.getMaxRows() - 1, 10).clearContent();
    ht.getRange(2, 12, ht.getMaxRows() - 1, NCOL - 11).clearContent();
  }
  [HOJA_PROPUESTAS, HOJA_DISPOSITIVOS].forEach(n => {
    const h = ss.getSheetByName(n);
    if (h && h.getMaxRows() > 1) h.getRange(2, 1, h.getMaxRows() - 1, h.getMaxColumns()).clearContent();
  });
  const aj = ss.getSheetByName(HOJA_AJUSTES);
  aj.getRange(AJUSTE.siguienteId).setValue(1);
  aj.getRange(AJUSTE.correoOficina).setValue(oficina);
  aj.getRange(AJUSTE.correoTaller).setValue(taller);

  // 4. Fichas y protocolos de las sillas
  let n = 0;
  const archivos = DriveApp.getFolderById(ORIGEN_MODELOS_ID).getFiles();
  while (archivos.hasNext()) { const a = archivos.next(); a.makeCopy(a.getName(), modelos); n++; }

  // 5. Ajustes del script
  props.setProperties({
    API_TOKEN: contrasena,
    CARPETA_MODELOS: modelos.getId(),
    CARPETA_TRABAJOS: trabajos.getId(),
    INSTALADO: new Date().toISOString()
  });
  CacheService.getScriptCache().remove('fichas_indice');

  // 6. Avisos automáticos y acceso para Claude (puede editar la hoja y las carpetas; no puede enviar correos)
  crearHojaDispositivos_();
  reiniciarActivadores_();
  try { raiz.addEditor(CUENTA_CLAUDE); } catch (e) { /* se puede compartir a mano */ }

  const datos = 'Hoja: ' + ss.getId() + '\nModelos: ' + modelos.getId() + '\nTrabajos: ' + trabajos.getId() + '\nCarpeta Ortobel: ' + raiz.getId();
  Logger.log(datos);
  ui.alert('Ortobel instalado',
    'Se han copiado ' + n + ' archivos de sillas.\n\n' + datos +
    '\n\nÚltimo paso: Extensiones › Apps Script › Implementar › Nueva implementación › Aplicación web ' +
    '(Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario) y pásale a Claude la URL.', ui.ButtonSet.OK);
}

function cambiarContrasena() {
  const ui = SpreadsheetApp.getUi();
  const v = pedir_(ui, 'Nueva contraseña', 'Mínimo 10 caracteres, con letras y números. Después habrá que ponerla otra vez en el móvil.', comprobarContrasena_);
  PropertiesService.getScriptProperties().setProperty('API_TOKEN', v);
  ui.alert('Contraseña cambiada.');
}

// ───────────────────────── API para la web app ─────────────────────────
// La app llama con POST (Content-Type: text/plain) y un JSON: { token, accion, ...datos }

function doGet() {
  return json_({ ok: true, app: 'Ortobel', mensaje: 'API activa' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    if (req.token !== PropertiesService.getScriptProperties().getProperty('API_TOKEN')) {
      return json_({ ok: false, error: 'Código de acceso no válido' });
    }
    switch (req.accion) {
      case 'listar':           return json_({ ok: true, trabajos: listarTrabajos_(), ajustes: ajustesPublicos_(), catalogo: leerCatalogo_(),
                                              propuestas: estadosPropuestas_(), modelosConFicha: modelosConFicha_() });
      case 'propuesta':        return json_({ ok: true, propuesta: leerPropuesta_(req.id), ficha: fichaDeTrabajo_(req.id) });
      case 'guardarRevision':  return json_({ ok: true, propuesta: guardarRevision_(req.id, req.seleccion) });
      case 'protocoloBase':    return json_({ ok: true, datos: protocoloBase_(req.modelo) });
      case 'guardarProtocolo': return json_({ ok: true, archivo: guardarProtocolo_(req.id, req.nombre, req.datos) });
      case 'crear':            return json_({ ok: true, trabajo: crearTrabajo_(req.datos || {}) });
      case 'actualizar':       return json_({ ok: true, trabajo: actualizarTrabajo_(req.id, req.datos || {}) });
      case 'cambiarEstado':    return json_({ ok: true, trabajo: cambiarEstado_(req.id, req.estado) });
      case 'elegirSilla':      return json_({ ok: true, trabajo: elegirSilla_(req.id, req.modelo, req.proveedor, req.comentario) });
      case 'pedirCambios':     return json_({ ok: true, trabajo: pedirCambios_(req.id, req.texto) });
      case 'conforme':         return json_(Object.assign({ ok: true }, conforme_(req.id)));
      case 'subirFoto':        return json_({ ok: true, foto: subirFoto_(req.id, req.nombre, req.mime, req.datos) });
      case 'listarFotos':      return json_({ ok: true, fotos: listarFotos_(req.id) });
      case 'leerToma':         return json_({ ok: true, toma: leerToma_(req.id) });
      case 'guardarToma':      return json_({ ok: true, toma: guardarToma_(req.id, req.toma) });
      case 'registrarDispositivo': registrarDispositivo_(req.tokenDispositivo, req.descripcion); return json_({ ok: true });
      default:                 return json_({ ok: false, error: 'Acción desconocida: ' + req.accion });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ───────────────────────── Trabajos ─────────────────────────

function hoja_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_TRABAJOS);
}

function filaAObjeto_(fila) {
  const f = v => (v instanceof Date) ? Utilities.formatDate(v, 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss") : v;
  return {
    id: fila[COL.id - 1], iniciales: fila[COL.iniciales - 1], producto: fila[COL.producto - 1],
    proveedor: fila[COL.proveedor - 1], modelo: fila[COL.modelo - 1], estado: ESTADOS_ANTIGUOS[fila[COL.estado - 1]] || fila[COL.estado - 1],
    fechaToma: f(fila[COL.fechaToma - 1]), fechaEnvio: f(fila[COL.fechaEnvio - 1]),
    fechaRecepcion: f(fila[COL.fechaRecepcion - 1]), fechaEntrega: f(fila[COL.fechaEntrega - 1]),
    dias: fila[COL.dias - 1] === '' ? null : Number(fila[COL.dias - 1]),
    pendienteDe: fila[COL.pendienteDe - 1], preferencias: fila[COL.preferencias - 1], notas: fila[COL.notas - 1],
    carpeta: fila[COL.carpeta - 1], actualizado: f(fila[COL.actualizado - 1]),
    vinculado: fila[COL.vinculado - 1] || ''
  };
}

function listarTrabajos_() {
  const h = hoja_();
  const ultima = h.getLastRow();
  if (ultima < 2) return [];
  return h.getRange(2, 1, ultima - 1, NCOL).getValues()
    .filter(r => r[0] !== '')
    .map(filaAObjeto_);
}

function buscarFila_(id) {
  const h = hoja_();
  const ultima = h.getLastRow();
  if (ultima < 2) return -1;
  const ids = h.getRange(2, 1, ultima - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(id));
  return i === -1 ? -1 : i + 2;
}

function crearTrabajo_(d) {
  if (!d.iniciales) throw new Error('Faltan las iniciales del paciente');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ajustes = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_AJUSTES);
    const num = Number(ajustes.getRange(AJUSTE.siguienteId).getValue()) || 1;
    const id = 'ORT-' + String(num).padStart(4, '0');
    ajustes.getRange(AJUSTE.siguienteId).setValue(num + 1);

    const iniciales = String(d.iniciales).toUpperCase().trim();
    const carpeta = DriveApp.getFolderById(CARPETA_TRABAJOS_ID)
      .createFolder([id, iniciales, d.modelo || d.producto || ''].filter(Boolean).join(' - '));

    const fila = new Array(NCOL).fill('');
    fila[COL.id - 1] = id;
    fila[COL.iniciales - 1] = iniciales;
    fila[COL.producto - 1] = d.producto || '';
    fila[COL.proveedor - 1] = d.proveedor || '';
    fila[COL.modelo - 1] = d.modelo || '';
    fila[COL.estado - 1] = ESTADOS.indexOf(d.estado) >= 0 ? d.estado : 'Medidas subidas';
    fila[COL.fechaToma - 1] = d.fechaToma ? soloDia_(d.fechaToma) : hoyDate_();
    fila[COL.pendienteDe - 1] = d.pendienteDe || '';
    fila[COL.preferencias - 1] = d.preferencias || '';
    fila[COL.notas - 1] = d.notas || '';
    fila[COL.carpeta - 1] = carpeta.getUrl();
    fila[COL.actualizado - 1] = new Date();
    fila[COL.vinculado - 1] = d.vinculado || '';

    const h = hoja_();
    const destino = primeraFilaLibre_(h);
    // Se escribe en dos bloques para no pisar la columna K (fórmula)
    h.getRange(destino, 1, 1, 10).setValues([fila.slice(0, 10)]);
    h.getRange(destino, 12, 1, NCOL - 11).setValues([fila.slice(11, NCOL)]);
    aprenderCatalogo_(fila[COL.producto - 1], fila[COL.proveedor - 1], fila[COL.modelo - 1]);
    SpreadsheetApp.flush();
    return filaAObjeto_(h.getRange(destino, 1, 1, NCOL).getValues()[0]);
  } finally {
    lock.releaseLock();
  }
}

function primeraFilaLibre_(h) {
  const ultima = Math.max(h.getLastRow(), 1);
  const ids = h.getRange(1, 1, ultima, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (ids[i][0] !== '') return i + 2;
  }
  return 2;
}

function actualizarTrabajo_(id, d) {
  const fila = buscarFila_(id);
  if (fila === -1) throw new Error('No existe el trabajo ' + id);
  const h = hoja_();
  CAMPOS_EDITABLES.forEach(campo => {
    if (d[campo] === undefined) return;
    let valor = d[campo];
    if (campo === 'fechaToma') valor = valor ? soloDia_(valor) : '';
    if (campo === 'iniciales') valor = String(valor).toUpperCase().trim();
    h.getRange(fila, COL[campo]).setValue(valor);
  });
  const actual = h.getRange(fila, 1, 1, NCOL).getValues()[0];
  aprenderCatalogo_(actual[COL.producto - 1], actual[COL.proveedor - 1], actual[COL.modelo - 1]);
  if (d.estado) return cambiarEstado_(id, d.estado);
  h.getRange(fila, COL.actualizado).setValue(new Date());
  SpreadsheetApp.flush();
  return filaAObjeto_(h.getRange(fila, 1, 1, NCOL).getValues()[0]);
}

/** Cambia el estado y apunta la fecha que corresponde (si aún no estaba puesta). */
function cambiarEstado_(id, estado, fecha) {
  estado = ESTADOS_ANTIGUOS[estado] || estado;
  if (ESTADOS.indexOf(estado) === -1) throw new Error('Estado no válido: ' + estado);
  const fila = buscarFila_(id);
  if (fila === -1) throw new Error('No existe el trabajo ' + id);
  const h = hoja_();
  const cuando = fecha || new Date();
  h.getRange(fila, COL.estado).setValue(estado);
  const colFecha = { 'Enviado': COL.fechaEnvio, 'Recibido': COL.fechaRecepcion, 'Entregado': COL.fechaEntrega }[estado];
  if (colFecha && h.getRange(fila, colFecha).getValue() === '') {
    h.getRange(fila, colFecha).setValue(soloDia_(cuando));
  }
  // Si se marca Recibido o Entregado sin fecha de envío, se rellena también para parar el contador
  if ((estado === 'Recibido' || estado === 'Entregado') && h.getRange(fila, COL.fechaEnvio).getValue() === '') {
    h.getRange(fila, COL.fechaEnvio).setValue(soloDia_(cuando));
  }
  h.getRange(fila, COL.actualizado).setValue(new Date());
  SpreadsheetApp.flush();
  return filaAObjeto_(h.getRange(fila, 1, 1, NCOL).getValues()[0]);
}

// ───────────────────────── Fotos de la toma de medidas ─────────────────────────
// Se guardan en la carpeta de Drive de cada trabajo (columna "Carpeta Drive").

function carpetaDeTrabajo_(id) {
  const fila = buscarFila_(id);
  if (fila === -1) throw new Error('No existe el trabajo ' + id);
  const url = String(hoja_().getRange(fila, COL.carpeta).getValue());
  const m = url.match(/folders\/([\w-]+)/);
  if (!m) throw new Error('El trabajo ' + id + ' no tiene carpeta en Drive');
  return { carpeta: DriveApp.getFolderById(m[1]), fila: fila };
}

function subirFoto_(id, nombre, mime, datosBase64) {
  if (!datosBase64) throw new Error('No ha llegado la foto');
  const c = carpetaDeTrabajo_(id);
  const blob = Utilities.newBlob(Utilities.base64Decode(datosBase64), mime || 'image/jpeg', nombre || (id + '.jpg'));
  const archivo = c.carpeta.createFile(blob);
  hoja_().getRange(c.fila, COL.actualizado).setValue(new Date());
  return { nombre: archivo.getName(), url: archivo.getUrl(), fecha: Utilities.formatDate(new Date(), 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss") };
}

function listarFotos_(id) {
  const c = carpetaDeTrabajo_(id);
  const fotos = [];
  const archivos = c.carpeta.getFiles();
  while (archivos.hasNext()) {
    const a = archivos.next();
    if (String(a.getMimeType()).indexOf('image/') !== 0) continue;
    let miniatura = '';
    try {
      const t = a.getThumbnail();
      if (t) miniatura = 'data:' + t.getContentType() + ';base64,' + Utilities.base64Encode(t.getBytes());
    } catch (e) { /* la miniatura tarda unos segundos en existir */ }
    fotos.push({ nombre: a.getName(), url: a.getUrl(), miniatura: miniatura,
      fecha: Utilities.formatDate(a.getDateCreated(), 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss") });
  }
  return fotos.sort((x, y) => x.fecha < y.fecha ? -1 : 1);
}

// ───────────────────────── Toma de medidas rellenada en la app (v15) ─────────────────────────
// Un único archivo por trabajo, "Toma ORT-0000.json", en su carpeta. Se sobrescribe cada vez que se guarda,
// así cualquier móvil ve la última versión. Claude solo la usa cuando tiene "enviada": true.

function archivoToma_(carpeta, id) {
  const it = carpeta.getFilesByName('Toma ' + id + '.json');
  return it.hasNext() ? it.next() : null;
}

function leerToma_(id) {
  const c = carpetaDeTrabajo_(id);
  const a = archivoToma_(c.carpeta, id);
  if (!a) return null;
  return jsonSeguro_(a.getBlob().getDataAsString('UTF-8'), null);
}

function guardarToma_(id, toma) {
  if (!toma || typeof toma !== 'object') throw new Error('No ha llegado la toma');
  const c = carpetaDeTrabajo_(id);
  toma.trabajo = id;
  toma.guardada = Utilities.formatDate(new Date(), 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss");
  const texto = JSON.stringify(toma, null, 1);
  const a = archivoToma_(c.carpeta, id);
  if (a) a.setContent(texto);
  else c.carpeta.createFile('Toma ' + id + '.json', texto, 'application/json');
  return { guardada: toma.guardada, enviada: !!toma.enviada };
}

// ───────────────────────── Propuestas de protocolo (fase 2) ─────────────────────────
// La pestaña "Propuestas" la rellena la tarea programada de Claude al leer la foto de la hoja de medidas.
// Columnas: ID | Modelo | Estado | Fecha lectura | Medidas | Selección | Avisos | Resumen | PDF | Fotos leídas | Avisado |
//           Candidatas | Recomendada | Elección | Análisis | Cambios | Borrador
const PCOL = { id: 1, modelo: 2, estado: 3, fecha: 4, medidas: 5, seleccion: 6, avisos: 7, resumen: 8, pdf: 9, fotos: 10, avisado: 11,
  candidatas: 12, recomendada: 13, eleccion: 14, analisis: 15, cambios: 16, borrador: 17 };
const NPCOL = 17;

function hojaPropuestas_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_PROPUESTAS);
}

function filaPropuesta_(id) {
  const h = hojaPropuestas_();
  if (!h || h.getLastRow() < 2) return -1;
  const ids = h.getRange(2, 1, h.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
  const i = ids.lastIndexOf(String(id));
  return i === -1 ? -1 : i + 2;
}

function jsonSeguro_(texto, porDefecto) {
  try { return texto ? JSON.parse(texto) : porDefecto; } catch (e) { return porDefecto; }
}

function leerPropuesta_(id) {
  const fila = filaPropuesta_(id);
  if (fila === -1) return null;
  const r = hojaPropuestas_().getRange(fila, 1, 1, NPCOL).getValues()[0];
  const f = v => (v instanceof Date) ? Utilities.formatDate(v, 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss") : v;
  const c = k => r[PCOL[k] - 1];
  return {
    id: r[0], modelo: r[1], estado: r[2], fecha: f(r[3]),
    medidas: jsonSeguro_(r[4], {}), seleccion: jsonSeguro_(r[5], { codigos: [] }), avisos: jsonSeguro_(r[6], []),
    resumen: r[7], pdf: r[8],
    candidatas: jsonSeguro_(c('candidatas'), []), recomendada: c('recomendada') || '', eleccion: jsonSeguro_(c('eleccion'), null),
    analisis: c('analisis') || '', cambios: jsonSeguro_(c('cambios'), []), borrador: c('borrador') || ''
  };
}

function estadosPropuestas_() {
  const h = hojaPropuestas_();
  const res = {};
  if (!h || h.getLastRow() < 2) return res;
  h.getRange(2, 1, h.getLastRow() - 1, 3).getValues().forEach(r => { if (r[0]) res[r[0]] = r[2]; });
  return res;
}

function guardarRevision_(id, seleccion) {
  const fila = filaPropuesta_(id);
  if (fila === -1) throw new Error('No hay propuesta para ' + id);
  const h = hojaPropuestas_();
  h.getRange(fila, PCOL.seleccion).setValue(JSON.stringify(seleccion || { codigos: [] }));
  if (h.getRange(fila, PCOL.estado).getValue() !== 'PDF generado') h.getRange(fila, PCOL.estado).setValue('Revisada');
  return leerPropuesta_(id);
}

/** Fichas de modelo: archivos .json de la carpeta Modelos. Se guardan en caché 6 horas. */
function fichas_() {
  const cache = CacheService.getScriptCache();
  const indice = cache.get('fichas_indice');
  if (indice) return JSON.parse(indice);
  const res = {};
  const archivos = DriveApp.getFolderById(CARPETA_MODELOS_ID).getFiles();
  while (archivos.hasNext()) {
    const a = archivos.next();
    if (!/\.json$/i.test(a.getName())) continue;
    try {
      const f = JSON.parse(a.getBlob().getDataAsString('UTF-8'));
      // Una ficha puede servir para varios modelos (p. ej. la hoja de taller)
      (f.modelos || [f.modelo]).forEach(m => { if (m) res[m] = { fichaId: a.getId(), pdf: f.pdf || '' }; });
    } catch (e) { /* archivo que no es una ficha */ }
  }
  cache.put('fichas_indice', JSON.stringify(res), 21600);
  return res;
}

function modelosConFicha_() { return Object.keys(fichas_()); }

/** Ejecutar desde el editor después de subir una ficha nueva a la carpeta Modelos. */
function olvidarFichas() { CacheService.getScriptCache().remove('fichas_indice'); Logger.log(modelosConFicha_().join('\n')); }

function fichaDeModelo_(modelo) {
  const i = fichas_()[modelo];
  if (!i) return null;
  return JSON.parse(DriveApp.getFileById(i.fichaId).getBlob().getDataAsString('UTF-8'));
}

function fichaDeTrabajo_(id) {
  const p = leerPropuesta_(id);
  let modelo = p && p.modelo;
  if (!modelo) {
    const fila = buscarFila_(id);
    if (fila !== -1) modelo = hoja_().getRange(fila, COL.modelo).getValue();
  }
  return modelo ? fichaDeModelo_(modelo) : null;
}

function protocoloBase_(modelo) {
  const i = fichas_()[modelo];
  if (!i) throw new Error('No hay ficha para ' + modelo);
  const archivos = DriveApp.getFolderById(CARPETA_MODELOS_ID).getFilesByName(i.pdf);
  if (!archivos.hasNext()) throw new Error('Falta el PDF del protocolo: ' + i.pdf);
  return Utilities.base64Encode(archivos.next().getBlob().getBytes());
}

function guardarProtocolo_(id, nombre, datosBase64) {
  const c = carpetaDeTrabajo_(id);
  const blob = Utilities.newBlob(Utilities.base64Decode(datosBase64), 'application/pdf', nombre || ('Protocolo ' + id + '.pdf'));
  const archivo = c.carpeta.createFile(blob);
  const fila = filaPropuesta_(id);
  if (fila !== -1) {
    hojaPropuestas_().getRange(fila, PCOL.estado).setValue('PDF generado');
    hojaPropuestas_().getRange(fila, PCOL.pdf).setValue(archivo.getUrl());
  }
  const t = ESTADOS_ANTIGUOS[hoja_().getRange(c.fila, COL.estado).getValue()] || hoja_().getRange(c.fila, COL.estado).getValue();
  if (TURNO_CLAUDE.indexOf(t) >= 0) cambiarEstado_(id, 'Por revisar');
  hoja_().getRange(c.fila, COL.actualizado).setValue(new Date());
  return { nombre: archivo.getName(), url: archivo.getUrl() };
}

/**
 * Avisa cuando Claude deja algo para Isabel (se llama cada 15 min):
 * una propuesta de silla nueva o un protocolo listo para revisar. En la columna Avisado se apunta de qué estado se avisó.
 */
function avisarPropuestas_() {
  const h = hojaPropuestas_();
  if (!h || h.getLastRow() < 2) return;
  const ultima = h.getLastRow();
  const filas = h.getRange(2, 1, ultima - 1, NPCOL).getValues();
  const ultimaFila = {};
  filas.forEach((r, i) => { if (r[0]) ultimaFila[r[0]] = i; });
  listarTrabajos_().forEach(t => {
    if (t.estado !== 'Propuesta de silla' && t.estado !== 'Por revisar') return;
    const i = ultimaFila[t.id];
    if (i === undefined) return;
    const clave = t.estado + ' · ' + (t.actualizado || '');
    if (filas[i][PCOL.avisado - 1] === clave) return;
    const nombre = t.iniciales + ' · ' + (t.modelo || t.producto);
    if (t.estado === 'Propuesta de silla') {
      notificar_('Propuesta de silla', nombre + ': elige la silla para seguir');
    } else {
      notificar_('Protocolo para revisar', nombre + ': revisa el protocolo y el análisis');
    }
    h.getRange(i + 2, PCOL.avisado).setValue(clave);
  });
}

// ───────────────────────── Circuito con Claude (v14) ─────────────────────────

/** Fila de Propuestas del trabajo; si no hay, la crea. */
function asegurarPropuesta_(id) {
  let fila = filaPropuesta_(id);
  if (fila !== -1) return fila;
  const h = hojaPropuestas_();
  const nueva = new Array(NPCOL).fill('');
  nueva[PCOL.id - 1] = id;
  nueva[PCOL.estado - 1] = 'Sin leer';
  h.appendRow(nueva);
  return h.getLastRow();
}

/** Isabel elige la silla (la recomendada u otra). Claude rellenará el protocolo de esa silla. */
function elegirSilla_(id, modelo, proveedor, comentario) {
  if (!modelo) throw new Error('Falta la silla elegida');
  const filaT = buscarFila_(id);
  if (filaT === -1) throw new Error('No existe el trabajo ' + id);
  const h = hoja_();
  h.getRange(filaT, COL.modelo).setValue(modelo);
  if (proveedor) h.getRange(filaT, COL.proveedor).setValue(proveedor);
  if (!h.getRange(filaT, COL.producto).getValue()) h.getRange(filaT, COL.producto).setValue('Silla de ruedas');
  const p = asegurarPropuesta_(id);
  const hp = hojaPropuestas_();
  hp.getRange(p, PCOL.modelo).setValue(modelo);
  hp.getRange(p, PCOL.eleccion).setValue(JSON.stringify({ modelo: modelo, proveedor: proveedor || '', comentario: comentario || '',
    fecha: Utilities.formatDate(new Date(), 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss") }));
  return cambiarEstado_(id, 'Silla elegida');
}

/** Isabel pide cambios en el protocolo. Se guarda el historial y vuelve a Claude. */
function pedirCambios_(id, texto) {
  texto = String(texto || '').trim();
  if (!texto) throw new Error('Escribe qué hay que cambiar');
  const p = asegurarPropuesta_(id);
  const hp = hojaPropuestas_();
  const cambios = jsonSeguro_(hp.getRange(p, PCOL.cambios).getValue(), []);
  cambios.push({ fecha: Utilities.formatDate(new Date(), 'Europe/Madrid', "yyyy-MM-dd'T'HH:mm:ss"), texto: texto, hecho: false });
  hp.getRange(p, PCOL.cambios).setValue(JSON.stringify(cambios));
  return cambiarEstado_(id, 'Cambios pedidos');
}

function idDeUrl_(url) {
  const m = String(url || '').match(/\/d\/([\w-]+)|[?&]id=([\w-]+)/);
  return m ? (m[1] || m[2]) : '';
}

/**
 * Isabel da el conforme: se deja en Borradores de Gmail el correo a la oficina (o al taller) con el protocolo adjunto.
 * No se envía nada: Isabel lo revisa y lo envía desde su correo. Al enviarlo, detectarEnvios lo marca como Enviado.
 */
function conforme_(id) {
  const filaT = buscarFila_(id);
  if (filaT === -1) throw new Error('No existe el trabajo ' + id);
  const t = filaAObjeto_(hoja_().getRange(filaT, 1, 1, NCOL).getValues()[0]);
  const prop = leerPropuesta_(id);
  if (!prop || !prop.pdf) throw new Error('Todavía no hay protocolo para ' + id);
  const taller = /taller/i.test(t.proveedor) || /a medida/i.test(t.producto);
  const para = leerAjuste_(taller ? 'correoTaller' : 'correoOficina');
  if (!para) throw new Error(taller ? 'Falta el correo del taller en la pestaña Ajustes' : 'Falta el correo de la oficina en la pestaña Ajustes');

  const adjuntos = [];
  const idPdf = idDeUrl_(prop.pdf);
  if (idPdf) adjuntos.push(DriveApp.getFileById(idPdf).getBlob());
  const codigo = prop.seleccion && prop.seleccion.codigoPedido;
  const nombre = t.modelo || t.producto;
  const asunto = (taller ? 'Taller ' : 'Pedido ') + t.iniciales + ' – ' + nombre + ' [' + id + ']';
  const cuerpo = taller
    ? 'Hola,\n\nOs paso para fabricar, del paciente ' + t.iniciales + ':\n\n· ' + nombre + ' [' + id + ']\n\nOs adjunto la hoja de taller con las medidas.\n\nUn saludo.'
    : 'Hola,\n\nPor favor, pedid para el paciente ' + t.iniciales + ':\n\n· ' + nombre + (codigo ? ': ' + (t.proveedor ? t.proveedor + ' · ' : '') + codigo : '') +
      ' [' + id + ']\n\nOs adjunto el protocolo.\n\nUn saludo.';

  // Si ya había un borrador de este trabajo (conforme pulsado dos veces), se sustituye
  if (prop.borrador) {
    try { GmailApp.getDraft(prop.borrador).deleteDraft(); } catch (e) { /* ya no existe */ }
  }
  const borrador = GmailApp.createDraft(para, asunto, cuerpo, { attachments: adjuntos });
  const p = asegurarPropuesta_(id);
  hojaPropuestas_().getRange(p, PCOL.borrador).setValue(borrador.getId());
  hojaPropuestas_().getRange(p, PCOL.estado).setValue('Conforme');
  const trabajo = cambiarEstado_(id, 'Borrador preparado');
  return { trabajo: trabajo, borrador: 'https://mail.google.com/mail/u/0/#drafts?compose=' + borrador.getMessage().getId(), para: para };
}

/** Ejecutar UNA vez al pasar a la v14: cambia los estados antiguos y añade las columnas nuevas de Propuestas. */
function migrarA14() {
  const h = hoja_();
  const ultima = h.getLastRow();
  if (ultima >= 2) {
    const r = h.getRange(2, COL.estado, ultima - 1, 1);
    r.setValues(r.getValues().map(f => [ESTADOS_ANTIGUOS[f[0]] || f[0]]));
  }
  const hp = hojaPropuestas_();
  hp.getRange(1, 12, 1, 6).setValues([['Candidatas', 'Recomendada', 'Elección', 'Análisis', 'Cambios', 'Borrador']]).setFontWeight('bold');
  Logger.log('Migración a la v14 hecha.');
}

// ───────────────────────── Catálogo de productos ─────────────────────────
// Pestaña "Catálogo": Producto | Proveedor | Modelo. Sirve para filtrar los desplegables de la app.
// Cada combinación nueva que se usa en un trabajo se añade sola.

function leerCatalogo_() {
  const h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_CATALOGO);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, 3).getValues()
    .filter(r => r[0] !== '' && r[1] !== '' && r[2] !== '')
    .map(r => ({ producto: String(r[0]).trim(), proveedor: String(r[1]).trim(), modelo: String(r[2]).trim() }));
}

function aprenderCatalogo_(producto, proveedor, modelo) {
  producto = String(producto || '').trim(); proveedor = String(proveedor || '').trim(); modelo = String(modelo || '').trim();
  if (!producto || !proveedor || !modelo) return;
  const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
  const existe = leerCatalogo_().some(c => igual(c.producto, producto) && igual(c.proveedor, proveedor) && igual(c.modelo, modelo));
  if (!existe) SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_CATALOGO).appendRow([producto, proveedor, modelo]);
}

// ───────────────────────── Detección de envíos ─────────────────────────

/** Cada 15 min: busca en Enviados correos con un código ORT-0000 y marca ese trabajo como Enviado. */
function detectarEnvios() {
  try { avisarPropuestas_(); } catch (e) { console.error('avisarPropuestas_: ' + e); }
  const etiqueta = GmailApp.getUserLabelByName(ETIQUETA_PROCESADO) || GmailApp.createLabel(ETIQUETA_PROCESADO);
  const hilos = GmailApp.search('in:sent subject:ORT- newer_than:7d -label:' + ETIQUETA_PROCESADO, 0, 50);
  const trabajos = listarTrabajos_();
  const porId = {};
  trabajos.forEach(t => porId[t.id] = t);
  const marcados = [];
  const yo = Session.getEffectiveUser().getEmail().toLowerCase();

  hilos.forEach(hilo => {
    hilo.getMessages().forEach(msg => {
      if (msg.getFrom().toLowerCase().indexOf(yo) === -1) return; // solo los que envía esta cuenta
      const codigos = (msg.getSubject().match(/ORT-\d{4}/g) || []);
      codigos.forEach(codigo => {
        const t = porId[codigo];
        if (t && ESTADOS_ANTES_DE_ENVIO.indexOf(t.estado) >= 0) {
          cambiarEstado_(codigo, 'Enviado', msg.getDate());
          t.estado = 'Enviado';
          marcados.push(codigo + ' (' + t.iniciales + ' · ' + (t.modelo || t.producto) + ')');
        }
      });
    });
    hilo.addLabel(etiqueta);
  });

  if (marcados.length) {
    notificar_('Protocolo enviado', marcados.length === 1
      ? marcados[0] + ' marcado como enviado'
      : marcados.length + ' trabajos marcados como enviados: ' + marcados.join(', '));
  }
}

// ───────────────────────── Resumen diario y avisos ─────────────────────────

/** Un único aviso por la mañana con lo que le toca a Isabel. Sin avisos de plazo. */
function resumenDiario() {
  const activos = listarTrabajos_().filter(t => TURNO_ISABEL.indexOf(t.estado) >= 0);
  if (!activos.length) return;
  const cuenta = {};
  activos.forEach(t => cuenta[t.estado] = (cuenta[t.estado] || 0) + 1);
  const partes = TURNO_ISABEL.filter(e => cuenta[e]).map(e => cuenta[e] + ' ' + e.toLowerCase());
  notificar_('Buenos días', 'Te toca: ' + partes.join(', ') + '.');
}

// ───────────────────────── Notificaciones ─────────────────────────

/** Push con Firebase si está configurado; si no, correo a la propia cuenta. */
function notificar_(titulo, texto) {
  const enviados = enviarPush_(titulo, texto);
  if (!enviados) {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Ortobel · ' + titulo, texto);
  }
}

function registrarDispositivo_(token, descripcion) {
  if (!token) throw new Error('Falta el token del dispositivo');
  const h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_DISPOSITIVOS);
  const existentes = h.getLastRow() > 1 ? h.getRange(2, 1, h.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
  if (existentes.indexOf(token) === -1) h.appendRow([token, new Date(), descripcion || '']);
}

/**
 * Envía la notificación a todos los dispositivos registrados con Firebase Cloud Messaging (API v1).
 * Necesita en Propiedades del script: FCM_PROYECTO y FCM_CUENTA_SERVICIO (JSON de la cuenta de servicio).
 * Devuelve el número de dispositivos a los que se envió (0 si no está configurado).
 */
function enviarPush_(titulo, texto) {
  const props = PropertiesService.getScriptProperties();
  const proyecto = props.getProperty('FCM_PROYECTO');
  const cuentaJson = props.getProperty('FCM_CUENTA_SERVICIO');
  if (!proyecto || !cuentaJson) return 0;

  const h = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_DISPOSITIVOS);
  if (!h || h.getLastRow() < 2) return 0;
  const tokens = h.getRange(2, 1, h.getLastRow() - 1, 1).getValues().map(r => r[0]).filter(Boolean);
  const acceso = tokenFirebase_(JSON.parse(cuentaJson));
  let ok = 0;
  tokens.forEach(tokenDispositivo => {
    const r = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + proyecto + '/messages:send', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + acceso },
      payload: JSON.stringify({ message: {
        token: tokenDispositivo,
        notification: { title: 'Ortobel · ' + titulo, body: texto },
        webpush: { fcm_options: { link: props.getProperty('URL_APP') || '/' } }
      } })
    });
    if (r.getResponseCode() === 200) ok++;
  });
  return ok;
}

function tokenFirebase_(cuenta) {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get('fcm_access');
  if (guardado) return guardado;
  const ahora = Math.floor(Date.now() / 1000);
  const b64 = o => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const cabecera = b64({ alg: 'RS256', typ: 'JWT' });
  const cuerpo = b64({
    iss: cuenta.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: ahora, exp: ahora + 3600
  });
  const firma = Utilities.base64EncodeWebSafe(
    Utilities.computeRsaSha256Signature(cabecera + '.' + cuerpo, cuenta.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: cabecera + '.' + cuerpo + '.' + firma }
  });
  const token = JSON.parse(r.getContentText()).access_token;
  cache.put('fcm_access', token, 3000);
  return token;
}

// ───────────────────────── Utilidades ─────────────────────────

function leerAjuste_(clave) {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA_AJUSTES).getRange(AJUSTE[clave]).getValue();
}

function ajustesPublicos_() {
  return {
    diasAviso: Number(leerAjuste_('diasAviso')) || 5,
    diasPlazo: Number(leerAjuste_('diasPlazo')) || 7,
    correoOficina: leerAjuste_('correoOficina') || '',
    correoTaller: leerAjuste_('correoTaller') || '',
    estados: ESTADOS, turnoIsabel: TURNO_ISABEL, turnoClaude: TURNO_CLAUDE,
    urlHoja: SpreadsheetApp.getActiveSpreadsheet().getUrl()
  };
}

function hoyDate_() { return soloDia_(new Date()); }

function soloDia_(d) {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate());
}

// ───────────────────────── Pruebas desde el editor ─────────────────────────

/** Crea un trabajo de prueba. Bórralo después a mano en la hoja (y su carpeta). */
function probarCrear() {
  Logger.log(JSON.stringify(crearTrabajo_({
    iniciales: 'prb', producto: 'Silla de ruedas', proveedor: 'Sunrise Medical', modelo: 'Quickie Iris SE',
    pendienteDe: 'Elegir ruedas con el paciente', preferencias: 'Prefiere ruedas grandes'
  }), null, 2));
}

function probarResumen() { resumenDiario(); }
