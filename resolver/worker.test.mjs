import assert from 'node:assert/strict';
import {test} from 'node:test';
import {coords,resolve,allowed} from './worker.mjs';
const full='https://www.google.com/maps/place/test/data=!3d43.06!4d141.35';
test('explicit pin',()=>assert.deepEqual(coords(full),[43.06,141.35]));
test('encoded query',()=>assert.deepEqual(coords('https://www.google.com/maps?query=43.06%2C141.35'),[43.06,141.35]));
test('invalid latitude',()=>assert.equal(coords('https://www.google.com/maps?q=91,141'),null));
test('viewport is not pin',()=>assert.equal(coords('https://www.google.com/maps/@43.06,141.35,15z'),null));
test('redirect simulation',async()=>assert.deepEqual(await resolve('https://maps.app.goo.gl/test',async()=>new Response(null,{status:302,headers:{location:full}})),[43.06,141.35]));
test('reject foreign redirect',async()=>assert.rejects(resolve('https://maps.app.goo.gl/test',async()=>new Response(null,{status:302,headers:{location:'https://example.com/'}}))));
test('reject credentials',()=>assert.equal(allowed(new URL('https://user@www.google.com/')),false));
test('redirect loop',async()=>assert.rejects(resolve('https://maps.app.goo.gl/test',async()=>new Response(null,{status:302,headers:{location:'https://maps.app.goo.gl/test'}}))));

test('longitude-first pin',()=>assert.deepEqual(coords('https://www.google.com/maps/data=!2d141.35!3d43.06'),[43.06,141.35]));
test('malformed encoding',()=>assert.equal(coords('https://www.google.com/maps?q=%ZZ'),null));

import worker from './worker.mjs';
test('HTTP API success and CORS',async()=>{const r=await worker.fetch(new Request('https://resolver.example/?url='+encodeURIComponent(full)));assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),'https://yasushizu414-alt.github.io');assert.deepEqual(await r.json(),{coordinates:[43.06,141.35],name:'test',address:''})});
test('HTTP API rejects invalid host',async()=>{const r=await worker.fetch(new Request('https://resolver.example/?url=https://example.com/'));assert.equal(r.status,422)});
test('HTTP API rejects POST',async()=>{const r=await worker.fetch(new Request('https://resolver.example/',{method:'POST'}));assert.equal(r.status,405)});

import {resolveMetadata} from './worker.mjs';
test('redirect returns encoded Japanese company and exact pin',async()=>{const full='https://www.google.com/maps/place/%E4%BC%9A%E7%A4%BE/@43.99,141.99,15z/data=!3d43.06!4d141.35?address=%E6%9C%AD%E5%B9%8C%E5%B8%82';assert.deepEqual(await resolveMetadata('https://maps.app.goo.gl/test',async()=>new Response(null,{status:302,headers:{location:full}})),{coordinates:[43.06,141.35],name:'会社',address:'札幌市'})});
