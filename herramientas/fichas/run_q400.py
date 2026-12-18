import json, re
from build import build, resumen
from parse import marca
from finalize import anadir_sin_codigo, a_ficha
PDF = '../catalogo/Q400 Sedeo Lite.pdf'
W = json.load(open('q400_w.json'))
def es_titulo(l, txt, ws):
    if 'P.V.P.' in txt and ws[0][0] < 60: return 'titulo'
    if ws[0][0] < 55: return 'grupo'
    return None
def ign(l, txt):
    return l['y'] < 20 or l['y'] > 826 or txt.startswith('Q400 M/F/R') or re.fullmatch(r'\d+', txt) or l['pag'] == 1
aps = build(PDF, range(1, 16), 80, es_titulo, ign, marca_fn=lambda o: marca(o, W), dy_max=14)
n = anadir_sin_codigo(aps, PDF, W, range(2, 16))
print('sin codigo añadidas', n)
meta = {'id': 'sunrise-q400-sedeo-lite', 'modelo': 'Quickie Q400 M/F/R Sedeo Lite', 'modelos': ['Q400', 'Quickie Q400', 'Q400 M', 'Q400 Sedeo Lite', 'M1/Q400'],
        'proveedor': 'Sunrise Medical', 'pdf': 'Quickie Q400 Sedeo Lite.pdf', 'tamano': [595.276, 841.89], 'rellenable': True,
        'nota_general': 'Hoja de pedido Sunrise Rev.2 2025. Peso máximo de usuario 136 kg. Las medidas de la toma (a–o, en mm) van en la última página.'}
f = a_ficha(aps, meta, W)
json.dump(f, open('sunrise-q400-sedeo-lite.json', 'w'), ensure_ascii=False, indent=1)
for a in f['apartados']:
    print(f"{a['id'][:45]:<45} {a['tipo']:<6} {len(a['opciones']):>3}  def={a['defecto']}")

from extras import grupo, rotulos_sunrise
from rotular import etiqueta
L = json.load(open('q400_l.json'))
grupo(f, W, 'Optionsfeld 00', 'Tipo de pedido', lambda w: etiqueta(w, W, L))
f['apartados'].insert(0, f['apartados'].pop()); f['apartados'][0]['defecto'] = ['TIPO_DE_PE-0']
grupo(f, W, 'Positioning Belt', 'Cinturón pélvico (Jay)', lambda w: etiqueta(w, W, L, 300), insertar_tras='accesorios')
f['rotulos'] = rotulos_sunrise(W, 'Kommission 8', 'Nutzergewicht 9', ['Day 7', 'Day 8', 'Day 12'])
letras = [('a', 'De la cabeza al asiento', 'Anatomische Maße 5'), ('b', 'Del hombro al asiento', 'Anatomische Maße 25'),
          ('c', 'De la axila al asiento', 'Anatomische Maße 24'), ('d', 'Del codo al asiento', 'Anatomische Maße 23'),
          ('e', 'Distancia pelvis-asiento', 'Anatomische Maße 22'), ('f', 'Anchura de hombros', 'Anatomische Maße 21'),
          ('g', 'Anchura del tronco', 'Anatomische Maße 20'), ('i', 'Ancho de cadera', 'Anatomische Maße 19'),
          ('j', 'Profundidad de asiento', 'Anatomische Maße 18'), ('m', 'Longitud del pie', 'Anatomische Maße 17'),
          ('n', 'Longitud de pierna', 'Anatomische Maße 16'), ('o', 'Anchura de asiento', 'Anatomische Maße 27')]
f['campos_texto'] = []
for k, t, c in letras:
    w = next(w for w in W if w['campo'] == c)
    f['campos_texto'].append({'id': k, 'titulo': f'{k}) {t} (mm)', 'pag': w['pag'], 'campo': c, 'x': round(w['x'] - w['w'] / 2 + 3, 1), 'y': round(w['y'] + 3, 1), 'tamano': 9})
f['nota_general'] += ' Hoja Ortobel → Sunrise: a = A+B, b = B, c = C, d = D, f = G, g = H, i = J, j = E, m = K, n = F (todo en mm); o = ancho de asiento elegido.'
json.dump(f, open('sunrise-q400-sedeo-lite.json', 'w'), ensure_ascii=False, indent=1)
print('apartados', len(f['apartados']), 'opciones', sum(len(a['opciones']) for a in f['apartados']))
