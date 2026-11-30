<template>
  <v-dialog v-model="visible" scrollable max-width="760">
    <template #activator="{ props: activatorProps }">
      <v-btn v-bind="activatorProps" color="primary" variant="tonal" prepend-icon="mdi-database-import-outline" data-testid="dns-catalog-open">
        {{ $t('dnsCatalog.open') }}
      </v-btn>
    </template>
    <v-card>
      <v-card-title>{{ $t('dnsCatalog.title') }}</v-card-title>
      <v-card-text>
        <div class="catalog-filters mb-3">
          <v-text-field
            v-model="query" :label="$t('dnsCatalog.search')" prepend-inner-icon="mdi-magnify"
            density="compact" hide-details clearable data-testid="dns-catalog-search"
          />
          <v-select v-model="protocol" :items="transportOptions" :label="$t('dnsCatalog.protocol')" density="compact" hide-details />
        </div>
        <p class="text-body-2 mb-3">{{ $t('dnsCatalog.workflow') }}</p>
        <v-alert v-if="ctx.firstServer" color="info" variant="tonal" density="compact" class="mb-3">{{ $t('dnsCatalog.firstServer') }}</v-alert>
        <v-alert v-if="selectionChanged" type="warning" variant="tonal" density="compact" class="mb-3" role="status">{{ $t('dnsCatalog.selectionChanged') }}</v-alert>
        <p v-if="!groups.length" role="status" class="text-medium-emphasis">{{ $t('dnsCatalog.empty') }}</p>
        <section v-for="group in groups" :key="group.id" class="mb-4">
          <h3 class="text-subtitle-2 mb-1">{{ $t(`dnsCatalog.groups.${group.id}`) }}</h3>
          <details v-for="provider in group.items" :key="provider.name" class="catalog-provider" :data-testid="`dns-catalog-provider-${provider.name}`">
            <summary>
              <span class="font-weight-medium">{{ provider.name }}</span>
              <span class="text-caption text-medium-emphasis ms-2">{{ transportSummary(provider) }}</span>
            </summary>
            <div class="catalog-provider__inner">
              <p v-if="provider.operator" class="text-caption mb-1">{{ $t('dnsCatalog.operator', { name: provider.operator }) }}</p>
              <p v-if="provider.sourceNote" class="text-caption mb-1">{{ $t('dnsCatalog.sourceNote', { text: provider.sourceNote }) }}</p>
              <p v-if="provider.group === 'specialized'" class="text-caption mb-1">{{ $t('dnsCatalog.specialized') }}</p>
              <p v-if="provider.status" class="text-caption mb-1">{{ $t(`dnsCatalog.status.${provider.status}`) }}</p>
              <p v-if="provider.dnssec" class="text-caption mb-1">{{ $t('dnsCatalog.sourceDnssec') }}</p>
              <p v-if="provider.limitedSourceEvidence" class="text-caption mb-1">{{ $t('dnsCatalog.limitedSourceEvidence') }}</p>
              <ul class="catalog-variants" :aria-label="provider.name">
                <li v-for="variant in provider.variants" :key="`${variant.proposal.type}:${variant.endpoint}`" :data-testid="`dns-catalog-variant-${variant.proposal.type}`">
                  <div class="catalog-endpoint">
                    <div><strong>{{ protocols[variant.proposal.type] }}</strong> · <code>{{ variant.endpoint }}</code> <span v-if="variant.family" class="text-caption">{{ variant.family }}</span></div>
                    <div v-if="variant.dohTemplate" class="text-caption text-medium-emphasis">{{ $t('dnsCatalog.fixedDoh', { url: variant.dohTemplate }) }}</div>
                    <div v-if="variant.needsBootstrap" class="text-caption text-medium-emphasis">{{ $t('dnsCatalog.bootstrap') }}</div>
                    <div v-if="variant.proposal.type === 'sdns'" class="text-caption text-medium-emphasis">{{ $t('dnsCatalog.stamp') }}</div>
                    <div v-if="!variant.capability.available" class="text-caption text-medium-emphasis" role="status">
                      {{ $t('dnsCatalog.unavailable') }} {{ variant.capability.reason }}
                    </div>
                    <div v-if="variant.match.exact.length" class="text-caption" role="status">{{ $t('dnsCatalog.exact', { tags: variant.match.exact.join(', ') }) }}</div>
                    <div v-if="variant.match.configured.length" class="text-caption" role="status">{{ $t('dnsCatalog.configured', { tags: variant.match.configured.join(', ') }) }}</div>
                  </div>
                  <v-btn
                    :disabled="!variant.capability.available" size="small" variant="tonal" color="primary"
                    :aria-label="$t('dnsCatalog.selectLabel', { protocol: protocols[variant.proposal.type], endpoint: variant.endpoint })"
                    @click="select(variant)"
                  >{{ $t(variant.match.exact.length ? 'dnsCatalog.addAnother' : 'dnsCatalog.select') }}</v-btn>
                </li>
              </ul>
              <div v-for="invalid in provider.invalid" :key="invalid" class="text-caption">{{ $t('dnsCatalog.invalid', { endpoint: invalid }) }}</div>
            </div>
          </details>
        </section>
        <details class="text-caption catalog-source">
          <summary>{{ $t('dnsCatalog.source', { version: source.version }) }}</summary>
          <p>{{ $t('dnsCatalog.staticData') }}</p>
          <p>{{ $t('dnsCatalog.excluded', { modes: excluded.localModes.length, relays: excluded.dnscryptRelays.length, servers: excluded.odohServers.length, odohRelays: excluded.odohRelays.length }) }}</p>
          <p><a :href="`${source.repository}/commit/${source.commit}`" target="_blank" rel="noopener noreferrer">{{ source.commit.slice(0, 12) }}</a> · {{ source.license }} · {{ source.published.slice(0, 10) }}</p>
          <pre class="catalog-license">{{ upstreamLicense }}</pre>
        </details>
      </v-card-text>
      <v-card-actions><v-spacer /><v-btn @click="visible = false">{{ $t('dnsCatalog.close') }}</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DnsServerAddActionContext, DnsServerProposal } from '@solovey/component-ui/dns-servers'
import { excluded, protocols, providers, source, type ResolverVariant } from './catalog'
import upstreamLicense from './zapretgui-license.txt?raw'

const { ctx } = defineProps<{ ctx: DnsServerAddActionContext }>()
const { t } = useI18n()
const visible = ref(false)
const query = ref('')
const protocol = ref<DnsServerProposal['type'] | 'all'>('all')
const selectionChanged = ref(false)
const transportOptions = computed(() => [
  { title: t('dnsCatalog.allProtocols'), value: 'all' },
  ...[...new Set(providers.flatMap(provider => provider.variants.map(row => row.proposal.type)))].map(value => ({ title: protocols[value], value })),
])

watch(visible, open => {
  if (open) {
    query.value = ''
    protocol.value = 'all'
    selectionChanged.value = false
  }
})

const groups = computed(() => {
  if (!visible.value) return []
  const needle = (query.value ?? '').trim().toLowerCase()
  const items = providers.flatMap(provider => {
    const providerMatches = `${provider.name} ${provider.operator ?? ''} ${t(`dnsCatalog.groups.${provider.group}`)}`.toLowerCase().includes(needle)
    const variants = provider.variants.filter(row => (protocol.value === 'all' || row.proposal.type === protocol.value) &&
      (providerMatches || `${row.endpoint} ${row.dohTemplate ?? ''} ${protocols[row.proposal.type]} ${row.family ?? ''}`.toLowerCase().includes(needle)))
      .map(row => ({ ...row, capability: ctx.capability(row.proposal.type), match: ctx.inspect(row.proposal) }))
    if (!variants.length && !(provider.invalid.length && protocol.value === 'all' && providerMatches)) return []
    return [{ ...provider, variants }]
  })
  return [...new Set(items.map(provider => provider.group))].map(id => ({ id, items: items.filter(provider => provider.group === id) }))
})

function transportSummary(provider: { variants: ResolverVariant[] }) {
  return [...new Set(provider.variants.map(row => protocols[row.proposal.type]))].join(' · ')
}

function select(variant: ResolverVariant) {
  if (ctx.openEditor(variant.proposal)) visible.value = false
  else selectionChanged.value = true
}
</script>

<style scoped>
.catalog-filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(8rem, 1fr); gap: 12px; }
.catalog-provider { border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.catalog-provider summary, .catalog-source summary { cursor: pointer; padding: 8px 0; }
.catalog-provider__inner { padding: 0 0 10px 12px; }
.catalog-variants { padding: 0; list-style: none; }
.catalog-variants li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; }
.catalog-endpoint { min-width: 0; overflow-wrap: anywhere; }
.catalog-license { white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 600px) {
  .catalog-filters { grid-template-columns: minmax(0, 1fr); }
  .catalog-provider__inner { padding-left: 4px; }
  .catalog-variants li { flex-wrap: wrap; }
}
</style>
