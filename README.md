# activitypub.bot

<!-- markdownlint-configure-file { "MD024": { "siblings_only": true } } -->

An ActivityPub server-side bot framework

activitypub.bot is a [social bot](https://en.wikipedia.org/wiki/Social_bot)
server
which helps developers create and deploy semi-autonomous actors on the
[ActivityPub](https://activitypub.rocks/) network. Unlike general-purpose social
networking servers, the bot software does not use a remote API like the
ActivityPub API or the Mastodon API. Instead, the bot software runs inside the
server, using an in-process API.

activitypub.bot was originally developed as sample code for [ActivityPub:
Programming for the Social Web](https://evanp.me/activitypub-book/) (2024) from
O'Reilly Media.

## Table of Contents

- [Security](#security)
- [Background](#background)
- [Install](#install)
- [Usage](#usage)
- [API](#api)
- [Contributing](#contributing)
- [License](#license)

## Security

Please use the form at
[https://github.com/evanp/activitypub-bot/security](https://github.com/evanp/activitypub-bot/security)
to report a vulnerability privately.

## Background

[Mastodon](https://joinmastodon.org/) and other ActivityPub servers implement
bots using their API. This requires having a separate deployment for the API
client, either as a long-running process, a cron job, or some other
implementation.

This server, instead, deploys the bot code inside the server process. This
simplifies the interactions between the bot and the server, with the downside
that deploying a new bot requires re-deploying the server.

## Install

The easiest way to install this server is using [Helm](https://helm.sh). See the
[evanp/activitypub-bot-chart](https://github.com/evanp/activitypub-bot-chart)
for instructions.

There is also a Docker image at
[ghcr.io/evanp/activitypub-bot](https://ghcr.io/evanp/activitypub-bot).

It's also an [npm](https://npmjs.org/) package,
[@evanp/activitypub-bot](https://www.npmjs.com/package/@evanp/activitypub-bot).

## Usage

The server works as an ActivityPub server; bots appear as ActivityPub "actors".

You can run it using `npx activitypub-bot`.

### Command-line arguments

The program can be configured with command-line arguments.

```sh
Usage: activitypub-bot [options]

Options:
  --database-url <url>        Database connection URL
  --origin <url>              Public origin URL for the server
  --port <number>             Port to listen on
  --bots-config-file <path>   Path to bots config module
  --log-level <level>         Log level (e.g., info, debug)
  --delivery <number>         Number of background delivery workers
  --distribution <number>     Number of background distribution workers
  --fanout <number>           Number of background fanout workers
  --intake <number>           Number of background intake workers
  --fanout-public <number>    Number of background public fanout workers
  --deliver-public <number>   Number of background public delivery workers
  --index-file <path>         HTML page to show at root path
  --profile-file <path>       HTML page to show for bot profiles
  --allow-private             Flag to allow private network requests
  --redis-url <url>           Redis connection URL for rate limiting
  --trust-proxy <value>       Express 'trust proxy' setting (e.g. "1", "loopback", "true")
  --domain-block-list <value> Filename of blocklist CSV
  -h, --help                  Show this help
```

For all six worker pools, the command-line flag overrides the environment
variable even when the flag is set to `0`. A worker count of `0` disables
that pool in this process. Jobs still enter the queue and will accumulate
unless another process connected to the same database runs that pool.

#### --database-url

A [sequelize](https://sequelize.org) database URI for storing the server data.
The default is 'sqlite::memory', which will store data in memory and lose the
data when the process shuts down; you probably don't want that. The server comes
with Postgres, MySQL, and SQLite libraries; you might need to install libraries
if you're using some other dialect.

The URI format varies by database backend; see
[Postgres](https://www.postgresql.org/docs/current/libpq-connect.html),
[MySQL](https://dev.mysql.com/doc/refman/8.0/en/connecting-using-uri-or-key-value-pairs.html),
or [SQLite](https://sqlite.org/uri.html).

The server creates and alters tables at runtime; whatever user you use to
connect should have rights to do those things.

If unspecified, the server uses the environment variable `DATABASE_URL`.

#### --origin

The [origin](https://developer.mozilla.org/en-US/docs/Web/API/URL/origin)
(protocol + hostname) for the server. This will only be used for formatting IDs,
not for running the server. Use this if you're running the server
behind a load balancer or inside a Kubernetes cluster.

Falls back to the `ORIGIN` environment variable. The default is
`https://activitypubbot.test`, which doesn't work and probably isn't what you
want.

#### --port

The [port](https://en.wikipedia.org/wiki/Port_(computer_networking)) number to
listen on. This is only used for connection; URLs are created using
[--origin](#--origin). Must be an integer number between 1 and 65535; the
default is 9000.

Falls back to the `PORT` environment variable.

#### --log-level

The minimum [pino](https://getpino.io) [log
level](https://getpino.io/#/docs/api?id=logger-level) to output. This can be
`trace`, `debug`, `info`, `warn`, `error`, `fatal`, or `silent`. Whatever the
log level is, messages with
lower log levels won't appear in the logs. For example, if the log level is
`info`, debug and trace log messages will be silently dropped. `silent` turns
off logging altogether.

Falls back to `LOG_LEVEL` environment variable. The default is `info` (or
`silent` when running unit tests).

#### --bots-config-file

The path to the [config file](#config-file) for this server, which defines the
usernames and code for the bots for this server.

Falls back to `BOTS_CONFIG_FILE` environment variable. The default is to use the
shipped default bot config file, which defines an [OKBot](#okbot) named `ok` and
a [DoNothingBot](#donothingbot) named `null`.

#### --delivery

The number of workers that handle activities addressed to individual local
bots and add them to each bot's inbox. Use `--deliver-public` to control
how many workers call `onPublic()`.

Falls back to the `DELIVERY` environment variable. Default is 2.

#### --distribution

The number of background distribution workers to run for this server.  These
workers distribute bot activities to followers and other recipients on remote
servers.  If it's taking a while for bot activities to get to their recipients,
increase this number.

Falls back to the `DISTRIBUTION` environment variable. Default is 8.

#### --fanout

The number of background fanout workers to run for this server. These workers
resolve the recipients for bot activities — expanding follower collections and
other addressing — and enqueue individual delivery jobs. If activities are slow
to reach recipients, increase this number.

Falls back to the `FANOUT` environment variable. Default is 4.

#### --intake

The number of background intake workers to run for this server. These workers
accept activities arriving at the shared inbox and route them to the appropriate
local bots. If shared-inbox processing is a bottleneck, increase this number.

Falls back to the `INTAKE` environment variable. Default is 2.

#### --fanout-public

The number of workers that fan out public activities. For each activity, a
worker queues one delivery for each configured bot or factory whose
`handlesPublic` getter returns `true`.

Falls back to the `FANOUT_PUBLIC` environment variable. Default is 1.
When calling `makeApp()` directly, set `fanoutPublicWorkerCount`.

#### --deliver-public

The number of workers that call `onPublic(activity)` on bots and factories.
Both the actor inbox and the shared inbox can return HTTP 202 before these
handlers finish.

Falls back to the `DELIVER_PUBLIC` environment variable. Default is 2.
When calling `makeApp()` directly, set `deliverPublicWorkerCount`.

#### --index-file

Path to the HTML file to show for the home page of your server. The
activitypub.bot server doesn't support any other files, so any images or CSS
stylesheets or JavaScript in this page have to be hosted elsewhere. Or just skip
them!

Falls back to the `INDEX_FILE` environment variable. The default index file is
in `web/index.html` and just says that this is an activitypub.bot server with a
link to the GitHub repo.

#### --profile-file

Path to the HTML file to show for bot profile pages. Like `--index-file`, any
external assets must be hosted elsewhere.

Falls back to the `PROFILE_FILE` environment variable. The default profile file
is in `web/profile.html`.

#### --allow-private

Boolean flag. When set, the server will make outbound HTTP requests to private
IP addresses (loopback, link-local, private, unique-local). By default these are
blocked by `SafeAgent` to protect against SSRF. Enable this only when you need
to reach ActivityPub peers on your local network or container network — for
example, during development or integration testing.

Falls back to the `ALLOW_PRIVATE` environment variable. Default is `false`.

#### --redis-url

Redis connection URL used to back the rate-limit store. If unset, rate-limit
counters live in memory, which is fine for a single-process deployment but loses
state on restart and doesn't coordinate across multiple instances. Provide a
Redis URL to share limits across processes.

Falls back to the `REDIS_URL` environment variable. Default is unset (in-memory
limiter).

#### --trust-proxy

Express [`trust proxy`](https://expressjs.com/en/guide/behind-proxies.html)
setting. Needed when the server runs behind a reverse proxy or load balancer so
that `req.ip`, rate limiting, and logged client IPs reflect the real client
rather than the proxy. Numeric values are parsed as a hop count (`1` means trust
one hop), boolean-like values (`true`, `false`) toggle trust on or off, and any
other value is passed through as a string (e.g. `"loopback"`, or a specific IP
or CIDR range).

Falls back to the `TRUST_PROXY` environment variable. Default is unset (Express
default, no proxy trust).

### Config file

The config file defines the bots provided by this server.

The config file is implemented as a JavaScript module. It should export a single
object mapping a string name for the bot to an instance of a class that
implements the [Bot](#bot) or [BotFactory](#botfactory) interface.

For example, the default config file declares two bot accounts: an
[OKBot](#okbot) named `ok` and a [DoNothingBot](#donothingbot) named `null`.

```js
import DoNothingBot from '../lib/bots/donothing.js'
import OKBot from '../lib/bots/ok.js'

export default {
  ok: new OKBot('ok'),
  null: new DoNothingBot('null')
}
```

For another example, the `ProvinceBotFactory` defines bots for all the Canadian
provinces and territories ('ab' for Alberta, 'bc' for British Columbia, and so
on). The special `*` value is used for identifying a bot factory (only one
allowed per server). Named bots will be identified first, and the bot factory
will be used as a fallback.

```js
import ProvinceBotFactory from './provincebotfactory.js'
import DoNothingBot from '../../lib/bots/donothing.js'

export default {
  'other', new DoNothingBot('other')
  '*', new ProvinceBotFactory()
}
```

The bot name that matches the domain of the server is reserved for server
activities (usually fetching remote objects that require a signature). If you
use the domain name in the bot config, it will be silently overwritten. The
domain name will also not be provided to the wildcard bot factory, if defined.

### Pre-installed bot classes

The following bot classes are pre-installed with the server.

#### OKBot

An *OKBot* instance replies when mentioned, using "OK" as the default
response. The shipped `ok` bot replies with "OK" and has the fullname "ok bot".
Each message receives at most one reply. When the author's WebFinger handle is
available, the reply starts with a mention of that author.

The constructor accepts a username and an optional options object:

<!-- markdownlint-disable MD013 -- Table rows cannot be soft-wrapped. -->

| Option | Behavior | Default |
| --- | --- | --- |
| `content` | A response string or a nonempty array of response strings. An array selects one response at random for each new mention; a string behaves like a one-element array. | `"OK"`. |
| `language` | A BCP 47 language tag, such as `fr` or `fr-CA`, for the outgoing Note's content. | Untagged. |
| `fullname` | The bot's display name. | The username followed by " bot". |
| `description` | The bot's profile description. | See below. |

<!-- markdownlint-enable MD013 -->

With default content or a configured string, the default description is
`A bot that says "<response>" when mentioned.` With a configured array,
including a one-element array, it is
`A bot that says random things when mentioned.` An explicit description
overrides either default. With no configured content, the description is
`A bot that says "OK" when mentioned.`

Outgoing Notes always include rendered HTML in `content`. When `language` is
supplied, they also include the same HTML in `contentMap` under that language
tag. Language keys are normalized to lowercase, so `fr-CA` is published as
`fr-ca`.

For a Magic 8-Ball-style bot, configure `content` with an array of answers such
as "Yes", "No", and "Ask again later", and set `fullname` to "Magic 8-Ball".
Other options supported by [Bot](#bot), such as `icon` and `image`, can also be
supplied.

#### DoNothingBot

A *DoNothingBot* instance will only do default stuff, like accepting follows.

#### LoggingBot

A *LoggingBot* behaves like `DoNothingBot` but logs each `Bot` interface
callback it receives (`onPublic`, `onFollow`, `onMention`, etc.) at `debug`
level. Useful as a smoke-test bot to confirm that activities are being
delivered to local bots; silent in production unless log level is lowered.

#### FollowBackBot

A *FollowBackBot* will follow back anyone who follows it. Useful for collecting
public information.

#### MastodonRelayClientBot

A *MastodonRelayClientBot* can be the client of one or more Mastodon-style
relays. Its `relay` option accepts either a single actor URL as a string or
an array of actor URLs; the bot sends a Mastodon-style `Follow`
(`object: https://www.w3.org/ns/activitystreams#Public`) to each during
`initializeNetwork()`. To unsubscribe from a relay, remove it from the array
and restart the server. The bot compares the new config with its current
`following` collection and sends an `Undo`/`Follow` for each removed relay. It also
advertises `Application` actor type, which Mastodon-style relay software
(e.g. Pleroma-Relay) requires from subscribers.

#### MastodonRelayServerBot

A *MastodonRelayServerBot* will act as a relay server for remote Mastodon
servers.

#### LitePubRelayClientBot

A *LitePubRelayClientBot* can be the client of a LitePub (Pleroma) relay.

#### LitePubRelayServerBot

A *LitePubRelayServerBot* will act as a relay server for remote Pleroma servers
and other LitePub-relay-compliant servers.

#### GroupBot

A *GroupBot* is a simple [FEP
1b12](https://codeberg.org/fediverse/fep/src/branch/main/fep/1b12/fep-1b12.md)-compatible
group object. When mentioned, it will boost the mentioning object to all its
followers.

### Pre-installed factory classes

A [BotFactory](#botfactory) lets you create a whole class of bots that are
magically created as needed.

#### GroupBotFactory

This factory class lets you add a lot of groups at once. Just include this line
in your bot config:

```javascript
   '*': new GroupBotFactory()
```

Any bot names that don't match one of the other lines in the bot config will be
passed to the group bot factory.

## API

Custom bots can implement the [Bot](#bot) interface, which is easiest if you
inherit from the `Bot` class.

Alternatively, you can implement a whole class of bots with the
[BotFactory](#botfactory) interface, inheriting from the `BotFactory` class.

Bots will receive a [BotContext](#botcontext) object at initialization. The
BotContext is the main way to access data or execute activities.

It's important to remember that the bot may run on many different physical
machines in a multi-server deployment. Don't keep volatile state for the bot in
memory; it will get out of sync between servers, and will be lost between server
restarts. Instead, use the `getData()`/`setData()` (see below) interfaces to
save named data items into the database.

### Bot

The Bot interface has the following methods.

#### constructor (username, options)

The constructor; receives the `username` and an optional `options` object.
Defer setup that needs a context to `initialize()`, and startup network work to
`initializeNetwork()`. The default implementation stores the username and the
following options:

- `fullname` — display name for the bot. Default: `'Bot'`.
- `description` — bio text for the bot. Default: `'Default bot'`.
- `icon` — URL string for the bot's avatar image. Default: `null`.
- `image` — URL string for the bot's header/banner image. Default: `null`.
- `checkSignature` — whether to require valid HTTP signatures on incoming
  activities. Default: `true`.

#### async initialize (context)

Initializes the bot with the given [BotContext](#botcontext). The default
implementation checks that the context's `botId` matches the bot's username
and stores the context for later use through `this._context`. Overrides should
call `await super.initialize(context)`.

Use this method for local setup. Configured bots are initialized before the
HTTP server starts listening; defer remote requests and startup activities
such as following or unfollowing actors to `initializeNetwork()`.

#### async initializeNetwork ()

Initializes the bot's network interactions. The CLI calls this hook after the
HTTP server starts listening and background workers have started, so the
server can answer requests for its signing keys during remote interactions.

Use this hook to fetch remote actors, reconcile follows, or subscribe to
relays. It receives no arguments; the context is already available through
`this._context`. The default implementation does nothing.

The CLI awaits network initialization for each configured bot and factory
sequentially. The hook runs again on server restarts, so implementations should
account for existing stored state.

#### get fullname ()

A
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for the full name of the bot.

#### get description ()

A
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for the bio of the bot.

#### get icon ()

A
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for the avatar image URL of the bot. Returns `null` if not set.

#### get image ()

A
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for the header/banner image URL of the bot. Returns `null` if not set.

#### get checkSignature ()

A
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for whether the bot requires valid HTTP signatures on incoming activities.

#### get username ()

A
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for the username of the bot. Should match the constructor argument.

#### get type ()

A getter for the type of the bot. This should be an Activity Streams 2.0 object
type;
the default is `Service`.

#### get handlesPublic ()

This boolean getter declares whether the bot handles public activities. It
defaults to `false`. To opt in, implement `onPublic(activity)` and override
the getter to return `true`. If your bot already implements `onPublic`, add
`get handlesPublic () { return true }` to the class.

#### get _context ()

A protected
[getter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/get)
for the context of the bot. (The default implementation stashes the context in a
private variable, so this protected
getter is needed to retrieve it.)

#### async onMention (object, activity)

Called when the bot is mentioned in an incoming object. Can be used to implement
conversational interfaces. `object` is the object of a `Create` activity, like a
`Note`, that mentions the bot; it's represented in
[activitystrea.ms](#activitystreams) format. `activity` is the activity itself.

#### async onFollow (actor, activity)

Called when the bot is followed by another actor. The first argument is the
actor, and the second is the `Follow` activity itself. This method is called
after the acceptance has been sent and the new
follower has been added to the `followers` collection.

#### async onUndoFollow (actor, undoActivity, followActivity)

Called when the bot is unfollowed by another actor. The first argument is the
actor, the second is the `Undo` activity, and the third is the `Follow`
activity. This method is called after the `followers` and/or `pendingFollowers`
collections have been updated.

#### async onLike (object, activity)

Called when one of the bot's objects is liked by another actor. The first
argument is the object, and the second is the `Like` activity itself. This
method is called after the like has been added to the
`likes` collection.

#### async onPublic (activity)

A background worker calls this method for public activities received through
an actor inbox or the shared inbox, or forwarded by `BotContext.fanoutPublic()`.
The default implementation throws an error if `this.handlesPublic` is false.

#### async onAnnounce (object, activity)

Called when one of the bot's objects is shared by another actor. The first
argument is the object, and the second is the `Announce` activity itself. This
method is called after the activity has been added to the `shares` collection.

#### async actorOK (actorId, activity)

Lets the bot override the default check for matching the actor who sent an
activity with the
actor who did the activity. Usually, these need to be the same, but for some
sub-protocols, like
relays, it can be different. `actorId` is the id of the actor who delivered the
activity. Returns a boolean saying whether the actor is OK.

#### async handleActivity (activity)

Runs *before* default handling for an activity. This is a chance to do
non-standard handling
for activities. Boolean return; truthy return means that the bot has already
handled the
activity and standard handling should be skipped. The activity will still be
delivered to inboxes. Use with caution!

### BotFactory

The BotFactory interface lets you have a lot of bots that act in a similar way
without declaring them explicitly in the bots config file.

#### async initialize (context)

Initializes the factory with a shared [BotContext](#botcontext). The default
implementation stores it for later use through `this._context`. Overrides
should call `await super.initialize(context)`.

Use this method for local setup before the HTTP server starts listening. Defer
startup network work to `initializeNetwork()`.

#### async initializeNetwork ()

Initializes the factory's network interactions after the HTTP server starts
listening and background workers have started. The CLI awaits this hook along
with the configured bots' network hooks. It receives no arguments and can use
`this._context`; the default implementation does nothing.

This hook applies to the configured factory itself. The server does not
automatically call `initializeNetwork()` on bots returned by `create()`; the
factory is responsible for any network setup those bots need.

#### get handlesPublic ()

This boolean getter defaults to `false`. To receive public activities, implement
`onPublic(activity)` on the factory and add
`get handlesPublic () { return true }` to the factory class. The factory must
opt in even if the bots it creates already handle public activities.

#### get _context ()

A protected getter for the context stored by `initialize()`. Use
`await this._context.duplicate(username)` to obtain a context scoped to a bot
created by the factory.

#### async canCreate (username)

Can this factory create a bot with this username? Boolean response. For example,
the `ProvinceBotFactory` checks that there is a matching 2-letter province code
for the username.

#### async create (username)

Create a bot with this username and return it. The bot must implement the
[Bot](#bot) interface. Use a context scoped to that username, and await
`bot.initialize(context)` followed by `context.syncProfile(bot)` before
returning the bot.

#### async onPublic (activity)

A background worker calls this method on the factory itself for public
activities received through an actor inbox or the shared inbox, or forwarded
by `BotContext.fanoutPublic()`. Public fanout does not call `create()` for
individual usernames. The default implementation throws an error if
`this.handlesPublic` is false.

### BotContext

This is the bot's control panel for working with the rest of the server.

#### get botId ()

Returns the username of the bot this context was created for.

#### get logger ()

A [pino](https://getpino.io/) [Logger](https://getpino.io/#/docs/api?id=logger)
instance to use for logging messages.

#### async setData (key, value)

There's a simple key-value data store for bots to keep private data. `key` must
be a string (max 512 characters); `value` is any JavaScript value that can be
serialized as JSON using
[JSON.stringify()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify).

#### async getData (key)

Returns the data previously stored for this key. If it doesn't exist, throws a
`NoSuchValueError`. Use `hasData(key)` to check for existence.

#### async deleteData (key)

Deletes the data stored for this key. There's no backup; it's just gone.

#### async hasData (key)

Checks to see if any data has been previously stored with this key; returns a
boolean.

#### async duplicate (username)

Returns a new `BotContext` identical to this one but scoped to the given
`username`. Used by `BotFactory` implementations to produce a per-bot context
from a shared template without re-wiring the underlying storage, client, and
formatter.

#### async getObject (id)

Given an [ActivityPub object
identifier](https://www.w3.org/TR/activitypub/#obj-id), returns an
[activitystrea.ms](#activitystreams) object.

<!-- markdownlint-disable-next-line MD013 -- Preserve the API signature. -->
#### async sendNote (content, { to, cc, bto, bcc, audience, inReplyTo, thread, context, conversation })

Sends an Activity Streams `Note` with the given `content`. The content will be
converted to HTML safely, and transformed according to social microtext rules:

- `@username@server.example`: transformed into a link to a user, and a `Mention`
- `#hashtag`: transformed into a hashtag link, and a `Hashtag` is added to the
  Note object
- `https://example.com/` : transformed into a link

The optional additional parameters are strings used for ActivityPub properties
of the object:

- `to`, `cc`, `bto`, `bcc`, `audience`: addressing properties
- `inReplyTo`: the object the note is in reply to
- `thread`, `context`, `conversation`: the thread the object is in

#### async sendReply (content, object)

A shortcut for sending a reply with `content` to the `object`. Extracts and
configures the right addressing properties and threading properties from
`object`, and passes them to `sendNote()`.

#### async updateNote (note, content)

Updates a previously-sent `Note` with new `content`. Re-runs the microtext
transformation, stores the updated object, and sends an `Update` activity to the
original addressees.

#### async deleteNote (note)

Deletes a previously-sent `Note`. Replaces the stored object with a `Tombstone`
and sends a `Delete` activity to the original addressees.

#### async likeObject (obj)

Sends a `Like` activity for the passed-in object in
[activitystrea.ms](#activitystreams) form.

#### async unlikeObject (obj)

Sends an `Undo`/`Like` activity for the passed-in object in
[activitystrea.ms](#activitystreams) form which was previously liked.

#### async announceObject (obj, actors = null)

Sends an `Announce` activity for the passed-in object in
[activitystrea.ms](#activitystreams) form. If `actors` is `null` (the default),
the `Announce` is addressed to the bot's followers. Otherwise, pass an array of
actor IDs (or actor objects) to address the `Announce` to a specific set of
recipients — useful for relay-style re-Announce.

#### async unannounceObject (obj)

Sends an `Undo`/`Announce` activity for the passed-in object. The addressees
match the `Announce` activity being undone.

#### async followActor (actor)

Sends a `Follow` activity for the passed-in actor in
[activitystrea.ms](#activitystreams) form.

#### async unfollowActor (actor)

Sends an `Undo`/`Follow` activity for the passed-in actor in
[activitystrea.ms](#activitystreams) form.

#### async blockActor (actor)

Sends a `Block` activity for the passed-in actor in
[activitystrea.ms](#activitystreams) form.

#### async unblockActor (actor)

Sends an `Undo`/`Block` activity for the passed-in actor in
[activitystrea.ms](#activitystreams) form.

#### async doActivity (data, distribute = true)

Sends an arbitrary activity object out into the network. This requires some
care! `id`, `actor`, and timestamps will be added automatically. `distribute`
flag is for sensitive activities that shouldn't be distributed to anyone.

#### async toActorId (webfinger)

Gets the `id` of the [ActivityPub
Actor](https://www.w3.org/TR/activitypub/#actors) with the given
[WebFinger](https://en.wikipedia.org/wiki/WebFinger) identity.

Accepts a bare account identifier such as `megabot@social.example` or an
`acct:` URI such as `acct:megabot@social.example`. A leading `acct:` is always
treated as a scheme prefix and removed before resolution. Both forms resolve
local addresses directly to the bot's actor URL without an HTTP request;
remote addresses use WebFinger discovery.

#### async toWebfinger (actorId)

Gets the [WebFinger](https://en.wikipedia.org/wiki/WebFinger) identity of the
[ActivityPub Actor](https://www.w3.org/TR/activitypub/#actors) with the given
`id`.

#### getFollowersId ()

Returns the URL of this bot's `followers` collection. Synchronous.

#### async isFollower (obj)

Returns `true` if `obj` (an actor object in [activitystrea.ms](#activitystreams)
form, or anything with an `id`) is in this bot's `followers` collection.

#### async isFollowing (obj)

Returns `true` if `obj` is in this bot's `following` collection.

#### async isPendingFollowing (obj)

Returns `true` if this bot has sent a `Follow` to `obj` that has not yet been
accepted or rejected.

#### async \* followers ()

Async generator that yields each actor in this bot's `followers` collection, one
at a time, across collection pages.

#### async \* following ()

Async generator that yields each actor in this bot's `following` collection, one
at a time, across collection pages.

#### isLocal (url)

Returns `true` if `url` is served by this activitypub-bot instance (i.e. its
origin matches the configured `--origin`). Synchronous.

#### async addFollowingUnsafe (actor)

Forcibly adds `actor` to this bot's `following` collection without sending
a `Follow` or waiting for an `Accept`. Intended for bots (like relay
clients) whose followship is established through a protocol exchange that
sits outside the usual Follow/Accept flow. Trust that the caller knows
what they're doing.

#### async removeFollowingUnsafe (actor)

Forcibly removes `actor` from this bot's `following` collection without
sending an `Undo`/`Follow`. The protocol-level cleanup is the caller's
responsibility. Pair with `addFollowingUnsafe()` for symmetry.

#### async fanoutPublic (activity)

Queues an activity for public delivery on this server. For example, a relay
client can use this method to forward an `Announce` addressed to the relay's
followers.

The promise resolves once the fanout job is queued. If the activity ID is
already in this process's cache of public activities, the method returns
without queuing another job.

A fanout worker queues a separate delivery for each configured bot or factory
whose `handlesPublic` getter returns `true`. Delivery workers then call
`onPublic(activity)` in the background.

#### async getLastActivity (type, object)

Get the id of the last activity that has the type `type` and the object
`object`. Great for double-checking if an object has been `Announce`d or
`Follow`ed before.

#### async syncProfile (bot)

Checks the bot's `fullname`, `description`, `icon`, `image`, and `type` against
its saved profile fingerprint. Pass the bot instance associated with this
context.

If no fingerprint exists or any of those properties have changed, queues an
`Update` containing the full actor object, with the bot's `followers` and
`following` collections and `as:Public` in `to`, then saves the new fingerprint.
Does nothing if the profile is unchanged. Delivery happens in the background;
use `onIdle()` to wait for it to finish.

#### async onIdle ()

Waits for the distribution and delivery queues to drain, including public
fanout and delivery. In tests, use `await context.onIdle()` after
`await context.fanoutPublic(activity)` before checking the effects of
`onPublic()`. Calling `onIdle()` inside `onPublic()` would make the handler
wait for its own job to finish.

### activitystrea.ms

Activity Streams 2.0 objects are represented internally as
[activitystrea.ms](https://www.npmjs.com/package/activitystrea.ms) library
objects.

## Contributing

PRs accepted.

JavaScript code should use [JavaScript Standard Style](https://standardjs.com).
Run `npm run lint` to check JavaScript with ESLint and neostandard
(`lint:js`) and Markdown with markdownlint-cli2 (`lint:md`).

There is a test suite using the Node [test
runner](https://nodejs.org/api/test.html#test-runner). Run `npm run test` to
start the tests. You can run just one test
by adding it to the command-line, like `npm run test --
tests/botcontext.test.js`. The tests use `TEST_DATABASE_URL` for database
configuration and default to `sqlite::memory:` (SQLite in-memory) when it is
unset. This lets you test against Postgres or MySQL when needed. NOTE that the
tests are destructive af and you should
not use your production database as a unit test DB!

If you add a new feature, add tests for it. If you find a bug and fix it, add a
test to make sure it stays fixed.

If editing the Readme, please conform to the
[standard-readme](https://github.com/RichardLitt/standard-readme) specification.

## License

Copyright (C) 2023-2026 Evan Prodromou <evan@prodromou.name>

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.
