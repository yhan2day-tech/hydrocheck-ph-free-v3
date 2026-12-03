# HydroCheck PH Harvest Orders update

Base: yhan2day-tech/hydrocheck-ph-free-v3 main at 7c3dfaeeeaff18cf1c8642f804655bf5a6de98d0.
This ZIP is an overlay, not a full app. Copy the contents over a clean checkout of that base (or review and apply the changed files), run npm test, and preview the GitHub Pages app on localhost before publishing. The existing icon and stylesheet assets are in the repository.

Files to apply: index.html, package.json, service-worker.js, src/app.js, src/harvest-orders.js, tests/harvest-orders.test.mjs. Unchanged src/core.js and src/storage.js were used for package verification only.

Open Harvest Orders or choose Plan orders from the dashboard’s Harvest outlook. The week selector uses dates from your Harvest Tracker and falls back to a date picker. Enter expected sellable heads; enter actual sellable heads when known. Reserve by heads or whole packs under an anonymous code. Record fulfillment or cancel a reservation. A shortfall is visible if actual yield is below existing commitments; new reservations cannot exceed current supply. Changing heads per pack does not change how many heads an existing order already reserved.

No buyer names, contact details, server, analytics, or automatic customer messages. Orders are stored on-device in the existing HydroCheck state and included in its backup export. Existing operations that clear/replace app data also remove/replace the order plan. Avoid entering private identifiers in anonymous codes. The pack count is based on heads per pack, not weight; weigh 100 g packs before promising quantities. Weeks are Monday–Sunday and independent; no automatic carryover or cross-device sync.
