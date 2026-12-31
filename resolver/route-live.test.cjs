// Live smoke test on public non-user locations. Not a field-driving test.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const code=html.slice(html.indexOf('function decode(s)'),html.indexOf('function schedule(plan,start)'));
const context=vm.createContext({fetch,AbortSignal,URL,encodeURIComponent,setTimeout,console});
vm.runInContext(code,context);
const endpoint='https://valhalla1.openstreetmap.de/route';
const publicPoints=[[43.0578681,141.3566714],[43.0678171,141.3496959]];
function offsetLeft(a,b){
 const lat=(a[0]+b[0])/2,lon=(a[1]+b[1])/2;
 const x=(b[1]-a[1])*111000*Math.cos(lat*Math.PI/180),y=(b[0]-a[0])*111000,m=Math.hypot(x,y);
 if(m<25)return null;
 return [lat+12*x/m/111000,lon-12*y/m/(111000*Math.cos(lat*Math.PI/180))];
}
(async()=>{
 const req={locations:publicPoints.map(p=>({lat:p[0],lon:p[1],type:'break'})),costing:'auto',costing_options:{auto:{use_highways:0,use_tolls:0}},units:'kilometers',language:'ja-JP'};
 const r=await fetch(endpoint+'?json='+encodeURIComponent(JSON.stringify(req)),{signal:AbortSignal.timeout(25000)});
 assert.equal(r.ok,true,'public routing server HTTP '+r.status);
 const t=(await r.json()).trip;assert.equal(t.status,0);assert.ok(t.summary.time>0&&t.summary.length>0);
 console.log('LIVE routing service: valid distance/time',t.summary.length,t.summary.time,'highway',t.summary.has_highway,'toll',t.summary.has_toll);
 const shape=context.decode(t.legs[0].shape),samples=[];
 for(let i=0;i<shape.length-1;i++){const p=offsetLeft(shape[i],shape[i+1]);if(p)samples.push({i,p})}
 assert.ok(samples.length>=2,'no suitable road sections for a side-of-street test');
 const a=samples[0].p,b=samples.at(-1).p;
 assert.ok(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])>.001,'sample points too close');
 await new Promise(r=>setTimeout(r,1500));
 const leg=await context.routeCandidate(a,b,null,false,true);
 assert.equal(leg.highway,false);assert.equal(leg.toll,false);assert.equal(leg.requireDeparture,true);
 assert.ok(leg.time>0&&leg.length>0);
 console.log('LIVE left-side departure and arrival, no highway/toll, valid distance/time PASS',leg.length,leg.time);
})().catch(e=>{console.error(e.message);process.exit(1)})
