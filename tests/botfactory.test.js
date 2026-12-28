import { describe, it } from 'node:test'
import assert from 'node:assert'

import as2 from '../lib/activitystreams.js'
import BotFactory from '../lib/botfactory.js'

class PublicBotFactory extends BotFactory {
  get handlesPublic () {
    return true
  }
}

async function makePublicActivity () {
  return as2.import({
    id: 'https://sender.example/activities/1',
    type: 'Activity',
    actor: 'https://sender.example/user/poster',
    to: 'as:Public'
  })
}

describe('BotFactory interface', () => {
  it('does not handle public activities by default', () => {
    const factory = new BotFactory()
    assert.strictEqual(factory.handlesPublic, false)
  })

  it('rejects onPublic when the factory has not opted in', async () => {
    const factory = new BotFactory()
    const activity = await makePublicActivity()
    await assert.rejects(factory.onPublic(activity), /handlesPublic/)
  })

  it('allows onPublic when the factory opts in', async () => {
    const factory = new PublicBotFactory()
    const activity = await makePublicActivity()
    await assert.doesNotReject(factory.onPublic(activity))
  })
})
