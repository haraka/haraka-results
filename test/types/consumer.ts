import ResultStore from '@haraka/results'
import type { Conn, Result } from '@haraka/results'

const log = (_plugin: string | { name: string }, _msg: string): void => {}
const conn: Conn = { uuid: 'abc', loginfo: log, logerror: log, logdebug: log }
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
const all: Record<string, Result> = results.get_all()
const pass: unknown[] | undefined = stored?.pass

// @ts-expect-error emit is a boolean
results.add('spf', { emit: 'yes' })

// @ts-expect-error search is a string, number, boolean or RegExp
results.has('spf', 'pass', ['helo'])

export { human, found, summary, all, pass }
