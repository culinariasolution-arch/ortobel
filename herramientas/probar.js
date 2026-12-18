const fs = require('fs');
const PDFLib = require('/opt/npm-tools/node_modules/pdf-lib');
const { rellenarProtocolo, valoresCabecera } = require('../relleno.js');
const [,, fichaPath, pdfPath, outPath] = process.argv;
(async () => {
  const f = JSON.parse(fs.readFileSync(fichaPath));
  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(pdfPath));
  // selección de prueba: lo de serie de cada apartado, o la primera opción
  const marcas = [];
  f.apartados.forEach(a => {
    const cods = a.defecto && a.defecto.length ? a.defecto : [a.opciones[0].codigo];
    a.opciones.filter(o => cods.includes(o.codigo)).forEach(o => marcas.push(o.marca));
  });
  const textos = { a: 940, b: 540, c: 390, d: 230, f: 500, g: 420, i: 510, j: 490, m: 260, n: 470, o: 485 };
  const r = await rellenarProtocolo(PDFLib, doc, f, marcas, valoresCabecera({ iniciales: 'PCH', id: 'ORT-0099' }, 110), textos);
  fs.writeFileSync(outPath, await doc.save());
  console.log(f.modelo, 'marcas', marcas.length, r);
})().catch(e => { console.error(e); process.exit(1); });
