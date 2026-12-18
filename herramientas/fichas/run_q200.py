import json, re
from build import build
from finalize import a_ficha
from parse import GLYPHS
PDF = '../catalogo/Q200 R.pdf'
def es_titulo(l, txt, ws):
    x0 = ws[0][0]
    if txt.startswith(('Nota', '(1)', 'Consulta', 'Imprescindible', 'Para ampliar', 'visita', 'www.')): return None
    if x0 < 75 and ws[0][1] not in GLYPHS: return 'grupo' if txt.isupper() else 'titulo'
    return None
def ign(l, txt):
    return l['y'] < 40 or l['y'] > 790 or 'Sunrise Medical 2026' in txt or txt.startswith(('Q200 R 22600000C', 'Para ampliar', 'visita', 'www.'))
VARIOS = ('Soportes laterales', 'ACCESORIOS', 'Accesorios', 'Pulsadores', 'Posición opcional', 'Soporte para amputados', 'Cinturón')
aps = build(PDF, range(2, 6), 70, es_titulo, ign, dy_max=11, glifo_sc=(70, 76))
meta = {'id': 'sunrise-q200-r', 'modelo': 'Quickie Q200 R', 'modelos': ['Q200 R', 'Q200R', 'Quickie Q200', 'Q200'], 'proveedor': 'Sunrise Medical',
        'pdf': 'Quickie Q200 R.pdf', 'tamano': [595.276, 841.89], 'rellenable': False, 'marca_por_defecto': 'X',
        'nota_general': 'Hoja de pedido Sunrise Rev.1 2026 (configuración "3. Q200 R con opciones", páginas 2 a 5). Peso máximo 136 kg. Ancho total 58 cm. La anchura de respaldo es la de la unidad de asiento (42 o 48).'}
f = a_ficha(aps, meta, separar_grupos=False, forzar_tipo=lambda t: 'varios' if any(k in t for k in VARIOS) else 'uno')
from glifos_sueltos import completar
print('glifos añadidos', completar(f, PDF, range(2, 6)))
json.dump(f, open('sunrise-q200-r.json', 'w'), ensure_ascii=False, indent=1)
for a in f['apartados']:
    print(f"{a['titulo'][:50]:<50} {a['tipo']:<6} {len(a['opciones']):>3} def={a['defecto']} | " + '; '.join(o['codigo']+':'+o['texto'][:22] for o in a['opciones'][:3]))
print('apartados', len(f['apartados']), 'opciones', sum(len(a['opciones']) for a in f['apartados']))
