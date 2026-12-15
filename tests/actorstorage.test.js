import { describe, it, before, after } from 'node:test'
import assert from 'node:assert'

import { ActorStorage } from '../lib/storage/actorstorage.js'
import { UrlFormatter } from '../lib/urlformatter.js'
import as2 from '../lib/activitystreams.js'

import { createMigratedTestConnection, cleanupTestData, getTestDatabaseUrl } from './utils/db.js'

const MAX_PAGE_SIZE = 256
const concurrencyOptions = {
  skip: getTestDatabaseUrl() === 'sqlite::memory:'
    ? 'Concurrent transactions require a file or external database; set TEST_DATABASE_URL'
    : false
}
const AS2_NS = 'https://www.w3.org/ns/activitystreams#'
const LOCAL_USER = 'actorstoragetest1'
const FOLLOWERS_USER = 'actorstoragetest3'
const LIKED_USER_A = 'actorstoragetest4'
const LIKED_USER_B = 'actorstoragetest5'
const LIKED_USER_C = 'actorstoragetest6'
const LIKED_USER_D = 'actorstoragetest7'
const CUSTOM_USER = 'actorstoragetest8'
const LAST_ACTIVITY_USER = 'actorstoragetest16'
const FOLLOWING_USERS = Array.from({ length: 5 }, (_, i) => `actorstoragetest${101 + i}`)
const ACTIVE_RECENT_A = 'actorstoragetestactive1'
const ACTIVE_RECENT_B = 'actorstoragetestactive2'
const ACTIVE_OLDER = 'actorstoragetestactive3'
const ACTIVE_ANCIENT = 'actorstoragetestactive4'
const TIMESTAMP_OPERATIONS = ['add', 'remove', 'remove-last', 'remove-absent']
const TIMESTAMP_USERS = TIMESTAMP_OPERATIONS.map(operation => `actorstoragetimestamps-${operation}`)
const INLINE_USERS = [...[0, 1, MAX_PAGE_SIZE, MAX_PAGE_SIZE + 1].map(count => `actorstorageinline${count}`), 'actorstorageinlineshrink']
const SEEK_USER = 'actorstorageseekitem'
const STRESS_USERS = ['actorstoragestressadd', 'actorstoragestressremove']
const PROFILE_NEVER_SAVED = 'actorstorageprofiles1'
const PROFILE_UNCHANGED = 'actorstorageprofiles2'
const PROFILE_CHANGED = 'actorstorageprofiles3'
const PROFILE_UNRELATED = 'actorstorageprofiles4'
const PROFILE_NULL_CHANGED = 'actorstorageprofiles5'
const PROFILE_ABSENT_UNCHANGED = 'actorstorageprofiles6'
const PROFILE_TIMESTAMP = 'actorstorageprofiles7'
const TEST_USERNAMES = [
  ...STRESS_USERS,
  SEEK_USER,
  ...INLINE_USERS,
  LOCAL_USER,
  FOLLOWERS_USER,
  LIKED_USER_A,
  LIKED_USER_B,
  LIKED_USER_C,
  LIKED_USER_D,
  CUSTOM_USER,
  LAST_ACTIVITY_USER,
  PROFILE_NEVER_SAVED,
  PROFILE_UNCHANGED,
  PROFILE_CHANGED,
  PROFILE_UNRELATED,
  PROFILE_NULL_CHANGED,
  PROFILE_ABSENT_UNCHANGED,
  PROFILE_TIMESTAMP,
  ACTIVE_RECENT_A,
  ACTIVE_RECENT_B,
  ACTIVE_OLDER,
  ACTIVE_ANCIENT,
  ...TIMESTAMP_USERS,
  ...FOLLOWING_USERS
]

describe('ActorStorage', () => {
  let connection = null
  let storage = null
  let formatter = null
  let other = null
  let unfollowed = null

  before(async () => {
    connection = await createMigratedTestConnection()
    await cleanupTestData(connection, { usernames: TEST_USERNAMES })
    formatter = new UrlFormatter('https://local.actorstorage.test')
    other = await as2.import({
      id: 'https://social.actorstorage.test/user/test2',
      type: 'Person'
    })
    unfollowed = await as2.import({
      id: 'https://social.actorstorage.test/user/test3',
      type: 'Person'
    })
  })
  after(async () => {
    await cleanupTestData(connection, { usernames: TEST_USERNAMES })
    await connection.close()
  })
  it('can create an instance', () => {
    storage = new ActorStorage(connection, formatter)
    assert.ok(storage instanceof ActorStorage)
  })
  it('can initialize the storage', async () => {
  })
  it('can get an actor', async () => {
    const actor = await storage.getActor(LOCAL_USER)
    assert.ok(actor)
    assert.ok(actor.id)
    assert.ok(actor.inbox)
    assert.ok(actor.outbox)
    assert.ok(actor.followers)
    assert.ok(actor.following)
    assert.ok(actor.liked)
    assert.strictEqual(actor.get('preferredUsername').first, LOCAL_USER)
  })

  it('can get an actor by id', async () => {
    const actor = await storage.getActorById(`https://local.actorstorage.test/user/${LOCAL_USER}`)
    assert.ok(actor)
    assert.ok(actor.id)
    assert.ok(actor.inbox)
    assert.ok(actor.outbox)
    assert.ok(actor.followers)
    assert.ok(actor.following)
    assert.ok(actor.liked)
    assert.strictEqual(actor.get('preferredUsername').first, LOCAL_USER)
  })
  it('can get an empty collection', async () => {
    const collection = await storage.getCollection(LOCAL_USER, 'followers')
    assert.ok(collection)
    assert.strictEqual(collection.id, `https://local.actorstorage.test/user/${LOCAL_USER}/followers`)
    assert.strictEqual(collection.type, 'https://www.w3.org/ns/activitystreams#OrderedCollection')
    assert.strictEqual(collection.totalItems, 0)
    const exported = await collection.export({ useOriginalContext: true })
    assert.strictEqual(exported.first, undefined)
    assert.strictEqual(exported.orderedItems, undefined)
  })
  it('advertises the seekItem endpoint on an actor collection', async () => {
    const collection = await storage.getCollection(LOCAL_USER, 'followers')
    const exported = await collection.export({ useOriginalContext: true })
    assert.strictEqual(
      exported.seekItem,
      `https://local.actorstorage.test/user/${LOCAL_USER}/followers/seekItem`
    )
  })
  for (const count of [0, 1, MAX_PAGE_SIZE, MAX_PAGE_SIZE + 1]) {
    it(`exports a collection with ${count} members using the inline threshold`, async () => {
      const username = `actorstorageinline${count}`
      const ids = []
      for (let i = 0; i < count; i++) {
        const item = await as2.import({ id: `https://social.actorstorage.test/inline/${count}/${String(i).padStart(3, '0')}`, type: 'Person' })
        ids.push(item.id)
        await storage.addToCollection(username, 'followers', item)
      }
      await connection.query(
        'UPDATE actorcollectionpage SET createdAt = ? WHERE username = ? AND property = ?',
        { replacements: ['2020-01-01T00:00:00Z', username, 'followers'] }
      )
      const exported = await (await storage.getCollection(username, 'followers')).export({ useOriginalContext: true })
      assert.strictEqual(exported.totalItems, count)
      assert.strictEqual(exported.items, undefined)
      if (count > MAX_PAGE_SIZE) {
        assert.strictEqual(typeof exported.first, 'string')
        assert.strictEqual(exported.orderedItems, undefined)
      } else {
        assert.strictEqual(exported.first, undefined)
        assert.deepStrictEqual(exported.orderedItems, count === 0 ? undefined : ids.reverse())
      }
    })
  }

  it('inlines all remaining members when a paginated collection shrinks to page size', async () => {
    const username = 'actorstorageinlineshrink'
    const members = []
    for (let i = 0; i <= MAX_PAGE_SIZE; i++) {
      const member = await as2.import({ id: `https://social.actorstorage.test/shrink/${String(i).padStart(3, '0')}`, type: 'Person' })
      members.push(member)
      await storage.addToCollection(username, 'followers', member)
    }
    await connection.query(
      'UPDATE actorcollectionpage SET createdAt = ? WHERE username = ? AND property = ?',
      { replacements: ['2020-01-01T00:00:00Z', username, 'followers'] }
    )
    await storage.removeFromCollection(username, 'followers', members.shift())
    const exported = await (await storage.getCollection(username, 'followers')).export({ useOriginalContext: true })
    assert.strictEqual(exported.totalItems, MAX_PAGE_SIZE)
    assert.strictEqual(exported.first, undefined)
    assert.deepStrictEqual(exported.orderedItems, members.map(member => member.id).reverse())
  })

  it('handles 8 concurrent additions across a page boundary', concurrencyOptions, async () => {
    const owner = 'actorstoragestressadd'
    const property = 'followers'
    const members = await Promise.all(Array.from({ length: 263 }, (_, i) => as2.import({
      id: `https://social.actorstorage.test/stress/add/${i}`,
      type: 'Person'
    })))
    for (const member of members.slice(0, 255)) {
      await storage.addToCollection(owner, property, member)
    }
    const results = await Promise.allSettled(
      members.slice(255).map(member => storage.addToCollection(owner, property, member))
    )
    assert.deepStrictEqual(results.filter(result => result.status === 'rejected'), [])
    const collection = await storage.getCollection(owner, property)
    assert.strictEqual(collection.totalItems, 263)
    const seen = []
    for (const [page, expectedSize] of [[1, MAX_PAGE_SIZE], [2, 263 - MAX_PAGE_SIZE]]) {
      const exported = await (await storage.getCollectionPage(owner, property, page)).export()
      assert.strictEqual(exported.orderedItems.length, expectedSize)
      seen.push(...exported.orderedItems)
    }
    assert.deepStrictEqual(seen.sort(), members.map(member => member.id).sort())
  })

  it('handles 8 concurrent removals to an empty collection', concurrencyOptions, async () => {
    const owner = 'actorstoragestressremove'
    const property = 'followers'
    const members = await Promise.all(Array.from({ length: 8 }, (_, i) => as2.import({
      id: `https://social.actorstorage.test/stress/remove/${i}`,
      type: 'Person'
    })))
    for (const member of members) {
      await storage.addToCollection(owner, property, member)
    }
    const results = await Promise.allSettled(
      members.map(member => storage.removeFromCollection(owner, property, member))
    )
    assert.deepStrictEqual(results.filter(result => result.status === 'rejected'), [])
    const collection = await storage.getCollection(owner, property)
    assert.strictEqual(collection.totalItems, 0)
    const exported = await collection.export()
    assert.deepStrictEqual(exported.orderedItems ?? [], [])
    const page = await (await storage.getCollectionPage(owner, property, 1)).export()
    assert.deepStrictEqual(page.orderedItems ?? [], [])
  })

  describe('getItemPage()', () => {
    const owner = SEEK_USER
    const property = 'followers'
    const members = []
    let absent

    before(async () => {
      absent = await as2.import({ id: 'https://social.actorstorage.test/seekitem/absent', type: 'Person' })
      for (let i = 0; i < 2 * MAX_PAGE_SIZE + 1; i++) {
        const member = await as2.import({
          id: `https://social.actorstorage.test/seekitem/${i}`,
          type: 'Person'
        })
        members.push(member)
        await storage.addToCollection(owner, property, member)
      }
    })

    it('returns -1 for an empty collection', async () => {
      assert.strictEqual(await storage.getItemPage(owner, 'following', absent), -1)
    })

    it('returns -1 for a non-member of a paginated collection', async () => {
      assert.strictEqual(await storage.getItemPage(owner, property, absent), -1)
    })

    it('does not find a member in another collection property', async () => {
      await storage.addToCollection(owner, 'following', absent)
      assert.strictEqual(await storage.getItemPage(owner, property, absent), -1)
      assert.strictEqual(await storage.getItemPage(owner, 'following', members[0]), -1)
    })

    it('does not find a member under another owner', async () => {
      assert.strictEqual(await storage.getItemPage('actorstorageseekitemother', property, members[0]), -1)
    })

    for (const [index, page] of [[0, 1], [MAX_PAGE_SIZE - 1, 1], [MAX_PAGE_SIZE, 2], [2 * MAX_PAGE_SIZE - 1, 2], [2 * MAX_PAGE_SIZE, 3]]) {
      it(`returns page ${page} for member ${index}`, async () => {
        assert.strictEqual(await storage.getItemPage(owner, property, members[index]), page)
        const exported = await (await storage.getCollectionPage(owner, property, page)).export()
        assert.ok(exported.orderedItems.includes(members[index].id))
      })
    }

    it('matches membership by id rather than object identity', async () => {
      const reference = await as2.import({ id: members[MAX_PAGE_SIZE].id })
      assert.strictEqual(await storage.getItemPage(owner, property, reference), 2)
    })

    it('returns -1 for a removed member', async () => {
      await storage.removeFromCollection(owner, property, members[1])
      assert.strictEqual(await storage.getItemPage(owner, property, members[1]), -1)
    })

    it('returns 0 when remaining members become inline, even from later pages', async () => {
      for (const member of members.slice(2, MAX_PAGE_SIZE + 2)) {
        await storage.removeFromCollection(owner, property, member)
      }
      const exported = await (await storage.getCollection(owner, property)).export()
      assert.strictEqual(exported.totalItems, MAX_PAGE_SIZE)
      assert.strictEqual(exported.first, undefined)
      for (const member of [members[0], members[2 * MAX_PAGE_SIZE]]) {
        assert.ok(exported.orderedItems.includes(member.id))
        assert.strictEqual(await storage.getItemPage(owner, property, member), 0)
      }
      assert.strictEqual(await storage.getItemPage(owner, property, members[1]), -1)
    })

    for (const count of [1, MAX_PAGE_SIZE]) {
      it(`returns 0 for members and -1 for non-members with ${count} inline items`, async () => {
        const inlineProperty = `seek-inline-${count}`
        for (const member of members.slice(0, count)) {
          await storage.addToCollection(owner, inlineProperty, member)
        }
        assert.strictEqual(await storage.getItemPage(owner, inlineProperty, members[0]), 0)
        assert.strictEqual(await storage.getItemPage(owner, inlineProperty, members[count - 1]), 0)
        assert.strictEqual(await storage.getItemPage(owner, inlineProperty, absent), -1)
      })
    }
  })

  it('can get an empty collection page', async () => {
    const page = await storage.getCollectionPage(LOCAL_USER, 'followers', 1)
    assert.ok(page)
    assert.strictEqual(
      page.id,
      `https://local.actorstorage.test/user/${LOCAL_USER}/followers/1`
    )
    assert.strictEqual(page.type, 'https://www.w3.org/ns/activitystreams#OrderedCollectionPage')
    const exported = await page.export({ useOriginalContext: true })
    assert.strictEqual(exported.items, undefined)
    assert.deepStrictEqual(exported.orderedItems ?? [], [])
    assert.strictEqual(
      page.partOf.id,
      `https://local.actorstorage.test/user/${LOCAL_USER}/followers`
    )
    assert.ok(!page.next)
    assert.ok(!page.prev)
  })
  it('can add to a collection', async () => {
    const collection = await storage.getCollection(FOLLOWERS_USER, 'followers')
    assert.strictEqual(collection.totalItems, 0)
    await storage.addToCollection(
      FOLLOWERS_USER,
      'followers',
      other
    )
    const collection2 = await storage.getCollection(FOLLOWERS_USER, 'followers')
    assert.strictEqual(collection2.totalItems, 1)
    assert.strictEqual(collection2.get('items')?.length, 1)
    assert.strictEqual(Array.from(collection2.get('items'))[0].id, 'https://social.actorstorage.test/user/test2')
    const exported = await collection2.export({ useOriginalContext: true })
    assert.strictEqual(exported.items, undefined)
    assert.deepStrictEqual(exported.orderedItems, [other.id])
  })
  it('can remove from a collection', async () => {
    await storage.removeFromCollection(
      FOLLOWERS_USER,
      'followers',
      other
    )
    const collection2 = await storage.getCollection(FOLLOWERS_USER, 'followers')
    assert.strictEqual(collection2.totalItems, 0)
    const exported = await collection2.export({ useOriginalContext: true })
    assert.strictEqual(exported.first, undefined)
    assert.strictEqual(exported.orderedItems, undefined)
  })
  it('can add a lot of items a collection', async () => {
    for (let i = 0; i < 3 * MAX_PAGE_SIZE; i++) {
      const other = await as2.import({
        id: `https://social.actorstorage.test/user/foo/note/${i}`,
        type: 'Note',
        content: `Hello World ${i}`
      })
      await storage.addToCollection(
        LIKED_USER_A,
        'liked',
        other
      )
    }
    const collection = await storage.getCollection(LIKED_USER_A, 'liked')
    assert.strictEqual(collection.totalItems, 3 * MAX_PAGE_SIZE)
    const page = await storage.getCollectionPage(LIKED_USER_A, 'liked', 2)
    assert.strictEqual(page.get('items').length, MAX_PAGE_SIZE)
    assert.ok(page.next)
    const exported = await page.export({ useOriginalContext: true })
    assert.strictEqual(exported.items, undefined)
    assert.deepStrictEqual(exported.orderedItems, Array.from(page.get('items'), item => item.id))
  })
  it('can iterate over a collection', async () => {
    const seen = new Set()
    for await (const item of storage.items(LIKED_USER_A, 'liked')) {
      assert.ok(!(item.id in seen))
      seen.add(item.id)
    }
    assert.strictEqual(seen.size, 3 * MAX_PAGE_SIZE)
  })
  for (const operation of TIMESTAMP_OPERATIONS) {
    it(`maintains collection timestamps on ${operation}`, async () => {
      const username = `actorstoragetimestamps-${operation}`
      const oldTimestamp = '2020-01-01T00:00:00Z'
      await storage.addToCollection(username, 'followers', other)
      if (operation === 'remove') {
        await storage.addToCollection(username, 'followers', unfollowed)
      }
      await connection.query(
        'UPDATE actorcollection SET createdAt = ?, updatedAt = ? WHERE username = ? AND property = ?',
        { replacements: [oldTimestamp, oldTimestamp, username, 'followers'] }
      )
      const before = await (await storage.getCollection(username, 'followers')).export()

      if (operation === 'add') {
        await storage.addToCollection(username, 'followers', unfollowed)
      } else {
        await storage.removeFromCollection(username, 'followers', operation === 'remove-absent' ? unfollowed : other)
      }

      const after = await (await storage.getCollection(username, 'followers')).export()
      const expectedCount = operation === 'add' ? 2 : operation === 'remove-last' ? 0 : 1
      assert.strictEqual(after.totalItems, expectedCount)
      assert.strictEqual(after.first, before.first)
      assert.strictEqual(after.published, before.published)
      if (operation === 'remove-absent') {
        assert.strictEqual(after.updated, before.updated)
      } else {
        assert.ok(Date.parse(after.updated) > Date.parse(before.updated), 'updated must advance when membership changes')
      }
    })
  }
  it('can add twice and remove once from a collection', async () => {
    const other = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/200',
      type: 'Note',
      content: 'Hello World 200'
    })
    const other2 = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/201',
      type: 'Note',
      content: 'Hello World 201'
    })
    const collection = await storage.getCollection(LIKED_USER_B, 'liked')
    assert.strictEqual(collection.totalItems, 0)
    await storage.addToCollection(
      LIKED_USER_B,
      'liked',
      other
    )
    await storage.addToCollection(
      LIKED_USER_B,
      'liked',
      other2
    )
    const collection2 = await storage.getCollection(LIKED_USER_B, 'liked')
    assert.strictEqual(collection2.totalItems, 2)
    await storage.removeFromCollection(
      LIKED_USER_B,
      'liked',
      other
    )
    const collection3 = await storage.getCollection(LIKED_USER_B, 'liked')
    assert.strictEqual(collection3.totalItems, 1)
  })
  it('can check if something is in the collection', async () => {
    const other = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/300',
      type: 'Note',
      content: 'Hello World 300'
    })
    const other2 = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/301',
      type: 'Note',
      content: 'Hello World 301'
    })
    let collection = await storage.getCollection(LIKED_USER_C, 'liked')
    assert.strictEqual(collection.totalItems, 0)
    await storage.addToCollection(
      LIKED_USER_C,
      'liked',
      other
    )
    collection = await storage.getCollection(LIKED_USER_C, 'liked')
    assert.strictEqual(collection.totalItems, 1)
    assert.ok(await storage.isInCollection(
      LIKED_USER_C,
      'liked',
      other
    ))
    assert.ok(!await storage.isInCollection(
      LIKED_USER_C,
      'liked',
      other2
    ))
  })

  it('retains totalItems when we remove an absent object', async () => {
    const other = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/400',
      type: 'Note',
      content: 'Hello World 400'
    })
    const other2 = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/401',
      type: 'Note',
      content: 'Hello World 401'
    })
    const other3 = await as2.import({
      id: 'https://social.actorstorage.test/user/foo/note/402',
      type: 'Note',
      content: 'Hello World 402'
    })
    let collection = await storage.getCollection(LIKED_USER_D, 'liked')
    assert.strictEqual(collection.totalItems, 0)
    await storage.addToCollection(
      LIKED_USER_D,
      'liked',
      other
    )
    await storage.addToCollection(
      LIKED_USER_D,
      'liked',
      other2
    )
    collection = await storage.getCollection(LIKED_USER_D, 'liked')
    assert.strictEqual(collection.totalItems, 2)
    await storage.removeFromCollection(
      LIKED_USER_D,
      'liked',
      other3
    )
    collection = await storage.getCollection(LIKED_USER_D, 'liked')
    assert.strictEqual(collection.totalItems, 2)
  })
  it('can get an actor with custom properties', async () => {
    const props = {
      name: 'Test User',
      summary: 'A test user',
      type: 'Person'
    }
    const actor = await storage.getActor(CUSTOM_USER, props)
    assert.ok(actor)
    assert.ok(actor.id)
    assert.ok(actor.inbox)
    assert.ok(actor.outbox)
    assert.ok(actor.followers)
    assert.ok(actor.following)
    assert.ok(actor.liked)
    assert.strictEqual(actor.get('preferredUsername').first, CUSTOM_USER)
    assert.strictEqual(actor.name.get(), 'Test User')
    assert.strictEqual(actor.summary.get(), 'A test user')
    assert.ok(Array.isArray(actor.type))
    assert.ok(actor.type.includes(AS2_NS + 'Person'))
    assert.ok(actor.type.includes(AS2_NS + 'Service'))
  })

  it('can get all actors with an object in a collection', async () => {
    for (const username of FOLLOWING_USERS) {
      await storage.addToCollection(username, 'following', other)
    }
    const usernames = await storage.getUsernamesWith('following', other)
    assert.strictEqual(usernames.length, 5)
    for (const username of FOLLOWING_USERS) {
      assert.ok(usernames.includes(username))
    }
  })

  it('gets zero usernames when an object is in no collection', async () => {
    const usernames = await storage.getUsernamesWith('following', unfollowed)
    assert.strictEqual(usernames.length, 0)
  })

  describe('last activity', async () => {
    const username = LAST_ACTIVITY_USER
    let object, activity1, activity2

    before(async () => {
      object = await as2.import({
        id: 'https://social.actorstorage.test/note/26158',
        type: 'Note'
      })
      activity1 = await as2.import({
        id: 'https://social.actorstorage.test/like/4605',
        type: 'Like',
        object: {
          id: 'https://social.actorstorage.test/note/26158',
          type: 'Note'
        }
      })
      activity2 = await as2.import({
        id: 'https://social.actorstorage.test/like/900',
        type: 'Like',
        object: {
          id: 'https://social.actorstorage.test/note/26158',
          type: 'Note'
        }
      })
    })

    it('returns null if no activity has been set', async () => {
      const result = await storage.getLastActivity(
        username,
        'Like',
        object
      )
      assert.ok(!result)
    })

    it('can set the last activity for an object', async () => {
      await storage.setLastActivity(username, activity1)
      assert.ok(true)
    })

    it('can get the last activity for an object', async () => {
      const result = await storage.getLastActivity(
        username,
        'Like',
        object
      )
      assert.strictEqual(result, activity1.id)
    })

    it('can overwrite the last activity for an object', async () => {
      await storage.setLastActivity(username, activity2)
      assert.ok(true)
      const result = await storage.getLastActivity(
        username,
        'Like',
        object
      )
      assert.strictEqual(result, activity2.id)
    })

    it('can clear the last activity for an object', async () => {
      await storage.clearLastActivity(username, 'Like', object)
      assert.ok(true)
    })

    it('returns null if the last activity has been cleared', async () => {
      const result = await storage.getLastActivity(
        username,
        'Like',
        object
      )
      assert.ok(!result)
    })
  })

  describe('profile fingerprints', async () => {
    const properties = {
      fullname: 'Profile Test Bot',
      description: 'A bot for profile fingerprint tests',
      icon: new URL('file:///tmp/profile-test-icon.png'),
      image: new URL('file:///tmp/profile-test-image.png'),
      type: 'Service'
    }

    it('reports changes when the profile has never been saved', async () => {
      const changed = await storage.hasProfileChanged(PROFILE_NEVER_SAVED, properties)
      assert.strictEqual(changed, true)
    })

    it('reports no changes after saving the same profile', async () => {
      await storage.saveProfileFingerprint(PROFILE_UNCHANGED, properties)
      const changed = await storage.hasProfileChanged(PROFILE_UNCHANGED, properties)
      assert.strictEqual(changed, false)
    })

    it('reports changes when some properties differ from the saved profile', async () => {
      await storage.saveProfileFingerprint(PROFILE_CHANGED, properties)
      const changed = await storage.hasProfileChanged(PROFILE_CHANGED, {
        ...properties,
        fullname: 'A Completely Different Name',
        icon: new URL('file:///tmp/profile-test-icon-v2.png')
      })
      assert.strictEqual(changed, true)
    })

    it('reports no changes when only unrelated properties differ from the saved profile', async () => {
      await storage.saveProfileFingerprint(PROFILE_UNRELATED, properties)
      const changed = await storage.hasProfileChanged(PROFILE_UNRELATED, {
        ...properties,
        unrelated: 'ignored'
      })
      assert.strictEqual(changed, false)
    })

    it('reports changes when a saved property is replaced with null', async () => {
      await storage.saveProfileFingerprint(PROFILE_NULL_CHANGED, properties)
      const changed = await storage.hasProfileChanged(PROFILE_NULL_CHANGED, {
        ...properties,
        icon: null
      })
      assert.strictEqual(changed, true)
    })

    it('reports no changes when a null property becomes absent', async () => {
      await storage.saveProfileFingerprint(PROFILE_ABSENT_UNCHANGED, {
        ...properties,
        icon: null
      })
      const absent = { ...properties }
      delete absent.icon
      const changed = await storage.hasProfileChanged(PROFILE_ABSENT_UNCHANGED, absent)
      assert.strictEqual(changed, false)
    })

    const readUpdatedAt = async () => {
      const [rows] = await connection.query(
        'SELECT property, updated_at FROM profile_hash WHERE username = ?',
        { replacements: [PROFILE_TIMESTAMP] }
      )
      return Object.fromEntries(rows.map(row => [row.property, row.updated_at]))
    }

    it('does not update timestamps when the same profile is saved again', async () => {
      await storage.saveProfileFingerprint(PROFILE_TIMESTAMP, properties)
      const before = await readUpdatedAt()
      assert.deepStrictEqual(Object.keys(before).sort(), Object.keys(properties).sort())
      await storage.saveProfileFingerprint(PROFILE_TIMESTAMP, properties)
      assert.deepStrictEqual(await readUpdatedAt(), before)
    })

    it('updates timestamps when a profile property changes', async () => {
      await storage.saveProfileFingerprint(PROFILE_TIMESTAMP, properties)
      await connection.query(
        'UPDATE profile_hash SET updated_at = ? WHERE username = ?',
        { replacements: ['2020-01-01 00:00:00', PROFILE_TIMESTAMP] }
      )
      const stale = await readUpdatedAt()
      await storage.saveProfileFingerprint(PROFILE_TIMESTAMP, {
        ...properties,
        fullname: 'A Renamed Bot'
      })
      const after = await readUpdatedAt()
      assert.ok(new Date(after.fullname).getTime() > new Date(stale.fullname).getTime())
      assert.strictEqual(new Date(after.description).getTime(), new Date(stale.description).getTime())
      assert.strictEqual(new Date(after.icon).getTime(), new Date(stale.icon).getTime())
    })
  })

  describe('activeUsers', async () => {
    let baseline30 = null
    let baseline180 = null

    it('returns a non-negative integer for 30 days', async () => {
      baseline30 = await storage.activeUsers(30)
      assert.strictEqual(typeof baseline30, 'number')
      assert.ok(Number.isInteger(baseline30))
      assert.ok(baseline30 >= 0)
    })

    it('returns a non-negative integer for 180 days', async () => {
      baseline180 = await storage.activeUsers(180)
      assert.strictEqual(typeof baseline180, 'number')
      assert.ok(Number.isInteger(baseline180))
      assert.ok(baseline180 >= 0)
    })

    it('180-day count is greater than or equal to 30-day count', async () => {
      assert.ok(baseline180 >= baseline30)
    })

    it('counts users with recent outbox entries within 30 days', async () => {
      const before = await storage.activeUsers(30)
      const object = await as2.import({
        id: `https://social.actorstorage.test/user/${ACTIVE_RECENT_A}/note/1`,
        type: 'Note',
        content: 'fresh note'
      })
      await storage.addToCollection(ACTIVE_RECENT_A, 'outbox', object)
      const after = await storage.activeUsers(30)
      assert.strictEqual(after, before + 1)
    })

    it('does not count users whose only outbox entry is older than the window', async () => {
      const object = await as2.import({
        id: `https://social.actorstorage.test/user/${ACTIVE_OLDER}/note/1`,
        type: 'Note',
        content: 'older note'
      })
      await storage.addToCollection(ACTIVE_OLDER, 'outbox', object)
      const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
      await connection.query(
        'UPDATE actorcollectionpage SET createdat = ? WHERE username = ? AND property = \'outbox\'',
        { replacements: [sixtyDaysAgo, ACTIVE_OLDER] }
      )
      const count30 = await storage.activeUsers(30)
      const count180 = await storage.activeUsers(180)
      assert.ok(count180 > count30, `expected 180d (${count180}) > 30d (${count30})`)
    })

    it('does not count users whose only outbox entry is older than 180 days', async () => {
      const object = await as2.import({
        id: `https://social.actorstorage.test/user/${ACTIVE_ANCIENT}/note/1`,
        type: 'Note',
        content: 'ancient note'
      })
      await storage.addToCollection(ACTIVE_ANCIENT, 'outbox', object)
      const twoHundredDaysAgo = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000)
      await connection.query(
        'UPDATE actorcollectionpage SET createdat = ? WHERE username = ? AND property = \'outbox\'',
        { replacements: [twoHundredDaysAgo, ACTIVE_ANCIENT] }
      )
      const before = await storage.activeUsers(180)
      const object2 = await as2.import({
        id: `https://social.actorstorage.test/user/${ACTIVE_RECENT_B}/note/1`,
        type: 'Note',
        content: 'recent note'
      })
      await storage.addToCollection(ACTIVE_RECENT_B, 'outbox', object2)
      const after = await storage.activeUsers(180)
      assert.strictEqual(after, before + 1, 'expected delta of 1 (the recent user); ancient user should not be counted')
    })
  })
})
