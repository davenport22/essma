import test from 'node:test'
import assert from 'node:assert/strict'
import {moved} from '../functions/_middleware.js'

test('Old address sends pages to bissn.pages.dev, keeps path and tag, leaves the API alone',()=>{
  assert.equal(moved('https://sametable.pages.dev/challenge?ref=reddit-wien'),'https://bissn.pages.dev/challenge?ref=reddit-wien')
  assert.equal(moved('https://sametable.pages.dev/'),'https://bissn.pages.dev/')
  assert.equal(moved('https://sametable.pages.dev/api'),null)
  assert.equal(moved('https://bissn.pages.dev/challenge'),null)
})
