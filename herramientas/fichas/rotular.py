def etiqueta(w, W, L, ancho_max=140):
    linea = [l for l in L if l['pag'] == w['pag'] and abs(l['y'] - w['y']) < 3.6]
    otros = sorted(o['x'] for o in W if o['pag'] == w['pag'] and abs(o['y'] - w['y']) < 3.6 and o['x'] > w['x'] + 2)
    tope = min(otros[0] - 3 if otros else 9999, w['x'] + ancho_max)
    txt = []
    for l in linea:
        txt += [t for x, t, s in l['words'] if w['x'] + 2 < x < tope and t not in ('', '–')]
    return ' '.join(txt).strip()

def cabecera(w, L, por_encima=80):
    """Palabra de la línea de encima más cercana en x (cabecera de columna) + etiqueta de fila (texto a la izquierda)."""
    cand = []
    for l in L:
        if l['pag'] != w['pag'] or not (0 < w['y'] - l['y'] < por_encima): continue
        for x, t, s in l['words']:
            if abs(x - w['x']) < 16 and t not in ('', '–'):
                cand.append((w['y'] - l['y'], abs(x - w['x']), t))
    col = min(cand)[2] if cand else ''
    fila = [l for l in L if l['pag'] == w['pag'] and abs(l['y'] - w['y']) < 3.6]
    izq = ' '.join(t for x, t, s in fila[0]['words'] if x < w['x'] - 4 and t not in ('', '–')) if fila else ''
    return col, izq
