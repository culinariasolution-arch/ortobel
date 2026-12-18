import pdfplumber, re
from finalize import slug
from parse import GLYPHS

def bandas(vals, tol=1.5):
    vals = sorted(vals); out = []
    for v in vals:
        if not out or v - out[-1] > tol: out.append(v)
    return out

def tabla_alturas(pdf, pag, y0, y1, x_etiqueta_fila, y_cabecera, titulo, prefijo, x0=100, x1=520, nota=None, col_fn=None, x_fila_min=40):
    with pdfplumber.open(pdf) as d:
        p = d.pages[pag - 1]
        edges = p.edges
        hs = bandas([e['top'] for e in edges if e['orientation'] == 'h' and y0 - 2 <= e['top'] <= y1 + 2 and e['x1'] - e['x0'] > 30])
        vs = bandas([e['x0'] for e in edges if e['orientation'] == 'v' and e['bottom'] > y0 + 5 and e['top'] < y1 - 5 and x0 - 60 <= e['x0'] <= x1 + 40])
        words = p.extract_words(x_tolerance=1.5, y_tolerance=2)
        chars = p.chars
    def banda(v, bs):
        for a, b in zip(bs, bs[1:]):
            if a <= v < b: return (a, b)
        return None
    # cabeceras de columna
    cab = {}
    for w in words:
        if y_cabecera[0] <= w['top'] <= y_cabecera[1] and w['x0'] >= x0 - 5:
            bnd = banda((w['x0'] + w['x1']) / 2, vs)
            if bnd: cab.setdefault(bnd, []).append(w['text'])
    filas = {}
    for w in words:
        if w['x1'] <= x_etiqueta_fila and w['x0'] >= x_fila_min and w['text'] not in GLYPHS and y0 <= w['top'] <= y1:
            bnd = banda((w['top'] + w['bottom']) / 2, hs)
            if bnd: filas.setdefault(bnd, []).append((w['top'], w['x0'], w['text']))
    ops = []; vistos = set()
    glifos = [c for c in chars if c['text'] in ('\uf0a8', '\uf0a1', '◻', '○') and y0 <= c['top'] <= y1 and c['x0'] >= x0 - 5]
    for g in sorted(glifos, key=lambda c: (c['top'], c['x0'])):
        yc = (g['top'] + g['bottom']) / 2; xc = (g['x0'] + g['x1']) / 2
        # valor: palabras a la derecha en la misma línea hasta 50 pt
        cerca = [w for w in sorted(words, key=lambda w: w['x0']) if abs((w['top'] + w['bottom']) / 2 - yc) < 3 and g['x1'] - 1 < w['x0'] < g['x1'] + 48]
        if not cerca or cerca[0]['x0'] - g['x1'] > 8: continue
        val = ' '.join(w['text'] for w in cerca if w['x0'] < cerca[0]['x0'] + 40)
        fb = banda(yc, hs); cb = banda(xc, vs)
        fila = ' '.join(t for _, _, t in sorted(filas.get(fb, []))).replace('\uf0a8', '').replace('  ', ' ').strip() if fb else ''
        col = col_fn(xc) if col_fn else (' '.join(cab.get(cb, [])) if cb else '')
        cm = re.search(r'(\d+)\s*cm', val.replace(' ', '')) or re.search(r'/\s*(\d+)', val)
        alt = cm.group(1) if cm else val
        if not cm or (round(xc), round(yc)) in vistos: continue
        vistos.add((round(xc), round(yc)))
        ops.append({'codigo': f"{prefijo}-{slug(fila)[:10]}-{slug(col)[:12]}-{alt}", 'texto': f"Traseras {fila} · delanteras {col} · {alt} cm",
                    'precio': '', 'estandar': False, 'marca': {'pag': pag, 'x': round(xc, 1), 'y': round(yc, 1)}})
    ap = {'id': slug(titulo), 'titulo': titulo, 'tipo': 'uno', 'obligatorio': True, 'opciones': ops, 'defecto': []}
    if nota: ap['nota'] = nota
    return ap
