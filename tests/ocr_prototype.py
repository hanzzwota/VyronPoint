"""Prototipe OCR berbasis geometri layar hasil Free Fire. Menguji pendekatan sebelum dipindah ke JS (Tesseract.js)."""
import json, sys, pytesseract
from PIL import Image, ImageOps
G = json.load(open('/mnt/user-data/outputs/vyron/src/ocr-geometry.json'))
im = Image.open(sys.argv[1]).convert('L'); W, H = im.size
def prep(box, scale=3):
    x0,y0,x1,y1 = [int(v) for v in box]; c = im.crop((x0,y0,x1,y1)).resize(((x1-x0)*scale,(y1-y0)*scale), Image.LANCZOS)
    return ImageOps.autocontrast(c)
def read(box, digits=False):
    cfg = '--psm 7' + (' -c tessedit_char_whitelist=0123456789' if digits else '')
    d = pytesseract.image_to_data(prep(box), config=cfg, output_type=pytesseract.Output.DICT)
    t = ' '.join(w for w in d['text'] if w.strip()); cf = [c for c,w in zip(d['conf'],d['text']) if w.strip() and c>=0]
    return t, (sum(cf)/len(cf) if cf else 0)
out=[]
for blk in G['blocks']:
    for i,rank in enumerate(blk['ranks']):
        top = blk['line1_y'] + i*blk['pitch']; team=[]
        for ln in (0,1):
            cy = top + ln*blk['line_gap']
            for side in blk['sides']:
                n,nc = read((side['name'][0]*W, (cy-14)*H/720, side['name'][1]*W, (cy+14)*H/720))
                k,kc = read((side['kill'][0]*W, (cy-14)*H/720, side['kill'][1]*W, (cy+14)*H/720), digits=True)
                team.append(dict(name=n, name_conf=round(nc), kill=k, kill_conf=round(kc)))
        out.append(dict(rank=rank, players=team))
for t in out: print(t['rank'], [(p['name'],p['kill'],p['kill_conf']) for p in t['players']])
