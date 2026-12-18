import json, re, unicodedata
from collections import Counter, defaultdict
from lineas import lineas

def slug(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '_', s).strip('_')[:40]

def anadir_sin_codigo(aps, pdf, W, paginas, x_max=80):
    """Casillas del formulario que no tienen código impreso: se crean como opción con el texto de su línea."""
    usados = {(o['marca']['campo'], o['marca'].get('valor')) for a in aps for o in a['opciones'] if o.get('marca') and o['marca'].get('campo')}
    L = [l for l in lineas(pdf) if l['pag'] in paginas]
    n = 0
    for w in W:
        if w['pag'] not in paginas or w['ft'] != '/Btn' or w['x'] > x_max: continue
        clave = (w['campo'], w['estado'].lstrip('/') if w['radio'] else None)
        if clave in usados: continue
        lin = [l for l in L if l['pag'] == w['pag'] and abs(l['y'] - w['y']) < 4]
        if not lin: continue
        ws = [(x, t) for x, t, s in lin[0]['words'] if x > w['x']]
        precio = []
        while ws and (re.match(r'^(\d{1,3}(\.\d{3})*,\d{2}|s/c|Std|€|\d+)$', ws[-1][1])) and ws[-1][0] > 400:
            precio.insert(0, ws.pop()[1])
        texto = ' '.join(t for _, t in ws).strip()
        if not texto: continue
        # apartado: el de la opción anterior más cercana
        mejor, md = None, None
        for a in aps:
            for o in a['opciones']:
                d = (w['pag'] - o['pag']) * 10000 + (w['y'] - o['y'])
                if d > 0 and (md is None or d < md): mejor, md = a, d
        if mejor is None: continue
        n += 1
        m = {'pag': w['pag'], 'tipo': 'radio' if w['radio'] else 'casilla', 'campo': w['campo'], 'x': w['x'], 'y': w['y']}
        if w['radio']: m['valor'] = w['estado'].lstrip('/')
        mejor['opciones'].append({'codigo': 'SC-' + slug(texto)[:24], 'texto': texto, 'precio': ' '.join(precio),
                                  'pag': w['pag'], 'y': w['y'], 'marca': m, 'sin_codigo': True})
        mejor['opciones'].sort(key=lambda o: (o['pag'], o['y']))
    return n

def a_ficha(aps, meta, W=None, separar_grupos=True, forzar_tipo=None):
    # radios con valores repetidos -> se pinta X
    if W:
        cuenta = Counter((w['campo'], w['estado']) for w in W if w['radio'])
    out, ids = [], Counter()
    cods = Counter()
    for a in aps:
        bloques = defaultdict(list); orden = []
        for o in a['opciones']:
            g = o.get('grupo', '') if separar_grupos else ''
            if g not in bloques: orden.append(g)
            bloques[g].append(o)
        for g in orden:
            titulo = a['titulo'] + (f' – {g}' if g else '')
            base = slug(titulo) or 'apartado'
            ids[base] += 1
            aid = base if ids[base] == 1 else f'{base}_{ids[base]}'
            ops = []
            for o in bloques[g]:
                cod = o['codigo']; cods[cod] += 1
                if cods[cod] > 1: cod = f'{cod}~{cods[cod]}'
                m = dict(o.get('marca') or {})
                if not m:
                    gx = o.get('glifo')
                    m = {'pag': o['pag'], 'x': round(gx[0] + 3.6, 1) if gx else round(o['x_codigo'] - 8, 1), 'y': round(o['y'] - 0.6, 1)}
                elif m.get('tipo') == 'radio' and W and cuenta[(m['campo'], '/' + m['valor'])] > 1:
                    m = {'pag': m['pag'], 'x': m['x'], 'y': m['y']}
                gl = (o.get('glifo') or (None, ''))[1]
                est = o['precio'].strip().lower() == 'std' or gl in ('●', 'l', '\uf06c')
                op = {'codigo': cod, 'texto': o['texto'] or o['codigo'], 'precio': o['precio'] or '', 'estandar': est, 'marca': m}
                if cod != o['codigo']: op['codigo_pdf'] = o['codigo']
                if o.get('nota'): op['nota'] = o['nota']
                if o.get('sin_codigo'): op['sin_codigo'] = True
                ops.append(op)
            tipos = {op['marca'].get('tipo', 'x') for op in ops}
            radios = {op['marca'].get('campo') for op in ops if op['marca'].get('tipo') == 'radio'}
            if tipos == {'radio'} and len(radios) == 1: tipo = 'uno'
            elif 'radio' in tipos or 'casilla' in tipos: tipo = 'varios'
            else: tipo = forzar_tipo(titulo) if forzar_tipo else 'uno'
            ap = {'id': aid, 'titulo': titulo, 'tipo': tipo, 'obligatorio': False, 'opciones': ops,
                  'defecto': [op['codigo'] for op in ops if op['estandar']][:1 if tipo == 'uno' else None]}
            if a.get('nota') and g == orden[0]: ap['nota'] = a['nota'][:400]
            out.append(ap)
    f = dict(meta); f['apartados'] = out
    return f
