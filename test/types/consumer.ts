import ResultStore from '@haraka/results'
import type { Conn, Result } from '@haraka/results'

const log = (_plugin: string | { name: string }, _msg: string): void => {}
const logAny = (_plugin: string | { name: string }, _msg: unknown): void => {}
const conn: Conn = {
  uuid: 'abc',
  loginfo: log,
  logerror: logAny,
  logdebug: log,
}
const results = new ResultStore(conn)

const human: string = results.add('spf', {
  pass: 'helo',
  emit: true,
  scope: 'helo',
})
results.add({ name: 'karma' }, { fail: ['a', 'b'], err: new Error('x') })
results.incr('karma', { score: 2, connect: '-1' })
results.push('karma', { history: 'bad' })
const found: boolean = results.has('spf', 'pass', /helo/)
const summary: string | undefined = results.collate('spf')
const stored: Result | undefined = results.get('spf')
const all: Record<string, Result | undefined> = results.get_all()
const pass: unknown[] | undefined = stored?.pass

// @ts-expect-error emit is a boolean
results.add('spf', { emit: 'yes' })

interface Counters {
  score: number
  connect: string
}
const counters: Counters = { score: 2, connect: '-1' }
results.incr('karma', counters)

interface BadCounters {
  pass: number
}
const bad: BadCounters = { pass: 1 }
// @ts-expect-error incr() can't overwrite a result list, even through an interface
results.incr('karma', bad)

// @ts-expect-error get_all() entries may be missing
all.missing.pass

// @ts-expect-error incr() can't overwrite a result list
results.incr('karma', { pass: 1 })

// @ts-expect-error incr() can't overwrite a result list, even with undefined
results.incr('karma', { pass: undefined })

// @ts-expect-error push() can't append to the summary
results.push('karma', { human: 'bad' })

// @ts-expect-error emit is a boolean
results.push('karma', { emit: 'yes' })

// @ts-expect-error order is a list of keys
results.push('karma', { order: [1, 2] })

// @ts-expect-error human_html is output only
results.add('spf', { human_html: '<b>x</b>' })

// @ts-expect-error a plugin's name is a string
results.get({ name: 42 })

// @ts-expect-error logerror can be passed a non-string err
const strict: Conn = { loginfo: log, logerror: log, logdebug: log }

// @ts-expect-error search is a string, number, boolean or RegExp
results.has('spf', 'pass', ['helo'])

export { human, found, summary, all, pass, strict }
