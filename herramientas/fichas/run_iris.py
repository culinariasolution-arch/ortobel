import json, re, sys
from build import build
from finalize import a_ficha
from parse import GLYPHS, CODE
CFG = {
 'iris': dict(pdf='../catalogo/Quickie Iris SE.pdf', id='sunrise-quickie-iris-se', modelo='Quickie Iris SE', modelos=['Quickie Iris', 'Iris SE', 'Iris', 'Quickie IRIS SE'],
              pdfname='Quickie Iris SE.pdf', paginas=range(1, 6), nota='Hoja de pedido Sunrise Iris Rev.1 2026. Peso máximo 113 kg (armazón estándar) o 158 kg (reforzado). Basculante con acompañante.'),
 'zippie': dict(pdf='../catalogo/Zippie Iris SE.pdf', id='sunrise-zippie-iris-se', modelo='Zippie Iris SE', modelos=['Zippie Iris', 'Zippie', 'Zippie Iris SE'],
              pdfname='Zippie Iris SE.pdf', paginas=range(1, 6), col2=(180, 300), x_tit=80, nota='Hoja de pedido Sunrise Zippie Iris Rev.2 2026. Peso máximo 75 kg. Infantil basculante con acompañante; base sólida con crecimiento.'),
}
k = sys.argv[1]; c = CFG[k]
def es_titulo(l, txt, ws):
    x0 = ws[0][0]
    if ws[0][1] in GLYPHS or CODE.match(ws[0][1]): return None
    if txt.startswith(('(1)', '(2)', '(3)', 'Nota', 'Consulte', 'Los precios', 'Para m', 'visite', 'www.')): return None
    pw = ws[0][1] if not re.match(r'^\d\.$', ws[0][1]) else (ws[1][1] if len(ws) > 1 else '')
    if x0 < c.get('x_tit', 40) and len(pw) > 2 and pw.isupper(): return 'titulo'
    return None
def ign(l, txt):
    return l['y'] < 30 or l['y'] > 800 or 'Sunrise Medical 2026' in txt or txt.startswith(('QUICKIE Iris', 'ZIPPIE Iris', 'Para más', 'Para ampliar', 'visite', 'www.', '● = Standard', 'l = Standard', 'L = Plazo')) or txt in ('PVP', 'MEDIDAS', 'MODELO')
aps = build(c['pdf'], c['paginas'], 52, es_titulo, ign, dy_max=6, glifo_sc=(90, 110), x_max_palabras=490, col2=c.get('col2', (270, 300)))
VARIOS = ('ACCESORIOS', 'PROTECTORES', 'CINTURONES', 'VARIOS', 'MESAS', 'CAPOTA', 'ASIENTOS', 'ASIENTO / RESPALDO')
meta = {'id': c['id'], 'modelo': c['modelo'], 'modelos': c['modelos'], 'proveedor': 'Sunrise Medical', 'pdf': c['pdfname'],
        'tamano': [595.276, 841.89], 'rellenable': False, 'marca_por_defecto': 'X', 'nota_general': c['nota']}
f = a_ficha(aps, meta, separar_grupos=False, forzar_tipo=lambda t: 'varios' if any(v in t.upper() for v in VARIOS) else 'uno')
for a in f['apartados']:
    for o in a['opciones']:
        n = o.get('nota', '')
        m = re.match(r'^(s/c|Std|\d{1,3}(\.\d{3})*,\d{2} €)\s*', n)
        if m and not o['precio']:
            o['precio'] = m.group(1); o['nota'] = n[m.end():].strip()
            if not o['nota']: del o['nota']
            if o['precio'] == 'Std': o['estandar'] = True
    if a['tipo'] == 'uno' and not a['defecto']:
        a['defecto'] = [o['codigo'] for o in a['opciones'] if o['estandar']][:1]
from tabla import tabla_alturas
def col_iris(x):
    for a, b, l in [(90, 135, '4" macizo blando'), (135, 235, '5" (x1" macizas o x1,5" macizo blando)'), (235, 330, '6" (x1" macizas o x1,5" macizo blando)'), (330, 425, '8" (x1" macizas o x1,5" macizo blando)'), (425, 520, '8"x2" (neumáticas o neum. cámara maciza)')]:
        if a <= x < b: return l
def col_zip(x):
    for a, b, l in [(85, 150, '4"'), (150, 222, '5"'), (222, 285, '6"'), (285, 348, '8"x1"'), (348, 412, '8"x1,5"'), (412, 520, '8"x2"')]:
        if a <= x < b: return l
if k == 'iris':
    t = tabla_alturas(c['pdf'], 4, 100, 272, 130, (80, 102), 'Altura delantera de asiento al suelo (según ruedas traseras y delanteras)', 'HA', col_fn=col_iris, x_fila_min=40,
                      nota='Cada casilla es una altura posible para esa combinación de ruedas. Con reposapiés abatibles, la altura delantera debe ser al menos 2" (5 cm) mayor que la longitud de los reposapiés.')
else:
    t = tabla_alturas(c['pdf'], 4, 257, 482, 125, (247, 258), 'Altura de asiento al suelo (según ruedas traseras y delanteras)', 'HA', x0=88, col_fn=col_zip, x_fila_min=30,
                      nota='Cada casilla es una altura posible para esa combinación de ruedas.')
f['apartados'] = [a for a in f['apartados'] if not (a['titulo'] == 'RUEDAS' and len(a['opciones']) <= 2 and a['opciones'][0]['codigo'].startswith('SC-'))]
i = next((i for i, a in enumerate(f['apartados']) if a['titulo'].upper().startswith('RUEDAS')), len(f['apartados']))
f['apartados'].insert(i, t)
yr = (100, 272) if k == 'iris' else (257, 482)
for a in f['apartados']:
    if a is t: continue
    a['opciones'] = [o for o in a['opciones'] if not (o['marca']['pag'] == 4 and yr[0] - 4 <= o['marca']['y'] <= yr[1] + 4)]
f['apartados'] = [a for a in f['apartados'] if a['opciones']]
for a in f['apartados']:
    if a['titulo'].startswith(('Rec:', 'General')): a['titulo'] = 'Modelo'; a['defecto'] = [a['opciones'][0]['codigo']]
    if any(k in a['titulo'].upper() for k in ('RESPALDO', 'REPOSABRAZOS', 'REPOSAPI', 'CONTRACTURE', 'PLETINA', 'SISTEMA DE BASCULACI')) and a['tipo'] == 'uno':
        a['tipo'] = 'varios'
for a in f['apartados']:
    a['titulo'] = a['titulo'][:1] + a['titulo'][1:].lower() if a['titulo'].isupper() else a['titulo']
from glifos_sueltos import completar
print('glifos añadidos', completar(f, c['pdf'], range(1, 6), excluir=lambda p, y: p == 4 and yr[0] - 4 <= y <= yr[1] + 4))
json.dump(f, open(c['id'] + '.json', 'w'), ensure_ascii=False, indent=1)
for a in f['apartados']:
    print(f"{a['titulo'][:40]:<40} {a['tipo']:<6} {len(a['opciones']):>3} def={a['defecto']} | " + '; '.join(o['codigo'] + ':' + o['texto'][:18] for o in a['opciones'][:3]))
print('apartados', len(f['apartados']), 'opciones', sum(len(a['opciones']) for a in f['apartados']))
