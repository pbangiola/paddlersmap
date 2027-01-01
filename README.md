# Paddler’s Map

[Open the map](https://pbangiola.github.io/paddlersmap/) — NOAA’s actual National Water Model river network with relative flow colors, verified gauge connections and existing curated canoe/kayak launches.

The homepage now uses the NWM renderer. The older Chicago-area courses and name-based straight-line connections have been retired. Existing links to `nwm-prototype.html` and `gauge-connections.html` redirect to the homepage. Original source datasets are preserved for reproducibility; they are not loaded as legacy overlays.

## Run locally

```sh
python -m http.server 8001 --bind 127.0.0.1
# Open http://127.0.0.1:8001/
node --test web/nwm/*.test.mjs
.venv/bin/python -m unittest discover -s scripts -p 'test_*.py' -v
```

Install Python pipeline dependencies into a virtual environment (`requests` is required for NOAA geometry/overview retrieval). Optional browser checks use Playwright and Chromium:

```sh
.venv/bin/python scripts/nwm/primary_smoke.py
.venv/bin/python scripts/nwm/connections_smoke.py
```

## What the colors mean

Modeled colors use NOAA’s latest discharge and published numerical references: 10th percentile, provisional midpoint of the 25th/75th percentiles, and a provisional two-year recurrence upper anchor. Colors interpolate continuously through brown, blue, yellow and red. Missing or invalid numerical references remain gray unless a short, connected gap can receive an explicitly labeled visual estimate between two valid colors; no numerical flow values are invented.

Gauge-bracketed geometric estimates take priority along touching NOAA flowlines with two current, compatible gauge readings and real low/flood references. Gauges are matched to the mapped channel; the normalized stage positions interpolate along the channel. Only fully bracketed interior reaches are colored. Existing topology metadata can resolve a fork only when the physical route is connected. Endpoint reaches, ambiguous routing, stale observations and missing references retain modeled or neutral fallback. River geometry remains visible independently of gauge association. Colors describe relative conditions, not paddling suitability or guaranteed navigability.

Gauge markers show usable observations on geometry-connected brackets at regional or local zoom. They obey the river density policy and can be toggled independently. Dataless and isolated gauges are hidden. Launches retain their original curated coordinates and verification identities; national launch coverage remains incomplete.

Technical details start collapsed; full methods are on [About](about.html). NOAA’s seven-day comparison has its own published legend. The shared density policy adds order 6+ at national view and successively includes 5+, 4+, 3+, 2+, 1+ when zooming. Major-river geometry stays visible at every zoom; the Living Watershed palette keeps context quiet and reserves the brown/blue/yellow/red scale for condition information. See [detail and OSM round](docs/nwm/detail-round.md).

The [Mississippi reservoir/lake pass](docs/nwm/reservoirs.md) identifies NOAA waterbody footprints and estimates colors across bracketed main channels, starting with Lake Pepin. Surface tints are labeled visual estimates; they do not create reservoir discharge or operating data.

[National Actions expansion](docs/nwm/national-reservoirs.md) now scans all named and unnamed flows through NOAA waterbodies in bounded, resumable runs. Regional data loads by viewport, and river widths follow stream order and zoom.

## Refresh and expansion

- Endpoint observations: every three hours; the browser checks freshness each minute.
- National major-river modeled snapshot: daily; visible detail flows use a 15-minute cache.
- Verified routing: bounded daily expansion across rotating seed windows, reusing committed topology and raw checkpoints.
- Static connected geometry: cached separately from changing flow values; only confirmed reach IDs are retrieved.

Scheduled jobs change NWM outputs only and dispatch GitHub Pages deployment explicitly. They do not replace the original production/source datasets. No national whole-network geometry download is required.

The active Actions workflows are listed in [workflow maintenance](docs/archive/workflows/README.md). Older regional/EDNA/3DHP and name-based graph workflows have been retired from `.github/workflows/`; their definitions and source datasets are retained for reproducibility. The dedicated NWM observation refresh is the only scheduled endpoint-observation refresh apart from verified-path expansion.

See [NWM execution and source documentation](docs/nwm/README.md), [primary-map validation](docs/nwm/primary-validation/README.md), and [original launch reconciliation](docs/nwm/launch-reconciliation.json). The scripts record incomplete coverage and source gaps rather than inventing measurements or connections.

## Credits

River geometry, modeled flow, gauge observations and routing: NOAA NWM/NWPS. Annual stage references: USGS. Launch records include owner-curated sources and OpenStreetMap contributors. Basemap: OpenFreeMap/OpenMapTiles; renderer: MapLibre. The project’s original inspiration was [Flow — Bellingham streamflow cartography](https://flows.bellingham.dev/about.html).
