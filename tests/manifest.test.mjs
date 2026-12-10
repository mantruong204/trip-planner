import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const t=JSON.parse(fs.readFileSync('public/trips/toc-tien-thi-vai-20261212/manifest.json','utf8'));
test('manifest schema and missing tracks explicit',()=>{assert.equal(t.schemaVersion,1);assert.equal(t.status,'DRAFT');assert.deepEqual(t.tracks,[]);assert.ok(t.itinerary.some(i=>i.reviewable));assert.ok(t.itinerary.some(i=>!i.reviewable));});
test('external resources HTTPS',()=>{for(const r of t.resources)assert.equal(new URL(r.url).protocol,'https:');});