// Ortobel · Relleno de protocolos en PDF (pdf-lib).
// Lo usa la app al generar el protocolo y también se puede probar fuera del navegador con Node.
// Tipos de marca que entiende:
//   casilla  → casilla del formulario (se marca la propia casilla)
//   radio    → grupo de botones del formulario (se elige el valor)
//   recuadro → rectángulo alrededor de una opción
//   texto    → texto escrito en una posición
//   (sin tipo o 'x') → se dibuja una X en la posición
// Si el formulario no acepta la casilla o el botón, se dibuja la X en su sitio.

(function (raiz) {
  function escribir(PDFLib, doc, form, paginas, fuente, color, r, texto) {
    if (form && r.campo) {
      try {
        const campo = form.getTextField(r.campo);
        try { campo.setFontSize(r.tamano || 9); } catch (e) { /* tamaño por defecto */ }
        campo.setText(String(texto));
        return;
      } catch (e) { /* si no es un campo de texto, se dibuja encima */ }
    }
    const p = paginas[r.pag - 1];
    p.drawText(String(texto), { x: r.x, y: p.getHeight() - r.y, size: r.tamano || 9, font: fuente, color });
  }

  function marcar(PDFLib, form, paginas, color, m) {
    if (form && m.campo && m.tipo === 'casilla') {
      try { form.getCheckBox(m.campo).check(); return 'formulario'; } catch (e) { /* sigue con la X */ }
    }
    if (form && m.campo && m.tipo === 'radio') {
      try {
        const g = form.getRadioGroup(m.campo);
        try { g.select(String(m.valor)); return 'formulario'; } catch (e) { /* opciones con nombre repetido: se elige por su estado */ }
        const acro = g.acroField, valor = PDFLib.PDFName.of(String(m.valor));
        let encontrado = false;
        acro.getWidgets().forEach(w => {
          const on = w.getOnValue();
          const es = on && on.toString() === valor.toString();
          if (es) encontrado = true;
          w.setAppearanceState(es ? on : PDFLib.PDFName.of('Off'));
        });
        if (encontrado) { acro.dict.set(PDFLib.PDFName.of('V'), valor); return 'formulario'; }
      } catch (e) { /* sigue con la X */ }
    }
    const p = paginas[m.pag - 1], H = p.getHeight(), y = H - m.y, d = 3.6;
    if (m.tipo === 'recuadro') {
      p.drawRectangle({ x: m.x, y: H - m.y - m.h, width: m.w, height: m.h, borderColor: color, borderWidth: 1.8 });
    } else if (m.tipo === 'texto') {
      // lo pinta quien llama (necesita fuente)
      return 'texto';
    } else {
      p.drawLine({ start: { x: m.x - d, y: y - d }, end: { x: m.x + d, y: y + d }, thickness: 1.3, color });
      p.drawLine({ start: { x: m.x - d, y: y + d }, end: { x: m.x + d, y: y - d }, thickness: 1.3, color });
    }
    return 'x';
  }

  /**
   * Rellena el protocolo.
   * @param PDFLib  librería pdf-lib
   * @param doc     PDFDocument ya cargado
   * @param ficha   ficha del modelo (apartados, rotulos, campos_texto, rellenable)
   * @param marcas  lista de marcas (posicionesMarcas)
   * @param valores { iniciales, id, fecha, dia, mes, anio, peso }
   * @param textos  { idCampoTexto: valor } para los campos_texto de la ficha (p. ej. medidas en mm)
   */
  async function rellenarProtocolo(PDFLib, doc, ficha, marcas, valores, textos) {
    const paginas = doc.getPages(), color = PDFLib.rgb(0.09, 0.2, 0.75);
    const fuente = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    let form = null;
    try { form = ficha.rellenable ? doc.getForm() : null; } catch (e) { form = null; }
    const resumen = { formulario: 0, x: 0, textos: 0 };

    (ficha.rotulos || []).forEach(r => {
      const texto = String(r.valor).replace(/\{(\w+)\}/g, (_, k) => (valores[k] == null ? '' : valores[k]));
      if (texto.trim()) { escribir(PDFLib, doc, form, paginas, fuente, color, r, texto); resumen.textos++; }
    });
    (ficha.campos_texto || []).forEach(c => {
      const v = (textos || {})[c.id];
      if (v != null && String(v).trim()) { escribir(PDFLib, doc, form, paginas, fuente, color, c, v); resumen.textos++; }
    });
    marcas.forEach(m => {
      if (m.tipo === 'texto') {
        const p = paginas[m.pag - 1], H = p.getHeight();
        if (m.tapar) p.drawRectangle({ x: m.tapar.x, y: H - m.tapar.y - m.tapar.h, width: m.tapar.w, height: m.tapar.h, color: PDFLib.rgb(1, 1, 1) });
        p.drawText(String(m.texto), { x: m.x, y: H - m.y, size: m.tamano || 10, font: fuente, color });
        resumen.textos++;
        return;
      }
      resumen[marcar(PDFLib, form, paginas, color, m)]++;
    });
    if (form) {
      try { form.updateFieldAppearances(fuente); } catch (e) { /* algunos PDF no lo permiten; los valores quedan igual */ }
    }
    return resumen;
  }

  function valoresCabecera(t, peso, fecha) {
    const d = fecha || new Date();
    const dia = String(d.getDate()).padStart(2, '0'), mes = String(d.getMonth() + 1).padStart(2, '0'), anio = String(d.getFullYear());
    return { iniciales: t.iniciales || '', id: t.id || '', fecha: `${dia}/${mes}/${anio}`, dia, mes, anio,
             peso: peso ? String(peso).replace(/\s*kg/i, '') : '' };
  }

  function posicionesMarcas(ficha, seleccion) {
    const marcas = [], usados = new Set();
    if (ficha.tipo === 'talla') {
      const t = (ficha.tallas || []).find(x => x.codigo === seleccion.talla);
      if (t) {
        marcas.push(t.marca);
        if (ficha.marca_codigo) marcas.push(Object.assign({}, ficha.marca_codigo, { texto: t.codigo }));
      }
      return marcas;
    }
    (seleccion.codigos || []).forEach(codigo => {
      ficha.apartados.forEach(ap => ap.opciones.forEach(op => {
        if (op.codigo === codigo && op.marca && !usados.has(codigo + ap.id)) { marcas.push(op.marca); usados.add(codigo + ap.id); }
      }));
    });
    const x = ficha.casillas_extra || {};
    if (seleccion.anchoFijado && x.ancho_fijado) {
      const c = x.ancho_fijado.find(a => a.chasis === seleccion.anchoFijado.chasis && a.ancho === seleccion.anchoFijado.ancho);
      if (c) marcas.push(c);
    }
    if (seleccion.longitudReposapies && x.longitud_reposapies) {
      const c = x.longitud_reposapies.find(a => a.parte === seleccion.longitudReposapies.parte && a.extension === seleccion.longitudReposapies.extension);
      if (c) marcas.push(c);
    }
    if (seleccion.alturaAsiento && x.altura_asiento) {
      const s = seleccion.alturaAsiento;
      const c = x.altura_asiento.find(a => a.trasera === s.trasera && a.delantera === s.delantera && a.altura === Number(s.altura));
      if (c) marcas.push(c);
    }
    return marcas;
  }

  const api = { rellenarProtocolo, valoresCabecera, posicionesMarcas };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.OrtobelRelleno = api;
})(typeof window !== 'undefined' ? window : globalThis);
