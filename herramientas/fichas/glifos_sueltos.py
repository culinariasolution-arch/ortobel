import re
from lineas import lineas
from finalize import slug
PUA = ('\uf0a8', '\uf0a1', '\uf06c')
def completar(f, pdf, paginas, excluir=lambda pag, y: False, x_max=490, ancho_col=None):
    L = [l for l in lineas(pdf) if l['pag'] in paginas]
    marcas = [(a, o) for a in f['apartados'] for o in a['opciones']]
    # 1) opciones sin glifo en su línea: buscar glifo en líneas vecinas
    for a, o in marcas:
        m = o['marca']
        if m.get('tipo'): continue
        cand = []
        for l in L:
            if l['pag'] != m['pag'] or abs(l['y'] - m['y']) > 4.5: continue
            for x, t, s in l['words']:
                if '\uf020' in t: x = x + 7.4 * (len(t) - len(t.lstrip('\uf020'))); t = t.replace('\uf020', '')
                if t in PUA or t in ('l', '●', '•'): cand.append((abs(x + 3.6 - m['x']), x, l['y'], t))
        if cand:
            d, x, y, t = min(cand)
            if d < 110:
                m['x'], m['y'] = round(x + 3.6, 1), round(y - 0.6, 1)
                if t in ('\uf06c', 'l', '●', '•') and not o['estandar']: o['estandar'] = True
    # 2) glifos sin opción
    usados = [(o['marca']['pag'], o['marca']['x'], o['marca']['y']) for a, o in marcas]
    nuevos = 0
    for l in L:
        ws = [(x, t) for x, t, s in l['words'] if x < x_max]
        for i, (x, t) in enumerate(ws):
            if t not in ('\uf0a8', '\uf0a1'): continue
            cx, cy = x + 3.6, l['y'] - 0.6
            if excluir(l['pag'], cy): continue
            if any(p == l['pag'] and abs(px - cx) < 7 and abs(py - cy) < 5 for p, px, py in usados): continue
            sig = [tt for xx, tt in ws[i + 1:] if xx < (ws[i + 1:][0][0] + 160 if ws[i + 1:] else 0)]
            corte = next((k for k, tt in enumerate(sig) if tt in ('\uf0a8', '\uf0a1')), len(sig))
            texto = ' '.join(sig[:corte]).strip()
            if not texto or re.match(r'^(s/c|Std|\d)', texto) and len(texto) < 8: continue
            # apartado: el de la opción anterior más cercana
            mejor, md = None, None
            for a, o in marcas:
                d = (l['pag'] - o['marca']['pag']) * 10000 + (cy - o['marca']['y'])
                if d >= -2 and (md is None or d < md): mejor, md, ref = a, d, o
            if mejor is None: continue
            op = {'codigo': 'SC-' + slug(texto)[:24], 'texto': texto, 'precio': '', 'estandar': False,
                  'marca': {'pag': l['pag'], 'x': round(cx, 1), 'y': round(cy, 1)}}
            if ref['codigo'] and not ref['codigo'].startswith('SC-'): op['nota'] = f"Va con {ref['codigo']}"
            k = mejor['opciones'].index(ref) + 1
            mejor['opciones'].insert(k, op); usados.append((l['pag'], cx, cy)); marcas.append((mejor, op)); nuevos += 1
    return nuevos
