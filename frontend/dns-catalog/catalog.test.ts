import { describe, expect, it } from 'vitest'
import { dohVariant, excluded, providers, providerVariants, source } from './catalog'
import snapshot from './zapretgui.json'

describe('ZapretGUI DNS snapshot', () => {
  it('preserves every declared transport and published address variant', () => {
    expect(source).toMatchObject({ version: '21.1.7.315', commit: '3d4778f97cdb965fc82e34648a97c1325d942eae', license: 'MIT' })
    expect(providers).toHaveLength(53)
    expect(providers.flatMap(provider => provider.invalid)).toEqual([])
    const totals: Record<string, number> = {}
    for (const provider of providers) {
      for (const { proposal } of provider.variants) totals[proposal.type] = (totals[proposal.type] ?? 0) + 1
    }
    expect(totals).toEqual({ udp: 117, tcp: 117, tls: 30, https: 147, sdns: 16 })
    for (const raw of snapshot.providers) {
      const { variants } = providers.find(provider => provider.name === raw.name)!
      for (const type of ['udp', 'tcp']) {
        const addresses = variants.flatMap(({ proposal }) => 'server' in proposal && proposal.type === type ? [proposal.server] : [])
        expect(addresses).toEqual(raw.encryptedOnly ? [] : [...raw.ipv4, ...raw.ipv6])
      }
      const staticDoh = variants.flatMap(({ proposal, dohTemplate }) => proposal.type === 'https' && dohTemplate ? [proposal.server] : [])
      expect(staticDoh).toEqual(raw.dohAddresses ?? [])
    }
  })

  it('preserves filter paths, IPv6 families and the template hostname on fixed IPs', () => {
    const cloudflare = providers.find(provider => provider.name === 'Cloudflare')!
    expect(cloudflare.variants).toContainEqual(expect.objectContaining({
      endpoint: '[2606:4700:4700::1001]:443', family: 'IPv6', needsBootstrap: false,
      dohTemplate: 'https://cloudflare-dns.com/dns-query',
      proposal: {
        type: 'https', server: '2606:4700:4700::1001', server_port: 443, path: '/dns-query',
        tls: { enabled: true, server_name: 'cloudflare-dns.com' },
      },
    }))
    expect(providers.find(provider => provider.name === 'Control D Без рекламы')?.variants).toContainEqual(expect.objectContaining({
      needsBootstrap: true,
      proposal: expect.objectContaining({ type: 'https', server: 'freedns.controld.com', path: '/p2' }),
    }))
    expect(providers.find(provider => provider.name === 'Zapret DNS')?.variants.every(({ proposal }) => proposal.type === 'https')).toBe(true)
  })

  it('keeps the original direct DNSCrypt stamp and explains relay exclusions', () => {
    const raw = snapshot.dnscrypt[0]
    expect(providers.find(provider => provider.name === raw.name)?.variants).toEqual([{
      proposal: { type: 'sdns', stamp: raw.stamp }, endpoint: '9.9.9.10:8443', family: 'IPv4',
    }])
    expect([excluded.localModes.length, excluded.dnscryptRelays.length, excluded.odohServers.length, excluded.odohRelays.length]).toEqual([3, 13, 3, 2])
  })

  it('retains a nondefault port and escaped URL path and rejects lossy proposals', () => {
    expect(dohVariant('https://resolver.example:4443/dns%2Fquery/')).toMatchObject({
      needsBootstrap: true,
      proposal: { type: 'https', server: 'resolver.example', server_port: 4443, path: '/dns%2Fquery/', tls: { server_name: 'resolver.example' } },
    })
    for (const bad of ['http://resolver.example', 'https://user@resolver.example', 'https://resolver.example:0/ok',
      'https://resolver.example:99999/ok', 'https://resolver.example/ok?profile=required', 'https://resolver.example/ok#fragment']) {
      expect(dohVariant(bad)).toBeUndefined()
    }
    expect(providerVariants({ name: 'Invalid', group: 'other', ipv4: [], ipv6: [], dot: 'wrong.example:443', doh: 'not/url' }))
      .toMatchObject({ variants: [], invalid: ['wrong.example:443', 'not/url'] })
  })
})
