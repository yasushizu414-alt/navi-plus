#!/usr/bin/env python3
"""Extract a small supplemental name reference from the ODbL roadviewer-data release."""
import argparse, json, math, re, sqlite3
from collections import defaultdict
from pathlib import Path

RELEASE='全国版v1.1.1'
SOURCE='https://github.com/yaapp1682-wq/roadviewer-data/releases/tag/%E5%85%A8%E5%9B%BD%E7%89%88v1.1.1'
DATE='2026-10-24T08:43:35Z'

def extract(source):
    db=sqlite3.connect(Path(source).resolve().as_uri()+'?mode=ro',uri=True)
    db.execute('PRAGMA trusted_schema=OFF')
    assert db.execute('PRAGMA quick_check').fetchone()==('ok',),'malformed source DB'
    total=db.execute('SELECT count(*) FROM intersections').fetchone()[0]
    print('Source intersection count',total,flush=True)
    tiles=defaultdict(set)
    for lat,lon,name,norm,signal,kind in db.execute("SELECT lat,lon,display_name,normalized_name,has_signal,kind FROM intersections WHERE kind='crossing' AND display_name IS NOT NULL AND normalized_name IS NOT NULL"):
        if not isinstance(name,str) or not isinstance(norm,str): continue
        name=name.strip();norm=norm.strip()
        if not name or not norm or len(name)>120 or not re.search(r'[ぁ-んァ-ヶ一-龯A-Za-z0-9]',name): continue
        # Omit generic and generated road combinations. Names are supplemental
        # suggestions only, never used for route/turn/traffic restrictions.
        if name in {'交差点','信号','信号機','名称なし','不明','無名','(無名)','-'} or norm in {'交差点','信号','信号機','名称なし','不明','無名','(無名)','-'}: continue
        if re.search(r'無名|名称不明|名称なし|[×✕]|\s[xX]\s',name): continue
        if not isinstance(lat,(float,int)) or not isinstance(lon,(float,int)) or not (math.isfinite(lat) and math.isfinite(lon) and 20<=lat<46 and 122<=lon<155): continue
        lat,lon=round(lat,7),round(lon,7)
        key=f'{math.floor(lat)}_{math.floor(lon)}'
        tiles[key].add((lat,lon,name,'信号' if signal==1 else '交差点'))
    db.close()
    return tiles

def build(source,out,require_japan=False):
    tiles=extract(source);out=Path(out);out.mkdir(parents=True,exist_ok=True)
    counts={k:len(v) for k,v in sorted(tiles.items()) if v};total=sum(counts.values())
    if require_japan:
        assert total>=1000 and len(counts)>=30, f'incomplete Japan extract: {total} named nodes, {len(counts)} tiles'
        for key in ('43_141','35_139','34_135','33_130','26_127'):
            assert counts.get(key,0)>0,f'expected public area missing: {key}'
    for key,rows in tiles.items():
        (out/f'{key}.json').write_text(json.dumps(sorted(rows),ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    manifest={'format':1,'source':'OpenStreetMap contributors / roadviewer-data '+RELEASE+' (derived data)','source_url':SOURCE,'license':'ODbL-1.0','license_url':'https://opendatacommons.org/licenses/odbl/1-0/','snapshot':DATE,'snapshot_kind':'release_date','count':total,'tiles':counts}
    (out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    (out/'README.txt').write_text('© OpenStreetMap contributors\nDerived from roadviewer-data '+RELEASE+' (release date '+DATE+')\n'+SOURCE+'\nhttps://github.com/yaapp1682-wq/roadviewer-data\nDerived database: ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/\nAttribution: https://www.openstreetmap.org/copyright\nSupplemental reference names only. The source is not suitable for safety-critical navigation; neither route choice nor turns use these names. Coverage and accuracy are not guaranteed; actual signs take precedence. No live traffic or private locations.\n',encoding='utf-8')
    print('JUNCTION DATA:',total,'reference nodes in',len(counts),'tiles; release',DATE,flush=True)
    return manifest

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('out');p.add_argument('--japan',action='store_true');a=p.parse_args();build(a.source,a.out,a.japan)
