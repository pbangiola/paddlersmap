# Cartography lab — design branch

## Purpose and plan

This branch is an isolated design experiment. The question is how best to make rivers legible and beautiful before changing the production renderer.

1. Audit the production geometry, flow scale, density policy and deployment triggers.
2. Compare three visual systems using precisely the same committed NOAA features:
   - Naturalist's atlas: warm paper, deep blue ink, serif river labels.
   - Living watershed: pale field, teal tributaries, darker green main stems. This is a stream-order treatment, **not** basin classification.
   - Modern instrument: midnight field and cool cyan linework; retain the production flow hues in recorded-flow mode.
3. Compare three fixed study regions: contiguous United States (order 6+), Chicago region (3+), and northern Des Plaines River corridor (1+). Test the impact of progressively reducing detail.
4. Inspect the comparisons in both river-network and recorded-flow modes. Regional gauges are opt-in; local gauges and canonical launches are visible by default. All three maps use the same camera, order filter, point policy and source records. Click a reach or marker to compare its appearance and inspect its source.
5. Select the visual language after review. Only then integrate intentional style changes into the production MapLibre renderer, including tile-based NOAA geometry, lake/coast and road context, full live data, reservoir estimates, and regional/territorial coverage. Repeat production smoke tests before merging or deploying.

Reference board (aesthetic inspiration, not copied map assets):
- National Geographic, [World of Rivers](https://flowingdata.com/wp-content/uploads/2011/03/World-of-Rivers-from-NG.png)
- [Mississippi–Missouri network](https://www.reddit.com/r/dataisbeautiful/s/8DADqVPsKF)
- [South American rivers](https://www.reddit.com/r/dataisbeautiful/s/sJBNSJJY44)
- [New England river basins](https://www.reddit.com/r/MapPorn/s/z3pye8zEhh)
- [US river network](https://www.reddit.com/r/dataisbeautiful/s/RxwRng4Nyr)
- [North American rain and rivers](https://www.reddit.com/r/dataisbeautiful/s/RGqqbEDbDG)

## Run locally

From the repository root:
```sh
python3 -m http.server 8001 --bind 127.0.0.1
# Open http://127.0.0.1:8001/cartography-lab.html
```

The page has no external browser dependencies and sends no NOAA queries. It reads the existing committed data files. It is intentionally separate from the live homepage.

For a portable, network-independent review page:
```sh
node web/cartography/export.mjs Paddlers_Cartography_Lab.html
```

The generated HTML bundles the unmodified reach paths and relevant properties and uses browser gzip decompression. Open with a modern browser. Do not commit that duplicate snapshot.

## Source integrity and limitations

The lab uses the current branch's `web/nwm/overview/manifest.json` and `web/nwm/data/manifest.json`, with the canonical launch registry and verified gauge assignments/observations. It imports the production `rivers`, `eligibleSections`, `applyObserved` and `connectedGauges` functions. It colors only verified sections whose full documented reach paths, including endpoints, exist in the chosen snapshot and whose observations were eligible **as of the recorded observation refresh**. No additional geometry or flow values are invented. Gray/neutral indicates unavailable data in recorded-flow mode. The underlying snapshots have differing dates, displayed on the page; this is not a live or navigability map.

National view covers the committed CONUS major-river snapshot, not all production national raster detail or territories. The Chicago and Des Plaines views use the existing October Chicago snapshot, not the current tile renderer. There are no roads, contours, city boundaries, reservoir estimates, NOAA comparison layer, or gap-color estimates in the lab. Projection: spherical Albers equal-area; scale bars are approximate. The launch inventory is incomplete; markers do not certify access. Width encodes stream order, not physical river width.

## Verification

```sh
node --test web/nwm/*.test.mjs web/cartography/*.test.mjs
```

The added tests compare every reach ID/order and coordinate path with the source, verify flow anchor hue parity, verify stream-order width differentiation, and check the shared projection.

Review checklist:
- At each scale, the three panels contain the same reach IDs/order threshold and extents.
- Flow mode preserves production hue anchors and distinguishes missing data.
- National markers are hidden; local points can be toggled.
- Zoom, pan, preset changes, and single-style focus stay synchronized.
- Labels do not collide with one another or with visible marker symbols.
- At 390 px viewport width controls wrap and no horizontal overflow occurs.
- Verify desktop and mobile in a real browser before a production integration.

The source tests and native canvas render checks pass. This build environment did not contain a working Chromium binary; browser interaction and responsive layout remain to be verified in a browser. No production file, generated data, workflow or deployment settings were changed.
