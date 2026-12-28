import assert from 'node:assert'

import as2 from '../activitystreams.js'
import { Worker } from './worker.js'
import { RecoverableError } from '../errors/recoverableerror.js'
import { ThrottleError } from '../errors/throttleerror.js'

export class DeliverPublicWorker extends Worker {
  #deliverer
  #bots

  constructor (jobQueue, logger, options = {}) {
    super(jobQueue, logger, options)
    assert.ok(options.deliverer)
    assert.ok(options.bots)
    this.#deliverer = options.deliverer
    this.#bots = options.bots
  }

  async doJob (payload, attempts) {
    const botKey = payload.botKey
    const activity = await as2.import(payload.activity)

    if (!Object.hasOwn(this.#bots, botKey)) {
      this._logger.warn(
        { botKey, activity: activity.id },
        'Public delivery for non-existent bot key'
      )
      return
    }

    const bot = this.#bots[botKey]

    try {
      await this.#deliverer.deliverPublicToBot(activity, bot)
    } catch (err) {
      if (err instanceof ThrottleError) {
        this._logger.warn(
          { err, activity: activity.id },
          'Throttled public delivery, waiting to retry')
        throw new RecoverableError(err.message, err.waitTime)
      } else {
        throw err
      }
    }
  }
}
