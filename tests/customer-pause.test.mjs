import test from 'node:test';
import assert from 'node:assert/strict';
import {rememberCustomerPause, finishCustomerPause, hasCustomerPause} from '../app/customer-pause.ts';

test('a pause remembers only the same customer’s section and consumes it once', () => {
  const data = new Map();
  const urls = [];
  globalThis.sessionStorage = {getItem: k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)};
  globalThis.window = {location:{href:'https://example.invalid/app/login'},history:{replaceState:(_a,_b,url)=>urls.push(url)}};
  try {
    rememberCustomerPause('first','goals');
    assert.equal(hasCustomerPause(),true);
    finishCustomerPause('other');
    assert.equal(hasCustomerPause(),false);
    assert.equal(urls.length,0);
    rememberCustomerPause('first','goals');
    finishCustomerPause('first');
    assert.equal(urls[0].pathname,'/app/login');
    assert.equal(urls[0].search,'?page=goals');
    finishCustomerPause('first');
    assert.equal(urls.length,1);
    rememberCustomerPause('first','https://example.org/');
    finishCustomerPause('first');
    assert.equal(urls.length,1);
  } finally {delete globalThis.window;delete globalThis.sessionStorage;}
});
