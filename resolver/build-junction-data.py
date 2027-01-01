#!/usr/bin/env python3
"""Build a small redistributable ODbL named-road-junction database from a Geofabrik public OSM extract."""
import argparse,json,math,re,xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

def extract(source):
    tiles=defaultdict(set)
    stream=ET.iterparse(source,events=('start','end'))
    _,root=next(stream)
    for event,node in stream:
        if event!='end' or node.tag!='node': continue
        tags={t.attrib.get('k'):t.attrib.get('v','') for t in node.findall('tag')}
        name=(tags.get('name:ja') or tags.get('name') or '').strip()
        if (tags.get('highway')=='traffic_signals' or tags.get('junction')=='yes') and name and len(name)<=120:
            try:
                lat,lon=float(node.attrib['lat']),float(node.attrib['lon'])
                if math.isfinite(lat) and math.isfinite(lon) and -90<=lat<=90 and -180<=lon<=180:
                    key=f'{math.floor(lat)}_{math.floor(lon)}'
                    kind='交差点' if tags.get('junction')=='yes' else '信号'
                    tiles[key].add((round(lat,7),round(lon,7),name,kind))
            except (KeyError,ValueError): pass
        root.clear()
    return tiles

def build(source,out,snapshot,require_japan=False):
    tiles=extract(source);out=Path(out);out.mkdir(parents=True,exist_ok=True)
    counts={k:len(v) for k,v in sorted(tiles.items()) if v}
    total=sum(counts.values())
    if require_japan:
        assert total>=1000 and len(counts)>=30, f'incomplete Japan extract: {total} named nodes, {len(counts)} tiles'
        for key in ('43_141','35_139','34_135','33_130','26_127'):
            assert counts.get(key,0)>0, f'expected public area missing: {key}'
    for key,rows in tiles.items():
        (out/f'{key}.json').write_text(json.dumps(sorted(rows),ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    manifest={'format':1,'source':'OpenStreetMap contributors / Geofabrik Japan public extract','source_url':'https://download.geofabrik.de/asia/japan.html','license':'ODbL-1.0','license_url':'https://opendatacommons.org/licenses/odbl/1-0/','snapshot':snapshot,'count':total,'tiles':counts}
    (out/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    (out/'README.txt').write_text('© OpenStreetMap contributors\nSource: https://download.geofabrik.de/asia/japan.html\nSnapshot: '+snapshot+'\nDerived named traffic-signal and junction node database under Open Database License 1.0: https://opendatacommons.org/licenses/odbl/1-0/\nAttribution: https://www.openstreetmap.org/copyright\nEach tile is a JSON array of [latitude, longitude, name, kind]. Coverage depends on mapped OSM features; absence is not proof of no signal or intersection. These are public map data, not live traffic or private saved places.\n',encoding='utf-8')
    print('JUNCTION DATA:', total,'named nodes in',len(counts),'tiles; snapshot',snapshot,flush=True)
    return manifest

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('out');p.add_argument('--snapshot',required=True);p.add_argument('--japan',action='store_true');a=p.parse_args();build(a.source,a.out,a.snapshot,a.japan)
