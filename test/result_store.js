import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'

import {
  connection as fixtureConnection,
  makeConnection,
} from 'haraka-test-fixtures'

import Results from '../index.js'

let connection

beforeEach(() => {
  connection = makeConnection()
  connection.results = new Results(connection)
})

describe('default_result', () => {
  it('init add', () => {
    connection.results.add('test_plugin', { pass: 'test pass' })
    const r = connection.results.get('test_plugin')
    assert.deepEqual(r.pass, ['test pass'])
    assert.deepEqual(r.fail, [])
    assert.deepEqual(r.msg, [])
    assert.deepEqual(r.err, [])
    assert.deepEqual(r.skip, [])
  })

  it('init add array', () => {
    connection.results.add('test_plugin', { pass: 1 })
    connection.results.add('test_plugin', { pass: [2, 3] })
    assert.deepEqual(connection.results.get('test_plugin').pass, [1, 2, 3])
  })

  it('init incr', () => {
    connection.results.incr('test_plugin', { counter: 1 })
    assert.equal(connection.results.get('test_plugin').counter, 1)
  })

  it('init push', () => {
    connection.results.push('test_plugin', { pass: 'test1' })
    assert.deepEqual(connection.results.get('test_plugin').pass, ['test1'])
  })

  it('push onto a stored non-list value makes it a list', () => {
    connection.results.add('test_plugin', { foo: 'bar' })
    connection.results.push('test_plugin', { foo: 'baz' })
    connection.results.incr('test_plugin', { score: 1 })
    connection.results.push('test_plugin', { score: 2 })
    const r = connection.results.get('test_plugin')
    assert.deepEqual(r.foo, ['bar', 'baz'])
    assert.deepEqual(r.score, [1, 2])
  })

  it('push does not store emit', () => {
    connection.results.push('test_plugin', { k: 1, emit: true })
    assert.equal(
      Object.hasOwn(connection.results.get('test_plugin'), 'emit'),
      false,
    )
  })

  it('push keeps a stored falsy value', () => {
    connection.results.add('test_plugin', { score: 0, ok: false })
    connection.results.push('test_plugin', { score: 1, ok: true })
    const r = connection.results.get('test_plugin')
    assert.deepEqual(r.score, [0, 1])
    assert.deepEqual(r.ok, [false, true])
  })

  it('order naming a non-list value shows it once', () => {
    const human = connection.results.add('test_plugin', {
      foo: 'bar',
      pass: 'p',
      order: ['foo', 'pass'],
    })
    assert.equal(human, 'foo: bar, pass:p')
  })

  it('push skips undefined values', () => {
    connection.results.push('test_plugin', {
      pass: 'test1',
      order: undefined,
      hide: undefined,
    })
    const r = connection.results.get('test_plugin')
    assert.equal(r.order, undefined)
    assert.equal(r.hide, undefined)
    assert.equal(connection.results.collate('test_plugin'), 'pass:test1')
  })

  it('init push array', () => {
    connection.results.push('test_plugin', { pass: 'test1' })
    connection.results.push('test_plugin', { pass: ['test2'] })
    assert.deepEqual(connection.results.get('test_plugin').pass, [
      'test1',
      'test2',
    ])
  })

  it('init push, other', () => {
    connection.results.push('test_plugin', { other: 'test2' })
    assert.deepEqual(connection.results.get('test_plugin').other, ['test2'])
  })
})

describe('add err unpacking', () => {
  it('Error object is stored as message string', () => {
    connection.results.add('test_plugin', {
      err: new Error('something went wrong'),
    })
    const r = connection.results.get('test_plugin')
    assert.deepEqual(r.err, ['something went wrong'])
  })

  it('plain string err is stored as-is', () => {
    connection.results.add('test_plugin', { err: 'plain error' })
    assert.deepEqual(connection.results.get('test_plugin').err, ['plain error'])
  })

  it('array of Error objects unpacks all messages', () => {
    connection.results.add('test_plugin', {
      err: [new Error('first'), new Error('second')],
    })
    assert.deepEqual(connection.results.get('test_plugin').err, [
      'first',
      'second',
    ])
  })

  it('mixed array of errors and strings unpacks only Error instances', () => {
    connection.results.add('test_plugin', {
      err: [new Error('err-obj'), 'plain-str'],
    })
    assert.deepEqual(connection.results.get('test_plugin').err, [
      'err-obj',
      'plain-str',
    ])
  })
})

describe('has', () => {
  it('a global RegExp matches the same on every call', () => {
    connection.results.add('test_plugin', { s: 'ab', pass: ['ab'] })
    const re = /a/g
    for (const list of ['s', 's', 'pass', 'pass']) {
      assert.equal(connection.results.has('test_plugin', list, re), true)
    }
  })

  it('has, list, string', () => {
    connection.results.add('test_plugin', { pass: 'test pass' })
    assert.equal(
      connection.results.has('test_plugin', 'pass', 'test pass'),
      true,
    )
    assert.equal(
      connection.results.has('test_plugin', 'pass', 'test miss'),
      false,
    )
  })

  it('has, list, number', () => {
    connection.results.add('test_plugin', { msg: 1 })
    assert.equal(connection.results.has('test_plugin', 'msg', 1), true)
    assert.equal(connection.results.has('test_plugin', 'msg', 2), false)
  })

  it('has, list, boolean', () => {
    connection.results.add('test_plugin', { msg: true })
    assert.equal(connection.results.has('test_plugin', 'msg', true), true)
    assert.equal(connection.results.has('test_plugin', 'msg', false), false)
  })

  it('has, list, regexp', () => {
    connection.results.add('test_plugin', { pass: 'test pass' })
    assert.ok(connection.results.has('test_plugin', 'pass', /test/))
    assert.ok(connection.results.has('test_plugin', 'pass', / pass/))
    assert.equal(connection.results.has('test_plugin', 'pass', /not/), false)
  })

  it('has, string, string', () => {
    connection.results.add('test_plugin', { random_key: 'string value' })
    assert.ok(
      connection.results.has('test_plugin', 'random_key', 'string value'),
    )
    assert.equal(
      connection.results.has('test_plugin', 'random_key', 'strings'),
      false,
    )
  })

  it('has, string, regex', () => {
    connection.results.add('test_plugin', { random_key: 'string value' })
    assert.ok(connection.results.has('test_plugin', 'random_key', /string/))
    assert.ok(connection.results.has('test_plugin', 'random_key', /value/))
    assert.equal(
      connection.results.has('test_plugin', 'random_key', /miss/),
      false,
    )
  })

  it('has, boolean scalar, true', () => {
    connection.results.add('test_plugin', { isa: true })
    assert.equal(connection.results.has('test_plugin', 'isa', true), true)
    assert.equal(connection.results.has('test_plugin', 'isa', false), false)
  })

  it('has, boolean scalar, false', () => {
    connection.results.add('test_plugin', { isa: false })
    assert.equal(connection.results.has('test_plugin', 'isa', false), true)
    assert.equal(connection.results.has('test_plugin', 'isa', true), false)
  })

  it('returns false for unknown plugin', () => {
    assert.equal(connection.results.has('no_such_plugin', 'pass', 'x'), false)
  })

  it('returns false for unknown list on known plugin', () => {
    connection.results.add('test_plugin', { pass: 'foo' })
    assert.equal(
      connection.results.has('test_plugin', 'no_such_list', 'foo'),
      false,
    )
  })

  it('has, number scalar', () => {
    connection.results.add('test_plugin', { score: 42 })
    assert.equal(connection.results.has('test_plugin', 'score', 42), true)
    assert.equal(connection.results.has('test_plugin', 'score', 43), false)
  })

  it('returns false when stored value is an unsupported type', () => {
    connection.results.add('test_plugin', { obj: { a: 1 } })
    assert.equal(
      connection.results.has('test_plugin', 'obj', '[object Object]'),
      false,
    )
  })

  it('_has_string returns false for non-string non-regex search', () => {
    connection.results.add('test_plugin', { random_key: 'hello' })
    assert.equal(connection.results.has('test_plugin', 'random_key', 42), false)
  })
})

describe('_get_order / _get_hide', () => {
  it('_get_order returns [] when config has no order', () => {
    assert.deepEqual(connection.results._get_order(undefined), [])
    assert.deepEqual(connection.results._get_order({}), [])
  })

  it('_get_order splits comma/semicolon/space-separated values', () => {
    assert.deepEqual(
      connection.results._get_order({ order: ' pass, fail; skip msg ' }),
      ['pass', 'fail', 'skip', 'msg'],
    )
  })

  it('_get_hide returns [] when config has no hide', () => {
    assert.deepEqual(connection.results._get_hide(undefined), [])
    assert.deepEqual(connection.results._get_hide({}), [])
  })

  it('_get_hide splits comma/semicolon/space-separated values', () => {
    assert.deepEqual(
      connection.results._get_hide({ hide: 'pass;fail, skip' }),
      ['pass', 'fail', 'skip'],
    )
  })
})

describe('private_collate', () => {
  it('arrays are shown in output', () => {
    connection.results.push('test_plugin', { foo: 'bar' })
    assert.equal(connection.results.has('test_plugin', 'foo', /bar/), true)
    assert.ok(/bar/.test(connection.results.get('test_plugin').human))
  })

  it('underscore-prefixed keys are not shown', () => {
    connection.results.add('test_plugin', { _private: 'secret' })
    const human = connection.results.collate('test_plugin')
    assert.ok(!/_private/.test(human), `unexpected: ${human}`)
    assert.ok(!/secret/.test(human), `unexpected: ${human}`)
  })

  it('non-array object values are not shown', () => {
    connection.results.add('test_plugin', { nested: { a: 1 } })
    const human = connection.results.collate('test_plugin')
    assert.ok(!/nested/.test(human), `unexpected: ${human}`)
  })

  it('honors order from config', () => {
    connection.results.add('helo.checks', {
      pass: 'p',
      fail: 'f',
      msg: 'm',
    })
    const human = connection.results.collate('helo.checks')
    assert.ok(/fail:f.*pass:p.*msg:m/.test(human), `unexpected: ${human}`)
  })

  it('honors hide from config (predefined list key)', () => {
    connection.results.add('dnsbl', { pass: 'hidden', fail: 'shown' })
    const human = connection.results.collate('dnsbl')
    assert.ok(!/pass:/.test(human), `unexpected: ${human}`)
    assert.ok(/fail:shown/.test(human), `unexpected: ${human}`)
  })

  it('honors hide from config (arbitrary key)', () => {
    connection.results.add('karma', { todo: 'hide-me', score: 5 })
    const human = connection.results.collate('karma')
    assert.ok(!/todo/.test(human), `unexpected: ${human}`)
    assert.ok(/score: 5/.test(human), `unexpected: ${human}`)
  })
})

describe('get', () => {
  beforeEach(() => {
    connection = makeConnection()
    connection.results = new Results(connection)
    connection.results.add('test_plugin', { pass: 'foo' })
  })

  it('by plugin object', () => {
    assert.equal(connection.results.get({ name: 'test_plugin' }).pass[0], 'foo')
  })

  it('by plugin name string', () => {
    assert.equal(connection.results.get('test_plugin').pass[0], 'foo')
  })

  it('returns undefined for unknown plugin', () => {
    assert.equal(connection.results.get('no_such_plugin'), undefined)
  })
})

describe('get_all', () => {
  it('returns the full store', () => {
    connection.results.add('plugin_a', { pass: 'ok' })
    connection.results.add('plugin_b', { fail: 'bad' })
    const all = connection.results.get_all()
    assert.ok(all.plugin_a)
    assert.ok(all.plugin_b)
    assert.deepEqual(all.plugin_a.pass, ['ok'])
    assert.deepEqual(all.plugin_b.fail, ['bad'])
  })

  it('returns empty object when no results stored', () => {
    const all = connection.results.get_all()
    assert.equal(Object.keys(all).length, 0)
    assert.equal(Object.getPrototypeOf(all), null)
  })
})

describe('collate', () => {
  it('formats pass list as string', () => {
    connection.results.add({ name: 'pi' }, { pass: 'goob' })
    assert.equal(connection.results.collate('pi'), 'pass:goob')
  })

  it('returns undefined for unknown plugin', () => {
    assert.equal(connection.results.collate('no_such_plugin'), undefined)
  })
})

describe('incr', () => {
  it('leaves reserved keys alone', () => {
    connection.results.incr('test_plugin', { pass: 1, human: 1, counter: 1 })
    connection.results.add('test_plugin', { pass: 'x' })
    const r = connection.results.get('test_plugin')
    assert.deepEqual(r.pass, ['x'])
    assert.equal(r.counter, 1)
  })

  it('initializes and increments a counter', () => {
    connection.results.incr('test_plugin', { counter: 1 })
    assert.equal(connection.results.get('test_plugin').counter, 1)
  })

  it('accumulates across multiple calls', () => {
    connection.results.incr('test_plugin', { counter: 1 })
    connection.results.incr('test_plugin', { counter: 2 })
    connection.results.incr('test_plugin', { counter: 0.5 })
    assert.equal(connection.results.get('test_plugin').counter, 3.5)
  })

  it('treats non-numeric values as 0', () => {
    connection.results.incr('test_plugin', { counter: 'banana' })
    assert.equal(connection.results.get('test_plugin').counter, 0)
  })

  it('resets NaN existing value to 0 before adding', () => {
    connection.results.add('test_plugin', { x: 'not-a-number' })
    connection.results.incr('test_plugin', { x: 5 })
    assert.equal(connection.results.get('test_plugin').x, 5)
  })
})

describe('resolve_plugin_name', () => {
  it('returns undefined for a non-string name', () => {
    assert.equal(
      connection.results.resolve_plugin_name({ name: 42 }),
      undefined,
    )
  })

  it('returns string unchanged', () => {
    assert.equal(
      connection.results.resolve_plugin_name('test_plugin'),
      'test_plugin',
    )
  })

  it('returns name property from object', () => {
    assert.equal(
      connection.results.resolve_plugin_name({ name: 'test_plugin' }),
      'test_plugin',
    )
  })

  it('returns undefined for null', () => {
    assert.equal(connection.results.resolve_plugin_name(null), undefined)
  })

  it('returns undefined for object without name', () => {
    assert.equal(connection.results.resolve_plugin_name({}), undefined)
  })
})

describe('_log return value', () => {
  it('add returns the human-readable collation string', () => {
    const human = connection.results.add('test_plugin', { pass: 'ok' })
    assert.equal(typeof human, 'string')
    assert.ok(human.includes('ok'))
  })

  it('push returns the human-readable collation string', () => {
    const human = connection.results.push('test_plugin', {
      pass: 'pushed',
    })
    assert.equal(typeof human, 'string')
    assert.ok(human.includes('pushed'))
  })

  it('uses caller-supplied human verbatim', () => {
    const human = connection.results.add('test_plugin', {
      pass: 'ok',
      human: 'caller said so',
    })
    assert.equal(human, 'caller said so')
  })

  it('emits loginfo when obj.emit is set', () => {
    const infos = []
    connection.loginfo = (_plugin, msg) => infos.push(msg)
    connection.results.add('test_plugin', { pass: 'announce', emit: true })
    assert.equal(infos.length, 1)
    assert.ok(/announce/.test(infos[0]), `unexpected: ${infos[0]}`)
  })

  it('logs debug when config has debug=1', () => {
    const debugs = []
    connection.logdebug = (_plugin, msg) => debugs.push(msg)
    connection.results.add('karma', { pass: 'p' })
    assert.equal(debugs.length, 1)
  })
})

describe('add arbitrary keys', () => {
  it('stores a plain arbitrary key', () => {
    connection.results.add('test_plugin', { score: 42 })
    assert.equal(connection.results.get('test_plugin').score, 42)
  })

  it('skips arbitrary keys with undefined value', () => {
    connection.results.add('test_plugin', { score: undefined })
    assert.equal('score' in connection.results.get('test_plugin'), false)
  })

  it('ignores __proto__ to prevent prototype pollution', () => {
    // Object-literal __proto__ syntax sets the literal's prototype rather
    // than an own property, so it never hits Object.entries. Use JSON.parse
    // to produce a genuine enumerable own property — the real attack shape.
    const payload = JSON.parse('{"__proto__":{"pwned":true}}')
    connection.results.add('test_plugin', payload)
    const result = connection.results.get('test_plugin')
    assert.equal(Object.getPrototypeOf(result), Object.prototype)
    assert.equal(result.pwned, undefined)
    assert.equal({}.pwned, undefined)
  })

  it('ignores constructor key', () => {
    connection.results.add('test_plugin', { constructor: 'evil' })
    assert.notEqual(connection.results.get('test_plugin').constructor, 'evil')
  })

  it('ignores prototype key', () => {
    connection.results.add('test_plugin', { prototype: 'evil' })
    assert.equal(connection.results.get('test_plugin').prototype, undefined)
  })

  it('push ignores __proto__', () => {
    const payload = JSON.parse('{"__proto__":{"pwned":true}}')
    connection.results.push('test_plugin', payload)
    const result = connection.results.get('test_plugin')
    assert.equal(Object.getPrototypeOf(result), Object.prototype)
    assert.equal(result.pwned, undefined)
  })

  it('incr ignores __proto__', () => {
    const payload = JSON.parse('{"__proto__":{"pwned":true}}')
    connection.results.incr('test_plugin', payload)
    const result = connection.results.get('test_plugin')
    assert.equal(Object.getPrototypeOf(result), Object.prototype)
    assert.equal(result.pwned, undefined)
  })

  it('add with unsafe plugin name does not corrupt store prototype', () => {
    connection.results.add('__proto__', { score: 1 })
    assert.equal({}.score, undefined)
  })
})

describe('add falsy predefined values', () => {
  it('stores pass: 0', () => {
    connection.results.add('test_plugin', { pass: 0 })
    assert.deepEqual(connection.results.get('test_plugin').pass, [0])
  })

  it('stores pass: false', () => {
    connection.results.add('test_plugin', { pass: false })
    assert.deepEqual(connection.results.get('test_plugin').pass, [false])
  })

  it('stores msg: empty string', () => {
    connection.results.add('test_plugin', { msg: '' })
    assert.deepEqual(connection.results.get('test_plugin').msg, [''])
  })

  it('skips pass: undefined (does not append)', () => {
    connection.results.add('test_plugin', { pass: undefined })
    assert.deepEqual(connection.results.get('test_plugin').pass, [])
  })

  it('skips order: undefined (does not overwrite)', () => {
    connection.results.add('test_plugin', { order: ['a'] })
    connection.results.add('test_plugin', { order: undefined })
    assert.deepEqual(connection.results.get('test_plugin').order, ['a'])
  })
})

describe('redis_publish error handling', () => {
  const capture = (publish) => {
    const conn = fixtureConnection.createConnection(
      {},
      { notes: { redis: { publish } } },
    )
    const errors = []
    conn.logerror = (_plugin, msg) => errors.push(msg)
    conn.results = new Results(conn)
    return { conn, errors }
  }

  it('stores a result that cannot be serialized, and logs why', () => {
    const { conn, errors } = capture(async () => {})
    const circular = {}
    circular.self = circular
    conn.results.add('pi', { pass: 'x', loop: circular })
    assert.deepEqual(conn.results.get('pi').pass, ['x'])
    assert.ok(
      errors.some((m) => /redis publish failed: .*circular/i.test(m)),
      JSON.stringify(errors),
    )
  })

  it('stores the result when toJSON() throws a non-Error', () => {
    const { conn, errors } = capture(async () => {})
    conn.results.add('pi', {
      pass: 'x',
      odd: {
        toJSON() {
          throw null
        },
      },
    })
    assert.deepEqual(conn.results.get('pi').pass, ['x'])
    assert.ok(
      errors.some((m) => /redis publish failed: null/.test(m)),
      JSON.stringify(errors),
    )
  })

  it('publishes errors as their message and BigInts as strings', () => {
    const published = []
    const { conn } = capture(async (_channel, msg) =>
      published.push(JSON.parse(msg)),
    )
    conn.results.add('pi', { err: new Error('boom'), n: 10n })
    assert.deepEqual(published[0].result, { err: 'boom', n: '10' })
  })

  it('no-op when conn.server.notes.redis is missing', () => {
    connection.results.redis_publish('pi', { pass: 'x' })
  })

  it('catches publish rejection and logs an error', async () => {
    const server = {
      notes: {
        redis: {
          publish: () => Promise.reject(new Error('boom')),
        },
      },
    }
    const conn = fixtureConnection.createConnection({}, server)
    const errors = []
    conn.logerror = (_plugin, msg) => errors.push(msg)
    conn.results = new Results(conn)

    conn.results.add({ name: 'pi' }, { pass: 'the test' })

    await new Promise((resolve) => setImmediate(resolve))
    assert.ok(
      errors.some((m) => /redis publish failed: boom/.test(m)),
      `expected logerror; got ${JSON.stringify(errors)}`,
    )
  })

  it('catches non-Error rejection from publish', async () => {
    const server = {
      notes: {
        redis: {
          publish: () => Promise.reject('plain-string-reason'),
        },
      },
    }
    const conn = fixtureConnection.createConnection({}, server)
    const errors = []
    conn.logerror = (_plugin, msg) => errors.push(msg)
    conn.results = new Results(conn)

    conn.results.add({ name: 'pi' }, { pass: 'x' })

    await new Promise((resolve) => setImmediate(resolve))
    assert.ok(
      errors.some((m) => /plain-string-reason/.test(m)),
      `expected logerror; got ${JSON.stringify(errors)}`,
    )
  })
})

describe('redis_publish', () => {
  it('publishes result over redis', async () => {
    let redis
    try {
      redis = await import('redis')
    } catch (err) {
      if (err.code === 'ERR_MODULE_NOT_FOUND' && /'redis'/.test(err.message))
        return // optional dep not installed
      throw err
    }

    const server = { notes: { redis: redis.createClient() } }
    await server.notes.redis.connect()

    const conn = fixtureConnection.createConnection({}, server)
    conn.results = new Results(conn)

    const sub_db = redis.createClient()
    await sub_db.connect()

    await new Promise((resolve) => {
      sub_db.pSubscribe('*', (message) => {
        assert.equal(JSON.parse(message).result.pass, 'the test')
        server.notes.redis.quit()
        sub_db.quit()
        resolve()
      })
      conn.results.add({ name: 'pi' }, { pass: 'the test' })
    })
  })
})
