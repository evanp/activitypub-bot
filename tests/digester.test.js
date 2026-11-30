import { describe, it, before } from 'node:test'
import assert from 'node:assert'
import crypto from 'node:crypto'

import Logger from 'pino'

import { Digester } from '../lib/digester.js'

describe('Digester', () => {
  let digester = null
  let logger = null

  before(() => {
    logger = new Logger({
      level: 'silent'
    })
  })

  it('can initialize', async () => {
    digester = new Digester(logger)
    assert.ok(digester)
  })

  it('can digest a buffer', async () => {
    const text = Buffer.from('Hello, world!', 'utf8')
    const digest = await digester.digest(text)
    assert.ok(digest)
    assert.equal(digest, 'SHA-256=MV9b23bQeMQ7isAGTkoBZGErH853yGk0W/yUx1iU7dM=')
  })

  it('can compare two equal digests', async () => {
    const text = Buffer.from('Hello, world!', 'utf8')
    const digest1 = await digester.digest(text)
    const digest2 = await digester.digest(text)
    const result = await digester.equals(digest1, digest2)
    assert.ok(result)
  })

  it('can compare two different digests', async () => {
    const text1 = Buffer.from('Hello, world!', 'utf8')
    const text2 = Buffer.from('Hello, world!!', 'utf8')
    const digest1 = await digester.digest(text1)
    const digest2 = await digester.digest(text2)
    const result = await digester.equals(digest1, digest2)
    assert.ok(!result)
  })

  it('can compare two digests that differ only in case of the algorithm', async () => {
    const text = Buffer.from('Hello, world!', 'utf8')
    const digest1 = await digester.digest(text)
    const digest2 = digest1.replace('SHA-256', 'sha-256')
    const result = await digester.equals(digest1, digest2)
    assert.ok(result)
  })

  it('can produce a content-digest in RFC 9530 format', async () => {
    const text = Buffer.from('Hello, world!', 'utf8')
    const contentDigest = await digester.contentDigest(text)
    assert.ok(contentDigest)
    assert.equal(contentDigest, 'sha-256=:MV9b23bQeMQ7isAGTkoBZGErH853yGk0W/yUx1iU7dM=:')
  })

  it('rejects a string body', async () => {
    await assert.rejects(() => digester.digest('Hello, world!'))
    await assert.rejects(() => digester.contentDigest('Hello, world!'))
  })

  it('digests the exact bytes of a buffer with invalid UTF-8', async () => {
    const buffer = Buffer.from([0x7b, 0xc3, 0x28, 0x7d])
    const expected = crypto.createHash('sha256').update(buffer).digest('base64')
    assert.equal(await digester.digest(buffer), `SHA-256=${expected}`)
    assert.equal(await digester.contentDigest(buffer), `sha-256=:${expected}:`)
    assert.notEqual(
      await digester.digest(buffer),
      `SHA-256=${crypto.createHash('sha256').update(buffer.toString('utf8')).digest('base64')}`
    )
  })

  it('rejects a Uint8Array body', async () => {
    await assert.rejects(() => digester.digest(new Uint8Array([0x68, 0x69])))
  })
})
