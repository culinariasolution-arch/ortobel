#!/usr/bin/env python3
"""
Ortobel · PDF de análisis para Isabel: qué silla y opciones se han elegido y por qué.

    python3 herramientas/analisis.py entrada.json salida.pdf

entrada.json:
{
  "id": "ORT-0012", "iniciales": "PCH", "fecha": "18/12/2026", "version": 1,
  "silla": "Quickie Q200 R", "proveedor": "Sunrise Medical",
  "resumen": "Una o dos frases con la idea general.",
  "paciente": [["Peso", "110 kg"], ["Quién mueve la silla", "Acompañante"], ...],
  "medidas": [["B · Asiento a hombro", "54 cm"], ...],
  "porque_silla": "Por qué esta silla y no las otras.",
  "decisiones": [{"apartado": "Anchura de asiento", "eleccion": "50 cm (SW50)", "porque": "Cadera 51 cm ..."}],
  "revisar": ["Cosas que Isabel debe confirmar (opcional)"],
  "cambios": [{"pedido": "texto de Isabel", "hecho": "qué se ha cambiado"}]
}
"""
import json
import sys
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle, KeepTogether

FD = '/usr/share/fonts/truetype/dejavu/'
pdfmetrics.registerFont(TTFont('S', FD + 'DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('SB', FD + 'DejaVuSans-Bold.ttf'))
TURQ = HexColor('#0F766E')
CLARO = HexColor('#E1F5EE')
GRIS = HexColor('#5E6B6A')
AMBAR = HexColor('#FAEEDA')

st = {
    'tit': ParagraphStyle('tit', fontName='SB', fontSize=17, leading=21, textColor=TURQ),
    'sub': ParagraphStyle('sub', fontName='S', fontSize=9.5, leading=13, textColor=GRIS),
    'h': ParagraphStyle('h', fontName='SB', fontSize=11.5, leading=15, textColor=TURQ, spaceBefore=10, spaceAfter=4),
    'p': ParagraphStyle('p', fontName='S', fontSize=10, leading=14, alignment=TA_LEFT),
    'c': ParagraphStyle('c', fontName='S', fontSize=9.2, leading=12.5),
    'cb': ParagraphStyle('cb', fontName='SB', fontSize=9.2, leading=12.5),
}


def esc(t):
    return str(t if t is not None else '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def tabla(filas, anchos, cabecera=None):
    datos = []
    if cabecera:
        datos.append([Paragraph(esc(c), st['cb']) for c in cabecera])
    for f in filas:
        datos.append([Paragraph(esc(c), st['cb'] if i == 0 else st['c']) for i, c in enumerate(f)])
    t = Table(datos, colWidths=anchos, repeatRows=1 if cabecera else 0)
    estilo = [('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LINEBELOW', (0, 0), (-1, -1), 0.4, HexColor('#CDE7E2')),
              ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 4)]
    if cabecera:
        estilo += [('BACKGROUND', (0, 0), (-1, 0), CLARO)]
    t.setStyle(TableStyle(estilo))
    return t


def main(entrada, salida):
    d = json.load(open(entrada, encoding='utf-8'))
    doc = SimpleDocTemplate(salida, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=f"Análisis {d.get('iniciales', '')} {d.get('id', '')}", author='Ortobel')
    W = A4[0] - 36 * mm
    h = []
    h.append(Paragraph('ORTOBEL · Análisis del protocolo', st['tit']))
    h.append(Paragraph(f"{esc(d.get('iniciales'))} · {esc(d.get('id'))} · {esc(d.get('silla'))} ({esc(d.get('proveedor', ''))}) · "
                       f"{esc(d.get('fecha', ''))}{' · versión ' + str(d['version']) if d.get('version', 1) > 1 else ''}", st['sub']))
    h.append(Spacer(1, 8))
    if d.get('resumen'):
        caja = Table([[Paragraph(esc(d['resumen']), st['p'])]], colWidths=[W])
        caja.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), CLARO), ('BOX', (0, 0), (-1, -1), 0, CLARO),
                                  ('TOPPADDING', (0, 0), (-1, -1), 8), ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
                                  ('LEFTPADDING', (0, 0), (-1, -1), 10)]))
        h.append(caja)
    if d.get('cambios'):
        h.append(Paragraph('Cambios que pediste', st['h']))
        h.append(tabla([[c.get('pedido', ''), c.get('hecho', '')] for c in d['cambios']], [W * 0.45, W * 0.55], ['Pediste', 'Qué se ha hecho']))
    if d.get('revisar'):
        h.append(Paragraph('Para que lo confirmes', st['h']))
        caja = Table([[Paragraph('• ' + esc(x), st['p'])] for x in d['revisar']], colWidths=[W])
        caja.setStyle(TableStyle([('BACKGROUND', (0, 0), (-1, -1), AMBAR), ('LEFTPADDING', (0, 0), (-1, -1), 10)]))
        h.append(caja)
    if d.get('porque_silla'):
        h.append(Paragraph('Por qué esta silla', st['h']))
        h.append(Paragraph(esc(d['porque_silla']), st['p']))
    izq = d.get('paciente') or []
    der = d.get('medidas') or []
    if izq or der:
        h.append(Paragraph('Datos de la toma de medidas', st['h']))
        bloques = []
        if izq:
            bloques.append(tabla(izq, [W * 0.24, W * 0.24]))
        if der:
            bloques.append(tabla(der, [W * 0.30, W * 0.18]))
        t = Table([bloques if len(bloques) == 2 else bloques + ['']], colWidths=[W * 0.5, W * 0.5])
        t.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0)]))
        h.append(t)
    if d.get('decisiones'):
        h.append(Paragraph('Lo elegido en el protocolo y por qué', st['h']))
        h.append(tabla([[x.get('apartado', ''), x.get('eleccion', ''), x.get('porque', '')] for x in d['decisiones']],
                       [W * 0.24, W * 0.30, W * 0.46], ['Apartado', 'Elegido', 'Por qué']))
    h.append(Spacer(1, 10))
    h.append(Paragraph('Propuesta preparada por Claude con las medidas de la hoja, la ficha del fabricante y tus criterios. '
                       'La decisión final es tuya: si algo no te cuadra, pide cambios desde la app.', st['sub']))
    doc.build(h)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
