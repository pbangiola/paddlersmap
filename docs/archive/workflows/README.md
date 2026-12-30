# Retired Actions workflows

The production homepage is the National Water Model (NWM) map. Historical workflow definitions in this directory are **not executable GitHub Actions**: GitHub only discovers them under `.github/workflows/`. They are retained verbatim for provenance along with their source scripts, recorded datasets, and Git history.

## Active workflows

| Workflow | Purpose |
| --- | --- |
| `deploy-pages.yml` | Publish the site on app changes or manual dispatch; data jobs explicitly dispatch it. |
| `nwm-observations.yml` | Refresh current readings at verified path endpoints every three hours. |
| `nwm-expand.yml` | Expand verified NWM paths daily and refresh geometry/observations. |
| `nwm-overview.yml` | Refresh the national modeled snapshot, reservoir context, and NOAA comparison legend daily. |
| `nwm-reservoirs-national.yml` | Expand national waterbody coverage hourly and refresh modeled values daily. |
| `nwm-prototype.yml` | Run the map's regression tests on applicable pull requests. |
| `named-canoe-launches.yml` | Manual, resumable canonical OSM launch inventory review; never publishes incomplete results. |
| `import-noaa-gauges.yml` | Manual source inventory rebuild for NWM connection seed candidates (also runs on its own workflow changes). |

The two NWM workflows writing endpoint observations share the `nwm-gauge-data` concurrency group. Genuine errors from active workflows remain visible; NOAA or GitHub service outages are not reported as successful refreshes.

## Retired schedules

- `discover-putins.yml`: broad/regional OSM candidates, not the canonical named launch inventory.
- `river-crawler-draft.yml` and `expand-atlas.yml`: legacy regional gauge/river/launch atlas expansion, not the NWM renderer.
- `crawl-noaa-graph.yml`: legacy ordered NOAA gauge graph on `data-live`, superseded by verified NWPS reach-ID routing.
- `refresh-stream-gauges.yml`: old USGS atlas reading refresh and duplicate NWM observation writer. The dedicated NWM refresh reads current NWPS endpoint observations; the saved legacy gauge inventory remains available as a seed/reference input.

The remaining archived definitions are old one-time imports, diagnostics, maintenance, manual regional rebuilds, and review pipelines (including old fixed artifact/run IDs). Legacy scripts and tests remain available from the checkout.

## Data preservation

Do not delete `data/` merely because the NWM browser renderer largely reads `web/nwm/`. It still reads `data/verified_launches.json`; the NWM Python pipeline reads the NOAA gauge inventory, historical USGS gauge and stage reference files, and curated launch inputs. The consolidated legacy launch inventory is also used in reconciliation reports. Originals are retained for reproducibility, but obsolete regional expansion and reading-refresh outputs no longer update automatically.

To restore a historical workflow, review its source inputs, credentials, artifact IDs and trigger schedule before moving its definition back under `.github/workflows/`. Do not restore the old recurrent schedules without an explicit operational need.
