import type { DnsServerProposal } from '@solovey/component-ui/dns-servers'
import snapshot from './zapretgui.json'

export const source = snapshot.source
export const excluded = snapshot.excluded

type AddressFamily = 'IPv4' | 'IPv6'

export interface ResolverVariant {
  proposal: DnsServerProposal
  endpoint: string
  family?: AddressFamily
  needsBootstrap?: boolean
  dohTemplate?: string
}

interface ProviderData {
  group: string
  name: string
  ipv4: string[]
  ipv6: string[]
  doh?: string
  dohAddresses?: string[]
  dot?: string
  encryptedOnly?: boolean
  sourceNote?: string
  status?: string
  dnssec?: boolean
  limitedSourceEvidence?: boolean
}

export interface CatalogProvider {
  group: string
  name: string
  operator?: string
  sourceNote?: string
  status?: string
  dnssec?: boolean
  limitedSourceEvidence?: boolean
  variants: ResolverVariant[]
  invalid: string[]
}

const hostnamePattern = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i
const stampPattern = /^sdns:\/\/[A-Za-z0-9_-]+$/
const addressFamily = (address: string): AddressFamily => address.includes(':') ? 'IPv6' : 'IPv4'
const socketAddress = (address: string, port: number) => addressFamily(address) === 'IPv6' ? `[${address}]:${port}` : `${address}:${port}`

export function dohVariant(endpoint: string): ResolverVariant | undefined {
  try {
    // The native DNS path accepts a URL path, with no separate query or fragment field.
    if (!/^https:\/\/[^/?#]+/i.test(endpoint) || /[\s\\?#]/.test(endpoint)) return
    const url = new URL(endpoint)
    const port = url.port ? Number(url.port) : 443
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1')
    if (url.username || url.password || port === 0) return
    const literal = host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host)
    if (!literal && !hostnamePattern.test(host)) return
    return {
      proposal: {
        type: 'https', server: host, server_port: port, path: url.pathname,
        tls: { enabled: true, server_name: host },
      },
      endpoint,
      family: literal ? addressFamily(host) : undefined,
      needsBootstrap: !literal,
    }
  } catch {
    return undefined
  }
}

function plainVariants(addresses: string[]): ResolverVariant[] {
  return addresses.flatMap(server => (['udp', 'tcp'] as const).map(type => ({
    proposal: { type, server, server_port: 53 },
    endpoint: socketAddress(server, 53),
    family: addressFamily(server),
  })))
}

export function providerVariants(data: ProviderData): CatalogProvider {
  const { ipv4, ipv6, doh, dohAddresses, dot, encryptedOnly, ...info } = data
  const variants = encryptedOnly ? [] : plainVariants([...ipv4, ...ipv6])
  const invalid: string[] = []
  if (dot) {
    if (hostnamePattern.test(dot)) {
      variants.push({
        proposal: { type: 'tls', server: dot, server_port: 853, tls: { enabled: true, server_name: dot } },
        endpoint: `${dot}:853`, needsBootstrap: true,
      })
    } else invalid.push(dot)
  }
  if (doh) {
    const variant = dohVariant(doh)
    if (variant) {
      variants.push(variant)
      if (!variant.family && variant.proposal.type === 'https') {
        for (const address of dohAddresses ?? []) {
          variants.push({
            ...variant,
            proposal: { ...variant.proposal, server: address },
            endpoint: socketAddress(address, variant.proposal.server_port), family: addressFamily(address),
            needsBootstrap: false, dohTemplate: doh,
          })
        }
      }
    } else invalid.push(doh)
  }
  return { ...info, variants, invalid }
}

export const providers: CatalogProvider[] = [
  ...snapshot.providers.map(providerVariants),
  ...snapshot.dnscrypt.map(({ name, operator, stamp, address, family }): CatalogProvider => ({
    group: 'dnscrypt', name, operator,
    variants: stampPattern.test(stamp) ? [{
      proposal: { type: 'sdns', stamp }, endpoint: address,
      family: family === 'IPv6' ? 'IPv6' : 'IPv4',
    }] : [],
    invalid: stampPattern.test(stamp) ? [] : [name],
  })),
]

export const protocols = {
  udp: 'UDP', tcp: 'TCP', tls: 'DoT', https: 'DoH', quic: 'DoQ', h3: 'DoH3', sdns: 'DNSCrypt',
} satisfies Record<DnsServerProposal['type'], string>
