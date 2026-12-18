import json, re
from build import build
from parse import marca
from finalize import anadir_sin_codigo, a_ficha
from grid import grid
PDF = '../catalogo/QS5 X.pdf'
W = json.load(open('qs5_w.json')); L = json.load(open('qs5_l.json'))
GRID = {'Seat width', 'Seat depth', 'Vordere Sitzhöhe', 'HINTERE SITZHÖHE', 'UNTERSCHENKELLÄNGE'}
W2 = [w for w in W if w['campo'] not in GRID]
def es_titulo(l, txt, ws):
    if 'P.V.P.' in txt and ws[0][0] < 60: return 'titulo'
    if ws[0][0] < 58: return 'grupo'
    return None
def ign(l, txt):
    return l['y'] < 20 or l['y'] > 820 or txt in ('QS5 X',) or re.fullmatch(r'\d+', txt)
aps = build(PDF, range(3, 11), 80, es_titulo, ign, marca_fn=lambda o: marca(o, W2), dy_max=12)
print('sin codigo', anadir_sin_codigo(aps, PDF, W2, range(3, 11)))
meta = {'id': 'sunrise-qs5-x', 'modelo': 'Quickie QS5 X', 'modelos': ['QS5 X', 'Quickie QS5', 'QS5'], 'proveedor': 'Sunrise Medical',
        'pdf': 'Quickie QS5 X.pdf', 'tamano': [595.276, 841.89], 'rellenable': True,
        'nota_general': 'Hoja de pedido Sunrise Rev.1 2026. Peso máximo 140 kg (125 kg con ruedas ligeras de serie, 100 kg con ruedas Proton). Medidas en mm y sin cojín. Altura trasera entre 0 y 110 mm más baja que la delantera; longitud de pierna al menos 300 mm menos que la altura delantera.'}
f = a_ficha(aps, meta, W2)
def rueda(w, L, fila):
    tam = [l for l in L if l['pag'] == w['pag'] and l['y'] < w['y'] and l['words'][0][1] in ('4”', '5”', '6”', '7”')]
    return (tam[-1]['words'][0][1].replace('”', '"') + ' ' + fila).strip()
grids = [grid(W, L, 'Seat width', 'Anchura de asiento', 'AA'), grid(W, L, 'Seat depth', 'Profundidad de asiento', 'PA'),
         grid(W, L, 'Vordere Sitzhöhe', 'Altura delantera de asiento (rueda y horquilla)', 'HD', 172.5, tipo_fila=rueda),
         grid(W, L, 'HINTERE SITZHÖHE', 'Altura trasera de asiento (según rueda trasera)', 'HT', 486.4, tipo_fila=lambda w, L, f: 'Rueda ' + f),
         grid(W, L, 'UNTERSCHENKELLÄNGE', 'Longitud de pierna (LLL)', 'LLL')]
for g in grids:
    g['opciones'].sort(key=lambda o: o['texto'])
grids[0]['nota'] = 'De exterior a exterior del tubo del armazón. Para el usuario: 10–20 mm de holgura a cada lado de la cadera.'
grids[1]['nota'] = 'Para el usuario: 2–3 dedos (30–60 mm) entre el borde de la tapicería y la corva.'
grids[2]['nota'] = 'Mínimo 30 mm más que la medida corva–talón del usuario, contando el cojín. Horquilla Hemi solo con reposapiés desmontables (QSC080101).'
grids[4]['nota'] = 'Debe ser al menos 300 mm inferior a la altura delantera de asiento.'
f['apartados'] = grids[:4] + f['apartados']
# LLL va junto a reposapiés: lo dejo al final de los reposapiés
idx = next(i for i, a in enumerate(f['apartados']) if a['id'].startswith('horquillas'))
f['apartados'].insert(idx, grids[4])
json.dump(f, open('sunrise-qs5-x.json', 'w'), ensure_ascii=False, indent=1)
for a in f['apartados']:
    print(f"{a['id'][:50]:<50} {a['tipo']:<6} {len(a['opciones']):>3} def={a['defecto']} | {a['opciones'][0]['texto'][:40]}")

# ---- grupos sin código impreso
from rotular import etiqueta, cabecera
from finalize import slug
def grupo(campo, titulo, rot, precio_de_linea=False, insertar_tras=None, obligatorio=False, nota=None):
    ops = []
    for w in sorted([w for w in W if w['campo'] == campo], key=lambda w: (w['pag'], w['y'], w['x'])):
        t = rot(w)
        precio = ''
        for p in ('s/c', '€'):
            if p in t:
                precio = t[t.rfind(' ', 0, t.find(p) - 1) + 1:].strip() if p == '€' else 's/c'
                t = t.replace(precio, '').strip()
        ops.append({'codigo': f"{slug(titulo)[:10].upper()}-{w['estado'].lstrip('/')}", 'texto': t, 'precio': precio, 'estandar': False,
                    'marca': {'pag': w['pag'], 'tipo': 'radio' if w['radio'] else 'casilla', 'campo': w['campo'],
                              **({'valor': w['estado'].lstrip('/')} if w['radio'] else {}), 'x': w['x'], 'y': w['y']}})
    ap = {'id': slug(titulo), 'titulo': titulo, 'tipo': 'uno', 'obligatorio': obligatorio, 'opciones': ops, 'defecto': []}
    if nota: ap['nota'] = nota
    aps = f['apartados']
    i = next((k + 1 for k, a in enumerate(aps) if insertar_tras and a['id'].startswith(insertar_tras)), len(aps))
    aps.insert(i, ap)
    return ap

rangos = {240: '250–300', 298: '300–350', 353: '350–400', 408: '400–450', 469: '450–500'}
grupo('Rückenhöhenbereiche', 'Altura de respaldo (mm)', lambda w: f"Rango {rangos[round(w['x']) if round(w['x']) in rangos else min(rangos, key=lambda k: abs(k - w['x']))]} · montado a {etiqueta(w, W, L)} mm",
      insertar_tras='respaldo_altura', obligatorio=True, nota='Altura del tubo del asiento al borde superior de la tapicería. Para el usuario: hasta 1–2 cm por debajo del omóplato.')
grupo('Angle', 'Ángulo de respaldo (solo con QSC030012)', lambda w: etiqueta(w, W, L), insertar_tras='respaldo_altura_de_respaldo')
grupo('Farbe Einfassband', 'Color de ribetes EXO EVO', lambda w: etiqueta(w, W, L), insertar_tras='respaldo_tapiceria')
grupo('Farbe Einfassband EXO PRO', 'Color de ribetes EXO EVO PRO', lambda w: etiqueta(w, W, L), insertar_tras='color_de_ribetes_exo_evo')
grupo('Armlehnen und Seitenteile Size', 'Almohadillado de reposabrazos estilo Quickie', lambda w: etiqueta(w, W, L).replace('QSC040050 ', '').replace('QSC040051 ', ''), insertar_tras='respaldo')
grupo('Jay Ruecken anclajes', 'Anclajes del respaldo JAY 3 Carbono', lambda w: etiqueta(w, W, L), insertar_tras='respaldo_accesorios')
grupo('side', 'Lado de la media mesa', lambda w: etiqueta(w, W, L), insertar_tras='mesas_mesa')
grupo('Forks Colour', 'Color de horquilla', lambda w: etiqueta(w, W, L).replace('QSC080042 ', ''), insertar_tras='horquillas')
grupo('Colour rim', 'Color de llanta anodizado (ruedas delanteras)', lambda w: etiqueta(w, W, L), insertar_tras='ruedas_delanteras')
grupo('Farbe Rahmen', 'Color del armazón', lambda w: cabecera(w, L)[1] + ' ' + etiqueta(w, W, L), insertar_tras='aros', obligatorio=True)
grupo('ruedas ligeras 24 color llanta y carrete', 'Pack anodizado: color de llanta y carrete 24"', lambda w: etiqueta(w, W, L))
grupo('Optionsfeld 00', 'Tipo de pedido', lambda w: etiqueta(w, W, L), insertar_tras=None)
grupo('Aluminium hanger side', 'Lado del hanger de aluminio', lambda w: etiqueta(w, W, L).replace('QSC050006 ', '').replace('QSC050007 ', '').replace(' - Selecciona', ''), insertar_tras='reposapies_para_armazon_con_reposapies_d')
grupo('Composite hanger side', 'Lado del hanger de composite', lambda w: etiqueta(w, W, L).replace('QSC050003 ', '').replace('QSC050004 ', '').replace(' - Selecciona', ''), insertar_tras='reposapies_para_armazon_con_reposapies_d_3')
# quitar opciones de lado sueltas que ya están en los grupos
for a in f['apartados']:
    if a['id'].startswith('reposapies_para_armazon'):
        a['opciones'] = [o for o in a['opciones'] if o['marca'].get('campo') not in ('Aluminium hanger side', 'Composite hanger side')]
f['apartados'] = [a for a in f['apartados'] if a['opciones']]
pf = next(a for a in f['apartados'] if a['id'] == 'plataformas_plataforma_unica')
for campo, cod, txt, pr in (('Footplate extras', 'QSC050126', 'Mecanismo para abatir la plataforma hacia el exterior de la silla (LLL desde 380 mm)', '244,32 €'),
                            ('Footplate extras 2', 'QSC050062', 'Sistema de bloqueo para plataforma única de aluminio', '50,14 €')):
    w = next(w for w in W if w['campo'] == campo)
    if not any(o['codigo'] == cod for o in pf['opciones']):
        pf['opciones'].append({'codigo': cod, 'texto': txt, 'precio': pr, 'estandar': False, 'marca': {'pag': w['pag'], 'tipo': 'casilla', 'campo': campo, 'x': w['x'], 'y': w['y']}})
pf['tipo'] = 'varios'
f['nota_general'] += ' No se incluyen los dibujos de protectores de radios ni la tabla de tallas del respaldo JAY 3 Carbono (si hace falta, se marca a mano).'
f['apartados'].insert(0, next(a for a in f['apartados'] if a['id'] == 'tipo_de_pedido'))
f['apartados'] = [a for i, a in enumerate(f['apartados']) if not (a['id'] == 'tipo_de_pedido' and i > 0)]
f['apartados'][0]['defecto'] = ['TIPO_DE_PE-0']
f['rotulos'] = [
    {'pag': 1, 'campo': 'Rechnungsadresse 23', 'x': 133, 'y': 747.4, 'tamano': 9, 'valor': '{iniciales} · {id}'},
    {'pag': 1, 'campo': 'Nutzergewicht 10', 'x': 377, 'y': 747.1, 'tamano': 9, 'valor': '{peso}'},
    {'pag': 1, 'campo': 'Day 8', 'x': 117, 'y': 768.8, 'tamano': 9, 'valor': '{dia}'},
    {'pag': 1, 'campo': 'Day 9', 'x': 176, 'y': 768.8, 'tamano': 9, 'valor': '{mes}'},
    {'pag': 1, 'campo': 'Day 13', 'x': 248, 'y': 768.8, 'tamano': 9, 'valor': '{anio}'}]
json.dump(f, open('sunrise-qs5-x.json', 'w'), ensure_ascii=False, indent=1)
print('apartados', len(f['apartados']), 'opciones', sum(len(a['opciones']) for a in f['apartados']))
