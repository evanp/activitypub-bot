# Changelog

<!-- markdownlint-configure-file { "MD024": { "siblings_only": true } } -->

All notable changes to this project will be documented in this file.

The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Extend `npm run lint` to run markdownlint-cli2 on Markdown alongside the
  existing ESLint and neostandard checks. Run both checks before tests on
  `main` and in the release workflow.

## [0.62.0] - 2026-12-28

### Added

- Add `FanoutPublicWorker` to queue one delivery per bot or factory that opts
  in to public activities. `DeliverPublicWorker` calls `onPublic()`, retries
  throttled deliveries, and skips bots and factories removed from the
  configuration (#375).
- Add `fanoutPublicWorkerCount` and `deliverPublicWorkerCount` options to
  `makeApp()` to configure the two public worker pools (#375).
- Add `--fanout-public` (`FANOUT_PUBLIC`, default 1) and `--deliver-public`
  (`DELIVER_PUBLIC`, default 2) to configure the public worker pools (#375).
- Test that `--help` and `-h` list every option and that the CLI passes each
  setting to the application, including zero worker counts.
- Test that actor and shared inboxes return HTTP 202 while an `onPublic()`
  handler is blocked (#375).

### Changed

- **Breaking change** — Bots and factories that implement `onPublic(activity)`
  must also override the `handlesPublic` getter to return `true`. It defaults
  to `false`, and the base `onPublic()` now throws with that default.
  `LoggingBot` and `LitePubRelayClientBot` opt in by default (#375).
- `BotContext.fanoutPublic()` now queues relay announcements and other
  activities for background delivery using the same activity ID cache as both
  inboxes (#375).
- `app.onIdle()`, `ActivityDeliverer.onIdle()`, and `BotContext.onIdle()` now
  wait for public activity fanout and delivery (#375).
- Update the optional mysql2 dependency in the lockfile (#389).

### Fixed

- Prevent slow `onPublic()` handlers from causing actor inbox timeouts. The
  server now queues public activity handling before returning HTTP 202 (#375).
- Honor `--allow-private` even when the `ALLOW_PRIVATE` environment variable
  is unset or false.
- Honor zero worker counts in all six CLI flags and their environment
  variables. Setting a flag to `0` disables that worker pool even when the
  environment specifies a nonzero count.

## [0.61.0] - 2026-12-26

### Added

- Serve the default ap-components stylesheet at `GET /css/default.css`.

### Changed

- Update @socialwebfoundation/ap-components and load its default stylesheet on
  profile pages.
- Update runtime and optional dependencies: express-rate-limit,
  http-message-sig, mysql2, and structured-headers.
- Update development dependencies: neostandard and its globals dependency.

## [0.60.1] - 2026-12-17

### Changed

- Move storage modules into `lib/storage/` and worker modules into
  `lib/worker/`, updating imports.
- Split bundled JSON-LD contexts into individual source documents, with names
  and URL aliases in `lib/contexts/index.js`.
- Update the bundled FEP-7aa9 and FEP-8a8e contexts.

### Fixed

- Bundle the missing FEP-2fa1, 336f, 4f18, 7bad, ae51, c0a8, e03f, f12e,
  and f799 JSON-LD contexts and their URL aliases for offline imports (#377).

## [0.60.0] - 2026-12-14

### Added

- Add four tests for embedded keys with fragment identifiers in `authentication`
  and `assertionMethod`, covering arrays and single objects.
- Add RSA and Ed25519 `Multikey` decoding to `RemoteKeyStorage`, and confirm
  remote keys through embedded objects or URL references in an actor's
  `authentication` or `publicKey` properties.
- Add Ed25519 verification for incoming RFC 9421 HTTP Message Signatures.

### Changed

- `Digester` requires a `Buffer` body and asserts the type.
- Keep the received request body as raw bytes on `req.rawBody` instead of the
  decoded `req.rawBodyText`. The draft-cavage-12 and RFC 9421 signature
  verifiers now calculate `Digest` and `Content-Digest` from those bytes.
- Change `RemoteKeyStorage.getPublicKey()` to return `actorId` and `publicKey`
  (a public `crypto.KeyObject`) instead of `owner` and `publicKeyPem`.
  `HTTPSignature.validate()` now accepts a `KeyObject`.
- Omit the `alg` parameter from `Accept-Signature` response headers, leaving
  signature algorithm selection to the signer.
- Update runtime and optional dependencies: @socialwebfoundation/ap-components,
  activitypub-webfinger, activitystrea.ms, express-rate-limit, redis, and mysql2.
- Use multiformats for Multikey decoding.
- Update locked runtime dependencies, including bcp-47-match, DOMPurify,
  webfinger, lru.min, sql-escaper, node-gyp, and the Redis client and modules.
- Update development dependencies, including @evanp/activitypub-nock, nock,
  @mswjs/interceptors, cross-spawn, rettime, typescript-eslint and its related
  packages, ignore, brace-expansion, and minimatch.

### Fixed

- Digest the exact received message bytes. Bodies that are not valid UTF-8 no
  longer hash the replacement-character form produced by decoding.
- Prefer populated objects over ID-only references when resolving remote
  objects with duplicate IDs.

## [0.59.0] - 2026-11-24

### Added

- Add explicit worker startup with `app.startWorkers()` and sequential bot and
  factory network initialization with `app.initializeNetwork()`. Both base
  classes provide a default no-op `initializeNetwork()` hook.

### Changed

- `makeApp()` no longer starts background workers or the job reaper. Callers
  must explicitly await `app.startWorkers()` followed by
  `app.initializeNetwork()` after their HTTP server starts listening.
- Move startup follow reconciliation and relay subscriptions from `initialize()`
  to `initializeNetwork()` in `FollowBackBot`, `LitePubRelayClientBot`, and
  `MastodonRelayClientBot`.
- Update @socialwebfoundation/ap-components, activitypub-webfinger,
  activitystrea.ms, @evanp/activitypub-nock, and transitive webfinger.

### Fixed

- Start CLI workers and invoke bot network hooks after the HTTP server starts
  listening, allowing signing keys to be served during startup federation.

## [0.58.1] - 2026-11-24

### Fixed

- Embed the accepted `Follow` activity in outgoing `Accept` activities so Pixelfed
  can complete follow requests
  ([pixelfed/pixelfed#8004](https://github.com/pixelfed/pixelfed/issues/8004)).
- Embed full Notes in outgoing `Create` activities generated by `sendNote()` and
  `sendReply()`. Strip `bto` and `bcc` from the immediate embedded object before
  delivery to keep blind recipients private.
- Embed the full updated Note in outgoing `Update` activities generated by
  `updateNote()` instead of sending only its URI.
- Embed the full `Tombstone` in outgoing `Delete` activities generated by
  `deleteNote()`, including its type, former type, and deletion timestamp.
- Reference replies by ID in outgoing thread `Add` activities so recipients can
  resolve remote objects under their own authorization and block policies.
- Sign GET requests to `https://threads.net` on the first attempt and use Draft
  Cavage 12 signatures for GET and POST, fixing Threads key retrieval and owner
  verification (#364).
- Use URI references for targets inside outgoing `Undo` activities, fixing
  Pixelfed handling of unfollows and undone announcements.

## [0.58.0] - 2026-11-23

### Security

- Stop including signing private keys in RFC 9421 debug logs.

### Added

- Advertise HTTP Message Signature requirements with `Accept-Signature`
  response headers on routes that accept signed requests.

### Fixed

- Return HTTP 404 instead of HTTP 500 for missing objects and their collection
  endpoints. Preserve unexpected errors from object collection `seekItem`
  lookups.
- Return HTTP 401 Unauthorized for unsigned POSTs to actor inboxes and the
  shared inbox instead of HTTP 500 (#239).
- Serialize actor profile URLs as strings in actor responses and profile `Update`
  activities (#336).
- Accept RFC 9421 signatures without an `alg` parameter (#335).
- Require and validate body digests for signed POST, PUT, and PATCH requests,
  including empty bodies, and reject missing or removed bodies.
- Return HTTP 401 when a public key cannot be found during a key-rotation retry
  instead of an internal server error.

### Changed

- Update express-rate-limit, supertest, and transitive superagent.
- Update activitypub-nock for algorithm-less RFC 9421 signatures.
- Use `http-message-sig` for RFC 9421 HTTP Message Signature signing and
  verification (#362).
- Allow the `sqlite3@6.0.1` install script in package metadata.
- Limit incoming RFC 9421 signatures to `rsa-v1_5-sha256`, require `@method`
  and `@target-uri` coverage, and reject requests with multiple signatures.

### Removed

- Remove `HTTPMessageSignature` and the `messageSigner` constructor parameter
  from `ActivityPubClient` and `HTTPSignatureAuthenticator`.

## [0.57.1] - 2026-11-18

### Fixed

- Fix PostgreSQL profile fingerprint tests by comparing timestamp values instead
  of `Date` object identity.

## [0.57.0] - 2026-11-18

### Added

- Add a migrations test that applies all migrations to a fresh database and
  re-applies them, verifying migrations run cleanly and are not applied twice.
- Add migration 017, creating the `profile_hash` table for storing per-property
  profile fingerprints used to detect bot profile changes.
- Add `ActorStorage.hasProfileChanged()` and `ActorStorage.saveProfileFingerprint()`
  to compare sha256 fingerprints of a bot's profile properties against stored
  values, treating missing and null properties as the same. Saving preserves
  `updated_at` when a property's fingerprint is unchanged.
- Add `BotContext.syncProfile(bot)` to send public profile `Update` activities
  to followers and following when the profile is new or changed.

### Changed

- Automatically call `syncProfile(bot)` after bot initialization, including the
  instance actor and bots created by factories.
- Use `actorId#main-key` public key IDs for bot and instance actors for
  interoperability with other servers. Redirect legacy
  `/user/{username}/publickey` URLs to the new IDs with HTTP 307.
- Update dependencies: express-rate-limit, nock, and @mswjs/interceptors.

### Fixed

- Compare parsed origins in `UrlFormatter.isLocal()` to reject remote URLs
  sharing the local origin prefix, returning `false` for malformed URLs (#329).
- Strip an optional leading `acct:` in `BotContext.toActorId()` before local
  address resolution so prefixed and bare local addresses return the same actor
  URL without HTTP discovery (#330).
- Validate Draft Cavage 12 `(created)` and `(expires)` pseudo-headers for
  `hs2019` signatures, enforce timestamp freshness and expiry, and allow signed
  creation timestamps instead of `Date`. Support unquoted parameters and reject
  duplicate parameters and unknown pseudo-headers (#334).
- Use NodeInfo to select Draft Cavage 12 signatures for Pixelfed, fixing delivery
  to servers that validate signatures asynchronously (#331).

## [0.56.3] - 2026-11-15

### Changed

- Update runtime dependencies: @socialwebfoundation/ap-components,
  activitypub-webfinger, express-rate-limit, rate-limit-redis, redis, and mysql2.
- Update development dependencies: neostandard and nock.
- Update transitive dependencies: body-parser, dompurify, ip-address, qs,
  undici, webfinger, and the Redis client and modules.

### Fixed

- Restrict HTTP signature authentication to matched routes so unsupported endpoints
  such as `/api/v1/instance` return 404 without remote key lookups, preventing
  recursive server-discovery requests.
- Try unsigned requests first in `ActivityPubClient.get()` when no username
  is supplied, falling back to an instance-signed request on authentication
  errors. This avoids unnecessary signed requests during key-owner verification.
- Return HTTP 400 from `/shared/proxy` when the requested ID cannot be
  resolved in the remote document, including missing fragment IDs, instead of
  crashing with HTTP 500.

## [0.56.2] - 2026-10-23

### Security

- Rebuild the Docker image with Node.js 26.12.1 to address
  [CVE-2026-111497](https://nodejs.org/en/blog/vulnerability/october-2026-security-releases),
  a Brotli decoder out-of-bounds write vulnerability that permits remote code
  execution.

## [0.56.1] - 2026-10-20

### Fixed

- Require activitystrea.ms 4.1.1 or newer for the `alsoKnownAs` vocabulary
  lookup used by the CID context tests, fixing failures with clean installs.

## [0.56.0] - 2026-10-20

### Added

- Pre-register FEP, socialweb, and W3C Controlled Identifiers JSON-LD contexts
  for offline imports, including historical socialweb versions and URL aliases.
- Add offline context regression tests covering RDF expansion, references,
  literal datatypes, scoped contexts, and ordered lists.

### Changed

- Consolidate bundled JSON-LD context definitions in `lib/contexts/contexts.json`.

## [0.55.0] - 2026-10-19

### Added

- Advertise `seekItem` endpoints on actor and object collections, redirecting
  readable members to their containing collection or page. Missing or
  inaccessible members return 404 (#300).
- Add `getItemPage()` to ActorStorage and ObjectStorage, returning -1 for a
  missing member, 0 for an inline member, or its page number.
- Support collection endpoint formatting and parsing in UrlFormatter.

### Changed

- Update dependencies: activitypub-nock, express, express-rate-limit, nanoid,
  neostandard, and nock.
- Require on-disk SQLite integration tests to pass before publishing releases.
- Include `orderedItems` directly in actor and object collection endpoints
  for collections with 1–256 members, applying the same member filtering as
  collection pages. Empty collections omit both `first` and `orderedItems`;
  larger collections retain page links (#293).
- Store object collection item counts instead of counting members on each
  read, with a migration that initializes counts for existing collections (#295).

### Fixed

- Restore HTTP mocking in tests after the nock update by adapting reply
  callbacks and test fetcher configuration, preserving private-network
  protection coverage.
- Use transactions for concurrent actor and object collection additions and
  removals to preserve page sizes and item counts.
- Return HTTP 400 for invalid collection page numbers and HTTP 404 for
  nonexistent object collection pages (#298).
- Use `orderedItems` instead of `items` on actor and object collection pages
  to preserve ordered-list semantics in JSON-LD (#291).
- Update object collection counts and `updated` timestamps when members are
  added or removed, including changes within an existing page (#297).
- Preserve the supplied username when fetching collection pages through
  `ActivityPubClient.items()` so page requests use the same signing identity
  as the collection request (#299).
- Enable cross-origin browser access to public actor, object, collection,
  WebFinger, and NodeInfo endpoints. Keep proxy access restricted to the
  server’s own origin; other routes grant no CORS permissions.
- Address followers on public Likes, replies, Follow acceptance activities,
  and Add activities announcing accepted outgoing Follows. Non-public replies
  and Follow acceptance activities do not add followers (#290).
- Remove the replying bot from `to`, `cc`, `bto`, `bcc`, and `audience` when
  constructing replies.

## [0.54.5] - 2026-10-15

### Fixed

- Publish actor `webfinger` properties with unencoded Unicode usernames and
  domain names instead of percent-encoded usernames and IDNA A-label domains.

## [0.54.4] - 2026-10-10

### Changed

- Update dependencies: mysql2, pg, pino, redis, and supertest.

## [0.54.3] - 2026-10-09

### Fixed

- Log in to Docker Hub before Buildx setup in the release build job so
  BuildKit and Node.js base-image pulls use authenticated credentials.

## [0.54.2] - 2026-10-09

### Fixed

- Authenticate Docker Hub pulls for PostgreSQL and Redis service containers
  in the release integration tests using repository secrets, avoiding the
  unauthenticated pull rate limit.

## [0.54.1] - 2026-10-09

### Fixed

- Restore "OK" as OKBot's default reply content and update the default
  description to match. Custom response content remains configurable.
- Update the actor route test to expect OKBot's fullname default of the
  username followed by " bot".

## [0.54.0] - 2026-10-09

### Added

- Configure OKBot with a fixed response or an array of randomly selected
  responses, a content language, and custom fullname and description.
- Support an optional `language` option in `BotContext.sendNote()` and a third
  language argument in `sendReply()`. Notes always include `content` and also
  include `contentMap` when a language is supplied.

### Changed

- Default OKBot replies to its username and fullname to its username followed
  by " bot". The shipped `ok` bot now replies with "ok" instead of "OK" and
  uses "ok bot" instead of "OK Bot" as its fullname. Default descriptions
  reflect the configured response content.

### Fixed

- Keep single-language `contentMap` entries synchronized with `content` when
  updating a Note through `BotContext.updateNote()`.

## [0.53.1] - 2026-10-09

### Security

- Update proxy-addr from 2.0.7 to 2.0.8 to address a security vulnerability
  (Dependabot #284).

## [0.53.0] - 2026-10-08

### Changed

- Upgrade activitypub-webfinger to 0.3.0 and add BotContext tests for forward
  and reverse discovery with non-ASCII usernames and domains (#282).

### Fixed

- Linkify mentions with non-ASCII usernames and domains or ASCII punctuation
  in usernames, preserving HTML escaping and URL fragments; add regression
  tests for Unicode handles and username punctuation (#282).
- Normalize server origins to support Unicode domains; add regression tests
  for discovery, actor and collection endpoints, and OKBot replies (#282).
- Support Unicode local usernames by encoding URL paths and acct: URIs and
  decoding usernames during URL parsing and WebFinger lookup; return 400 for
  malformed WebFinger username escapes and add regression tests (#282).

## [0.52.2] - 2026-10-05

### Fixed

- Build Docker images from the local package instead of waiting for the new
  release to become available on npm.

## [0.52.1] - 2026-10-05

### Changed

- Updated transitive dependencies: brace-expansion and http-cache-semantics.

## [0.52.0] - 2026-10-05

### Added

- `GET /js/ap-components.min.js` to serve the installed ap-components bundle
  locally, with cache revalidation.
- Regression tests for local component serving, injected fetch usage, reverse
  WebFinger metadata, and discovery failures.

### Changed

- Serve ap-components from the installed npm dependency at
  `/js/ap-components.min.js` instead of loading it from a CDN on profile pages.
- Use activitypub-webfinger for actor ID discovery, mention resolution, and
  reverse WebFinger lookup, with SafeFetcher.fetch bound once per instance.
- Reverse WebFinger lookups now fetch directly through SafeFetcher instead of
  the cached, signed ActivityPub client.
- Return `null` on failed WebFinger discovery in `BotContext.toActorId()`.

## [0.51.4] 2026-09-29

### Updated

- activitystrea.ms to 4.0.1.

### Fixed

- Restored ESLint 9 compatibility with neostandard so `npm ci` can complete
  in the release workflow.

## [0.51.3] 2026-09-29

### Updated

- dependencies: csv-parse, express-rate-limit, mysql2, nanoid, pg,
  rate-limit-redis, redis, and transitive dependencies ip-address, qs, undici.
- ESLint to 10.x.
- GitHub Actions: actions/checkout and actions/setup-node to v7.

## [0.51.2] 2026-08-19

### Updated

- pre-cached `miscellany` context to 1.0.1.

## [0.51.1] 2026-08-17

### Updated

- dependencies: nanoid, brace-expansion, body-parser, ip-address, tar

## [0.51.0] 2026-08-17

### Updated

- activitystrea.ms 4.0.0
- activitypub-nock 1.0.0
- eslint 9.x

### Replaced

- eslint-config-standard with neostandard

## [0.50.2] 2026-07-02

### Updated

- form data and redis dependencies

### Fixed

- noindex,nofollow for profile pages

## [0.50.1] 2026-06-30

### Fixed

- DomainBlocker handles Delete activities with formerType properties
  correctly
- DomainBlocker ignores urls without a hostname part

## [0.50.0] 2026-06-30

### Added

- --domain-block-list file argument
- DOMAIN_BLOCK_LIST environment variable
- DomainBlocker class to manage domain blocks.

### Changed

- Web interface rejects GET or POST requests with signatures by keys in
  blocked domains.
- Authorizer.canRead() checks domain blocklist
- inbox and shared inbox drop activities with ids from blocked domains
- distributor drops recipients and inboxes from blocked domains
- ActivityPubClient short-circuits requests to blocked domains
- SafeFetcher stops all requests to blocked domains
- Object endpoint fails if object refers to content on blocked domains
- Collection read endpoints filter out content that refers to blocked
  domains or objects from blocked domains

## [0.49.1] - 2026-06-28

### Added

- Log subject in inbox and shared inbox

## [0.49.0] - 2026-06-28

- New forceUnsubscribe argument for MastodonRelayClient, to force it
  to unsubscribe unconditionally to an array of actors.
- Missing required `instance` property in /nodeinfo/2.2.

## [0.48.2] - 2026-06-04

- Immediate expiry for actors.
- Include required 'instance' property in nodeinfo 2.2.

## [0.48.1] - 2026-05-28

- 401 Unauthorized for authentication errors
- 401 Unauthorized when actor has been
  deleted

## [0.48.0] - 2026-05-28

### Added

- /favicon.ico with a little robot head emoji
- very permissive /robots.txt

## [0.47.1] - 2026-05-28

### Fixed

- GroupBot, GroupBotFactory exported from module
- Unhandled jobs in BotContext, LitePubRelayClient tests

## [0.47.0] - 2026-05-28

### Added

- getLastActivity() method on BotContext
- GroupBot class
- GroupBotFactory class

## [0.46.5] - 2026-05-25

### Fixed

- Several ownership checks in ActivityHandler

## [0.46.4] - 2026-05-25

### Added

- server_stats table to cache the calculations for nodeinfo.

### Changed

- nodeinfo uses cached server stats
  when available.

## [0.46.3] - 2026-05-25

### Fixed

- Inefficient index on actorcollectionpage.

## [0.46.2] - 2026-05-25

### Fixed

- Over-escaped URLs in Transformer.transform()

## [0.46.1] - 2026-05-25

### Fixed

- Better escaping for Webfinger, Hashtags, and URLs in HTML output

## [0.46.0] - 2026-05-25

### Added

- Support for nodeinfo 2.1 and 2.2.
- ActorStorage method for checking active users.
- nodeinfo properties for monthly active and half-yearly active users.
- SafeFetcher service class for all outbound HTTP requests

### Changed

- Name of package in nodeinfo from `activitypub-bot` to `activitypub-dot-bot` to
  avoid a naming conflict with another package.
- Use URLFormatter in Transformer and BotContext to short-circuit Webfinger self-request
- Use SafeFetcher in ActivityPubClient
- Use SafeFetcher in Transformer
- Use SafeFetcher in BotContext
- Encode HTML entities in Transformer.transform()

## [0.45.20] - 2026-05-14

### Fixed

- Handle some pathological formats for request throttle resets -- epoch in
  ms and offset in ms.

## [0.45.19] - 2026-05-14

### Changed

- Use connection keep-alive for outgoing requests in SafeAgent.

### Fixed

- Use AbortSignal.timeout() in fetch() in ActivityPubClient instead of obsolete
  and ignored `timeout` option.

## [0.45.18] - 2026-05-12

### Fixed

- Changed how AbortSignal is used in JobQueue to prevent
  memory leak.

## [0.45.17] - 2026-05-11

### Changed

- Bumped activitypub-nock.

### Fixed

- Look up id in results body even if the the id is not a fragment; fixes
  problems with gotosocial keys.
- Retry signature code on more HTTP status
results, for servers that use (wrong, bad) 400, 404 and 410 results for bad signatures.

## [0.45.16] - 2026-05-11

### Changed

- Bumped nanoid, rate-limit-redis.

### Removed

- Removed unused lru-cache.

## [0.45.15] - 2026-05-11

### Fixed

- Heuristic to check if an integer in X-RateLimit-Reset is probably an offset or
  probably a Unix epoch in seconds. Anything less than 30 days is treated as an
  offset; otherwise it's an epoch.
- Fix job queue to clamp job retry delays between 0 and 30 days.
- Fix workers to continue operating even if retry or fail calls
  fail.

## [0.45.14] - 2026-05-10

### Changed

- Depend on inbox forwarding for distribution to remote collections.
- More robust handling of client request failures in delivery and distribution.
- More robust handling of intake, fanout throttle errors.
- Store error stack for failing jobs in queue job entries.

## [0.45.13] - 2026-05-10

### Changed

- Replace in-memory ObjectCache with persistent and shared RemoteObjectCache.

## [0.45.12] - 2026-05-09

### Changed

- Upgraded activitystrea.ms, activitypub-nock.

## [0.45.11] - 2026-05-09

### Changed

- Upgraded ip-address.

## [0.45.10] - 2026-05-09

### Changed

- Upgraded nock, ipaddr.js, and mysql2.
- inbox and sharedInbox caches are now persistent and shared across servers.

## [0.45.9] - 2026-04-29

### Fixed

- Don't infinitely retry on 429 status code.

## [0.45.8] - 2026-04-29

### Added

- Log memory usage.

## [0.45.7] - 2026-04-27

### Fixed

- Remove `onIdle` call that stalled FollowbackBot
  since no workers had started yet.

## [0.45.6] - 2026-04-27

### Fixed

- Patch up database problem where actors are
  stored in `pendingFollowing` instead of
  `Follow` activities.

## [0.45.5] - 2026-04-27

### Fixed

- Clear stale follow requests in followback bot
- Synchronize followers collection in followback bot

## [0.45.4] - 2026-04-26

### Fixed

- Retry throttled deliveries

## [0.45.3] - 2026-04-24

### Fixed

- Correct summary for Announce activities

## [0.45.2] - 2026-04-24

### Fixed

- Only send activities with `actor` property as a bare URI,
  not an embedded object. Fixes interoperability with Misskey.
- Explicitly set `manuallyApprovesFollowers` to false. Fixes
  (some) interoperability with Pixelfed.

## [0.45.1] - 2026-04-23

### Fixed

- LitePubRelayClientBot test was not clearing
  queued jobs

## [0.45.0] - 2026-04-23

### Added

- LoggingBot class for debugging installations
- addFollowingUnsafe(), removeFollowingUnsafe(), fanoutPublic()
  methods of BotContext

### Changed

- MastodonRelayClientBot can take an array of relay ids as
  `relay` option or one as a string
- MastodonRelayClientBot ignores `unsubscribe`, syncs relay
  array instead
- MastodonRelayClientBot adds relay server to `following`
- MastodonRelayClientBot and LitePubRelayClientBot fan out
  relay server `Announce` activities to all other bots
- BotContext constructor takes `bots` argument

## [0.44.3] - 2026-04-23

### Fixed

- MastodonRelayClientBot has type 'Application' to work
  with relay servers like Pleroma-Relay that require it

## [0.44.2] - 2026-04-23

### Fixed

- cleanup server actor keys in tests
- looser count comparison for keystorage.count() test

## [0.44.1] - 2026-04-23

### Fixed

- Missing `nodeinfo` files

## [0.44.0] - 2026-04-22

### Added

- Add `nodeinfo` route with minimal required information

## [0.43.3] - 2026-04-22

### Fixed

- `Digest:` header uses uppercase name for algorithm. It's supposed to be
  case-insensitive per RFC 3230, but some software compares it case-sensitive
  against uppercase.

## [0.43.2] - 2026-04-22

### Fixed

- `ActivityPubClient.post()` now re-sends the original activity JSON when
  falling back from RFC 9421 to draft-cavage-12. A variable-shadowing bug
  caused the retry to POST the error response body from the failed RFC 9421
  attempt (e.g. `{"error":"missing signature header"}`) instead of the
  original activity, which remote servers then rejected with `400 "no actor
  in message"`.

## [0.43.1] - 2026-04-22

### Fixed

- `ActivityPubClient` now falls back from RFC 9421 to draft-cavage-12
  signatures on `400`, `401`, or `403` responses (previously only 401 and
  403), so remote servers that reject RFC 9421 with a 400 — e.g.
  Pleroma-Relay's `"missing signature header"` — now trigger the
  double-knock instead of failing the request.
- Signature-policy caching is no longer overeager: successful RFC 9421
  requests no longer store a per-origin policy, and only confirmed
  draft-cavage-12 fallbacks are cached. This prevents origins whose
  public endpoints don't actually verify signatures (e.g. public
  actor fetches) from pinning the wrong scheme.
- Fallback on auth-shaped errors now also fires when the stored policy
  is the legacy `rfc9421` value, so existing caches from earlier
  releases self-correct on their next failure.

## [0.43.0] - 2026-04-22

### Added

- Top-level exports for `LitePubRelayClientBot` and `LitePubRelayServerBot`
  from `@evanp/activitypub-bot`.
- Back-compat aliases `RelayClientBot` and `RelayServerBot`, each re-exported
  as the corresponding Mastodon relay class.
- README documentation for the `--allow-private`, `--redis-url`, and
  `--trust-proxy` command-line options.
- README sections for `BotContext.duplicate()`, `updateNote()`, `deleteNote()`,
  `getFollowersId()`, `isFollower()`, `isFollowing()`, `isPendingFollowing()`,
  `followers()`, `following()`, `isLocal()`, and `onIdle()`.

### Changed

- `.markdownlint.json` disables `MD013` inside code blocks so the CLI
  help-output block can include longer option descriptions verbatim.
- README now documents `Bot.actorOK()` with its actual `actorId` parameter
  name, and `BotContext.announceObject()` with its optional `actors` argument.
- `get botID ()` in the README was a typo for `get botId ()`; corrected.

## [0.42.1] - 2026-04-22

### Added

- `CHANGELOG.md` in [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
  format.
- `CODE_OF_CONDUCT.md`.
- `.markdownlint.json` with `MD024` set to `siblings_only` to allow repeated
  `### Added`/`### Fixed` subheadings per release.

### Fixed

- Flaky `retries distribution to a flaky recipient` test waits on
  `distributor.onIdle()` instead of a fixed 2-second timeout.

## [0.42.0] - 2026-04-22

### Added

- `LitePubRelayClientBot`, a functional LitePub relay client.
- `BotContext.followers()` and `BotContext.following()` async iterators.
- Additional `BotContext` introspection methods to support relay client bots.
- `actorType` getter on `Bot` so subclasses can override their declared
  actor type.
- `relayForwarding` option on `LitePubRelayServerBot`.
- Dedicated `LitePubRelayServerBot` separate from the Mastodon-style server.

### Changed

- Relay client/server code split into Mastodon- and LitePub-specific classes.
- Lower retention for the duplicate-activity cache.
- Bumped `mysql2`, `nanoid`, and `redis` dependencies.

## [0.41.3] - 2026-04-21

Hot patch on the `stable` branch.

### Fixed

- Errors in `DistributionWorker` are now logged instead of swallowed.

## [0.41.2] - 2026-04-13

### Fixed

- `SafeAgent` calls `super.createConnection()` correctly.

## [0.41.1] - 2026-04-13

### Fixed

- `trust proxy 1` is interpreted as `1` (integer) so Express parses
  `X-Forwarded-*` correctly.

## [0.41.0] - 2026-04-13

### Added

- `trust proxy` enabled in Express.

## [0.40.2] - 2026-04-13

### Fixed

- Correct `redis-url` handling in `activitypub-bot.js`.
- Missing `profile-file` option wired through.

## [0.40.1] - 2026-04-13

### Fixed

- Conflicts in integration tests.

## [0.40.0] - 2026-04-13

### Added

- Integration test before release.
- Optional Redis backend for rate-limit storage.
- Rate limiting on GET and POST with standard `RateLimit-*` headers.
- Request timeout, maximum size, and maximum redirects for outbound requests.
- Optional allowance of requests to private IP addresses (off by default).
- `SafeAgent` performs connection-time private-IP checks to protect
  against SSRF in `ActivityPubClient`.

### Changed

- Renamed `RateLimiter` to `RequestThrottler` to reflect its role more
  accurately.
- `http:` URLs and private-IP hosts are rejected unless explicitly allowed.

### Fixed

- Explicit handling of duplicate `resource` parameters on the Webfinger
  endpoint.

## [0.39.6] - 2026-04-11

### Fixed

- Validate only minimal derived components when checking a signature.

## [0.39.5] - 2026-04-11

### Fixed

- Only include `@method` and `@target-uri` when signing.

## [0.39.4] - 2026-04-10

### Changed

- More debugging and error reporting in `ActivityPubClient`.

## [0.39.3] - 2026-04-10

### Changed

- Extra debug output for failed RFC 9421 signatures.

## [0.39.2] - 2026-04-10

### Fixed

- Send `Content-Digest` (not `Digest`) when signing with RFC 9421.

## [0.39.1] - 2026-04-10

### Fixed

- Corrected HTTP error code type in `DistributionWorker`.
- Logger attributes now include the class name.

## [0.39.0] - 2026-04-10

### Added

- RFC 9421 HTTP Message Signatures on outbound `POST` requests.
- Double-knock in `ActivityPubClient.get()`: fall back to draft-cavage-12
  after an RFC 9421 auth failure and cache the per-origin policy.
- `SignaturePolicyStorage` backs the cached per-origin signature policy.
- Remote objects are resolved through a cached proxy when direct load fails.

### Changed

- Prefer FEP-C180 problem details on error responses; fall back to
  default problem details otherwise.
- `app` wires up `ActivityPubClient` with `messageSigner` and `policyStore`.

## [0.38.4] - 2026-04-07

### Fixed

- Pre-cache expired context `https://w3id.org/identity/v1`.

## [0.38.3] - 2026-04-07

### Added

- Pre-cached DID, security, and GoToSocial contexts.
- `X-Powered-By` header removed from responses.
- Structured logging replaces template-literal log lines.
- Request-ID propagated into per-request log entries.

## [0.38.2] - 2026-04-07

### Fixed

- Special-case two objects with the same ID where one is a
  `CryptographicKey`, in `ActivityPubClient.#resolveObject`.

## [0.38.1] - 2026-04-07

### Removed

- `p-queue` dependency (no longer needed).

## [0.38.0] - 2026-04-07

### Added

- `X-Request-ID` middleware to track requests end-to-end.

### Fixed

- Honor the `Date:` header in the `HTTPMessageSignature` validation branch.

## [0.37.1] - 2026-04-04

### Fixed

- Better handling of derived components in `HTTPMessageSignature`.

## [0.37.0] - 2026-04-04

### Added

- `HTTPMessageSignature` class implementing RFC 9421.
- Signature authenticator accepts RFC 9421 message signatures alongside
  draft-cavage.
- `HTTPMessageSignature.created()` helper.
- `Digester.contentDigest()` for RFC 9421 `Content-Digest`.

### Fixed

- Use a regex rather than naive `split()` when parsing `Signature-Input`.
- Pass full URL to `HTTPMessageSignature.validate()`.

## [0.36.2] - 2026-04-02

### Fixed

- Dropped the single-item `alsoKnownAs` value that was triggering a Misskey bug.

## [0.36.1] - 2026-04-01

### Fixed

- Cache headers correctly when the stored data is null.

## [0.36.0] - 2026-03-31

### Added

- `RemoteObjectCache` class with conditional refresh (`If-None-Match`,
  `If-Modified-Since`).
- `ActivityPubClient` requires and uses `RemoteObjectCache`.
- `app` wires `RemoteObjectCache` into the client.

### Changed

- Refactored common logic in `ActivityPubClient.#get()`.

## [0.35.0] - 2026-03-30

### Added

- `DistributionWorker`, `DeliveryWorker`, and `FanoutWorker` as
  subclasses of a shared `Worker` base.
- `IntakeWorker` processes shared-inbox intake as a background job.
- Activity fan-out moved to its own queue.
- Command-line options documented in the README.

### Changed

- Default page size raised from 20 to 256.
- Slightly better logging for follows.

## [0.34.1] - 2026-03-29

### Changed

- Dependency bumps only (no user-visible changes).

## [0.34.0] - 2026-03-29

### Added

- Workaround to accept `Follow` activities that omit addressing.
- Guess Mastodon's 300 requests / 5 minutes rate-limit policy when no
  headers are present.
- Peek at current rate-limit values.

### Changed

- `pendingFollowing` consistently stores activities, not actors.

### Removed

- References to the unused `pendingFollowers` collection.

### Fixed

- `ActivityHandler.#handleBlock()` checks for a pending follow activity
  rather than a pending actor.
- Correct handling of pending follow activity during actor block.
- Test for unfollow correctly uses `pendingFollowing` in `BotContext`.

## [0.33.0] - 2026-03-26

### Added

- Webfinger lookup for profile pages.

### Changed

- Grudgingly accept the default namespace for security-namespace
  properties when fetching keys and actors.

### Removed

- Dead code path for fetching remote public keys in `RemoteKeyStorage`.

### Fixed

- Confirm the owner of a remote public key before trusting it.

## [0.32.3] - 2026-03-24

### Fixed

- Fail fast on unrecoverable server errors.
- Respect `Retry-After` delay on 500-class errors when specified.

## [0.32.2] - 2026-03-24

### Added

- More robust distribution behavior.
- Retry after distribution on 429 errors.

## [0.32.1] - 2026-03-24

### Added

- Archive failed jobs to a `failed_job` table.

### Fixed

- `DistributionWorker` now fails jobs on unrecoverable errors.

## [0.32.0] - 2026-03-24

### Added

- Profile page route for bots (`/profile/{botid}`).
- Custom icon and image for bots.
- Profile page link in Webfinger output.
- URL property on the actor pointing at the profile page.
- Discovery link on the profile page.
- `UrlFormatter.formatProfile()` and companion format/unformat methods
  for icon and image.

### Changed

- Profile page centered in body. (#154)

### Fixed

- Count of links in Webfinger results.

## [0.31.1] - 2026-03-22

### Changed

- Block activities with no `id` from the shared inbox.

### Fixed

- Reject activities with no `id` at the inbox.

## [0.31.0] - 2026-03-22

### Added

- Dedicated server actor bot; routes, Webfinger, and documentation
  updated accordingly.
- `DoNothingBot` accepts custom parameters.
- Bots can declare whether they need HTTP signature verification.
- `UrlFormatter` exposes a `hostname` getter.

### Changed

- `ActivityPubClient` uses the server actor for signed key-fetch
  requests; no special-case.
- Server actor ID is now derived from the domain name.

### Removed

- Server special case in Webfinger routes and unused server routes.
- HTTP-signature check for server actor, Webfinger, and health endpoints.

### Fixed

- `KeyStorage` no longer accepts `null` username.
- Don't verify signatures for the server actor itself.

## [0.30.6] - 2026-03-21

### Fixed

- Skip HTTP-signature verification for server, Webfinger, and health endpoints.

## [0.30.5] - 2026-03-21

### Added

- Rate-limit header parsing supports either dates or integers.

## [0.30.4] - 2026-03-21

### Fixed

- Correct protocol for homepage URL.

## [0.30.3] - 2026-03-21

### Added

- `name` on server actor.

## [0.30.2] - 2026-03-21

### Fixed

- Correct `preferredUsername` for server actor.

## [0.30.1] - 2026-03-21

### Fixed

- Wait test for `ActivityPubClient`.

## [0.30.0] - 2026-03-21

### Changed

- Rate limiter switched to a greedy algorithm.
- More logging info on failed requests.

### Fixed

- Additional reference fixes for `ActivityHandler.#doActivity()`.
- Errors in reply and follow handling.
- Don't expose `botId '*'` publicly in `BotContext`.
- More robust argument checks in `ActivityPubClient`.
- Argument checks in `KeyStorage`.

## [0.29.0] - 2026-03-19

### Added

- Webfinger routes for both bot actors and the server actor.
- HTTPS Webfinger support.
- `UrlFormatter.acct()` for `acct:` URI formatting.

## [0.28.7] - 2026-03-19

### Fixed

- Larger body-size limit for incoming JSON data.

## [0.28.6] - 2026-03-19

### Fixed

- Support `keyId` with a parameter in the signature header.

## [0.28.5] - 2026-03-18

### Added

- More logging in `HTTPSignatureAuthenticator`.
- More robust handling of server responses.

## [0.28.4] - 2026-03-18

### Added

- Better handling of fragment URIs in `ActivityPubClient`.

## [0.28.3] - 2026-03-18

### Added

- Embed `publicKey` in the server actor.

## [0.28.2] - 2026-03-18

### Fixed

- Rate-limit test epsilon consistent everywhere.

## [0.28.1] - 2026-03-18

### Fixed

- Grow the epsilon for the `ActivityPubClient` test.

## [0.28.0] - 2026-03-18

### Changed

- Server actor moved to `/actor`.

## [0.27.1] - 2026-03-17

### Fixed

- More breathing room in the rate-limit test.

## [0.27.0] - 2026-03-17

### Added

- `ActivityPubClient` respects rate limits via a `RateLimiter` argument.
- `RateLimiter` class.

## [0.26.3] - 2026-03-17

### Fixed

- Better handling of `Accept` header for root URL.

## [0.26.2] - 2026-03-17

### Fixed

- Better error when a key is not found.

## [0.26.1] - 2026-03-17

### Fixed

- Timestamps on collections.

## [0.26.0] - 2026-03-17

### Changed

- `BotContext.announceObject()` takes an `actors` argument.

### Fixed

- Better handling of objects without owners or names.

## [0.25.1] - 2026-03-17

### Fixed

- `BotFactory` also supports `actorOK()`.
- Relay client deletes the follow activity instead of setting it to null.

## [0.25.0] - 2026-03-16

### Added

- `FollowBackBot` that follows back automatically and undoes its follow
  when unfollowed.
- Undo-Follow callback on the `Bot` interface.
- `BotContext` silently succeeds on duplicate follow.

### Changed

- Exported `FollowBackBot`.

## [0.24.2] - 2026-03-12

### Added

- Handle `Accept` and `Reject` for relay follow activities.

## [0.24.1] - 2026-03-12

### Fixed

- Send the full `Public` URL for relay follow/unfollow.
- Log at `info` instead of `debug` in relay client.

## [0.24.0] - 2026-03-11

### Added

- Unsubscribe from relay (#91).

## [0.23.0] - 2026-03-11

### Added

- Configurable worker counts and index file.
- Command-line script covered by tests.
- Documentation for delivery, distribution, and the index file.

### Changed

- Default distribution worker count is now 8.

## [0.22.0] - 2026-03-11

### Added

- Index page. (#118)

### Changed

- `makeApp()` takes keyword arguments.

## [0.21.2] - 2026-03-09

### Added

- Reaper for stalled/crashed jobs; releases stalled jobs back to the queue.
- Wake sleeping workers when a new job is enqueued.

### Changed

- Better handling of collections as recipients in `Authorizer`.
- Better locking for Postgres in `JobQueue`.
- Database errors bubble up.

### Fixed

- Correct retry behaviour.
- Await delivery properly.
- Use workers in tests.
- Better queue handling in `activityhandler.test.js`.
- `app` wires `jobQueue` and `distributionWorkers` correctly.

## [0.21.1] - 2026-02-25

### Fixed

- Correct `summary` property. (#119)

## [0.21.0] - 2026-02-18

### Added

- Persistent job queue backed by the database.
- `DistributionWorker` class.
- `DeliveryWorker` for local delivery.
- Retry after a period of time.
- `IntakeWorker` for shared-inbox intake.
- Distribute public activities to the bot inbox as well as the shared
  inbox (with deduplication).

### Changed

- Single queue used by `ActivityDistributor`.

### Removed

- Unused properties and constants from `ActivityDeliverer`.

## [0.20.1] - 2026-02-18

### Fixed

- Description for relay server.

## [0.20.0] - 2026-02-18

### Added

- Export `RelayClientBot` and `RelayServerBot`.

## [0.19.0] - 2026-02-17

### Changed

- Large test-suite cleanup: database isolation, cleanup helpers, unique
  hostnames across tests.
- Consistent lowercase aliases in `ActorStorage` and `ObjectStorage`
  queries for Postgres/SQLite compatibility.

### Fixed

- Better table-existence check for Postgres.
- Postgres migrations run inside a lock to prevent conflicts.
- SQLite-memory URL no longer used (broke in Node 25).
- `ActorStorage` handles mixed-case and lowercase keys.

## [0.18.0] - 2026-02-10

### Added

- Accept `hs2019` HTTP signatures.

## [0.17.0] - 2026-02-10

### Added

- `RelayServerBot` class.
- `Bot.handleActivity()` hook to skip default activity handling.
- `BotContext.doActivity()` method.
- `RelayClientBot`.
- Bots can allowlist specific HTTP-signature authors.

### Fixed

- Prevent duplicate relay clients.
- Better debug output for `app.onIdle()`.
- Always lower-case `type` in the URL formatter.

## [0.16.7] - 2026-01-30

### Added

- More info included on Undo activities.

## [0.16.6] - 2026-01-28

### Fixed

- Correct recipients of Undo-Announce.

## [0.16.5] - 2026-01-28

### Changed

- Refactored `BotContext.#undoActivity()` for clarity.

## [0.16.4] - 2026-01-28

### Fixed

- Use bot key as username.

## [0.16.3] - 2026-01-28

### Fixed

- Stray include in `ActorStorage`.

## [0.16.2] - 2026-01-28

### Removed

- Stray `console.log()`.

## [0.16.1] - 2026-01-28

### Fixed

- Debug logging in `botcontext.test.js`.

## [0.16.0] - 2026-01-28

### Added

- `BotContext.unannounceObject(obj)`.
- `lastactivity` table for efficient undos.
- `ActorStorage` last-activity helpers.

### Changed

- Refactored `BotContext` to send activities via a helper and look up
  the most recent activity for undos.

## [0.15.4] - 2026-01-27

### Fixed

- Error when filtering pages containing a single item.

## [0.15.3] - 2026-01-26

### Fixed

- `package-lock.json`.

## [0.15.2] - 2026-01-26

### Fixed

- `package-lock.json` version.

## [0.15.1] - 2026-01-26

### Fixed

- `package.json` entry for `activitypub-nock`.

## [0.15.0] - 2026-01-26

### Added

- Deliver to remote collections (`followers`, `following`, generic).
- Distribute to local collections.

## [0.14.2] - 2026-01-25

### Fixed

- Skip items in a collection where the read-access check errors.

## [0.14.1] - 2026-01-25

### Fixed

- Better format for `shares` collection `Add`.

## [0.14.0] - 2026-01-25

### Added

- Correctly generate an `Add` activity when an object is liked.

### Changed

- Use 202 Accepted for inbox responses.
- `ActivityDeliverer` uses a queue for delivery.

### Fixed

- More robust behavior when local objects contain bad data.

## [0.13.14] - 2026-01-23

### Changed

- Nock helpers extracted into the `@evanp/activitypub-nock` package for re-use.

## [0.13.13] - 2026-01-22

### Changed

- `#doActivity()` sets `actor`, `id`, `published`, and `updated`.

### Fixed

- Fall back to the user in URL as owner if it's a local object.

## [0.13.12] - 2026-01-22

### Fixed

- More robust bot-actor generation.

## [0.13.11] - 2026-01-22

### Fixed

- Don't redeliver an activity that's already in the inbox.

## [0.13.10] - 2026-01-22

### Added

- Better handling of null key material in the database.

## [0.13.9] - 2026-01-22

### Fixed

- `bot.ok.test` no longer depends on ordering.

## [0.13.8] - 2026-01-22

### Added

- More debug logging for `OKBot`.

## [0.13.7] - 2026-01-22

### Added

- More logging during activity delivery.

## [0.13.6] - 2026-01-22

### Added

- Logging for received activities.

## [0.13.5] - 2026-01-22

### Fixed

- `KeyStorage` uses a zero-length string for the system key.

## [0.13.4] - 2026-01-22

### Fixed

- `OKBot` works in the public inbox context.

## [0.13.3] - 2026-01-22

### Fixed

- Symlink global libs into `/app/` inside Docker.

## [0.13.2] - 2026-01-22

### Fixed

- Path issues in Dockerfile.

## [0.13.1] - 2026-01-22

### Added

- `.npmignore` to exclude unnecessary files.

### Fixed

- Proper path for the `activitypub-bot` script.

## [0.13.0] - 2026-01-22

### Added

- Default bot classes exported from the library.

### Fixed

- Workaround for Express 5 disallowing regexes in routes.

## [0.12.1] - 2026-01-21

### Fixed

- Default bots file wired up from `bin`.

## [0.12.0] - 2026-01-21

### Changed

- Simplified Dockerfile.
- Reorganized top-level scripts and packaged the library.

## [0.11.0] - 2026-01-21

### Added

- `BotContext.announceObject()`.
- `onAnnounce()` callback when an actor's object is shared (#56).
- Thread-context registration for performance.
- Deliver to local members of a remote collection through the shared inbox.
- `ActivityPubClient.items(collection)` async iterator for paged and
  ordered collections.

### Changed

- Express bumped from 4.x to 5.x.

### Fixed

- Better handling of `null` in `KeyStorage`.

## [0.10.0] - 2026-01-15

### Added

- Handle public messages.
- Delivery to followers via shared inbox.
- `sharedInbox` endpoint on the actor.
- Utility to look up usernames that have a given item in a collection.
- Deliver activities to local `followers` and `following` collections.
- Delivery to remote `following` collections.
- Webfinger lookup tools in `BotContext`.
- `BotContext.sendReply()`.
- Microsyntax transformation (hashtags, URLs, mentions) in `BotContext`.

### Changed

- Six delivery cases rationalized: public, local actor, local collection,
  remote actor, remote collection, other.
- Delivery code moved into `ActivityDeliverer`.

### Fixed

- `ActivityDistributor` won't distribute an activity back to the actor.
- Correct type for `Hashtag` in microsyntax.

## [0.9.0] - 2026-01-10

### Added

- `thread` and thread-page routes.
- Thread collection management for remote objects.
- `BotContext.duplicate()`.
- `BotFactory` support for dynamically-provisioned bots: actor routes,
  collections, public key, and inbox handling.
- FEP-5711 inverse properties (`replies`, `likes`, `shares`) on actors
  and new content.

### Fixed

- Conversation tracking in replies.
- Reactions and thread on new content.
- `inReplyTo` for OK bot.
- Correct origin in `actorstorage.test.js`.
- `UrlFormatter.getUserName()` uses `unformat()`.

## [0.8.0] - 2025-09-13

### Added

- Inverse properties on `replies`, `likes`, and `shares`.

## [0.7.5] - 2025-06-03

### Fixed

- Don't handle the same activity a second time.

## [0.7.4] - 2025-06-03

### Changed

- Additional error checks on collection operations.

## [0.7.3] - 2025-06-03

### Fixed

- Outbox route when it contains activities.

## [0.7.2] - 2025-06-03

### Fixed

- `Authorizer.canRead()` checks for object and object.id.
- `HTTPSignature` uses query params when building the signing string.
- Silent logger for `HTTPSignature`.
- `HTTPSignature` handles URLs with parameters.

## [0.7.1] - 2025-05-23

### Fixed

- Quietly fail when delivering to actors with no inbox.

## [0.7.0] - 2025-05-22

### Added

- `OKBot` replies at most once to a mention.
- `BotContext.hasData()`.
- Logger on `BotContext`.
- Logging in `OKBot`.
- Class name in logger output.

## [0.6.0] - 2025-05-22

### Added

- Robustness to key rotation.
- Option to skip the cache in `RemoteKeyStorage`.

### Fixed

- Future and past dates.

## [0.5.7] - 2025-05-17

### Fixed

- `OKBot` mentions the sender correctly.

## [0.5.6] - 2025-05-17

### Fixed

- Better table and queries for `RemotePublicKey`.
- Actually save local public and private keys.

## [0.5.5] - 2025-05-17

### Added

- Log public/private key access.

### Fixed

- Trim `target` and `host` in `HTTPSignature`.

## [0.5.4] - 2025-05-16

### Changed

- Use a list for headers in `HTTPSignature` to make signing replicable.
- Better escaping and trimming in `HTTPSignature`.

## [0.5.3] - 2025-05-16

### Fixed

- Digester test regression.

## [0.5.2] - 2025-05-16

### Fixed

- Signature-header match regex in tests.

## [0.5.1] - 2025-05-16

### Added

- Packaging fixes for the signing work in 0.5.0.

## [0.5.0] - 2025-05-16

### Added

- Sign `Accept`, `Content-Type`, and `User-Agent` headers.

## [0.4.10] - 2025-05-16

### Added

- More HTTP-signature debugging output.

## [0.4.9] - 2025-05-15

### Added

- Debug output for HTTP signatures.

## [0.4.8] - 2025-05-14

### Changed

- All HTTP-signature and digest methods consolidated into dedicated modules.

## [0.4.7] - 2025-05-14

### Changed

- Compare digest algorithms case-independently.

## [0.4.6] - 2025-05-14

### Fixed

- Better handling of key IDs with a fragment.

## [0.4.5] - 2025-05-13

### Added

- Better error reporting in the distributor.
- Log bad incoming activities.

## [0.4.4] - 2025-05-13

### Fixed

- Better `Digest` and `Date` validation, with better error messages.

## [0.4.3] - 2025-05-13

### Fixed

- Bad `Digest` value on outgoing HTTP requests.

## [0.4.2] - 2025-05-13

### Fixed

- Correct method in POST signature.

## [0.4.1] - 2025-05-13

### Fixed

- Common logger used for `ActivityDistributor`.

## [0.4.0] - 2025-05-13

### Added

- `LOG_LEVEL` environment variable.

### Fixed

- Better handling of remote keys with their own URL.
- Use `CryptographicKey` rather than `PublicKey`.

## [0.3.4] - 2025-05-13

### Fixed

- Client doesn't sign requests for HTTP-signature keys unless necessary.

## [0.3.3] - 2025-05-12

### Fixed

- Webfinger endpoint works correctly.

## [0.3.2] - 2025-05-12

### Fixed

- Copy `lib` and `bots` to the correct directories in Docker.
- Multiplatform Docker image.

## [0.3.1] - 2025-05-12

### Fixed

- Copy `bots` directory in Docker.

## [0.3.0] - 2025-05-12

### Added

- Standard bot classes and a new bot architecture.
- Start script.

## [0.2.0] - 2025-05-11

### Added

- Docker image built on tag.
- `/livez` and `/readyz` health-check routes.

## [0.1.0] - 2025-05-10

### Added

- Initial release: ActivityPub bot framework with Webfinger, actor
  routes, inbox/outbox, shared inbox, HTTP Signatures, object and actor
  storage, key storage, bot context API, activity distribution, and
  default bots (`OKBot`, `DoNothingBot`).
- Sequelize drivers for SQLite, Postgres, and MySQL.
- Docker multi-platform build workflow.
- Dependabot configuration.

[Unreleased]: https://github.com/evanp/activitypub-bot/compare/v0.62.0...HEAD
[0.62.0]: https://github.com/evanp/activitypub-bot/compare/v0.61.0...v0.62.0
[0.61.0]: https://github.com/evanp/activitypub-bot/compare/v0.60.1...v0.61.0
[0.60.1]: https://github.com/evanp/activitypub-bot/compare/v0.60.0...v0.60.1
[0.60.0]: https://github.com/evanp/activitypub-bot/compare/v0.59.0...v0.60.0
[0.59.0]: https://github.com/evanp/activitypub-bot/compare/v0.58.1...v0.59.0
[0.58.1]: https://github.com/evanp/activitypub-bot/compare/v0.58.0...v0.58.1
[0.58.0]: https://github.com/evanp/activitypub-bot/compare/v0.57.1...v0.58.0
[0.57.1]: https://github.com/evanp/activitypub-bot/compare/v0.57.0...v0.57.1
[0.57.0]: https://github.com/evanp/activitypub-bot/compare/v0.56.3...v0.57.0
[0.56.3]: https://github.com/evanp/activitypub-bot/compare/v0.56.2...v0.56.3
[0.56.2]: https://github.com/evanp/activitypub-bot/compare/v0.56.1...v0.56.2
[0.56.1]: https://github.com/evanp/activitypub-bot/compare/v0.56.0...v0.56.1
[0.56.0]: https://github.com/evanp/activitypub-bot/compare/v0.55.0...v0.56.0
[0.55.0]: https://github.com/evanp/activitypub-bot/compare/v0.54.5...v0.55.0
[0.54.5]: https://github.com/evanp/activitypub-bot/compare/v0.54.4...v0.54.5
[0.54.4]: https://github.com/evanp/activitypub-bot/compare/v0.54.3...v0.54.4
[0.54.3]: https://github.com/evanp/activitypub-bot/compare/v0.54.2...v0.54.3
[0.54.2]: https://github.com/evanp/activitypub-bot/compare/v0.54.1...v0.54.2
[0.54.1]: https://github.com/evanp/activitypub-bot/compare/v0.54.0...v0.54.1
[0.54.0]: https://github.com/evanp/activitypub-bot/compare/v0.53.1...v0.54.0
[0.53.1]: https://github.com/evanp/activitypub-bot/compare/v0.53.0...v0.53.1
[0.53.0]: https://github.com/evanp/activitypub-bot/compare/v0.52.2...v0.53.0
[0.52.2]: https://github.com/evanp/activitypub-bot/compare/v0.52.1...v0.52.2
[0.52.1]: https://github.com/evanp/activitypub-bot/compare/v0.52.0...v0.52.1
[0.52.0]: https://github.com/evanp/activitypub-bot/compare/v0.51.4...v0.52.0
[0.51.4]: https://github.com/evanp/activitypub-bot/compare/v0.51.3...v0.51.4
[0.51.3]: https://github.com/evanp/activitypub-bot/compare/v0.51.2...v0.51.3
[0.51.2]: https://github.com/evanp/activitypub-bot/compare/v0.51.1...v0.51.2
[0.51.1]: https://github.com/evanp/activitypub-bot/compare/v0.51.0...v0.51.1
[0.51.0]: https://github.com/evanp/activitypub-bot/compare/v0.50.2...v0.51.0
[0.50.2]: https://github.com/evanp/activitypub-bot/compare/v0.50.1...v0.50.2
[0.50.1]: https://github.com/evanp/activitypub-bot/compare/v0.50.0...v0.50.1
[0.50.0]: https://github.com/evanp/activitypub-bot/compare/v0.49.1...v0.50.0
[0.49.1]: https://github.com/evanp/activitypub-bot/compare/v0.49.0...v0.49.1
[0.49.0]: https://github.com/evanp/activitypub-bot/compare/v0.48.2...v0.49.0
[0.48.2]: https://github.com/evanp/activitypub-bot/compare/v0.48.1...v0.48.2
[0.48.1]: https://github.com/evanp/activitypub-bot/compare/v0.48.0...v0.48.1
[0.48.0]: https://github.com/evanp/activitypub-bot/compare/v0.47.1...v0.48.0
[0.47.1]: https://github.com/evanp/activitypub-bot/compare/v0.47.0...v0.47.1
[0.47.0]: https://github.com/evanp/activitypub-bot/compare/v0.46.5...v0.47.0
[0.46.5]: https://github.com/evanp/activitypub-bot/compare/v0.46.4...v0.46.5
[0.46.4]: https://github.com/evanp/activitypub-bot/compare/v0.46.3...v0.46.4
[0.46.3]: https://github.com/evanp/activitypub-bot/compare/v0.46.2...v0.46.3
[0.46.2]: https://github.com/evanp/activitypub-bot/compare/v0.46.1...v0.46.2
[0.46.1]: https://github.com/evanp/activitypub-bot/compare/v0.46.0...v0.46.1
[0.46.0]: https://github.com/evanp/activitypub-bot/compare/v0.45.20...v0.46.0
[0.45.20]: https://github.com/evanp/activitypub-bot/compare/v0.45.19...v0.45.20
[0.45.19]: https://github.com/evanp/activitypub-bot/compare/v0.45.18...v0.45.19
[0.45.18]: https://github.com/evanp/activitypub-bot/compare/v0.45.17...v0.45.18
[0.45.17]: https://github.com/evanp/activitypub-bot/compare/v0.45.16...v0.45.17
[0.45.16]: https://github.com/evanp/activitypub-bot/compare/v0.45.15...v0.45.16
[0.45.15]: https://github.com/evanp/activitypub-bot/compare/v0.45.14...v0.45.15
[0.45.14]: https://github.com/evanp/activitypub-bot/compare/v0.45.13...v0.45.14
[0.45.13]: https://github.com/evanp/activitypub-bot/compare/v0.45.12...v0.45.13
[0.45.12]: https://github.com/evanp/activitypub-bot/compare/v0.45.11...v0.45.12
[0.45.11]: https://github.com/evanp/activitypub-bot/compare/v0.45.10...v0.45.11
[0.45.10]: https://github.com/evanp/activitypub-bot/compare/v0.45.9...v0.45.10
[0.45.9]: https://github.com/evanp/activitypub-bot/compare/v0.45.8...v0.45.9
[0.45.8]: https://github.com/evanp/activitypub-bot/compare/v0.45.7...v0.45.8
[0.45.7]: https://github.com/evanp/activitypub-bot/compare/v0.45.6...v0.45.7
[0.45.6]: https://github.com/evanp/activitypub-bot/compare/v0.45.5...v0.45.6
[0.45.5]: https://github.com/evanp/activitypub-bot/compare/v0.45.4...v0.45.5
[0.45.4]: https://github.com/evanp/activitypub-bot/compare/v0.45.3...v0.45.4
[0.45.3]: https://github.com/evanp/activitypub-bot/compare/v0.45.2...v0.45.3
[0.45.2]: https://github.com/evanp/activitypub-bot/compare/v0.45.1...v0.45.2
[0.45.1]: https://github.com/evanp/activitypub-bot/compare/v0.45.0...v0.45.1
[0.45.0]: https://github.com/evanp/activitypub-bot/compare/v0.44.3...v0.45.0
[0.44.3]: https://github.com/evanp/activitypub-bot/compare/v0.44.2...v0.44.3
[0.44.2]: https://github.com/evanp/activitypub-bot/compare/v0.44.1...v0.44.2
[0.44.1]: https://github.com/evanp/activitypub-bot/compare/v0.44.0...v0.44.1
[0.44.0]: https://github.com/evanp/activitypub-bot/compare/v0.43.3...v0.44.0
[0.43.3]: https://github.com/evanp/activitypub-bot/compare/v0.43.2...v0.43.3
[0.43.2]: https://github.com/evanp/activitypub-bot/compare/v0.43.1...v0.43.2
[0.43.1]: https://github.com/evanp/activitypub-bot/compare/v0.43.0...v0.43.1
[0.43.0]: https://github.com/evanp/activitypub-bot/compare/v0.42.1...v0.43.0
[0.42.1]: https://github.com/evanp/activitypub-bot/compare/v0.42.0...v0.42.1
[0.42.0]: https://github.com/evanp/activitypub-bot/compare/v0.41.3...v0.42.0
[0.41.3]: https://github.com/evanp/activitypub-bot/compare/v0.41.2...v0.41.3
[0.41.2]: https://github.com/evanp/activitypub-bot/compare/v0.41.1...v0.41.2
[0.41.1]: https://github.com/evanp/activitypub-bot/compare/v0.41.0...v0.41.1
[0.41.0]: https://github.com/evanp/activitypub-bot/compare/v0.40.2...v0.41.0
[0.40.2]: https://github.com/evanp/activitypub-bot/compare/v0.40.1...v0.40.2
[0.40.1]: https://github.com/evanp/activitypub-bot/compare/v0.40.0...v0.40.1
[0.40.0]: https://github.com/evanp/activitypub-bot/compare/v0.39.6...v0.40.0
[0.39.6]: https://github.com/evanp/activitypub-bot/compare/v0.39.5...v0.39.6
[0.39.5]: https://github.com/evanp/activitypub-bot/compare/v0.39.4...v0.39.5
[0.39.4]: https://github.com/evanp/activitypub-bot/compare/v0.39.3...v0.39.4
[0.39.3]: https://github.com/evanp/activitypub-bot/compare/v0.39.2...v0.39.3
[0.39.2]: https://github.com/evanp/activitypub-bot/compare/v0.39.1...v0.39.2
[0.39.1]: https://github.com/evanp/activitypub-bot/compare/v0.39.0...v0.39.1
[0.39.0]: https://github.com/evanp/activitypub-bot/compare/v0.38.4...v0.39.0
[0.38.4]: https://github.com/evanp/activitypub-bot/compare/v0.38.3...v0.38.4
[0.38.3]: https://github.com/evanp/activitypub-bot/compare/v0.38.2...v0.38.3
[0.38.2]: https://github.com/evanp/activitypub-bot/compare/v0.38.1...v0.38.2
[0.38.1]: https://github.com/evanp/activitypub-bot/compare/v0.38.0...v0.38.1
[0.38.0]: https://github.com/evanp/activitypub-bot/compare/v0.37.1...v0.38.0
[0.37.1]: https://github.com/evanp/activitypub-bot/compare/v0.37.0...v0.37.1
[0.37.0]: https://github.com/evanp/activitypub-bot/compare/v0.36.2...v0.37.0
[0.36.2]: https://github.com/evanp/activitypub-bot/compare/v0.36.1...v0.36.2
[0.36.1]: https://github.com/evanp/activitypub-bot/compare/v0.36.0...v0.36.1
[0.36.0]: https://github.com/evanp/activitypub-bot/compare/v0.35.0...v0.36.0
[0.35.0]: https://github.com/evanp/activitypub-bot/compare/v0.34.1...v0.35.0
[0.34.1]: https://github.com/evanp/activitypub-bot/compare/v0.34.0...v0.34.1
[0.34.0]: https://github.com/evanp/activitypub-bot/compare/v0.33.0...v0.34.0
[0.33.0]: https://github.com/evanp/activitypub-bot/compare/v0.32.3...v0.33.0
[0.32.3]: https://github.com/evanp/activitypub-bot/compare/v0.32.2...v0.32.3
[0.32.2]: https://github.com/evanp/activitypub-bot/compare/v0.32.1...v0.32.2
[0.32.1]: https://github.com/evanp/activitypub-bot/compare/v0.32.0...v0.32.1
[0.32.0]: https://github.com/evanp/activitypub-bot/compare/v0.31.1...v0.32.0
[0.31.1]: https://github.com/evanp/activitypub-bot/compare/v0.31.0...v0.31.1
[0.31.0]: https://github.com/evanp/activitypub-bot/compare/v0.30.6...v0.31.0
[0.30.6]: https://github.com/evanp/activitypub-bot/compare/v0.30.5...v0.30.6
[0.30.5]: https://github.com/evanp/activitypub-bot/compare/v0.30.4...v0.30.5
[0.30.4]: https://github.com/evanp/activitypub-bot/compare/v0.30.3...v0.30.4
[0.30.3]: https://github.com/evanp/activitypub-bot/compare/v0.30.2...v0.30.3
[0.30.2]: https://github.com/evanp/activitypub-bot/compare/v0.30.1...v0.30.2
[0.30.1]: https://github.com/evanp/activitypub-bot/compare/v0.30.0...v0.30.1
[0.30.0]: https://github.com/evanp/activitypub-bot/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/evanp/activitypub-bot/compare/v0.28.7...v0.29.0
[0.28.7]: https://github.com/evanp/activitypub-bot/compare/v0.28.6...v0.28.7
[0.28.6]: https://github.com/evanp/activitypub-bot/compare/v0.28.5...v0.28.6
[0.28.5]: https://github.com/evanp/activitypub-bot/compare/v0.28.4...v0.28.5
[0.28.4]: https://github.com/evanp/activitypub-bot/compare/v0.28.3...v0.28.4
[0.28.3]: https://github.com/evanp/activitypub-bot/compare/v0.28.2...v0.28.3
[0.28.2]: https://github.com/evanp/activitypub-bot/compare/v0.28.1...v0.28.2
[0.28.1]: https://github.com/evanp/activitypub-bot/compare/v0.28.0...v0.28.1
[0.28.0]: https://github.com/evanp/activitypub-bot/compare/v0.27.1...v0.28.0
[0.27.1]: https://github.com/evanp/activitypub-bot/compare/v0.27.0...v0.27.1
[0.27.0]: https://github.com/evanp/activitypub-bot/compare/v0.26.3...v0.27.0
[0.26.3]: https://github.com/evanp/activitypub-bot/compare/v0.26.2...v0.26.3
[0.26.2]: https://github.com/evanp/activitypub-bot/compare/v0.26.1...v0.26.2
[0.26.1]: https://github.com/evanp/activitypub-bot/compare/v0.26.0...v0.26.1
[0.26.0]: https://github.com/evanp/activitypub-bot/compare/v0.25.1...v0.26.0
[0.25.1]: https://github.com/evanp/activitypub-bot/compare/v0.25.0...v0.25.1
[0.25.0]: https://github.com/evanp/activitypub-bot/compare/v0.24.2...v0.25.0
[0.24.2]: https://github.com/evanp/activitypub-bot/compare/v0.24.1...v0.24.2
[0.24.1]: https://github.com/evanp/activitypub-bot/compare/v0.24.0...v0.24.1
[0.24.0]: https://github.com/evanp/activitypub-bot/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/evanp/activitypub-bot/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/evanp/activitypub-bot/compare/v0.21.2...v0.22.0
[0.21.2]: https://github.com/evanp/activitypub-bot/compare/v0.21.1...v0.21.2
[0.21.1]: https://github.com/evanp/activitypub-bot/compare/v0.21.0...v0.21.1
[0.21.0]: https://github.com/evanp/activitypub-bot/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/evanp/activitypub-bot/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/evanp/activitypub-bot/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/evanp/activitypub-bot/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/evanp/activitypub-bot/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/evanp/activitypub-bot/compare/v0.16.7...v0.17.0
[0.16.7]: https://github.com/evanp/activitypub-bot/compare/v0.16.6...v0.16.7
[0.16.6]: https://github.com/evanp/activitypub-bot/compare/v0.16.5...v0.16.6
[0.16.5]: https://github.com/evanp/activitypub-bot/compare/v0.16.4...v0.16.5
[0.16.4]: https://github.com/evanp/activitypub-bot/compare/v0.16.3...v0.16.4
[0.16.3]: https://github.com/evanp/activitypub-bot/compare/v0.16.2...v0.16.3
[0.16.2]: https://github.com/evanp/activitypub-bot/compare/v0.16.1...v0.16.2
[0.16.1]: https://github.com/evanp/activitypub-bot/compare/v0.16.0...v0.16.1
[0.16.0]: https://github.com/evanp/activitypub-bot/compare/v0.15.4...v0.16.0
[0.15.4]: https://github.com/evanp/activitypub-bot/compare/v0.15.3...v0.15.4
[0.15.3]: https://github.com/evanp/activitypub-bot/compare/v0.15.2...v0.15.3
[0.15.2]: https://github.com/evanp/activitypub-bot/compare/v0.15.1...v0.15.2
[0.15.1]: https://github.com/evanp/activitypub-bot/compare/v0.15.0...v0.15.1
[0.15.0]: https://github.com/evanp/activitypub-bot/compare/v0.14.2...v0.15.0
[0.14.2]: https://github.com/evanp/activitypub-bot/compare/v0.14.1...v0.14.2
[0.14.1]: https://github.com/evanp/activitypub-bot/compare/v0.14.0...v0.14.1
[0.14.0]: https://github.com/evanp/activitypub-bot/compare/v0.13.14...v0.14.0
[0.13.14]: https://github.com/evanp/activitypub-bot/compare/v0.13.13...v0.13.14
[0.13.13]: https://github.com/evanp/activitypub-bot/compare/v0.13.12...v0.13.13
[0.13.12]: https://github.com/evanp/activitypub-bot/compare/v0.13.11...v0.13.12
[0.13.11]: https://github.com/evanp/activitypub-bot/compare/v0.13.10...v0.13.11
[0.13.10]: https://github.com/evanp/activitypub-bot/compare/v0.13.9...v0.13.10
[0.13.9]: https://github.com/evanp/activitypub-bot/compare/v0.13.8...v0.13.9
[0.13.8]: https://github.com/evanp/activitypub-bot/compare/v0.13.7...v0.13.8
[0.13.7]: https://github.com/evanp/activitypub-bot/compare/v0.13.6...v0.13.7
[0.13.6]: https://github.com/evanp/activitypub-bot/compare/v0.13.5...v0.13.6
[0.13.5]: https://github.com/evanp/activitypub-bot/compare/v0.13.4...v0.13.5
[0.13.4]: https://github.com/evanp/activitypub-bot/compare/v0.13.3...v0.13.4
[0.13.3]: https://github.com/evanp/activitypub-bot/compare/v0.13.2...v0.13.3
[0.13.2]: https://github.com/evanp/activitypub-bot/compare/v0.13.1...v0.13.2
[0.13.1]: https://github.com/evanp/activitypub-bot/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/evanp/activitypub-bot/compare/v0.12.1...v0.13.0
[0.12.1]: https://github.com/evanp/activitypub-bot/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/evanp/activitypub-bot/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/evanp/activitypub-bot/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/evanp/activitypub-bot/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/evanp/activitypub-bot/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/evanp/activitypub-bot/compare/v0.7.5...v0.8.0
[0.7.5]: https://github.com/evanp/activitypub-bot/compare/v0.7.4...v0.7.5
[0.7.4]: https://github.com/evanp/activitypub-bot/compare/v0.7.3...v0.7.4
[0.7.3]: https://github.com/evanp/activitypub-bot/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/evanp/activitypub-bot/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/evanp/activitypub-bot/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/evanp/activitypub-bot/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/evanp/activitypub-bot/compare/v0.5.7...v0.6.0
[0.5.7]: https://github.com/evanp/activitypub-bot/compare/v0.5.6...v0.5.7
[0.5.6]: https://github.com/evanp/activitypub-bot/compare/v0.5.5...v0.5.6
[0.5.5]: https://github.com/evanp/activitypub-bot/compare/v0.5.4...v0.5.5
[0.5.4]: https://github.com/evanp/activitypub-bot/compare/v0.5.3...v0.5.4
[0.5.3]: https://github.com/evanp/activitypub-bot/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/evanp/activitypub-bot/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/evanp/activitypub-bot/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/evanp/activitypub-bot/compare/v0.4.10...v0.5.0
[0.4.10]: https://github.com/evanp/activitypub-bot/compare/v0.4.9...v0.4.10
[0.4.9]: https://github.com/evanp/activitypub-bot/compare/v0.4.8...v0.4.9
[0.4.8]: https://github.com/evanp/activitypub-bot/compare/v0.4.7...v0.4.8
[0.4.7]: https://github.com/evanp/activitypub-bot/compare/v0.4.6...v0.4.7
[0.4.6]: https://github.com/evanp/activitypub-bot/compare/v0.4.5...v0.4.6
[0.4.5]: https://github.com/evanp/activitypub-bot/compare/v0.4.4...v0.4.5
[0.4.4]: https://github.com/evanp/activitypub-bot/compare/v0.4.3...v0.4.4
[0.4.3]: https://github.com/evanp/activitypub-bot/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/evanp/activitypub-bot/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/evanp/activitypub-bot/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/evanp/activitypub-bot/compare/v0.3.4...v0.4.0
[0.3.4]: https://github.com/evanp/activitypub-bot/compare/v0.3.3...v0.3.4
[0.3.3]: https://github.com/evanp/activitypub-bot/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/evanp/activitypub-bot/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/evanp/activitypub-bot/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/evanp/activitypub-bot/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/evanp/activitypub-bot/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/evanp/activitypub-bot/tree/v0.1.0
