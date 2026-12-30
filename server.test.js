import { test } from 'node:test'
import assert from 'node:assert/strict'
import { item, picture, score, shopsFor } from './server.js'
test('the exact shoe comes before others', () => {
  const w = ['jordan', '5', 'wolf', 'grey'], s = t => score(t, w)
  assert.ok(s("Jordan Air Jordan 5 Retro 'Wolf Grey'") > s("Air Jordan 5 Retro 'Halloween' - Black") && s('Jordan 4 Retro White / Dark Blue Grey') < s("Jordan Air Jordan 5 Retro 'Wolf Grey'"))
})
test('only the stores and their picture server are ever asked', async () => {
  assert.equal(picture('https://evil.example/a.jpg'), null); assert.equal(picture('http://cdn.shopify.com/a.jpg'), null)
  assert.equal(picture('//cdn.shopify.com/s/files/1/a.jpg?v=1'), 'https://cdn.shopify.com/s/files/1/a.jpg')
  for (const p of ['https://127.0.0.1/products/a', 'http://kith.com/products/a', 'https://kith.com/admin', 'https://kith.com.evil.example/products/a', 'https://x@evil.example/products/a']) await assert.rejects(item(p), { status: 400 })
})
test('jewelry stores are for jewelry', () => { assert.ok(shopsFor(['gold', 'chain'], false).includes('www.jaxxon.com')); assert.ok(!shopsFor(['black', 'jeans'], false).some(s => s.includes('jaxxon') || s.includes('polly'))) })
