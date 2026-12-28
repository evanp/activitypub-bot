import { describe, it } from 'node:test'
import assert from 'node:assert'
import { setImmediate } from 'node:timers/promises'

import Logger from 'pino'

import Bot from '../lib/bot.js'
import BotFactory from '../lib/botfactory.js'
import { RecoverableError } from '../lib/errors/recoverableerror.js'
import { DeliverPublicWorker } from '../lib/worker/deliverpublicworker.js'
import { Worker } from '../lib/worker/worker.js'

const activity = {
  '@context': 'https://www.w3.org/ns/activitystreams',
  id: 'https://sender.example/activities/1',
  type: 'Create',
  actor: 'https://sender.example/user/poster',
  to: 'https://www.w3.org/ns/activitystreams#Public',
  object: {
    id: 'https://sender.example/notes/1',
    type: 'Note',
    attributedTo: 'https://sender.example/user/poster',
    content: 'A public note.'
  }
}

function makeFixture (t, callback = async () => {}) {
  const bots = {
    publisher: new Bot('publisher'),
    '*': new BotFactory()
  }
  const deliverer = { deliverPublicToBot: t.mock.fn(callback) }
  const worker = new DeliverPublicWorker({}, Logger({ level: 'silent' }), {
    deliverer,
    bots
  })
  return { worker, deliverer, bots }
}

describe('DeliverPublicWorker', () => {
  it('uses the deliverpublic queue', (t) => {
    const { worker } = makeFixture(t)

    assert.ok(worker instanceof Worker)
    assert.strictEqual(worker.queueId, 'deliverpublic')
  })

  for (const botKey of ['publisher', '*']) {
    it(`delivers an imported activity to the configured entry ${botKey}`, async (t) => {
      const { worker, deliverer, bots } = makeFixture(t)

      await worker.doJob({ activity, botKey }, 1)

      assert.strictEqual(deliverer.deliverPublicToBot.mock.callCount(), 1)
      const [imported, bot] = deliverer.deliverPublicToBot.mock.calls[0].arguments
      assert.ok(imported.isActivity())
      assert.strictEqual(imported.id, activity.id)
      assert.strictEqual(imported.actor.first.id, activity.actor)
      assert.strictEqual(imported.object.first.id, activity.object.id)
      assert.strictEqual(imported.object.first.content.get(), activity.object.content)
      assert.strictEqual(bot, bots[botKey])
    })
  }

  it('waits for public delivery to finish before completing the job', async (t) => {
    const started = Promise.withResolvers()
    const finished = Promise.withResolvers()
    const { worker, deliverer } = makeFixture(t, async () => {
      started.resolve()
      await finished.promise
    })
    let completed = false
    const job = worker.doJob({ activity, botKey: 'publisher' }, 1).then(() => {
      completed = true
    })

    try {
      await Promise.race([started.promise, job])
      assert.strictEqual(deliverer.deliverPublicToBot.mock.callCount(), 1)
      await setImmediate()
      assert.strictEqual(completed, false)
    } finally {
      finished.resolve()
      await job
    }

    assert.strictEqual(completed, true)
  })

  for (const botKey of ['missing', 'toString']) {
    it(`skips delivery for the unconfigured registry key ${botKey} without creating a bot`, async (t) => {
      const { worker, deliverer, bots } = makeFixture(t)
      const canCreate = t.mock.method(bots['*'], 'canCreate', async () => true)
      const create = t.mock.method(bots['*'], 'create', async () => bots.publisher)

      await assert.doesNotReject(worker.doJob({ activity, botKey }, 1))

      assert.strictEqual(deliverer.deliverPublicToBot.mock.callCount(), 0)
      assert.strictEqual(canCreate.mock.callCount(), 0)
      assert.strictEqual(create.mock.callCount(), 0)
    })
  }

  for (const error of [new Error('Public delivery failed'), new RecoverableError('Retry public delivery', 2500)]) {
    it(`propagates ${error.name} to the worker lifecycle`, async (t) => {
      const { worker } = makeFixture(t, async () => {
        throw error
      })

      await assert.rejects(worker.doJob({ activity, botKey: 'publisher' }, 1), err => err === error)
    })
  }
})
