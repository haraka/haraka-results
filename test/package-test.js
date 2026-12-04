import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

const require = createRequire(import.meta.url)

describe('package entry', () => {
  it('import() exposes the ResultStore class', async () => {
    const { default: ResultStore } = await import('@haraka/results')
    assert.equal(typeof ResultStore, 'function')
    assert.equal(typeof ResultStore.prototype.add, 'function')
  })

  it('require() returns the class itself', async () => {
    const { default: ResultStore } = await import('@haraka/results')
    assert.equal(require('@haraka/results'), ResultStore)
  })

  it('rejects deep imports', async () => {
    await assert.rejects(import('@haraka/results/index.js'), {
      code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
    })
  })
})
