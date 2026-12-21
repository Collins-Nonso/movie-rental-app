import test from 'node:test';
import assert from 'node:assert/strict';
import {THEME_KEY,validTheme,resolveTheme,readPreference,writePreference,nextTheme} from '../../src/theme/preferences.js';

test('theme follows operating system in absence of a valid preference',()=>{
  assert.equal(resolveTheme(null,true),'dark');
  assert.equal(resolveTheme(null,false),'light');
  assert.equal(resolveTheme('invalid',true),'dark');
  assert.equal(validTheme('DARK'),false);
});
test('explicit theme overrides system preference and toggles both ways',()=>{
  assert.equal(resolveTheme('light',true),'light');
  assert.equal(resolveTheme('dark',false),'dark');
  assert.equal(nextTheme('dark'),'light');
  assert.equal(nextTheme('light'),'dark');
});
test('storage is limited to non-sensitive theme preference',()=>{
  const map=new Map(),storage={getItem:key=>map.get(key),setItem:(key,val)=>map.set(key,val)};
  assert.equal(readPreference(storage),null);
  assert.ok(writePreference(storage,'dark'));
  assert.equal(readPreference(storage),'dark');
  assert.deepEqual([...map],[[THEME_KEY,'dark']]);
  assert.equal(writePreference(storage,'not-a-theme'),false);
  assert.deepEqual([...map],[[THEME_KEY,'dark']]);
});
test('storage errors and corrupt values fall back safely',()=>{
  const denied={getItem(){throw new Error('Blocked');},setItem(){throw new Error('Blocked');}};
  assert.equal(readPreference(denied),null);
  assert.equal(writePreference(denied,'dark'),false);
  assert.equal(readPreference({getItem:()=>'<script>'}),null);
  assert.equal(writePreference(null,'light'),false);
});
