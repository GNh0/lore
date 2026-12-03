# LORE walkthrough

This sample uses plain files for an invented catalog. Its schema and code master
are metadata fixtures. The tiny capture is a synthetic diagram, not a runtime screenshot.

Run the commands from the LORE checkout in Bash with `lore` on PATH. For a source
build without a global install, replace each `lore` invocation with
`node "$repo/bin/lore.mjs"` after `npm ci` and `npm run build`.

```bash
set -e
repo="$PWD"
demo="$(mktemp -d)"
export LORE_HOME="$demo/lore-home"
export LORE_CLAUDE_HOME="$demo/claude-home"
cp -R "$repo/examples/project" "$demo/project"

lore init order-catalog --folder "$demo/project" --profile generic
lore schema import "$repo/examples/order-catalog.schema.json" --project order-catalog --db catalog
lore codes import "$repo/examples/order-catalog.codes.json" --project order-catalog

lore check "$repo/examples/catalog-card.md" --profile generic --type component --ledger "$repo/examples/catalog-card.ledger.json"
```

Choose one way to save the first version. For a CLI-only run, import the Markdown.
The CLI import saves the doc without a ledger, so the wiki shows the table but not its linked code values.

```bash
lore import "$repo/examples/catalog-card.md" --project order-catalog --type component --module listings --key CatalogCard
```

For an evidence-backed run, skip the CLI import and start the MCP server with the same temporary `LORE_HOME`.
Set `project: "order-catalog"`, `type: "component"`, `module: "listings"`, and `key: "CatalogCard"` for both calls.
Call `docs_check` with the Markdown as `content` and the parsed `catalog-card.ledger.json` as `ledger`.
Call `docs_save` with the same fields and `initial: true` after the check returns `ok: true`.

Copy the `hash` from the save or import response before attaching the capture and exporting a wiki copy.

```bash
hash='<hash from docs_save or lore import>'
lore asset put "$repo/examples/catalog-card.png" "$repo/examples/catalog-card.capture.json" \
  --project order-catalog --type component --module listings --key CatalogCard --view form --base-hash "$hash"

(cd "$demo/project" && lore brief CatalogCard --type component --module listings)
lore export --project order-catalog --wiki "$demo/wiki"
```

Open `$demo/wiki/order-catalog/order-catalog.md` and follow the component link to `CatalogCard`.
Open `CATALOG_ITEM` from the component doc to see the columns.
In the evidence-backed copy, check **코드값** for the linked `LISTING_STATE` values `visible` and `hidden`.
Discard the temporary demo folder when no longer needed.
