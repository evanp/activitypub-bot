import { describe, it } from 'node:test'
import assert from 'node:assert'
import { setImmediate } from 'node:timers/promises'

import Logger from 'pino'

import as2 from '../lib/activitystreams.js'
import Bot from '../lib/bot.js'
import BotFactory from '../lib/botfactory.js'
import { RecoverableError } from '../lib/errors/recoverableerror.js'
import { FanoutPublicWorker } from '../lib/worker/fanoutpublicworker.js'
import { Worker } from '../lib/worker/worker.js'

const logger = Logger({ level: 'silent' })

async function makePayload () {
  const activity = await as2.import({
    '@context': 'https://www.w3.org/ns/activitystreams',
    id: 'https://sender.example/activities/1',
    type: 'Create',
    actor: 'https://sender.example/user/poster',
    to: ['https://www.w3.org/ns/activitystreams#Public'],
    object: {
      id: 'https://sender.example/notes/1',
      type: 'Note',
      content: 'A public note'
    }
  })
  return { activity: await activity.export({ useOriginalContext: true }) }
}

function makeBots () {
  return {
    publisher: new Bot('publisher'),
    '*': new BotFactory()
  }
}

describe('FanoutPublicWorker', () => {
  it('consumes the public fanout queue', () => {
    const deliverer = { async fanoutPublic () {} }
    const worker = new FanoutPublicWorker({}, logger, { deliverer, bots: makeBots() })

    assert.ok(worker instanceof Worker)
    assert.strictEqual(worker.queueId, 'fanoutpublic')
  })

  it('imports the activity and passes the configured bot map to the deliverer', async (t) => {
    const fanoutPublic = t.mock.fn(async () => {})
    const bots = makeBots()
    const worker = new FanoutPublicWorker({}, logger, { deliverer: { fanoutPublic }, bots })
    const payload = await makePayload()

    await worker.doJob(payload, 1)

    assert.strictEqual(fanoutPublic.mock.callCount(), 1)
    const [activity, targets] = fanoutPublic.mock.calls[0].arguments
    assert.ok(activity.isActivity())
    assert.strictEqual(activity.id, 'https://sender.example/activities/1')
    assert.strictEqual(activity.type, 'https://www.w3.org/ns/activitystreams#Create')
    assert.strictEqual(activity.actor.first.id, 'https://sender.example/user/poster')
    assert.strictEqual(activity.object.first.content.get(), 'A public note')
    assert.strictEqual(activity.to.first.id, 'https://www.w3.org/ns/activitystreams#Public')
    assert.strictEqual(targets, bots)
    assert.ok(targets['*'] instanceof BotFactory)
  })

  it('waits for fanout to finish before completing the job', async (t) => {
    const entered = Promise.withResolvers()
    const finish = Promise.withResolvers()
    const fanoutPublic = t.mock.fn(async () => {
      entered.resolve()
      await finish.promise
    })
    const worker = new FanoutPublicWorker({}, logger, {
      deliverer: { fanoutPublic },
      bots: makeBots()
    })
    let completed = false
    const job = worker.doJob(await makePayload(), 1).then(() => {
      completed = true
    })

    try {
      await Promise.race([entered.promise, job])
      assert.strictEqual(fanoutPublic.mock.callCount(), 1)
      await setImmediate()
      assert.strictEqual(completed, false)
    } finally {
      finish.resolve()
      await job
    }

    assert.strictEqual(completed, true)
  })

  for (const error of [new Error('Fanout failed'), new RecoverableError('Retry fanout', 2500)]) {
    it(`propagates ${error.name} to the worker queue policy`, async (t) => {
      const fanoutPublic = t.mock.fn(async () => { throw error })
      const worker = new FanoutPublicWorker({}, logger, {
        deliverer: { fanoutPublic },
        bots: makeBots()
      })

      await assert.rejects(worker.doJob(await makePayload(), 1), err => err === error)
      assert.strictEqual(fanoutPublic.mock.callCount(), 1)
    })
  }
})
