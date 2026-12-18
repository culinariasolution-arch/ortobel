import json, sys, pypdf
from reportlab.pdfgen import canvas
from reportlab.lib.colors import red, blue
f = json.load(open(sys.argv[1])); src = sys.argv[2]; out = sys.argv[3]
r = pypdf.PdfReader(src); w = pypdf.PdfWriter()
import io
marcas = [(o['marca'], o['codigo']) for a in f['apartados'] for o in a['opciones']]
for pi, p in enumerate(r.pages):
    H = float(p.mediabox.height); W_ = float(p.mediabox.width)
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W_, H))
    for m, cod in marcas:
        if m['pag'] != pi + 1: continue
        x, y = m['x'], H - m['y']; d = 3.6
        c.setStrokeColor(blue if m.get('tipo') in ('radio', 'casilla') else red); c.setLineWidth(1.1)
        c.line(x - d, y - d, x + d, y + d); c.line(x - d, y + d, x + d, y - d)
    c.showPage(); c.save(); buf.seek(0)
    p.merge_page(pypdf.PdfReader(buf).pages[0]); w.add_page(p)
w.write(out)
