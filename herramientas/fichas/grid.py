import re
from finalize import slug
NUM = re.compile(r'^\d{2,3}([.,]\d)?"?”?$')

def etiqueta_misma_linea(w, L, dxmax=22):
    lin = [l for l in L if l['pag'] == w['pag'] and abs(l['y'] - w['y']) < 3.5]
    for l in lin:
        c = [(x, t) for x, t, s in l['words'] if NUM.match(t) and 0 < x - w['x'] < dxmax]
        if c: return min(c)[1]
    return None

def grid(W, L, campo, titulo, prefijo, cabecera_y=None, filas_desde=None, tipo_fila=None, pag=None):
    ops = []
    ws = [w for w in W if w['campo'] == campo and (pag is None or w['pag'] == pag)]
    for w in sorted(ws, key=lambda w: (w['y'], w['x'])):
        val = etiqueta_misma_linea(w, L)
        fila = ''
        if val is None and cabecera_y is not None:
            cab = [l for l in L if l['pag'] == w['pag'] and abs(l['y'] - cabecera_y) < 2][0]
            nums = [(x, t) for x, t, s in cab['words'] if NUM.match(t)]
            val = min(nums, key=lambda n: abs(n[0] + 6 - w['x']))[1]
            row = [l for l in L if l['pag'] == w['pag'] and abs(l['y'] - w['y']) < 3.5]
            fila = ' '.join(t for x, t, s in row[0]['words'] if x < 150 and t not in ('–',)) if row else ''
            if tipo_fila:
                fila = tipo_fila(w, L, fila)
        texto = f"{fila} · {val} mm".strip(' ·') if fila else f"{val} mm"
        codigo = f"{prefijo}{val}" + (f"-{slug(fila)}" if fila else '')
        ops.append({'codigo': codigo, 'texto': texto, 'precio': 's/c', 'estandar': False,
                    'marca': {'pag': w['pag'], 'tipo': 'radio', 'campo': w['campo'], 'valor': w['estado'].lstrip('/'), 'x': w['x'], 'y': w['y']}})
    return {'id': slug(titulo), 'titulo': titulo, 'tipo': 'uno', 'obligatorio': True, 'opciones': ops, 'defecto': []}
