# Dog Days

A personal puppy app (PWA) for an English Staffy on the Gold Coast. It's built like the gym tracker: plain HTML, CSS and JS, no build step, and data kept in this phone's localStorage under `dd_` keys.

## What it does
- **Today:** the app opens here. "Next up" shows the most pressing job (`dayJobs`: care due or overdue, then the tick check, then training), followed by quick log (fed x/meals for age, walk, wee, poo, accident, weight, and a "next toilet break" estimate), the rest of today's jobs, a timeline and nearby fireworks. Before homecoming, "Next up" is the next checklist item.
- **SOS button** (top right, every tab): vet numbers, the poisons helpline and first-aid cards for CPR, paralysis tick, snake bite, heatstroke, cane toad, poisoning and breaking up a dog fight. It's all in `logic.js`, so it works offline. Each card names its sources.
- **Timeline** (Today tab, `timeline`): a strip that scrolls sideways and starts at today, with the last 3 things worth remembering, everything logged today, and the next 5 coming up, all from data the app already has.
- **Daily tick check** (Today tab): one tap for "All clear", where to feel, and "Found a tick?" opens the tick card. It leaves the page once done for the day. Checks show in the Log history.
- **Getting ready mode:** runs until the homecoming date. A checklist covers rescue vs breeder, the Qld supply number check, Staffy DNA tests (L-2-HGA, HC), insurance, supplies and cane toads.
- **Train:** five step-by-step plans (puppy basics, loose lead, recall, calm at home, calm on walks), a 2-minute timer, and Good/OK/Hard ratings. It suggests the next step after three good sessions and a step back after two hard ones. There's also a socialisation checklist with counts.
- **Care:** a schedule worked out from the birthday and homecoming date: first vet check, microchip transfer, 3 puppy vaccinations (4 weeks apart, the last at 16 weeks or older) and then a yearly check, worming (fortnightly to 12 weeks, monthly to 6 months, then every 3 months), flea/tick/heartworm on your product's interval, council registration (12 weeks + 14 days, renewal 31 Aug), a desexing chat and weigh-ins. It also exports an .ics calendar file.
- **Health log** (Care tab): vet visits, medicines (with an optional last day, and an "On now" line), symptoms and other notes. Anything ticked off in the care schedule shows in the same history but is edited in the schedule.
- **Vet visit** (Care tab): saves questions and builds a one-page text sheet to show, share or copy: questions, symptoms since the last vet visit (or 90 days), lumps, medicines, weights, vaccinations and food. "Log this visit" starts a health entry with the questions filled in.
- **Expenses** (Log tab): amount, type, date and note, with totals for this month and the last 12 months and a split by type. Money back (an insurance claim) is stored as a negative amount. Amounts are whole cents.
- **Insurance** (Care tab): policy number, claims phone, when illness and knee cover start, and the renewal date. Waiting periods are typed in because they differ by policy. A "Compare pet insurance" item joins the care schedule 3 weeks before renewal, and cover start dates join the calendar export.
- **Local rules** (Care tab): City of Gold Coast and Queensland rules in `RULES`, each with its official link. Read 12 Dec 2026; recheck fines each July and council rules each September.
- **Recipes** (Care tab), read 12 Dec 2026. *Treats:* four baked treats in `RECIPES`, each linked to its source. *Adult dinners:* three full meals in `DINNERS` from VNG (board-certified veterinary nutritionists, Sydney), complete only with the oils and CompleteMe Canine. VNG sells CompleteMe, so its AAFCO claim isn't independent. A warning shows until the dog's birthday makes them 12 months old. Don't change the amounts without a nutritionist: a 2025 Texas A&M study found only 6% of 1,726 home-cooked diets could be complete. The foods-to-avoid list and simple extras come from RSPCA Australia, including no mushrooms, which VNG allows.
- **Skin and lumps** (Care tab): dated checks with a size, note and photo, the first and latest photos side by side, and a monthly recheck flag. It never treats a shrinking lump as good news, because some serious ones come and go (University of Illinois). Photos sit in the documents store as "Skin or lump photo", so they are in the backup, but they don't show in the Documents card. Advice: PDSA, read 12 Dec 2026.
- **Documents** (Care tab): certificates, insurance, registration and receipts as photos or PDFs, on their own or attached to a health entry. Photos are shrunk to 2200 px; PDFs are kept as they are, up to 15 MB. They live in their own IndexedDB database (`dog-days-docs`, store `docs`) and ARE in the backup file. Only PDF and JPEG can be stored, and restores check this, because a stored web page could read the app's data when opened.
- **Fireworks** (Today tab, folds away and remembers it; the next display shows even when folded): the Qld open-data list of upcoming displays (RSHQ), filtered to within N km of your suburb over the next 14 days. Suburbs are geocoded with Open-Meteo and cached. It exports an .ics file with an alert 2 hours before each display.
- **Photos:** a photo diary on the Log tab (choose several at once from the library or camera). Each is dated from its EXIF "taken" date (else today) and shown with the age and the weight logged nearest that day; you can edit the date and note. Any photo can be the profile photo, shown in the header and on the emergency card. Photos are shrunk to 1600 px (360 px thumbnails) and kept in IndexedDB (`dog-days` db, `photos` store), not localStorage, and are NOT in the backup file.
- **Settings:** dog profile and photo, contacts, an emergency card (tap to call), a sitter sheet (share/copy), the checklist, and backup save/restore.

## Files
- `logic.js`: pure rules and content (dates, care schedule, training plans, fireworks parsing, .ics, sitter text). It's also a CommonJS module for tests.
- `app.js`: storage, fetching and rendering.
- `index.html`, `style.css`, `manifest.json`, `icon.svg`, `sw.js` (cache-first for its own files; APIs always go to the network).
- `tests/logic.test.js`: `npm test` (node:test, no installs).

## Run
- Preview: the `dog-days` config in `code/.claude/launch.json` (port 5350). The service worker serves cached files first, so reload twice after an edit.
- Bump `CACHE_NAME` in `sw.js` when app.js, logic.js and index.html change together.

## Facts used (checked 23 Nov 2026)
- City of Gold Coast: microchip before 12 weeks; register within 14 days of 12 weeks old or of moving to the city; renew by 31 Aug. 2026–27 fees (council PDF, read 12 Dec 2026): free under 1 year, then $74 desexed or $148 entire for a full year. Recheck each September.
- Vaccinations: RSPCA Australia / WSAVA. Worming: University of Sydney vet hospital calendar + Royal Canin. The vet's plan wins.
- Animal Poisons Helpline 1300 869 738. Its website says 24/7, consultations from $79 (read 12 Dec 2026).
- After-hours vets (`ER_VETS`, checked 12 Dec 2026): phone numbers from council's dog attacks page. SASH's 24/7 hours read on its own site. Carrara's hours come from search results quoting its site, which blocks automated reading. Varsity Lakes listings conflict (24/7 or after-hours only), so the app says to call first.
- First aid (read 12 Dec 2026): sources are named on each card in `EMERGENCY`. Where they differ, the card keeps to what they share: RSPCA Queensland allows a gentle mouth flush for toads but Greencross says no hose or tap, so the card only says to wipe. "Don't make them vomit yourself" is our own caution, not a quoted source. CPR (read 12 Dec 2026) follows the 2024 RECOVER guidelines; older pages differ on depth and on putting bulldogs on their backs. PDSA checks for a heartbeat first, but RECOVER says not to delay for a dog that isn't responding or breathing, so the card doesn't ask for one. For a dog that won't let go, only Preventive Vet (a trainer) gives advice; choking a dog off is disputed, so the card mentions it as something to learn from a trainer, not as a step. Have a vet look over the cards.
- Queensland Dog Breeder Register: qdbr.daf.qld.gov.au (supply number check).
- Fireworks API: `data.qld.gov.au` datastore, resource `346d58fc-b7c1-4c38-bf4d-c9d5fb43ce7b` (CORS open). Suburb lookup: `geocoding-api.open-meteo.com` (CORS open, no key).

## Notes
- The care schedule needs both the birthday and the homecoming date; every date counts from them.
- Calendar exports: each reminder keeps the same UID while its date moves (UID = item + times done) and carries a rising SEQUENCE, so a re-import replaces it in calendars that honour UIDs (Google does; iOS import can still add a copy, so delete old ones there).
- Training advice only counts ratings logged since you last moved to the current step (`dd_stepStart`).
- A backup restore is checked key by key before anything is saved. Documents are swapped in one step first, so if they don't fit, nothing changes. Backups with no `docs` in them (made before 12 Dec 2026) leave the phone's documents alone.
- The backup file isn't encrypted.

## Not done
- Opening and sharing documents hasn't been tried on a real iPhone, only in a desktop browser at phone size.
- Icons: `node build-icons.mjs` redraws apple-touch-icon.png (180 px, square; iOS rounds it) and icon-192/512.png from the same shapes as icon.svg. Re-run it if icon.svg changes.
