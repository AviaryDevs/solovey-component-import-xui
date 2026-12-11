# Solovey Panel Import

Panel-only import adapters for Solovey, retaining the Product component ID `import-xui`.

Import adapters read external data and convert it into proposals. Solovey
retains upload and staging, preview acceptance and source identity, backup,
authorization and destination writes. This repository does not manage the
destination database, fetch subscriptions or rule lists, or run a Node worker.

The first supported dialect is 3X-UI (MHSanaei) and the compatible shapes
already accepted by Solovey. Other panels and rule-list sources are follow-up
adapter work, not implicit fallbacks for an unrecognized database.

`source` opens a staged input read-only, recognizes its dialect and projects
external records. `mapping` converts those records and prepares proposed target
values. TLS matching operates on rows supplied by the destination owner; it
cannot query or write the Panel database. `preview` classifies normalized Plan
items built from these conversions and Panel-supplied destination facts. It
blocks incomplete mappings and produces a revision independent of the staging
path. `application` validates operator choices against a freshly rebuilt
proposal and projects imported aggregate traffic. The Panel owns the approved
source, destination conflict queries, transaction, backup and rollback.

`frontend/` owns the existing Panel Import contribution and Backup slot,
including its locales. It uses the public SDK commit recorded in
`HOST_UI_PIN.json`; source CI typechecks it against that checkout. The Panel
continues to authorize the same routes and issue the same Step-Up tokens.

CI takes the SDK checkout address from the checked-in source projection
(`.github/solovey-sources.json`). The SDK pin retains its historical repository,
commit and file hashes, which the pinned SDK uses to verify its own inputs.

### Source compatibility

- Additional X-UI generations and `s-ui-x` / `s-ui-x-extended` need their
  own validated adapters. Use versioned, read-only fixtures to qualify new
  dialects and report unsupported or lossy fields in the import preview.
- User-supplied rule lists are not imported by this adapter. The Rules/GeoData
  owner is responsible for fetching, validating, and caching rule lists, not
  the importer.

## DNS provider catalog

The optional **Add from catalog** action on the DNS Servers page opens the standard DNS editor with a selected resolver. The active Core's capabilities determine which transports can be added. Save the editor and the DNS configuration to apply the change. The catalog performs no resolver queries or automatic updates.

The MIT-licensed ZapretGUI data is pinned in `frontend/dns-catalog/zapretgui.json` alongside its license. Its named DoH endpoints and explicit static DoH templates preserve the source hostname for verified TLS. Named endpoints use the normal DNS bootstrap settings. The original direct DNSCrypt stamps are offered when the Core supports them. Local Windows proxy modes and relay transports are listed as exclusions. The snapshot excludes dynamically learned addresses.

To regenerate the same snapshot from a Git repository containing the pinned commit, run `python3 tools/normalize-zapretgui-dns.py /path/to/zapretgui`.
