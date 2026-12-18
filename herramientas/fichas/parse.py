import json, re, sys
from lineas import lineas

CODE = re.compile(r'^(QJR\d{6}|QPL\d{6}|QSC\d{5,6}|QML\d{6}|WHT\d{6}|SW\d{2,3}|SD\d{2,3}|BW\d{2,3}|BH\d{2,3}|SH\d{2,3}|COG\d+|18[38][A-Z]{1,3}\d+|1838A\d+|22\d{6}-\d{3}|J3B[A-Z0-9]+|QJR11003)$')
PRICE = re.compile(r'^(\d{1,3}(\.\d{3})*,\d{2}|s/c|Std|\d{1,3}(\.\d{3})*)$')
GLYPHS = {'', '○', '◻', '●', 'l', 'L', '◆', 'm', 'u', '\uf0a8', '\uf0a1', '\uf06c', '\uf06e', '\uf0fe'}

def parse(pdf, widgets=None, col_glifo=(70, 92), x_titulo_max=100, ignorar=lambda l: False):
    L = [l for l in lineas(pdf) if not ignorar(l)]
    W = json.load(open(widgets)) if widgets else []
    ops, actual_titulo, grupo = [], None, None
    filas = []
    for l in L:
        ws = l['words']
        codes = [(x, t) for x, t, s in ws if CODE.match(t)]
        filas.append((l, codes))
    for i, (l, codes) in enumerate(filas):
        ws = l['words']
        if not codes:
            continue
        for ci, (cx, code) in enumerate(codes):
            # palabras de esta opción: desde el código hasta el siguiente código en la línea
            nx = codes[ci + 1][0] if ci + 1 < len(codes) else 9999
            seg = [(x, t) for x, t, s in ws if cx <= x < nx and t != code]
            glifo = [x for x, t, s in ws if t in GLYPHS and (col_glifo[0] <= x <= col_glifo[1] or cx - 30 < x < nx)]
            precio = ''
            txt = []
            for x, t in seg:
                if t in GLYPHS and x < cx + 60 and not txt: continue
                txt.append((x, t))
            # precio al final
            while txt and (PRICE.match(txt[-1][1]) or txt[-1][1] in ('€',)) and txt[-1][0] > 420:
                precio = (txt[-1][1] + ' ' + precio).strip(); txt.pop()
            ops.append(dict(pag=l['pag'], y=l['y'], codigo=code, x_codigo=cx,
                            texto=' '.join(t for _, t in txt).strip(), precio=precio.replace(' €', ' €'),
                            glifo_x=glifo[0] if glifo else None))
    return L, ops

def marca(op, W, dx_izq=60):
    cand = [w for w in W if w['pag'] == op['pag'] and w['ft'] == '/Btn' and abs(w['y'] - op['y']) < 6.5
            and op['x_codigo'] - dx_izq < w['x'] < op['x_codigo'] + 40]
    if cand:
        w = min(cand, key=lambda w: abs(w['y'] - op['y']) + abs(w['x'] - op['x_codigo']) / 50)
        if w['radio']:
            return dict(pag=op['pag'], tipo='radio', campo=w['campo'], valor=w['estado'].lstrip('/'), x=w['x'], y=w['y'])
        return dict(pag=op['pag'], tipo='casilla', campo=w['campo'], x=w['x'], y=w['y'])
    return None
