import pdfplumber, sys, json
def lineas(path):
    out = []
    with pdfplumber.open(path) as pdf:
        for pi, p in enumerate(pdf.pages):
            ws = p.extract_words(keep_blank_chars=False, use_text_flow=False, x_tolerance=1.5, y_tolerance=2, extra_attrs=['size'])
            ws.sort(key=lambda w: (round(w['top']), w['x0']))
            rows = []
            for w in ws:
                yc = (w['top'] + w['bottom']) / 2
                for r in rows:
                    if abs(r['y'] - yc) < 2.2:
                        r['w'].append(w); break
                else:
                    rows.append({'y': yc, 'w': [w]})
            for r in sorted(rows, key=lambda r: r['y']):
                r['w'].sort(key=lambda w: w['x0'])
                out.append({'pag': pi + 1, 'y': round(r['y'], 1),
                            'words': [(round(w['x0'], 1), w['text'], round(w['size'], 1)) for w in r['w']]})
    return out
if __name__ == '__main__':
    L = lineas(sys.argv[1])
    json.dump(L, open(sys.argv[2], 'w'), ensure_ascii=False)
    pag = int(sys.argv[3]) if len(sys.argv) > 3 else None
    for l in L:
        if pag and l['pag'] != pag: continue
        print(l['pag'], l['y'], ' | '.join(f"{x}:{t}" for x, t, s in l['words'])[:220])
