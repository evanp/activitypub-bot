import assert from 'node:assert'
import crypto from 'node:crypto'

import { QueryTypes } from 'sequelize'
import { base58btc } from 'multiformats/bases/base58'
import { varint } from 'multiformats'

const SEC_NS = 'https://w3id.org/security#'
const DEFAULT_NS = '_:'
const MULTIKEY = `${SEC_NS}Multikey`
const CONTROLLER = `${SEC_NS}controller`
const PUBLICKEYMULTIBASE = `${SEC_NS}publicKeyMultibase`
const RSA_CODEC = 0x1205
const ED25519_CODEC = 0xed
const PUBLICKEYSEC = `${SEC_NS}publicKey`
const PUBLICKEYDEF = `${DEFAULT_NS}publicKey`
const AUTHENTICATION = `${SEC_NS}authenticationMethod`

export class RemoteKeyStorage {
  #client = null
  #connection = null
  #logger = null
  constructor (client, connection, logger) {
    this.#client = client
    this.#connection = connection
    this.#logger = logger.child({ class: this.constructor.name })
  }

  async getPublicKey (id, useCache = true) {
    this.debug(`getPublicKey(${id})`)
    if (useCache) {
      this.debug('using cache')
      const cached = await this.#getCachedPublicKey(id)
      if (cached) {
        this.debug(`getPublicKey(${id}) - cached`)
        return cached
      }
    } else {
      this.debug('skipping cache')
    }
    const remote = await this.#getRemotePublicKey(id)
    if (!remote) {
      this.debug(`getPublicKey(${id}) - remote not found`)
      return null
    }
    if (!await this.#confirmPublicKey(remote.actorId, id)) {
      this.#logger.warn(
        { owner: remote.actorId, id },
        'Cannot confirm match between owner and public key'
      )
      return null
    }
    await this.#cachePublicKey(id, remote.actorId, remote.publicKey)
    return remote
  }

  debug (...args) {
    if (this.#logger) {
      this.#logger.debug(...args)
    }
  }

  async #getCachedPublicKey (id) {
    this.debug(`#getCachedPublicKey(${id})`)
    const rows = await this.#connection.query(
      'SELECT publicKeyPem AS publickeypem, owner FROM new_remotekeys WHERE id = ?',
      { replacements: [id], type: QueryTypes.SELECT }
    )
    if (rows.length > 0) {
      this.debug(`cache hit for ${id}`)
      let publicKey
      try {
        publicKey = crypto.createPublicKey(rows[0].publickeypem)
      } catch (err) {
        this.#logger.warn({ id, err }, 'error parsing key')
        return null
      }
      return {
        publicKey,
        actorId: rows[0].owner
      }
    } else {
      this.debug(`cache miss for ${id}`)
      return null
    }
  }

  async #getRemotePublicKey (id) {
    this.debug(`#getRemotePublicKey(${id})`)
    let response
    try {
      response = await this.#client.getKey(id)
    } catch (err) {
      this.#logger.warn({ id, err }, 'error getting key')
      return null
    }

    if (!response) {
      return null
    }
    this.debug(`getRemotePublicKey(${id}) - response: ${response.id}`)

    let actorId, publicKey

    if ((Array.isArray(response.type))
      ? response.type.includes(MULTIKEY)
      : response.type === MULTIKEY) {
      const controller = response.get(CONTROLLER)
      const publicKeyMultibase = response.get(PUBLICKEYMULTIBASE)
      if (!controller || !publicKeyMultibase) {
        return null
      }
      if (!controller.first?.id || !publicKeyMultibase.first) {
        return null
      }
      actorId = controller.first?.id
      try {
        publicKey = this.#publicKeyFromMultibase(publicKeyMultibase.first)
      } catch (err) {
        this.#logger.warn({ id, err }, 'error parsing key')
        return null
      }
    } else {
      const owner = this.#getOwner(response)
      const publicKeyPem = this.#getPublicKeyPem(response)

      if (!owner || !publicKeyPem) {
        return null
      }

      actorId = owner

      try {
        publicKey = crypto.createPublicKey(publicKeyPem)
      } catch (err) {
        this.#logger.warn({ id, err }, 'error parsing key')
        return null
      }
    }

    return {
      actorId,
      publicKey
    }
  }

  async #cachePublicKey (id, actorId, publicKey) {
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' })
    await this.#connection.query(
      'INSERT INTO new_remotekeys (id, owner, publicKeyPem) VALUES (?, ?, ?) ' + ' ON CONFLICT(id) DO UPDATE ' +
      'SET owner=excluded.owner, publicKeyPem = excluded.publicKeyPem;',
      { replacements: [id, actorId, publicKeyPem] }
    )
  }

  async #confirmPublicKey (owner, id) {
    assert.equal(typeof owner, 'string')
    assert.equal(typeof id, 'string')
    let actor

    try {
      actor = await this.#client.get(owner)
    } catch (err) {
      this.#logger.warn({ err, owner, id }, 'Error getting key owner')
      return false
    }

    for (const prop of [PUBLICKEYSEC, AUTHENTICATION, PUBLICKEYDEF]) {
      const values = actor.get(prop)
      if (values) {
        for (const value of values) {
          if ((typeof value === 'string' && value === id) ||
            (typeof value === 'object' && value.id === id)) {
            return true
          }
        }
      }
    }

    return false
  }

  #getSecIdProp (obj, prop) {
    assert.strictEqual(typeof obj, 'object')
    assert.strictEqual(typeof prop, 'string')
    let value = obj.get(SEC_NS + prop)
    if (value) {
      return value.first?.id
    }
    value = obj.get(DEFAULT_NS + prop)
    if (value) {
      this.#logger.warn(
        { objectId: obj.id, prop },
        'security property in default namespace'
      )
      const first = value.first
      return (typeof first === 'string') ? first : first?.id
    }
    return null
  }

  #getOwner (obj) {
    assert.strictEqual(typeof obj, 'object')
    return this.#getSecIdProp(obj, 'owner')
  }

  #getPublicKeyPem (obj) {
    assert.strictEqual(typeof obj, 'object')
    const prop = 'publicKeyPem'
    let value = obj.get(SEC_NS + prop)
    if (value) {
      return value.first
    }
    value = obj.get(DEFAULT_NS + prop)
    if (value) {
      this.#logger.warn(
        { objectId: obj.id, prop },
        'security property in default namespace'
      )
      return value.first
    }
    return null
  }

  #getPublicKeyId (obj) {
    assert.strictEqual(typeof obj, 'object')
    return this.#getSecIdProp(obj, 'publicKey')
  }

  #publicKeyFromMultibase (multibase) {
    const bytes = base58btc.decode(multibase)
    const [codec, prefixLength] = varint.decode(bytes)
    const payload = bytes.subarray(prefixLength)
    switch (codec) {
      case RSA_CODEC: {
        return crypto.createPublicKey({
          key: payload,
          format: 'der',
          type: 'pkcs1'
        })
      }
      case ED25519_CODEC: {
        if (payload.length !== 32) {
          throw new TypeError('Ed25519 public key must be 32 bytes')
        }

        return crypto.createPublicKey({
          format: 'jwk',
          key: {
            kty: 'OKP',
            crv: 'Ed25519',
            x: Buffer.from(payload).toString('base64url')
          }
        })
      }
      default: {
        throw new Error(`Unrecognised codec: ${codec}`)
      }
    }
  }
}
