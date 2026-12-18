import pypdf, sys, json
r = pypdf.PdfReader(sys.argv[1])
out = []
for pi, p in enumerate(r.pages):
    H = float(p.mediabox.height)
    for a in p.get('/Annots') or []:
        a = a.get_object()
        if a.get('/Subtype') != '/Widget': continue
        name = a.get('/T'); par = a.get('/Parent')
        full = name
        ft = a.get('/FT')
        if par is not None:
            par = par.get_object()
            full = par.get('/T') if name is None else f"{par.get('/T')}.{name}"
            ft = ft or par.get('/FT')
        ap = a.get('/AP', {}).get('/N', {})
        states = [k for k in (ap.keys() if hasattr(ap, 'keys') else []) if k != '/Off']
        x0, y0, x1, y1 = [float(v) for v in a['/Rect']]
        out.append(dict(pag=pi+1, campo=str(full), ft=str(ft), estado=states[0] if states else None,
                        radio=par is not None and name is None, x=round((x0+x1)/2,1), y=round(H-(y0+y1)/2,1), w=round(x1-x0,1)))
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, indent=0)
print(len(out))
from collections import Counter
print(Counter((o['ft'], o['radio']) for o in out))
