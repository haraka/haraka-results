import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'

import { connection as fixtureConnection } from 'haraka-test-fixtures'

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'results-reload-'))
const ini = path.join(dir, 'config', 'results.ini')
await fs.mkdir(path.dirname(ini))
await fs.writeFile(ini, '[reload_test]\nhide=pass\n')
// the config root is set before the first store: index.js reads results.ini on first use
process.env.HARAKA = dir
const { default: ResultStore } = await import('../index.js')

const store = () => new ResultStore(fixtureConnection.createConnection())

async function until(fn, ms = 20_000) {
  const end = Date.now() + ms
  while (!fn()) {
    if (Date.now() > end) throw new Error('results.ini was not reloaded')
    await new Promise((r) => setTimeout(r, 50))
  }
}

describe('results.ini reload', () => {
  let existing

  before(() => {
    existing = store()
    existing.add('reload_test', { pass: 'p', fail: 'f' })
  })

  after(() => fs.rm(dir, { recursive: true, force: true }))

  it('reads the config root set before the first store', () => {
    assert.doesNotMatch(existing.collate('reload_test'), /pass:/)
    assert.match(existing.collate('reload_test'), /fail:f/)
  })

  it('applies a changed results.ini to existing and new stores', async () => {
    await fs.writeFile(ini, '[reload_test]\nhide=fail\n')
    await until(() => !/fail:/.test(existing.collate('reload_test')))
    assert.match(existing.collate('reload_test'), /pass:p/)

    const fresh = store()
    fresh.add('reload_test', { pass: 'p', fail: 'f' })
    assert.doesNotMatch(fresh.collate('reload_test'), /fail:/)
    assert.match(fresh.collate('reload_test'), /pass:p/)
  })
})
