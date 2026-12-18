#!/usr/bin/env node
/**
 * Ortobel · genera el protocolo relleno a partir de la ficha del modelo y la selección.
 *
 *   node herramientas/generar_protocolo.js <ficha.json> <protocolo-base.pdf> <seleccion.json> <salida.pdf>
 *
 * seleccion.json:
 *   { "trabajo": { "id": "ORT-0012", "iniciales": "PCH" }, "peso": 110,
 *     "seleccion": { "codigos": ["QJR..."], "textos": { "a": 940 } } }
 *
 * Usa el mismo código de relleno que la app (relleno.js), así que el PDF sale igual que si lo generase el móvil.
 * Comprueba además que todos los códigos existen en la ficha y que en los apartados "uno" no hay dos opciones.
 */
const fs = require('fs');
const path = require('path');
let PDFLib;
try { PDFLib = require('pdf-lib'); } catch (e) { PDFLib = require('/opt/npm-tools/node_modules/pdf-lib'); }
const { rellenarProtocolo, valoresCabecera, posicionesMarcas } = require(path.join(__dirname, '..', 'relleno.js'));

(async () => {
  const [fichaP, pdfP, selP, salida] = process.argv.slice(2);
  if (!salida) { console.error('Uso: generar_protocolo.js ficha.json base.pdf seleccion.json salida.pdf'); process.exit(2); }
  const ficha = JSON.parse(fs.readFileSync(fichaP, 'utf8'));
  const entrada = JSON.parse(fs.readFileSync(selP, 'utf8'));
  const sel = entrada.seleccion || {};
  const codigos = sel.codigos || [];

  // Comprobaciones
  const porCodigo = {};
  (ficha.apartados || []).forEach(a => a.opciones.forEach(o => { porCodigo[o.codigo] = a; }));
  const desconocidos = codigos.filter(c => !porCodigo[c]);
  const dobles = (ficha.apartados || []).filter(a => a.tipo === 'uno' && a.opciones.filter(o => codigos.includes(o.codigo)).length > 1)
    .map(a => a.titulo);
  if (desconocidos.length) console.warn('AVISO códigos que no están en la ficha:', desconocidos.join(', '));
  if (dobles.length) console.warn('AVISO apartados con más de una opción elegida:', dobles.join(' | '));

  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(pdfP));
  const marcas = posicionesMarcas(ficha, sel);
  const r = await rellenarProtocolo(PDFLib, doc, ficha, marcas, valoresCabecera(entrada.trabajo || {}, entrada.peso), sel.textos || {});
  fs.writeFileSync(salida, await doc.save());
  console.log(JSON.stringify({ ok: true, marcas: marcas.length, resumen: r, desconocidos, dobles }));
})().catch(e => { console.error(e); process.exit(1); });
