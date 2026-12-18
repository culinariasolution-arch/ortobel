import json, re
from lineas import lineas
from parse import CODE, PRICE, GLYPHS

def build(pdf, paginas, x_codigo_max, es_titulo, es_ignorar=lambda l, txt: False, marca_fn=None, dy_max=13, glifo_sc=None, x_max_palabras=9999, col2=None):
    L = [l for l in lineas(pdf) if l['pag'] in paginas]
    apartados, ap, grupo = [], None, ''
    for l in L:
        ws = [(x, t) for x, t, s in l['words'] if x < x_max_palabras]
        txt = ' '.join(t for _, t in ws if t not in ('',)).strip()
        if not txt or es_ignorar(l, txt):
            continue
        if col2:
            seg2 = [i for i, (x, t) in enumerate(ws) if col2[0] <= x <= col2[1] and CODE.match(t)]
            if seg2 and ws and CODE.match(ws[0][1]):
                i = seg2[0]
                partes = [ws[:i], ws[i:]]
            else:
                partes = [ws]
        else:
            partes = [ws]
        for ws in partes:
          txt = ' '.join(t for _, t in ws if t not in ('',)).strip()
          primeros = [(x, t) for x, t in ws if t not in GLYPHS]
          cod = [(x, t) for x, t in primeros[:1] if CODE.match(t) and (x <= x_codigo_max or (col2 and col2[0] <= x <= col2[1]))]
          tit = es_titulo(l, txt, ws) if not cod else None
          if tit:
              if tit == 'grupo':
                  grupo = txt
                  continue
              nombre = txt.replace('P.V.P. Rec', '').replace('PVP', '').strip()
              ap = {'titulo': nombre, 'tipo': 'uno', 'filas': []}
              apartados.append(ap); grupo = ''
              continue
          if ap is None:
              ap = {'titulo': 'General', 'tipo': 'uno', 'filas': []}; apartados.append(ap)
          if not cod and glifo_sc and ws and ws[0][1] in GLYPHS and glifo_sc[0] <= ws[0][0] <= glifo_sc[1] and len(ws) > 1:
              from finalize import slug
              cod = [(ws[0][0] - 1, 'SC-' + slug(' '.join(t for _, t in ws[1:4]))[:24])]
              ws = [(ws[0][0] - 1, cod[0][1])] + ws
          if cod:
              cx, code = cod[0]
              resto = [(x, t) for x, t in ws if x > cx and t != code and not (t in GLYPHS and x < cx + 70)]
              precio = []
              while resto and (PRICE.match(resto[-1][1]) or resto[-1][1] == '€') and resto[-1][0] > cx + 150:
                  precio.insert(0, resto.pop()[1])
              glifo = next(((x, t) for x, t in ws if t in GLYPHS and cx - 40 < x < cx + 80), None)
              ap['filas'].append({'cod': code, 'pag': l['pag'], 'y': l['y'], 'x_codigo': cx, 'glifo': glifo,
                                  'precio': ' '.join(precio), 'lineas': [(l['y'], ' '.join(t for _, t in resto))], 'grupo': grupo})
          else:
              ap['filas'].append({'cod': None, 'pag': l['pag'], 'y': l['y'], 'txt': txt})
    # asignar texto suelto al código más cercano del mismo apartado
    for a in apartados:
        cods = [f for f in a['filas'] if f['cod']]
        sueltas = []
        for f in a['filas']:
            if f['cod']: continue
            c = [o for o in cods if o['pag'] == f['pag'] and abs(o['y'] - f['y']) <= dy_max]
            if c:
                o = min(c, key=lambda o: (abs(o['y'] - f['y']), -o['y']))
                o['lineas'].append((f['y'], f['txt']))
            else:
                sueltas.append(f['txt'])
        a['nota'] = ' '.join(sueltas).strip()
        a['opciones'] = []
        for o in cods:
            ls = [t for _, t in sorted(o['lineas']) if t]
            op = {'codigo': o['cod'], 'texto': ls[0] if ls else '', 'precio': o['precio'].replace(' €', ' €'),
                  'pag': o['pag'], 'y': o['y'], 'x_codigo': o['x_codigo'], 'glifo': o['glifo']}
            if len(ls) > 1: op['nota'] = ' '.join(ls[1:])
            if o['grupo']: op['grupo'] = o['grupo']
            a['opciones'].append(op)
        del a['filas']
        if not a['nota']: del a['nota']
    if marca_fn:
        for a in apartados:
            for o in a['opciones']:
                o['marca'] = marca_fn(o)
    return [a for a in apartados if a['opciones'] or a.get('nota')]

def resumen(aps):
    for a in aps:
        print(f"== {a['titulo']}  ({len(a['opciones'])})" + (f"  NOTA_AP: {a['nota'][:80]}" if a.get('nota') else ''))
        for o in a['opciones']:
            m = o.get('marca') or {}
            print(f"   {o['codigo']:<11} {o['texto'][:58]:<58} | {o['precio']:<10} | {m.get('tipo','-')}:{m.get('campo','')}{'='+m['valor'] if m.get('valor') else ''} {('NOTA:'+o['nota'][:60]) if o.get('nota') else ''}")
