# Living Watershed — production draft

## Design principle

The mapped river network is the primary subject; gauges are observations along it. Missing gauge relationships or unavailable flow references must never remove physical linework. The reference studies were the Naturalist's Atlas and Living Watershed trials in the cartography lab and the idea of continuous natural systems in the Hint.fm Wind Map.

## Production changes

- A soft green-gray field, quiet geographic context, continuous brown–blue–yellow–red relative-condition colors, and stream-order/zoom-dependent stroke widths. Roads and river-name labels appear only at useful local scales. Gauges and launches appear at regional/local zoom rather than cluttering the continental view.
- One persistent major-river raster band; each detail tier adds a cumulative set of smaller rivers, with at most two active NOAA background layers per domain. National and visible detail GeoJSON independently retain real linework. Previously loaded flow colors stay on the map while the next viewport is fetched.
- A Web Worker builds a geographic graph of actual loaded NOAA paths. Touching endpoints/vertices and endpoint-to-segment contacts are connected in the routing graph, without modifying rendered coordinates. An 8 m endpoint tolerance handles numerical precision. Gauges are located by their published coordinates within 180 m; a reported reach ID only resolves a close tie. Unique same-channel continuations between fresh, compatible gauges bracket visual positions; ambiguous branches fall back to modeled flow. Existing route metadata may help select a branch **only** if every path connection is geometrically observed.
- The normalized color position interpolates by distance along bracketed interior reaches. Numerical discharge, stage, source coordinates and original stream order are not fabricated or changed. Short, missing modeled-color chains can interpolate between physical same-mode brackets. Short lower-order paths physically bracketed by higher-order reaches may inherit a display order to keep a main river visible through a metadata dip.
- The original verified-path code and datasets remain in the repository. The production renderer now uses geometry-based estimates, marked with distinct provenance. Waterbody estimate datasets and curated launch records remain unchanged.

## Checks and limitations

```sh
node --test web/nwm/*.test.mjs
```

Geometry analysis is limited to loaded detailed linework (the committed gauge geometry and visible NOAA detail cells). The national overview and NOAA background tiles independently fill geographic coverage. This is not a guarantee that every river is connected or instrumented in NOAA's source material, nor a navigability determination. A missing tile/service response can still limit coverage; no straight-line bridge or new river is drawn. The 8 m tolerance and 180 m gauge-matching limit are display/routing choices, not survey-grade connection validation. Geographic estimates are explicitly distinct from measured gauge stages and modeled discharge.

Production pipeline, schedules, launch verification, NOAA source services and original flow scale are unchanged.
