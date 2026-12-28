import { describe, it, before, after, beforeEach } from 'node:test'
import assert from 'node:assert'
import { setImmediate } from 'node:timers/promises'

import Logger from 'pino'

import as2 from '../lib/activitystreams.js'
import { ActivityDeliverer } from '../lib/activitydeliverer.js'
import BotFactory from '../lib/botfactory.js'
import DoNothingBot from '../lib/bots/donothing.js'
import { RecoverableError } from '../lib/errors/recoverableerror.js'
import { KeyStorage } from '../lib/storage/keystorage.js'
import { UrlFormatter } from '../lib/urlformatter.js'
import { ActivityPubClient } from '../lib/activitypubclient.js'
import { DomainBlocker } from '../lib/domainblocker.js'
import { SafeFetcher } from '../lib/safefetcher.js'
import { ActorStorage } from '../lib/storage/actorstorage.js'
import { HTTPSignature } from '../lib/httpsignature.js'
import { Digester } from '../lib/digester.js'
import { JobQueue } from '../lib/jobqueue.js'
import { RequestThrottler } from '../lib/requestthrottler.js'
import { RemoteObjectCache } from '../lib/storage/remoteobjectcache.js'
import { SignaturePolicyStorage } from '../lib/storage/signaturepolicystorage.js'

import EventLoggingBot from './fixtures/eventloggingbot.js'
import { createMigratedTestConnection, cleanupTestData } from './utils/db.js'

class EventLoggingFactory extends BotFactory {
  publics = []

  get handlesPublic () {
    return true
  }

  async onPublic (activity) {
    await setImmediate()
    this.publics.push(activity)
  }
}

async function makePublicActivity () {
  return as2.import({
    id: 'https://sender.example/activities/1',
    type: 'Create',
    actor: 'https://sender.example/user/poster',
    to: 'as:Public',
    object: {
      id: 'https://sender.example/notes/1',
      type: 'Note',
      content: 'A public note'
    }
  })
}

describe('ActivityDeliverer', async () => {
  const localHost = 'local.activitydeliverer.test'
  const remoteHost = 'remote.activitydeliverer.test'
  const origin = `https://${localHost}`
  const testUsernames = ['activitydeliverertest1', 'activitydeliverertest2']
  let connection
  let actorStorage
  let formatter
  let logger
  let client
  let jobQueue
  let deliverer

  before(async () => {
    logger = Logger({ level: 'silent' })
    formatter = new UrlFormatter(origin)
    connection = await createMigratedTestConnection()
    await cleanupTestData(connection, {
      usernames: testUsernames,
      localDomain: localHost,
      remoteDomains: [remoteHost]
    })
    actorStorage = new ActorStorage(connection, formatter)
    const keyStorage = new KeyStorage(connection, logger)
    const signer = new HTTPSignature(logger)
    const digester = new Digester(logger)
    const throttler = new RequestThrottler(connection, logger)
    const remoteObjectCache = new RemoteObjectCache(connection, logger)
    const policyStorage = new SignaturePolicyStorage(connection, logger)
    client = new ActivityPubClient(keyStorage, formatter, signer, digester, logger, throttler, remoteObjectCache, policyStorage, new SafeFetcher(new DomainBlocker(null, connection, logger), { allowPrivate: true }), new DomainBlocker(null, connection, logger))
    jobQueue = new JobQueue(connection, logger)
    deliverer = new ActivityDeliverer(actorStorage, formatter, logger, client, jobQueue)
  })
  after(async () => {
    await cleanupTestData(connection, {
      usernames: testUsernames,
      localDomain: localHost,
      remoteDomains: [remoteHost],
      queues: ['deliverpublic']
    })
    await connection.close()
  })

  it('can import the library', () => {
    assert.ok(ActivityDeliverer)
    assert.equal(typeof ActivityDeliverer, 'function')
  })

  it('can initialize', () => {
    assert.ok(deliverer)
  })

  it('can intake an activity', async () => {
    const subject = `https://${remoteHost}/users/intaketest1`
    const activity = await as2.import({
      id: `https://${remoteHost}/activity/intaketest1`,
      type: 'Activity',
      actor: { id: subject },
      to: [formatter.format({ username: testUsernames[0] })]
    })
    await deliverer.intake(activity, subject)
    const { jobId, payload } = await jobQueue.dequeue('intake', 'activitydeliverer.test')
    assert.ok(payload.activity)
    assert.strictEqual(payload.subject, subject)
    await jobQueue.complete(jobId, 'activitydeliverer.test')
  })

  describe('fanoutPublic', () => {
    beforeEach(async () => {
      await cleanupTestData(connection, { queues: ['deliverpublic'] })
    })

    async function publicDeliveries () {
      const [rows] = await connection.query(
        'SELECT payload FROM job WHERE queue_id = ?',
        { replacements: ['deliverpublic'] }
      )
      return rows.map(row => JSON.parse(row.payload))
    }

    it('queues one delivery per opted-in bot or factory without handling the activity inline', async () => {
      const activity = await makePublicActivity()
      const publisher = new EventLoggingBot('publisher')
      const factory = new EventLoggingFactory()
      const bots = { publisher, quiet: new DoNothingBot('quiet'), '*': factory }

      await deliverer.fanoutPublic(activity, bots)

      const deliveries = await publicDeliveries()
      assert.deepStrictEqual(deliveries.map(job => job.botKey).sort(), ['*', 'publisher'])
      for (const { activity: raw } of deliveries) {
        const queued = await as2.import(raw)
        assert.deepStrictEqual(await queued.export(), await activity.export())
      }
      assert.strictEqual(publisher.publics.size, 0)
      assert.strictEqual(factory.publics.length, 0)
    })

    it('leaves the queue empty when no bot or factory handles public activities', async () => {
      const bots = { quiet: new DoNothingBot('quiet'), '*': new BotFactory() }
      await deliverer.fanoutPublic(await makePublicActivity(), bots)
      assert.deepStrictEqual(await publicDeliveries(), [])
    })

    it('rejects when the queue cannot store a delivery', async () => {
      const error = new Error('Queue unavailable')
      const queue = { async enqueue () { throw error } }
      const unavailable = new ActivityDeliverer(actorStorage, formatter, logger, client, queue)
      const bots = { publisher: new EventLoggingBot('publisher') }
      await assert.rejects(unavailable.fanoutPublic(await makePublicActivity(), bots), err => err === error)
    })
  })

  describe('deliverPublicToBot', () => {
    it('delivers the activity to the bot exactly once', async () => {
      const bot = new EventLoggingBot('publisher')
      const activity = await makePublicActivity()

      await deliverer.deliverPublicToBot(activity, bot)

      assert.strictEqual(bot.publics.get(activity.id), activity)
      assert.strictEqual(bot.dupes.size, 0)
    })

    it('waits for the factory to finish handling the activity', async () => {
      const factory = new EventLoggingFactory()
      const activity = await makePublicActivity()

      await deliverer.deliverPublicToBot(activity, factory)

      assert.strictEqual(factory.publics.length, 1)
      assert.strictEqual(factory.publics[0], activity)
    })

    for (const error of [new Error('Delivery failed'), new RecoverableError('Try again', 2500)]) {
      it(`propagates the handler's ${error.name} to the worker`, async () => {
        class FailingBot extends EventLoggingBot {
          async onPublic () {
            throw error
          }
        }

        const activity = await makePublicActivity()
        const bot = new FailingBot('publisher')
        await assert.rejects(deliverer.deliverPublicToBot(activity, bot), err => err === error)
      })
    }
  })
})
