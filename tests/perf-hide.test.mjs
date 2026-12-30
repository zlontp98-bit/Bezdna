// Лаги: долина порезана на куски, рельеф под долиной не считается зря.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, generateUnderworld, uwSpace, uwGround } = await import('../game/src/underworld.js');
const { terrainAt, setUwSpace, setOuterHeight } = await import('../game/src/terrain.js');
const data = generateUnderworld();
buildUnderworld(new T.Scene(), data);

test('Горы долины разрезаны: ни один кусок не занимает её целиком, треугольники не потерялись', () => {
  const rock = data.parts.filter((p) => p.kind === 'rock');
  assert.ok(rock.length > 12 && rock.length <= 36, 'кусков ' + rock.length);
  for (const p of rock) assert.ok(p.radius < 260, 'радиус ' + p.radius);
  assert.ok(rock.reduce((s, p) => s + p.index.length / 3, 0) > 200000);
  const V = rock.reduce((s, p) => s + p.attrs.position.length / 3, 0), I = rock.reduce((s, p) => s + p.index.length, 0);
  assert.ok(V < I / 3.5, `общие вершины считаются один раз: ${V} из ${I}`);
});
test('Пол долины берётся из долины, рельеф большого мира для него не считается', () => {
  let asked = 0;
  setUwSpace(uwSpace); setOuterHeight(() => { asked++; return 0; });
  for (const [dx, dz] of [[60, 0], [0, 90], [-80, 40]]) {
    const y = uwGround(UW.CX + dx, UW.CZ + dz);
    assert.ok(Math.abs(terrainAt(UW.CX + dx, UW.CZ + dz, y + 0.2) - y) < 0.5);
  }
  assert.equal(asked, 0);
});
