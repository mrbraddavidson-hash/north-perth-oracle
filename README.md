# NORTH PERTH // AGRI-OPERATIONS & FARMLAND HUD

Hyper-local agricultural intelligence, live weather/radar, and 2D/3D situational awareness dashboard centered on **North Perth, Ontario** (`43°43'54"N, 80°57'09"W` — Listowel, Atwood, Monkton, Gowanstown, Palmerston).

**Live site:** [https://north-perth-oracle.pages.dev](https://north-perth-oracle.pages.dev)

---

## Key Capabilities

### Farm & Agrometeorology
* **Delta-T Spray Window & 48h Spray Planner:** Live wet-bulb depression (`ΔT`), wind drift & surface inversion alerts, plus hourly application windows.
* **Seedbed & Soil Physics:** Surface (`0 cm`), seedbed (`6 cm`), and rootzone (`18 cm`) temperatures, volumetric soil moisture, VPD, and FAO-56 Evapotranspiration (`ET₀`) via Open-Meteo.
* **Dairy & Livestock Thermal Stress:** Heat Stress Index (THI) and cold stress / wind-chill advisories.
* **Ontario Crop Heat Units (CHU) & GDD:** Real-time season accumulation against the 2,850 CHU Perth County maturity benchmark.
* **Grain Markets & Local Cash Bids:** Live CBOT/CME futures (Corn, Soybeans, SRW Wheat, Live Cattle, Lean Hogs), USD/CAD FX, and Ontario cash-basis calculator for regional elevators (P&H Listowel, Hensall Co-op, Snobelen Farms).
* **AAFC Canadian Drought Monitor & Field Crop News:** Official Agriculture and Agri-Food Canada WMS overlay and Ontario Field Crop News RSS feed.

### Weather, Watershed & Municipal Operations
* **2D Tactical Map & 3D God's Eye Globe:** MapLibre GL WebGL2 3D terrain with Esri satellite imagery, optional Google Photorealistic 3D Tiles, optical shaders (STD / FLIR / NVG / CRT), and instant 2D/3D switching.
* **Live ECCC Doppler Radar & 4D Weather:** Animated Environment Canada GeoMet `RADAR_1KM_RRAI`, GOES-East satellite, lightning density, and HRDPS wind layers.
* **Maitland Valley Watershed (MVCA):** Live Environment Canada WaterOffice hydrometric gauges (`02FE003` & regional stations) and official MVCA flood notices.
* **Municipal & Regional Feeds:** Official North Perth open-air burn ban status, municipal notices, Hydro One Storm Centre outages, AQHI air quality, Huron-Perth school bus alerts (HPSTS), and 51 MTO 511 road cameras within 75 km.
* **Airspace, Maritime & Orbital Tracking:** Live ADS-B commercial & military transponders (with edge-cached failover), Lake Huron AIS vessels, CelesTrak SGP4 satellite propagation, and NASA/CWFIS wildfire hotspots.

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

### Typecheck & Production Build
```bash
npm run typecheck   # Checks both src/ and functions/
npm run build       # Typecheck + Vite production bundle
npm run preview
```

---

## Configuration & Environment Variables

See [`.env.example`](.env.example).

| Variable | Where | Purpose |
| :--- | :--- | :--- |
| `ONTARIO_511_KEY` | Cloudflare Pages secret / `.dev.vars` | Injected server-side by `functions/api/511/[[path]].ts` for live MTO 511 camera/road/event APIs. Never committed to source. |
| `VITE_GOOGLE_3D_TILES_KEY` *(optional)* | Build env / `.env.local` | Enables the optional Google Photorealistic 3D Tiles (`3D CITY`) toggle in 3D view. |

---

## Architecture & Security

* **Frontend:** React 19, TypeScript, Tailwind CSS v4, MapLibre GL + deck.gl (3D), Leaflet (2D), lazy-loaded viewports.
* **Backend:** Cloudflare Pages Functions (`functions/api/`) providing CORS-restricted, path-allow-listed proxies with upstream timeouts, edge/isolate caching, and stale-on-error failover.
* **Zero Fabricated Data:** Every card displays live upstream data with timestamps and explicitly degrades to unavailable when an upstream feed is offline.

## License

MIT — see [LICENSE](LICENSE).
