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
path. Source and preview tests run here. Preview approval, Apply, rollback and
integrated compatibility tests stay with Product and the resource owners.

`frontend/` owns the existing Panel Import contribution and Backup slot,
including its locales. It uses the public SDK commit recorded in
`HOST_UI_PIN.json`; source CI typechecks it against that checkout. The Panel
continues to authorize the same routes and issue the same Step-Up tokens.

### Deferred adapters

- R10/R11: qualify additional X-UI generations and `s-ui-x` / `s-ui-x-extended`
  against versioned, read-only fixtures. Report unsupported or lossy fields in
  the normalized preview before asking the destination owner to apply changes.
- R10/R11: let operators preview and select user-supplied rule lists only after
  the canonical Rules/GeoData owner can fetch, validate, and cache them. The
  importer consumes the admitted bytes; it does not own a downloader,
  scheduler, or routing matcher.

## DNS provider catalog

The optional **Add from catalog** action on the DNS Servers page opens the standard DNS editor with a selected resolver. The active Core's capabilities determine which transports can be added. Save the editor and the DNS configuration to apply the change. The catalog performs no resolver queries or automatic updates.

The MIT-licensed ZapretGUI data is pinned in `frontend/dns-catalog/zapretgui.json` alongside its license. Its named DoH endpoints and explicit static DoH templates preserve the source hostname for verified TLS. Named endpoints use the normal DNS bootstrap settings. The original direct DNSCrypt stamps are offered when the Core supports them. Local Windows proxy modes and relay transports are listed as exclusions. The snapshot excludes dynamically learned addresses.

To regenerate the same snapshot from a Git repository containing the pinned commit, run `python3 tools/normalize-zapretgui-dns.py /path/to/zapretgui`.
