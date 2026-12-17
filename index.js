// results - programmatic handling of plugin results
import { types } from 'node:util'

import config from '@haraka/config'

/** @typedef {string | { name: string }} Plugin a plugin name, or a plugin */
/**
 * A plugin's stored result; keys other than the lists are whatever the plugin stored.
 * @typedef {{
 *   pass: any[], fail: any[], msg: any[], err: any[], skip: any[],
 *   hide?: string[], order?: string[], human?: string, human_html?: string,
 * } & Record<string, any>} Result
 */
/**
 * What a plugin reports. List keys append, hide and order replace, emit logs the result now, human sets its summary (human_html is derived); any other key is stored as-is.
 * @typedef {{
 *   pass?: any, fail?: any, msg?: any, err?: any, skip?: any,
 *   hide?: string[], order?: string[], emit?: boolean, human?: string, human_html?: never,
 * } & Record<string, any>} ResultInput
 */
/** @typedef {'pass' | 'fail' | 'msg' | 'err' | 'skip' | 'hide' | 'order' | 'human' | 'human_html'} ReservedKey */
/** @typedef {'human' | 'human_html'} SummaryKey */
/**
 * The connection or transaction the results belong to.
 * @typedef {object} Conn
 * @property {string} [uuid]
 * @property {{ uuid: string } | null} [transaction]
 * @property {{ notes?: { redis?: { publish(channel: string, message: string): Promise<unknown> } } }} [server]
 * @property {(plugin: Plugin, msg: string) => void} loginfo
 * @property {(plugin: Plugin, msg: unknown) => void} logerror a non-Error err is passed as given
 * @property {(plugin: Plugin, msg: string) => void} logdebug
 */

// see docs in docs/Results.md
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const append_lists = ['msg', 'pass', 'fail', 'skip', 'err']
const overwrite_lists = ['hide', 'order']
const log_opts = ['emit', 'human', 'human_html']
const all_opts = [...append_lists, ...overwrite_lists, ...log_opts]
/** @type {Record<string, any>} */
let cfg

function load_config() {
  cfg = config.get(
    'results.ini',
    { booleans: ['+main.redis_publish'] },
    load_config,
  )
}

class ResultStore {
  /** @param {Conn} conn */
  constructor(conn) {
    this.conn = conn
    this.store = Object.create(null)
    // loaded on first use: Haraka sets the config root before the first connection
    if (!cfg) load_config()
  }

  /**
   * @param {Plugin} plugin
   * @param {string} list result key to search
   * @param {string | number | boolean | RegExp} search
   * @returns {boolean}
   */
  has(plugin, list, search) {
    const name = this.resolve_plugin_name(plugin)
    const result = this.store[name]
    if (!result) return false

    const stored = result[list]

    if (typeof stored === 'string') return this._has_string(stored, search)
    if (Array.isArray(stored)) return this._has_array(stored, search)
    if (typeof stored === 'boolean' || typeof stored === 'number') {
      return stored === search
    }

    return false
  }

  /** @private */
  _has_string(msg, search) {
    if (typeof search === 'string') return search === msg
    if (search instanceof RegExp) return matches(msg, search)
    return false
  }

  /** @private */
  _has_array(msg, search) {
    for (const item of msg) {
      switch (typeof search) {
        case 'string':
        case 'number':
        case 'boolean':
          if (search === item) return true
          break
        case 'object':
          if (search instanceof RegExp && matches(item, search)) return true
          break
      }
    }
    return false
  }

  /**
   * @param {string} name
   * @param {object} obj
   */
  redis_publish(name, obj) {
    if (!cfg.main.redis_publish) return
    if (!this.conn.server?.notes?.redis) return

    const channel = `result-${this.conn.transaction?.uuid ?? this.conn.uuid}`
    let message
    try {
      message = JSON.stringify({ plugin: name, result: obj }, to_json)
    } catch (err) {
      this.conn.logerror(
        'results',
        `redis publish failed: ${err?.message ?? String(err)}`,
      )
      return
    }
    this.conn.server.notes.redis.publish(channel, message).catch((err) => {
      const msg = err?.message ?? String(err)
      this.conn.logerror('results', `redis publish failed: ${msg}`)
    })
  }

  /**
   * @param {Plugin} plugin
   * @param {ResultInput} obj
   * @returns {string} the result's human summary
   */
  add(plugin, obj) {
    const name = this.resolve_plugin_name(plugin)
    const result = this._get_or_create(name)

    this.redis_publish(name, obj)
    this._merge_appends(result, obj)
    this._merge_overwrites(result, obj)
    this._merge_arbitrary(result, obj)

    return this._log(plugin, result, obj)
  }

  /** @private */
  _get_or_create(name) {
    let result = this.store[name]
    if (!result) {
      result = default_result()
      this.store[name] = result
    }
    return result
  }

  /** @private */
  _unpack_err(val) {
    if (Array.isArray(val)) {
      return val.map((e) => (types.isNativeError(e) ? e.message : e))
    }
    if (types.isNativeError(val)) return val.message
    return val
  }

  /** @private */
  _merge_appends(result, obj) {
    for (const key of append_lists) {
      if (!Object.hasOwn(obj, key)) continue
      let val = obj[key]
      if (val === undefined) continue
      if (key === 'err') val = this._unpack_err(val)
      result[key] = this._append_to_array(result[key], val)
    }
  }

  /** @private */
  _merge_overwrites(result, obj) {
    for (const key of overwrite_lists) {
      if (!Object.hasOwn(obj, key)) continue
      if (obj[key] === undefined) continue
      result[key] = obj[key]
    }
  }

  /** @private */
  _merge_arbitrary(result, obj) {
    for (const [key, val] of Object.entries(obj)) {
      if (all_opts.includes(key)) continue
      if (UNSAFE_KEYS.has(key)) continue
      if (val === undefined) continue
      result[key] = val
    }
  }

  /** @private */
  _append_to_array(array, item) {
    if (Array.isArray(item)) return array.concat(item)
    array.push(item)
    return array
  }

  /**
   * @template {object} T
   * @param {Plugin} plugin
   * @param {T & { [K in keyof T]: K extends ReservedKey ? never : number | string | null | undefined }} obj amounts to add to each key; numeric strings are parsed, anything else counts as 0
   */
  incr(plugin, obj) {
    const name = this.resolve_plugin_name(plugin)
    const result = this._get_or_create(name)

    const pub = {}

    for (const [key, raw] of Object.entries(obj)) {
      if (UNSAFE_KEYS.has(key)) continue
      if (all_opts.includes(key)) continue
      const val = parseFloat(raw) || 0
      if (isNaN(result[key])) result[key] = 0
      result[key] = parseFloat(result[key]) + val
      pub[key] = result[key]
    }

    this.redis_publish(name, pub)
  }

  /**
   * @template {object} T
   * @param {Plugin} plugin
   * @param {T & { [K in keyof T & SummaryKey]: never } & { order?: string | string[], hide?: string | string[], emit?: boolean }} obj values to append to each key's list; undefined values are skipped
   * @returns {string} the result's human summary
   */
  push(plugin, obj) {
    const name = this.resolve_plugin_name(plugin)
    const result = this._get_or_create(name)

    this.redis_publish(name, obj)

    for (const [key, val] of Object.entries(obj)) {
      if (UNSAFE_KEYS.has(key)) continue
      if (log_opts.includes(key)) continue
      if (val === undefined) continue
      if (result[key] === undefined || result[key] === null) result[key] = []
      else if (!Array.isArray(result[key])) result[key] = [result[key]]
      result[key] = this._append_to_array(result[key], val)
    }

    return this._log(plugin, result, obj)
  }

  /**
   * @param {Plugin} plugin
   * @returns {string | undefined}
   */
  collate(plugin) {
    const name = this.resolve_plugin_name(plugin)
    const result = this.store[name]
    if (!result) return
    return this.private_collate(result, name).join(', ')
  }

  /**
   * @param {Plugin} plugin_or_name
   * @returns {Result | undefined}
   */
  get(plugin_or_name) {
    return this.store[this.resolve_plugin_name(plugin_or_name)]
  }

  /**
   * @param {Plugin | null} [thing]
   * @returns {string | undefined}
   */
  resolve_plugin_name(thing) {
    if (typeof thing === 'string') return thing
    if (typeof thing?.name === 'string' && thing.name) return thing.name
    return
  }

  /** @returns {Record<string, Result | undefined>} */
  get_all() {
    return this.store
  }

  /**
   * @param {Result} result
   * @param {string | undefined} name
   * @returns {string[]}
   */
  private_collate(result, name) {
    const r = []

    const order = this._get_order(cfg[name])
    const hide = this._get_hide(cfg[name])

    // anything not predefined in the result was purposeful, show it first
    for (const key in result) {
      if (!this._pre_defined(key, result[key], hide)) continue
      r.push(`${key}: ${result[key]}`)
    }

    // and then supporting information
    let array = append_lists // default
    if (order.length) array = order // config file
    if (result.order?.length) array = result.order // caller

    // non-list values were already shown above
    for (const key of array) {
      if (!Array.isArray(result[key]) || !result[key].length) continue
      if (hide.length && hide.includes(key)) continue
      r.push(`${key}:${result[key].join(', ')}`)
    }

    return r
  }

  /** @private */
  _pre_defined(key, res, hide) {
    if (key[0] === '_') return false
    if (all_opts.includes(key)) return false
    if (hide.length && hide.includes(key)) return false
    if (Array.isArray(res)) return res.length > 0
    if (typeof res === 'object') return false
    return true
  }

  /** @private */
  _get_order(c) {
    if (!c?.order) return []
    return c.order.trim().split(/[,; ]+/)
  }

  /** @private */
  _get_hide(c) {
    if (!c?.hide) return []
    return c.hide.trim().split(/[,; ]+/)
  }

  /** @private */
  _log(plugin, result, obj) {
    const name = this.resolve_plugin_name(plugin)

    // collate results
    result.human = obj.human
    if (!result.human) {
      const r = this.private_collate(result, name)
      result.human = r.join(', ')
      result.human_html = r.join(', \t ')
    }

    // logging results
    if (obj.emit) this.conn.loginfo(plugin, result.human) // by request
    if (obj.err) {
      const errMsg = types.isNativeError(obj.err) ? obj.err.message : obj.err
      this.conn.logerror(plugin, errMsg)
    }
    if (!obj.emit && !obj.err) {
      // by config
      const pic = cfg[name]
      if (pic?.debug) this.conn.logdebug(plugin, result.human)
    }
    return result.human
  }
}

// String#search ignores lastIndex, so a /g or /y RegExp matches the same on every call
/**
 * @param {unknown} val
 * @param {RegExp} re
 */
function matches(val, re) {
  return String(val).search(re) !== -1
}

/**
 * Errors serialize as {} and BigInts throw.
 * @param {string} key
 * @param {unknown} val
 */
function to_json(key, val) {
  if (types.isNativeError(val)) return val.message
  if (typeof val === 'bigint') return String(val)
  return val
}

/** @returns {Result} */
function default_result() {
  return { pass: [], fail: [], msg: [], err: [], skip: [] }
}

export { ResultStore as default, ResultStore as 'module.exports' }
