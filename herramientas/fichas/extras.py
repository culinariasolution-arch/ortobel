from finalize import slug
def grupo(f, W, campo, titulo, rot, insertar_tras=None, obligatorio=False, nota=None, tipo='uno', prefijo=None):
    ops = []
    for w in sorted([w for w in W if w['campo'] == campo], key=lambda w: (w['pag'], w['y'], w['x'])):
        t = rot(w); precio = ''
        if 's/c' in t: precio = 's/c'; t = t.replace('s/c', '').strip()
        if '€' in t:
            i = t.find('€'); j = t.rfind(' ', 0, i - 1); precio = t[j + 1:i + 1]; t = (t[:j] + t[i + 1:]).strip()
        ops.append({'codigo': f"{prefijo or slug(titulo)[:10].upper()}-{w['estado'].lstrip('/') if w['radio'] else len(ops)}", 'texto': t, 'precio': precio, 'estandar': False,
                    'marca': {'pag': w['pag'], 'tipo': 'radio' if w['radio'] else 'casilla', 'campo': w['campo'],
                              **({'valor': w['estado'].lstrip('/')} if w['radio'] else {}), 'x': w['x'], 'y': w['y']}})
    ap = {'id': slug(titulo), 'titulo': titulo, 'tipo': tipo, 'obligatorio': obligatorio, 'opciones': ops, 'defecto': []}
    if nota: ap['nota'] = nota
    aps = f['apartados']
    i = next((k + 1 for k, a in enumerate(aps) if insertar_tras and a['id'].startswith(insertar_tras)), len(aps))
    aps.insert(i, ap)
    return ap

def rotulos_sunrise(W, campo_ref, campo_peso, dias):
    """Cabecera de las hojas Sunrise rellenables: referencia (iniciales · nº trabajo), peso y fecha."""
    def pos(c, dx=3):
        w = next(w for w in W if w['campo'] == c)
        return {'pag': w['pag'], 'campo': c, 'x': round(w['x'] - w['w'] / 2 + dx, 1), 'y': round(w['y'] + 3, 1), 'tamano': 9}
    r = [dict(pos(campo_ref), valor='{iniciales} · {id}'), dict(pos(campo_peso), valor='{peso}')]
    for c, v in zip(dias, ('{dia}', '{mes}', '{anio}')):
        r.append(dict(pos(c), valor=v))
    return r
