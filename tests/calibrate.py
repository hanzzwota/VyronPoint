"""Uji kalibrasi koordinat: meniru renderer.js dengan PIL. Data di sini HANYA sampel uji, bukan hasil pertandingan."""
import json, sys
from PIL import Image, ImageDraw, ImageFont
T='/mnt/user-data/outputs/vyron/templates/'
def run(name, rows, out):
    cfg=json.load(open(T+name+'.config.json')); img=Image.open(T+cfg['image']).convert('RGB'); d=ImageDraw.Draw(img)
    y0,p=cfg['rows']['first_center_y'],cfg['rows']['pitch']
    def cov(cell,cy,h):
        px=img.getpixel((cell[0]+6,int(cy-h/2+8))); d.rectangle([cell[0]+4,cy-h/2+4,cell[1]-4,cy+h/2-4],fill=px)
    def txt(col,t,cy,size,color):
        f=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Bold.otf' if False else '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',size)
        anc='lm' if col['align']=='left' else 'mm'; d.text((col['x'],cy),str(t),font=f,fill=color,anchor=anc)
    for c in cfg['columns']:
        o=c.get('header_override')
        if o: cov(o['cell'],o['y'],o['h']); txt(c,o['text'],o['y'],o['size'],o['color'])
    for i in range(cfg['rows']['count']):
        cy=y0+i*p; r=rows[i] if i<len(rows) else None
        for c in cfg['columns']:
            if c.get('draw')==False: continue
            cov(c['cell'],cy,p); v=r[c['field']] if r else cfg['empty_text']
            txt(c,v,cy,c['size'],c.get('row_colors',{}).get(str(i+1),c['color']))
    img.save(out)
rows=[dict(rank=i+1,captain=f'KAPTEN UJI {i+1}',booyah=1 if i==0 else 0,total_kill=20-i,placement_point=max(12-i,0),total_point=32-2*i) for i in range(10)]
run('poster1_point-result',rows,'/tmp/p1.jpg'); run('poster2_overall-standings',rows,'/tmp/p2.jpg')
