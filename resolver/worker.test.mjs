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
