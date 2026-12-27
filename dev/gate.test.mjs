import {test} from 'node:test';import assert from 'node:assert/strict';import {gateTurn,validateGate,selectGateRoute} from './gate.mjs';
const a=[43,141],b=[43,141.0004],g=[43.0001,141.0002];
test('eastbound north gate left',()=>assert.equal(gateTurn(a,b,g),'left'));
test('reverse right',()=>assert.equal(gateTurn(b,a,g),'right'));
test('both directions must pass',()=>{assert.equal(validateGate([a,b],[a,b],g),true);assert.equal(validateGate([a,b],[b,a],g),false)});
test('uncertain geometry rejected',()=>{assert.equal(gateTurn(a,a,g),'unknown');assert.equal(gateTurn(a,b,[43,141.0002]),'unknown');assert.equal(gateTurn(a,b,[43.001,141.0002]),'unknown');assert.equal(gateTurn(a,b,[NaN,141]),'unknown')});

test('missing or malformed route segments fail closed',()=>{for(const bad of [null,undefined,[],[a],[a,b,g],{},'ab']){assert.equal(validateGate(bad,[a,b],g),false);assert.equal(validateGate([a,b],bad,g),false)}});

test('left access outranks faster right turn',()=>{const good={inbound:[a,b],outbound:[a,b],accessVerified:true,duration:20,distance:10};const bad={...good,outbound:[b,a],duration:1};assert.equal(selectGateRoute([bad,good],g),good)});
test('unknown legal access fails closed',()=>{const c={inbound:[a,b],outbound:[a,b],duration:1};assert.equal(selectGateRoute([c],g),null)});
test('rank valid candidates by selected metric',()=>{const c={inbound:[a,b],outbound:[a,b],accessVerified:true,duration:1,distance:10};const d={...c,duration:2,distance:5};assert.equal(selectGateRoute([d,c],g),c);assert.equal(selectGateRoute([c,d],g,'distance'),d);assert.equal(selectGateRoute([null,{...c,duration:NaN}],g),null)});
