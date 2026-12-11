import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
const owner = '[A-Za-z0-9-]+'
const firstParty = /^(github\.com\/[^/]+\/solovey-[a-z0-9-]+)(?=\/|$)/i
const backendPackages = ['security', 'entityidentity', 'storage/model', 'storage/entityidentity', 'storage/sqliteident']

export function verifyProjection({ version, references, registryProjectionSHA256 }) {
  const modules = {
    'backend.module': 'solovey-backend',
    'component-import-xui.module': 'solovey-component-import-xui',
    'contracts.module': 'solovey-contracts',
    'host.module': 'solovey-host',
  }
  assert.equal(version, 1)
  assert.deepEqual(Object.keys(references), [...Object.keys(modules), 'frontend.repository'].sort())
  assert.equal(createHash('sha256').update(JSON.stringify({ version, references })).digest('hex'),
    registryProjectionSHA256, 'Source projection digest drift')
  for (const [key, slug] of Object.entries(modules)) {
    assert.match(references[key], new RegExp(`^github\\.com/${owner}/${slug}$`), key)
  }
  assert.match(references['frontend.repository'], new RegExp(`^${owner}/solovey-frontend$`))
  return references
}

export function sdkCheckout(references, pin) {
  const repository = references['frontend.repository']
  assert.match(pin.repository, new RegExp(`^${owner}/solovey-frontend$`), 'Invalid Frontend SDK provenance')
  assert.match(pin.sourceCommit, /^[a-f0-9]{40}$/, 'Invalid Frontend SDK commit')
  return { repository, commit: pin.sourceCommit }
}

export function verifyClosure(references, lock, modules, packages) {
  const own = references['component-import-xui.module']
  const backend = references['backend.module']
  const contracts = references['contracts.module']
  const allowedModules = new Set([own, backend, contracts, references['host.module']])
  const allowedBackend = new Set(backendPackages.map(name => `${backend}/${name}`))
  assert.equal(lock.Module.Path, own, 'Unexpected Import module identity')
  assert.ok(lock.Require.some(entry => entry.Path === backend && !entry.Indirect), 'Missing direct Backend pin')
  assert.ok(!lock.Replace?.length, 'Module replacements are prohibited')
  for (const name of modules) {
    assert.ok(!name.includes(' => '), `Module replacement: ${name}`)
    if (firstParty.test(name)) assert.ok(allowedModules.has(name), `Unexpected first-party module: ${name}`)
  }
  for (const line of packages) {
    const name = line.split(/\s+/, 1)[0]
    const module = firstParty.exec(name)?.[1]
    if (!module || module === own || module === contracts) continue
    assert.ok(allowedBackend.has(name), `Import must not link a Panel runtime or destination database owner: ${name}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const references = verifyProjection(read('../.github/solovey-sources.json'))
  const mode = process.argv[2]
  if (mode === 'sdk') {
    for (const [key, value] of Object.entries(sdkCheckout(references, read('../HOST_UI_PIN.json')))) console.log(`${key}=${value}`)
  } else if (mode === 'deps') {
    const go = (...args) => execFileSync('go', args, { encoding: 'utf8', env: { ...process.env, GOWORK: 'off', GOFLAGS: '-mod=readonly' } })
    const lines = text => text.trim().split(/\r?\n/)
    verifyClosure(references, JSON.parse(go('mod', 'edit', '-json')),
      lines(go('list', '-m', '-f', '{{.Path}}{{if .Replace}} => {{.Replace.Path}}{{end}}', 'all')),
      lines(go('list', '-deps', '-test', './...')))
    console.log('Import source projection and dependency boundaries verified')
  } else {
    throw Error('Usage: node tools/source-inputs.mjs sdk|deps')
  }
}
