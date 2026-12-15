import { Transaction, QueryTypes } from 'sequelize'
import as2 from '../activitystreams.js'
import assert from 'node:assert'
import crypto from 'node:crypto'

const AS2_NS = 'https://www.w3.org/ns/activitystreams#'

const MS_PER_DAY = 24 * 60 * 60 * 1000

export class ActorStorage {
  #connection = null
  #formatter = null
  static #MAX_ITEMS_PER_PAGE = 256
  static #PAGE_INLINE = 0
  static #PAGE_NOT_PRESENT = -1
  static #PROFILE_PROPERTIES = [
    'fullname',
    'description',
    'icon',
    'image',
    'type'
  ]

  constructor (connection, formatter) {
    this.#connection = connection
    this.#formatter = formatter
  }

  async getActor (username, props = {}) {
    assert.ok(username)
    assert.equal(typeof username, 'string')
    const type = ('type' in props)
      ? (Array.isArray(props.type))
          ? [...props.type, 'Service']
          : [props.type, 'Service']
      : ['Service']
    // XXX: spread props first so type is not overwritten
    return await as2.import({
      ...props,
      id: this.#formatter.format({ username }),
      type,
      preferredUsername: username,
      inbox: this.#formatter.format({ username, collection: 'inbox' }),
      outbox: this.#formatter.format({ username, collection: 'outbox' }),
      followers: this.#formatter.format({ username, collection: 'followers' }),
      following: this.#formatter.format({ username, collection: 'following' }),
      liked: this.#formatter.format({ username, collection: 'liked' }),
      to: 'as:Public'
    })
  }

  async getActorById (id) {
    assert.ok(id)
    assert.equal(typeof id, 'string')
    const username = this.#formatter.getUserName(id)
    return await this.getActor(username)
  }

  async getCollection (username, property) {
    assert.ok(username)
    assert.equal(typeof username, 'string')
    assert.ok(property)
    assert.equal(typeof property, 'string')
    const [totalItems, first, createdAt, updatedAt] =
      await this.#getCollectionInfo(
        username,
        property
      )
    const props = {
      '@context': [
        'https://www.w3.org/ns/activitystreams',
        'https://w3id.org/fep/5711',
        'https://purl.archive.org/socialweb/seekitem'
      ],
      id: this.#formatter.format({ username, collection: property }),
      type: 'OrderedCollection',
      attributedTo: this.#formatter.format({ username }),
      [`${property}Of`]: this.#formatter.format({ username }),
      to: 'as:Public',
      summaryMap: {
        en: 'The ' + property + ' collection for user ' + username
      },
      totalItems,
      published: (new Date(createdAt)).toISOString(),
      updated: (new Date(updatedAt)).toISOString(),
      seekItem: this.#formatter.format({ username, collection: property, endpoint: 'seekItem' })
    }
    if (totalItems > 0) {
      if (totalItems <= ActorStorage.#MAX_ITEMS_PER_PAGE) {
        props.orderedItems = await this.#allItems(username, property)
      } else {
        props.first = this.#formatter.format({
          username,
          collection: property,
          page: first
        })
        props.last = this.#formatter.format({ username, collection: property, page: 1 })
      }
    }
    return await as2.import(props)
  }

  async getCollectionPage (username, property, page) {
    assert.ok(username)
    assert.equal(typeof username, 'string')
    assert.ok(property)
    assert.equal(typeof property, 'string')
    assert.ok(page)
    assert.equal(typeof page, 'number')
    assert.ok(page > 0)
    const [, first] = await this.#getCollectionInfo(username, property)
    if (page > first) {
      throw new Error('page out of range')
    }
    const result = await this.#connection.query(
      `SELECT item
      FROM actorcollectionpage
      WHERE username = ? AND property = ? AND page = ?
      ORDER BY createdAt DESC, item DESC
      ;`,
      { replacements: [username, property, page] })
    const orderedItems = []
    for (const row of result[0]) {
      orderedItems.push(row.item)
    }
    return await as2.import({
      id: this.#formatter.format({ username, collection: property, page }),
      type: 'OrderedCollectionPage',
      partOf: this.#formatter.format({ username, collection: property }),
      attributedTo: this.#formatter.format({ username }),
      to: 'as:Public',
      summaryMap: {
        en: `Page ${page} of the ${property} collection for user ${username}`
      },
      next: (page === 1)
        ? null
        : this.#formatter.format({ username, collection: property, page: page - 1 }),
      prev: (page === first)
        ? null
        : this.#formatter.format({ username, collection: property, page: page + 1 }),
      orderedItems
    })
  }

  async addToCollection (username, property, object) {
    assert.ok(this.#connection, 'ActorStorage not initialized')
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')

    await this.#connection.transaction(async transaction => {
      await this.#connection.query(
        `INSERT INTO actorcollection (username, property, first)
        VALUES (?, ?, 1)
        ON CONFLICT DO NOTHING
        `,
        {
          replacements: [username, property],
          transaction,
          type: QueryTypes.INSERT
        }
      )

      let rows = await this.#connection.query(
        `SELECT first FROM actorcollection
         WHERE username = ? AND property = ?` +
        ((this.#connection.getDialect() === 'postgres')
          ? ' FOR UPDATE'
          : ''),
        {
          replacements: [username, property],
          transaction,
          type: QueryTypes.SELECT
        }
      )

      const { first } = rows[0]

      rows = await this.#connection.query(
        `SELECT COUNT(*) as count FROM actorcollectionpage
         WHERE username = ? AND property = ? and page = ?`,
        {
          replacements: [username, property, first],
          transaction,
          type: QueryTypes.SELECT
        }
      )

      const { count } = rows[0]

      const page = (count >= ActorStorage.#MAX_ITEMS_PER_PAGE)
        ? first + 1
        : first

      const [, affectedRowCount] = await this.#connection.query(
        `INSERT INTO actorcollectionpage (username, property, item, page)
         VALUES (?, ?, ?, ?)
         ON CONFLICT DO NOTHING
        `,
        {
          replacements: [username, property, object.id, page],
          transaction,
          type: QueryTypes.INSERT
        }
      )

      if (affectedRowCount > 0) {
        await this.#connection.query(
          `UPDATE actorcollection
           SET totalItems = totalItems + ?,
                first = ?,
                updatedAt = CURRENT_TIMESTAMP
           WHERE username = ? AND property = ?`,
          {
            replacements: [affectedRowCount, page, username, property],
            transaction,
            type: QueryTypes.UPDATE
          }
        )
      }
    })
  }

  async removeFromCollection (username, property, object) {
    assert.ok(this.#connection, 'ActorStorage not initialized')
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')

    const opts = {}
    if (this.#connection.getDialect() === 'sqlite') {
      opts.type = Transaction.TYPES.IMMEDIATE
    }

    return await this.#connection.transaction(opts, async transaction => {
      await this.#connection.query(
        `SELECT first FROM actorcollection
         WHERE username = ? AND property = ?` +
        ((this.#connection.getDialect() === 'postgres')
          ? ' FOR UPDATE'
          : ''),
        {
          replacements: [username, property],
          transaction,
          type: QueryTypes.SELECT
        }
      )

      const affectedRowCount = await this.#connection.query(
        `DELETE FROM actorcollectionpage
         WHERE username = ? AND property = ? AND item = ?`,
        {
          replacements: [username, property, object.id],
          transaction,
          type: QueryTypes.BULKDELETE
        }
      )

      if (affectedRowCount > 0) {
        await this.#connection.query(
          `UPDATE actorcollection
           SET totalItems = totalItems - ?,
               updatedAt = CURRENT_TIMESTAMP
           WHERE username = ? AND property = ?`,
          {
            replacements: [affectedRowCount, username, property],
            transaction,
            type: QueryTypes.UPDATE
          }
        )
      }

      return affectedRowCount
    })
  }

  async * items (username, property) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')

    const result = await this.#connection.query(
      `SELECT item
      FROM actorcollectionpage
      WHERE username = ? AND property = ?
      ORDER BY page DESC, createdAt DESC, item DESC;`,
      { replacements: [username, property] }
    )
    for (const row of result[0]) {
      yield as2.import({ id: row.item })
    }
  }

  async isInCollection (username, property, object) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')
    const [result] = await this.#connection.query(
      `SELECT COUNT(*) as item_count
      FROM actorcollectionpage
      WHERE username = ? AND property = ? AND item = ?`,
      { replacements: [username, property, object.id] }
    )
    return result[0].item_count > 0
  }

  async hasPage (username, property, page) {
    const [, first] = await this.#getCollectionInfo(
      username,
      property
    )
    return page <= first
  }

  async getUsernamesWith (property, object) {
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')
    const [result] = await this.#connection.query(
      `SELECT username
      FROM actorcollectionpage
      WHERE property = ? AND item = ?`,
      { replacements: [property, object.id] }
    )
    const usernames = []
    for (const row of result) {
      usernames.push(row.username)
    }
    return usernames
  }

  async getLastActivity (username, type, object) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(type, 'type is required')
    assert.equal(typeof type, 'string', 'type must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')
    assert.ok(object.id, 'object.id is required')
    assert.equal(typeof object.id, 'string', 'object.id must be a string')

    const [result] = await this.#connection.query(
      `SELECT activity_id
      FROM lastactivity
      WHERE username = ? AND type = ? and object_id = ?`,
      { replacements: [username, this.#clearNS(type), object.id] }
    )

    return (result.length > 0)
      ? result[0].activity_id
      : null
  }

  async clearLastActivity (username, type, object) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(type, 'type is required')
    assert.equal(typeof type, 'string', 'type must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')
    assert.ok(object.id, 'object.id is required')
    assert.equal(typeof object.id, 'string', 'object.id must be a string')

    await this.#connection.query(
      `DELETE FROM lastactivity
      WHERE username = ? AND type = ? and object_id = ?`,
      { replacements: [username, this.#clearNS(type), object.id] }
    )
  }

  async setLastActivity (username, activity) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(activity, 'activity is required')
    assert.equal(typeof activity, 'object', 'activity must be an object')
    assert.ok(activity.id, 'activity.id is required')
    assert.equal(typeof activity.id, 'string', 'id must be a string')
    assert.ok(activity.type, 'activity.type is required')
    assert.equal(typeof activity.type, 'string', 'type must be a string')
    assert.ok(activity.object, 'activity.object is required')
    assert.equal(typeof activity.object, 'object', 'activity.object must be an object')
    assert.ok(activity.object.first.id, 'activity.object.id is required')
    assert.equal(typeof activity.object.first.id, 'string', 'activity.object.id must be a string')

    await this.#connection.query(
      `
        INSERT INTO lastactivity (username, type, object_id, activity_id)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (username, type, object_id) DO UPDATE
        SET activity_id = EXCLUDED.activity_id,
            updatedAt = CURRENT_TIMESTAMP
      `,
      {
        replacements: [
          username,
          this.#clearNS(activity.type),
          activity.object.first.id,
          activity.id
        ]
      }
    )
  }

  async activeUsers (days) {
    const [result] = await this.#connection.query(
      `SELECT COUNT(DISTINCT username) as active_users
      FROM actorcollectionpage
      WHERE property = 'outbox'
      AND createdat > ?;`,
      { replacements: [new Date(Date.now() - days * MS_PER_DAY)] }
    )
    if (result.length > 0) {
      const row = result[0]
      return (typeof row.active_users === 'string')
        ? parseInt(row.active_users, 10)
        : row.active_users
    } else {
      return 0
    }
  }

  async getItemPage (username, property, object) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')
    assert.ok(object, 'object is required')
    assert.equal(typeof object, 'object', 'object must be an object')

    const rows = await this.#connection.query(
      `SELECT acp.page, ac.totalItems AS totalitems
      FROM actorcollectionpage acp JOIN actorcollection ac
      ON acp.username = ac.username AND acp.property = ac.property
      WHERE acp.username = ? AND acp.property = ? AND acp.item = ?`,
      {
        replacements: [username, property, object.id],
        type: QueryTypes.SELECT
      }
    )
    return (rows.length === 0)
      ? ActorStorage.#PAGE_NOT_PRESENT
      : (rows[0].totalitems <= ActorStorage.#MAX_ITEMS_PER_PAGE)
          ? ActorStorage.#PAGE_INLINE
          : rows[0].page
  }

  async hasProfileChanged (username, properties) {
    const hashes = this.#propertiesToHashes(properties)
    const rows = await this.#connection.query(
      `SELECT property, sha256 FROM profile_hash
        WHERE username = ?
        AND property IN (?)
      `,
      {
        replacements: [
          username,
          ActorStorage.#PROFILE_PROPERTIES
        ],
        type: QueryTypes.SELECT
      }
    )
    return rows.length !== ActorStorage.#PROFILE_PROPERTIES.length ||
      rows.some(row => row.sha256 !== hashes[row.property])
  }

  async saveProfileFingerprint (username, properties) {
    assert.ok(username)
    assert.equal(typeof username, 'string')
    assert.ok(properties)
    assert.equal(typeof properties, 'object')

    await this.#connection.query(
      `DELETE FROM profile_hash
        WHERE username = ?
        AND property NOT IN (?)
      `,
      {
        replacements: [
          username,
          ActorStorage.#PROFILE_PROPERTIES
        ],
        type: QueryTypes.DELETE
      }
    )
    const hashes = this.#propertiesToHashes(properties)
    await Promise.all(
      ActorStorage.#PROFILE_PROPERTIES.map(property =>
        this.#connection.query(
          `INSERT INTO profile_hash (username, property, sha256)
          VALUES (?, ?, ?)
          ON CONFLICT (username, property)
          DO UPDATE
          SET sha256 = EXCLUDED.sha256,
              updated_at = CURRENT_TIMESTAMP
          WHERE (profile_hash.sha256 IS NULL and EXCLUDED.sha256 IS NOT NULL) OR
                (profile_hash.sha256 IS NOT NULL and EXCLUDED.sha256 IS NULL) OR
                (profile_hash.sha256 != EXCLUDED.sha256)
          `,
          {
            replacements: [
              username,
              property,
              hashes[property]
            ],
            type: QueryTypes.INSERT
          }
        )
      )
    )
  }

  async #getCollectionInfo (username, property) {
    const [result] = await this.#connection.query(
      `SELECT
        first,
        totalItems AS totalitems,
        createdAt AS createdat,
        updatedAt AS updatedat
      FROM actorcollection
      WHERE username = ? AND property = ?;`,
      { replacements: [username, property] }
    )
    if (result.length > 0) {
      const row = result[0]
      return [
        row.totalitems,
        row.first,
        row.createdat,
        row.updatedat
      ]
    } else {
      return [0, 1, null, null]
    }
  }

  async #itemCount (username, property, page) {
    assert.ok(this.#connection, 'ActorStorage not initialized')
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')
    assert.ok(page, 'page is required')
    assert.equal(typeof page, 'number', 'page must be a number')
    assert.ok(page >= 1, 'page must be greater than or equal to 1')
    const rows = await this.#connection.query(
      `SELECT COUNT(*) as item_count FROM actorcollectionpage
      WHERE username = ? AND property = ? AND page = ?`,
      { replacements: [username, property, page] }
    )
    return rows[0][0].item_count
  }

  #clearNS (type) {
    return (type.startsWith(AS2_NS))
      ? type.slice(AS2_NS.length)
      : type
  }

  async #allItems (username, property) {
    assert.ok(username, 'username is required')
    assert.equal(typeof username, 'string', 'username must be a string')
    assert.ok(property, 'property is required')
    assert.equal(typeof property, 'string', 'property must be a string')

    const rows = await this.#connection.query(
      `SELECT item
      FROM actorcollectionpage
      WHERE username = ? AND property = ?
      ORDER BY page DESC, createdAt DESC, item DESC;`,
      { replacements: [username, property], type: QueryTypes.SELECT }
    )

    return (rows.length > 0)
      ? rows.map(row => row.item)
      : []
  }

  #propertyString (value) {
    if (typeof value === 'object' && value instanceof URL) {
      return value.href
    } else if (typeof value === 'string') {
      return value
    } else {
      return String(value)
    }
  }

  #propertiesToHashes (properties) {
    const hashes = {}
    for (const property of ActorStorage.#PROFILE_PROPERTIES) {
      hashes[property] =
        (Object.hasOwn(properties, property))
          ? (properties[property] !== null)
              ? crypto.hash('sha256', this.#propertyString(properties[property]), 'hex')
              : null
          : null
    }
    return hashes
  }
}
