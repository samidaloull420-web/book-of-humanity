import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const script=html.split('<script>')[1].split('</script>')[0];
new vm.Script(script); // Parse the complete game, not just the core.
const src=script.split('// CORE_START')[1].split('// CORE_END')[0];
const g=vm.runInNewContext(src+';({makeCourse,valid,evolveCourse,encode,decode,encodeDuel,decodeDuel,scorePath,starLane,dailySeed})',{btoa,atob});

test('100 deterministic base tracks support 24 valid generations of changes',()=>{
 for(let seed=0;seed<100;seed++){
  let c=g.makeCourse(seed);
  assert.equal(g.encode(c),g.encode(g.makeCourse(seed)));
  for(let i=0;i<24;i++){
   const lane=[0,1,2].find(l=>!(c.rows[i]&(1<<l)));
   const snapshot=g.encode(c);
   const next=g.evolveCourse(c,i,lane);
   assert.equal(g.encode(c),snapshot);
   assert.equal(next.gen,i+2);
   assert.equal(g.valid(next),true);
   c=next;
  }
  assert.throws(()=>g.evolveCourse(c,0,0));
 }
});

test('challenge and replay roundtrip; reject blocked lane and malformed codes',()=>{
 const c=g.makeCourse(42);
 const path=Array.from({length:24},(_,i)=>g.starLane(c,i));
 const code=g.encodeDuel(c,path);
 const replay=g.decodeDuel(code);
 assert.equal(g.encodeDuel(replay.c,replay.p),code);
 assert.equal(g.encode(g.decode(g.encode(c))),g.encode(c));
 const score=g.scorePath(c,path);
 assert.equal(score.points,4650);
 assert.equal(score.stars,24);
 assert.throws(()=>g.scorePath(c,[Math.log2(c.rows[0])]));
 assert.throws(()=>g.encodeDuel(c,path.slice(1)));
 assert.throws(()=>g.decodeDuel('BM2.not-valid'));
 assert.throws(()=>g.decodeDuel('BM2.'+'A'.repeat(901)));
});

test('UTC daily challenge changes at midnight',()=>{
 assert.equal(g.dailySeed(new Date('2026-12-09T00:00:00Z')),g.dailySeed(new Date('2026-12-09T23:59:59Z')));
 assert.equal(g.dailySeed(new Date('2026-12-10T00:00:00Z')),g.dailySeed(new Date('2026-12-09T23:59:59Z'))+1);
});
