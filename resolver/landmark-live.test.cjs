const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.resolve('ready/junction-data');
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
assert.equal(manifest.format,1);
assert.equal(manifest.license,'ODbL-1.0');
assert.ok(Number.isFinite(Date.parse(manifest.snapshot)));
assert.ok(manifest.count>=1000);
assert.ok(Object.keys(manifest.tiles).length>=30);
let total=0;
for(const [key,count] of Object.entries(manifest.tiles)){
  assert.match(key,/^\d+_\d+$/);
  const rows=JSON.parse(fs.readFileSync(path.join(dir,key+'.json'),'utf8'));
  assert.equal(rows.length,count,key);
  total+=count;
  for(const row of rows){
    assert.equal(row.length,4);
    const [lat,lon,name,kind]=row;
    assert.ok(Number.isFinite(lat)&&Number.isFinite(lon));
    assert.equal(Math.floor(lat)+'_'+Math.floor(lon),key);
    assert.ok(typeof name==='string'&&name.trim()&&name.length<=120);
    assert.ok(['交差点','信号'].includes(kind));
  }
}
assert.equal(total,manifest.count);
for(const key of ['43_141','35_139','34_135','33_130','26_127']){
  assert.ok(manifest.tiles[key]>0,key);
  console.log(key,manifest.tiles[key],'named nodes; examples:',JSON.parse(fs.readFileSync(path.join(dir,key+'.json'),'utf8')).slice(0,3).map(row=>row[2]).join(' / '));
}
assert.match(fs.readFileSync(path.join(dir,'README.txt'),'utf8'),/OpenStreetMap contributors/);
console.log('Actual committed Japan snapshot verified:',manifest.snapshot,total,'named road nodes',Object.keys(manifest.tiles).length,'tiles');
