import assert from 'node:assert'

import as2 from '../activitystreams.js'
import { Worker } from './worker.js'

export class FanoutPublicWorker extends Worker {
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
    const activity = await as2.import(payload.activity)
    await this.#deliverer.fanoutPublic(activity, this.#bots)
  }
}
