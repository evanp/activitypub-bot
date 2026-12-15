import { readFileSync } from 'node:fs'

function loadDocument (filename) {
  return JSON.parse(readFileSync(new URL(filename, import.meta.url), 'utf8'))
}

export default [
  {
    name: 'FEP 0391',
    urls: [
      'https://w3id.org/fep/0391',
      'https://w3id.org/fep/0391/',
      'https://w3id.org/fep/0391.jsonld'
    ],
    document: loadDocument('./fep-0391.jsonld')
  },
  {
    name: 'FEP 0499',
    urls: [
      'https://w3id.org/fep/0499',
      'https://w3id.org/fep/0499/',
      'https://w3id.org/fep/0499.jsonld'
    ],
    document: loadDocument('./fep-0499.jsonld')
  },
  {
    name: 'FEP 0837',
    urls: [
      'https://w3id.org/fep/0837',
      'https://w3id.org/fep/0837/',
      'https://w3id.org/fep/0837.jsonld'
    ],
    document: loadDocument('./fep-0837.jsonld')
  },
  {
    name: 'FEP 1580',
    urls: [
      'https://w3id.org/fep/1580',
      'https://w3id.org/fep/1580/',
      'https://w3id.org/fep/1580.jsonld'
    ],
    document: loadDocument('./fep-1580.jsonld')
  },
  {
    name: 'FEP 171b',
    urls: [
      'https://w3id.org/fep/171b',
      'https://w3id.org/fep/171b/',
      'https://w3id.org/fep/171b.jsonld'
    ],
    document: loadDocument('./fep-171b.jsonld')
  },
  {
    name: 'FEP 1985',
    urls: [
      'https://w3id.org/fep/1985',
      'https://w3id.org/fep/1985/',
      'https://w3id.org/fep/1985.jsonld'
    ],
    document: loadDocument('./fep-1985.jsonld')
  },
  {
    name: 'FEP 22cd',
    urls: [
      'https://w3id.org/fep/22cd',
      'https://w3id.org/fep/22cd/',
      'https://w3id.org/fep/22cd.jsonld'
    ],
    document: loadDocument('./fep-22cd.jsonld')
  },
  {
    name: 'FEP 268d',
    urls: [
      'https://w3id.org/fep/268d',
      'https://w3id.org/fep/268d/',
      'https://w3id.org/fep/268d.jsonld'
    ],
    document: loadDocument('./fep-268d.jsonld')
  },
  {
    name: 'FEP 2e40',
    urls: [
      'https://w3id.org/fep',
      'https://w3id.org/fep/',
      'https://raw.codeberg.page/fediverse/fep/feps/assets/fep-2e40/namespace.json'
    ],
    document: loadDocument('./fep-2e40.jsonld')
  },
  {
    name: 'FEP 2fa1',
    urls: [
      'https://w3id.org/fep/2fa1',
      'https://w3id.org/fep/2fa1/',
      'https://w3id.org/fep/2fa1.jsonld'
    ],
    document: loadDocument('./fep-2fa1.jsonld')
  },
  {
    name: 'FEP 336f',
    urls: [
      'https://w3id.org/fep/336f',
      'https://w3id.org/fep/336f/',
      'https://w3id.org/fep/336f.jsonld'
    ],
    document: loadDocument('./fep-336f.jsonld')
  },
  {
    name: 'FEP 34c1',
    urls: [
      'https://w3id.org/fep/34c1',
      'https://w3id.org/fep/34c1/',
      'https://w3id.org/fep/34c1.jsonld'
    ],
    document: loadDocument('./fep-34c1.jsonld')
  },
  {
    name: 'FEP 34ec',
    urls: [
      'https://w3id.org/fep/34ec',
      'https://w3id.org/fep/34ec/',
      'https://w3id.org/fep/34ec.jsonld'
    ],
    document: loadDocument('./fep-34ec.jsonld')
  },
  {
    name: 'FEP 3ab2',
    urls: [
      'https://w3id.org/fep/3ab2',
      'https://w3id.org/fep/3ab2/',
      'https://w3id.org/fep/3ab2.jsonld'
    ],
    document: loadDocument('./fep-3ab2.jsonld')
  },
  {
    name: 'FEP 4f18',
    urls: [
      'https://w3id.org/fep/4f18',
      'https://w3id.org/fep/4f18/',
      'https://w3id.org/fep/4f18.jsonld'
    ],
    document: loadDocument('./fep-4f18.jsonld')
  },
  {
    name: 'FEP 5711',
    urls: [
      'https://w3id.org/fep/5711',
      'https://w3id.org/fep/5711/',
      'https://w3id.org/fep/5711.jsonld'
    ],
    document: loadDocument('./fep-5711.jsonld')
  },
  {
    name: 'FEP 5e53',
    urls: [
      'https://w3id.org/fep/5e53',
      'https://w3id.org/fep/5e53/',
      'https://w3id.org/fep/5e53.jsonld'
    ],
    document: loadDocument('./fep-5e53.jsonld')
  },
  {
    name: 'FEP 6757',
    urls: [
      'https://w3id.org/fep/6757',
      'https://w3id.org/fep/6757/',
      'https://w3id.org/fep/6757.jsonld'
    ],
    document: loadDocument('./fep-6757.jsonld')
  },
  {
    name: 'FEP 7502',
    urls: [
      'https://w3id.org/fep/7502',
      'https://w3id.org/fep/7502/',
      'https://w3id.org/fep/7502.jsonld'
    ],
    document: loadDocument('./fep-7502.jsonld')
  },
  {
    name: 'FEP 7628',
    urls: [
      'https://w3id.org/fep/7628',
      'https://w3id.org/fep/7628/',
      'https://w3id.org/fep/7628.jsonld'
    ],
    document: loadDocument('./fep-7628.jsonld')
  },
  {
    name: 'FEP 7aa9',
    urls: [
      'https://w3id.org/fep/7aa9',
      'https://w3id.org/fep/7aa9/',
      'https://w3id.org/fep/7aa9.jsonld'
    ],
    document: loadDocument('./fep-7aa9.jsonld')
  },
  {
    name: 'FEP 7bad',
    urls: [
      'https://w3id.org/fep/7bad',
      'https://w3id.org/fep/7bad/',
      'https://w3id.org/fep/7bad.jsonld'
    ],
    document: loadDocument('./fep-7bad.jsonld')
  },
  {
    name: 'FEP 844e',
    urls: [
      'https://w3id.org/fep/844e',
      'https://w3id.org/fep/844e/',
      'https://w3id.org/fep/844e.jsonld'
    ],
    document: loadDocument('./fep-844e.jsonld')
  },
  {
    name: 'FEP 888d',
    urls: [
      'https://w3id.org/fep/888d',
      'https://w3id.org/fep/888d/',
      'https://w3id.org/fep/888d.jsonld'
    ],
    document: loadDocument('./fep-888d.jsonld')
  },
  {
    name: 'FEP 8a8e',
    urls: [
      'https://w3id.org/fep/8a8e',
      'https://w3id.org/fep/8a8e/',
      'https://w3id.org/fep/8a8e.jsonld'
    ],
    document: loadDocument('./fep-8a8e.jsonld')
  },
  {
    name: 'FEP 9091',
    urls: [
      'https://w3id.org/fep/9091',
      'https://w3id.org/fep/9091/',
      'https://w3id.org/fep/9091.jsonld'
    ],
    document: loadDocument('./fep-9091.jsonld')
  },
  {
    name: 'FEP 9967',
    urls: [
      'https://w3id.org/fep/9967',
      'https://w3id.org/fep/9967/',
      'https://w3id.org/fep/9967.jsonld'
    ],
    document: loadDocument('./fep-9967.jsonld')
  },
  {
    name: 'FEP a070',
    urls: [
      'https://w3id.org/fep/a070',
      'https://w3id.org/fep/a070/',
      'https://w3id.org/fep/a070.jsonld'
    ],
    document: loadDocument('./fep-a070.jsonld')
  },
  {
    name: 'FEP a1d1',
    urls: [
      'https://w3id.org/fep/a1d1',
      'https://w3id.org/fep/a1d1/',
      'https://w3id.org/fep/a1d1.jsonld'
    ],
    document: loadDocument('./fep-a1d1.jsonld')
  },
  {
    name: 'FEP a427',
    urls: [
      'https://w3id.org/fep/a427',
      'https://w3id.org/fep/a427/',
      'https://w3id.org/fep/a427.jsonld'
    ],
    document: loadDocument('./fep-a427.jsonld')
  },
  {
    name: 'FEP ae51',
    urls: [
      'https://w3id.org/fep/ae51',
      'https://w3id.org/fep/ae51/',
      'https://w3id.org/fep/ae51.jsonld',
      'https://w3id.org/fep/ae51/context.jsonld'
    ],
    document: loadDocument('./fep-ae51.jsonld')
  },
  {
    name: 'FEP b06c',
    urls: [
      'https://w3id.org/fep/b06c',
      'https://w3id.org/fep/b06c/',
      'https://w3id.org/fep/b06c.jsonld'
    ],
    document: loadDocument('./fep-b06c.jsonld')
  },
  {
    name: 'FEP bad1',
    urls: [
      'https://w3id.org/fep/bad1',
      'https://w3id.org/fep/bad1/',
      'https://w3id.org/fep/bad1.jsonld'
    ],
    document: loadDocument('./fep-bad1.jsonld')
  },
  {
    name: 'FEP c0a8',
    urls: [
      'https://w3id.org/fep/c0a8',
      'https://w3id.org/fep/c0a8/',
      'https://w3id.org/fep/c0a8.jsonld'
    ],
    document: loadDocument('./fep-c0a8.jsonld')
  },
  {
    name: 'FEP c0e0',
    urls: [
      'https://w3id.org/fep/c0e0',
      'https://w3id.org/fep/c0e0/',
      'https://w3id.org/fep/c0e0.jsonld'
    ],
    document: loadDocument('./fep-c0e0.jsonld')
  },
  {
    name: 'FEP c16b',
    urls: [
      'https://w3id.org/fep/c16b',
      'https://w3id.org/fep/c16b/',
      'https://w3id.org/fep/c16b.jsonld'
    ],
    document: loadDocument('./fep-c16b.jsonld')
  },
  {
    name: 'FEP c390',
    urls: [
      'https://w3id.org/fep/c390',
      'https://w3id.org/fep/c390/',
      'https://w3id.org/fep/c390.jsonld'
    ],
    document: loadDocument('./fep-c390.jsonld')
  },
  {
    name: 'FEP d8c8',
    urls: [
      'https://w3id.org/fep/d8c8',
      'https://w3id.org/fep/d8c8/',
      'https://w3id.org/fep/d8c8.jsonld'
    ],
    document: loadDocument('./fep-d8c8.jsonld')
  },
  {
    name: 'FEP db70',
    urls: [
      'https://w3id.org/fep/db70',
      'https://w3id.org/fep/db70/',
      'https://w3id.org/fep/db70.jsonld'
    ],
    document: loadDocument('./fep-db70.jsonld')
  },
  {
    name: 'FEP de8d',
    urls: [
      'https://w3id.org/fep/de8d',
      'https://w3id.org/fep/de8d/',
      'https://w3id.org/fep/de8d.jsonld'
    ],
    document: loadDocument('./fep-de8d.jsonld')
  },
  {
    name: 'FEP e03f',
    urls: [
      'https://w3id.org/fep/e03f',
      'https://w3id.org/fep/e03f/',
      'https://w3id.org/fep/e03f.jsonld'
    ],
    document: loadDocument('./fep-e03f.jsonld')
  },
  {
    name: 'FEP e4de',
    urls: [
      'https://w3id.org/fep/e4de',
      'https://w3id.org/fep/e4de/',
      'https://w3id.org/fep/e4de.jsonld'
    ],
    document: loadDocument('./fep-e4de.jsonld')
  },
  {
    name: 'FEP ef61',
    urls: [
      'https://w3id.org/fep/ef61',
      'https://w3id.org/fep/ef61/',
      'https://w3id.org/fep/ef61.jsonld'
    ],
    document: loadDocument('./fep-ef61.jsonld')
  },
  {
    name: 'FEP f011',
    urls: [
      'https://w3id.org/fep/f011',
      'https://w3id.org/fep/f011/',
      'https://w3id.org/fep/f011.jsonld'
    ],
    document: loadDocument('./fep-f011.jsonld')
  },
  {
    name: 'FEP f12e',
    urls: [
      'https://w3id.org/fep/f12e',
      'https://w3id.org/fep/f12e/',
      'https://w3id.org/fep/f12e.jsonld'
    ],
    document: loadDocument('./fep-f12e.jsonld')
  },
  {
    name: 'FEP f799',
    urls: [
      'https://w3id.org/fep/f799',
      'https://w3id.org/fep/f799/',
      'https://w3id.org/fep/f799.jsonld'
    ],
    document: loadDocument('./fep-f799.jsonld')
  },
  {
    name: 'FEP fe34',
    urls: [
      'https://w3id.org/fep/fe34',
      'https://w3id.org/fep/fe34/',
      'https://w3id.org/fep/fe34.jsonld'
    ],
    document: loadDocument('./fep-fe34.jsonld')
  },
  {
    name: 'FEP 888d alternate',
    urls: [
      'https://raw.codeberg.page/fediverse/fep/fep/888d/context-alternate.jsonld'
    ],
    document: loadDocument('./fep-888d-alternate.jsonld')
  },
  {
    name: 'socialweb blocked/1.0.0',
    urls: [
      'https://purl.archive.org/socialweb/blocked/1.0.0',
      'https://evanp.github.io/socialweb/blocked/1.0.0.jsonld',
      'https://purl.archive.org/socialweb/blocked/1.0'
    ],
    document: loadDocument('./socialweb-blocked-1.0.0.jsonld')
  },
  {
    name: 'socialweb blocked/2.0.0',
    urls: [
      'https://purl.archive.org/socialweb/blocked/2.0.0',
      'https://evanp.github.io/socialweb/blocked/2.0.0.jsonld',
      'https://purl.archive.org/socialweb/blocked/2.0',
      'https://purl.archive.org/socialweb/blocked',
      'https://evanp.github.io/socialweb/blocked.jsonld',
      'https://purl.archive.org/socialweb/blocks',
      'https://evanp.github.io/socialweb/blocks.jsonld'
    ],
    document: loadDocument('./socialweb-blocked-2.0.0.jsonld')
  },
  {
    name: 'socialweb blocks/1.0.0',
    urls: [
      'https://purl.archive.org/socialweb/blocks/1.0.0',
      'https://evanp.github.io/socialweb/blocks/1.0.0.jsonld',
      'https://purl.archive.org/socialweb/blocks/1.0'
    ],
    document: loadDocument('./socialweb-blocks-1.0.0.jsonld')
  },
  {
    name: 'socialweb oauth/1.0.0',
    urls: [
      'https://purl.archive.org/socialweb/oauth/1.0.0',
      'https://evanp.github.io/socialweb/oauth/1.0.0.jsonld',
      'https://purl.archive.org/socialweb/oauth/1.0'
    ],
    document: loadDocument('./socialweb-oauth-1.0.0.jsonld')
  },
  {
    name: 'socialweb oauth/1.1.0',
    urls: [
      'https://purl.archive.org/socialweb/oauth/1.1.0',
      'https://evanp.github.io/socialweb/oauth/1.1.0.jsonld',
      'https://purl.archive.org/socialweb/oauth/1.1'
    ],
    document: loadDocument('./socialweb-oauth-1.1.0.jsonld')
  },
  {
    name: 'socialweb oauth/1.2.0',
    urls: [
      'https://purl.archive.org/socialweb/oauth/1.2.0',
      'https://evanp.github.io/socialweb/oauth/1.2.0.jsonld',
      'https://purl.archive.org/socialweb/oauth/1.2'
    ],
    document: loadDocument('./socialweb-oauth-1.2.0.jsonld')
  },
  {
    name: 'socialweb oauth/2.0.0',
    urls: [
      'https://purl.archive.org/socialweb/oauth/2.0.0',
      'https://evanp.github.io/socialweb/oauth/2.0.0.jsonld',
      'https://purl.archive.org/socialweb/oauth/2.0',
      'https://purl.archive.org/socialweb/oauth',
      'https://evanp.github.io/socialweb/oauth.jsonld'
    ],
    document: loadDocument('./socialweb-oauth-2.0.0.jsonld')
  },
  {
    name: 'socialweb pending/1.0.0',
    urls: [
      'https://purl.archive.org/socialweb/pending/1.0.0',
      'https://evanp.github.io/socialweb/pending/1.0.0.jsonld',
      'https://purl.archive.org/socialweb/pending/1.0'
    ],
    document: loadDocument('./socialweb-pending-1.0.0.jsonld')
  },
  {
    name: 'socialweb pending/1.1.0',
    urls: [
      'https://purl.archive.org/socialweb/pending/1.1.0',
      'https://evanp.github.io/socialweb/pending/1.1.0.jsonld',
      'https://purl.archive.org/socialweb/pending/1.1',
      'https://purl.archive.org/socialweb/pending',
      'https://evanp.github.io/socialweb/pending.jsonld'
    ],
    document: loadDocument('./socialweb-pending-1.1.0.jsonld')
  },
  {
    name: 'socialweb seekitem/1.0.0',
    urls: [
      'https://purl.archive.org/socialweb/seekitem/1.0.0',
      'https://evanp.github.io/socialweb/seekitem/1.0.0.jsonld',
      'https://purl.archive.org/socialweb/seekitem/1.0',
      'https://purl.archive.org/socialweb/seekitem'
    ],
    document: loadDocument('./socialweb-seekitem-1.0.0.jsonld')
  },
  {
    name: 'socialweb thread/1.0.0',
    urls: [
      'https://purl.archive.org/socialweb/thread/1.0.0',
      'https://evanp.github.io/socialweb/thread/1.0.0.jsonld'
    ],
    document: loadDocument('./socialweb-thread-1.0.0.jsonld')
  },
  {
    name: 'socialweb thread/1.0.1',
    urls: [
      'https://purl.archive.org/socialweb/thread/1.0.1',
      'https://evanp.github.io/socialweb/thread/1.0.1.jsonld',
      'https://purl.archive.org/socialweb/thread/1.0',
      'https://purl.archive.org/socialweb/thread',
      'https://evanp.github.io/socialweb/thread.jsonld'
    ],
    document: loadDocument('./socialweb-thread-1.0.1.jsonld')
  },
  {
    name: 'socialweb webfinger',
    urls: [
      'https://purl.archive.org/socialweb/webfinger',
      'https://evanp.github.io/socialweb/webfinger.jsonld'
    ],
    document: loadDocument('./socialweb-webfinger.jsonld')
  },
  {
    name: 'W3C Controlled Identifiers',
    urls: [
      'https://www.w3.org/ns/cid/v1'
    ],
    document: loadDocument('./w3c-controlled-identifiers.jsonld')
  },
  {
    name: 'Security v1',
    urls: [
      'https://w3id.org/security/v1'
    ],
    document: loadDocument('./security-v1.jsonld')
  },
  {
    name: 'Identity v1',
    urls: [
      'https://w3id.org/identity/v1'
    ],
    document: loadDocument('./identity-v1.jsonld')
  },
  {
    name: 'Data Integrity v1',
    urls: [
      'https://w3id.org/security/data-integrity/v1'
    ],
    document: loadDocument('./data-integrity-v1.jsonld')
  },
  {
    name: 'DID v1',
    urls: [
      'https://www.w3.org/ns/did/v1'
    ],
    document: loadDocument('./did-v1.jsonld')
  },
  {
    name: 'Multikey v1',
    urls: [
      'https://w3id.org/security/multikey/v1'
    ],
    document: loadDocument('./multikey-v1.jsonld')
  },
  {
    name: 'GoToSocial',
    urls: [
      'https://gotosocial.org/ns'
    ],
    document: loadDocument('./gotosocial.jsonld')
  },
  {
    name: 'Miscellany',
    urls: [
      'https://purl.archive.org/miscellany'
    ],
    document: loadDocument('./miscellany.jsonld')
  }
]
