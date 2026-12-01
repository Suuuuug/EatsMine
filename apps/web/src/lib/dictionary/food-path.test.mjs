import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { foodPath, legacyFoodRedirect, readRegionCode } from './food-path.ts';

test('음식 페이지 주소: 지역 코드가 올바를 때만 붙인다', () => {
  assert.equal(foodPath('yellowtail-sashimi'), '/dictionary/yellowtail-sashimi');
  assert.equal(foodPath('yellowtail-sashimi', '50130'), '/dictionary/yellowtail-sashimi?regionCode=50130');
  assert.equal(foodPath('yellowtail-sashimi', '501'), '/dictionary/yellowtail-sashimi');
  assert.equal(foodPath('yellowtail-sashimi', null), '/dictionary/yellowtail-sashimi');
});

test('주소의 regionCode는 5자리만 읽는다', () => {
  assert.equal(readRegionCode('?regionCode=11590'), '11590');
  assert.equal(readRegionCode('regionCode=11590&x=1'), '11590');
  assert.equal(readRegionCode('?regionCode=abc'), null);
  assert.equal(readRegionCode(''), null);
});

test('예전 ?food= 주소는 새 주소로, 다른 쿼리는 유지', () => {
  assert.equal(legacyFoodRedirect('?food=fresh-oysters'), '/dictionary/fresh-oysters');
  assert.equal(legacyFoodRedirect('?food=fresh-oysters&regionCode=48220'), '/dictionary/fresh-oysters?regionCode=48220');
  assert.equal(legacyFoodRedirect('?regionCode=48220&food=fresh-oysters&utm_source=x'), '/dictionary/fresh-oysters?utm_source=x&regionCode=48220');
  assert.equal(legacyFoodRedirect('?food=fresh-oysters&regionCode=bad'), '/dictionary/fresh-oysters');
});

test('food가 없거나 형식이 틀리면 이동하지 않는다', () => {
  assert.equal(legacyFoodRedirect(''), null);
  assert.equal(legacyFoodRedirect('?collection=collected'), null);
  assert.equal(legacyFoodRedirect('?food=../etc'), null);
  assert.equal(legacyFoodRedirect('?food=Bad Slug'), null);
});
