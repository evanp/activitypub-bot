import crypto from 'node:crypto'
import assert from 'node:assert'

export class Digester {
  #logger
  constructor (logger) {
    this.#logger = logger.child({ class: this.constructor.name })
  }

  async digest (body) {
    assert.ok(body instanceof Buffer)
    const digest = crypto.createHash('sha256')
    digest.update(body)
    // NB: uppercase required by some ActivityPub processors
    return `SHA-256=${digest.digest('base64')}`
  }

  async contentDigest (body) {
    assert.ok(body instanceof Buffer)
    const digest = crypto.createHash('sha256')
    digest.update(body)
    return `sha-256=:${digest.digest('base64')}:`
  }

  equals (digest1, digest2) {
    assert.strictEqual(typeof digest1, 'string')
    assert.strictEqual(typeof digest2, 'string')
    const [alg1, hash1] = digest1.split('=', 2)
    const [alg2, hash2] = digest2.split('=', 2)
    if (alg1.toLowerCase() !== alg2.toLowerCase()) {
      return false
    }
    return hash1 === hash2
  }
}
