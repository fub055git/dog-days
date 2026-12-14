// Dog Days app: storage, fetching and rendering. Rules and content live in logic.js (window.DogLogic).
(function () {
  const L = window.DogLogic;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- storage ----------
  const P = 'dd_';
  function get(k, fallback) { try { const v = localStorage.getItem(P + k); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
  function set(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) { toast('Could not save: storage is full or blocked'); } }
  const BACKUP_KEYS = ['profile', 'done', 'log', 'sessions', 'progress', 'stepStart', 'enabled', 'social', 'ready', 'notes', 'settings', 'health', 'spots', 'asks', 'insurance', 'costs', 'behaviour', 'cbarqSetup'];
  const ARRAY_KEYS = ['log', 'sessions', 'enabled', 'health', 'spots', 'asks', 'costs', 'behaviour'];

  const S = {
    profile: get('profile', { breed: 'English Staffy' }),
    done: get('done', {}),
    log: get('log', []),
    sessions: get('sessions', []),
    progress: get('progress', {}),
    stepStart: get('stepStart', {}), // plan → index in sessions where the current step was entered
    enabled: get('enabled', L.PLANS.map((p) => p.id)),
    social: get('social', {}),
    ready: get('ready', {}),
    notes: get('notes', {}),
    health: get('health', []),
    spots: get('spots', []),
    asks: get('asks', []),
    insurance: get('insurance', {}),
    costs: get('costs', []),
    behaviour: get('behaviour', []), // C-BARQ scores (see logic.js)
    cbarqSetup: get('cbarqSetup', {}), // { yearly, factors: owner's changes to names and ranges }
    settings: get('settings', { radius: 10 }),
  };
  const save = (k) => set(k, S[k]);

  // ---------- time ----------
  const pad = (n) => String(n).padStart(2, '0');
  const localISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const localStamp = (d = new Date()) => `${localISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = () => localISO();
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const fmtDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const fmtTime = (stamp) => { const [h, m] = stamp.slice(11, 16).split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`; };
  const relDays = (iso) => { const n = L.diffDays(today(), iso); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? `${-n} days ago` : `in ${n} days`; };

  // ---------- derived ----------
  const DEFAULT_HOME = { name: 'Gold Coast', lat: -28.0003, lon: 153.4309, postcode: '4217', isDefault: true };
  const home = () => (S.profile.suburb && S.profile.suburb.lat != null ? { ...S.profile.suburb, postcode: S.profile.postcode || S.profile.suburb.postcode } : DEFAULT_HOME);
  const ageW = () => L.ageWeeks(S.profile.birthday, today());
  const dogHome = () => L.hasDog(S.profile, today());
  const weightDates = () => S.log.filter((e) => e.type === 'weight').map((e) => e.t.slice(0, 10)).sort();
  const schedule = () => { const w = weightDates(); return L.careSchedule(S.profile, S.done, today(), { lastWeight: w[w.length - 1] || null, weightCount: w.length, insurance: S.insurance, behaviour: S.behaviour, cbarqYearly: !!S.cbarqSetup.yearly }); };
  const hasSchedule = () => !!(S.profile.birthday && S.profile.homeDate);
  const dogName = () => S.profile.name || 'Your dog';

  // ---------- UI shell ----------
  let tab = 'today';
  let openPlan = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200);
  }
  function sheet(html) { $('#sheet-body').innerHTML = html; $('#sheet').classList.add('open'); $('#toast').classList.remove('show'); $('.sheet-panel').scrollTop = 0; const f = $('#sheet-body input, #sheet-body select'); if (f) f.focus(); }
  function closeSheet() {
    $('#sheet').classList.remove('open');
    if (fullURL) { URL.revokeObjectURL(fullURL); fullURL = null; }
    dropSheetURLs();
  }
  let sheetURLs = []; // thumbnails in the lump sheet
  function dropSheetURLs() { sheetURLs.forEach((u) => URL.revokeObjectURL(u)); sheetURLs = []; }

  // ---------- photos (IndexedDB: photos are too big for localStorage) ----------
  // Record: { id, date 'YYYY-MM-DD', note, added (ms), full: Blob (≤1600 px JPEG), thumb: Blob (≤360 px) }.
  // Not in the backup file: the originals stay in the camera roll.
  const makeDB = (name, store) => {
    let dbp = null;
    const open = () => (dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(store, { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => { dbp = null; rej(r.error); };
    }));
    const run = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => res(req && req.result);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error || new Error('storage aborted'));
      });
    };
    return { all: () => run('readonly', (s) => s.getAll()), put: (o) => run('readwrite', (s) => s.put(o)), del: (id) => run('readwrite', (s) => s.delete(id)),
      // One transaction: either every record is swapped or none is.
      replaceAll: (list) => run('readwrite', (s) => { s.clear(); list.forEach((o) => s.put(o)); }) };
  };
  const PhotoDB = makeDB('dog-days', 'photos');
  let photos = [];            // records, loaded once at start
  const thumbURLs = new Map(); // id → object URL of the thumbnail
  let fullURL = null;          // object URL of the photo open in the sheet
  const thumbURL = (id) => {
    const p = photos.find((x) => x.id === id); if (!p) return null;
    if (!thumbURLs.has(id)) thumbURLs.set(id, URL.createObjectURL(p.thumb));
    return thumbURLs.get(id);
  };
  const profilePhoto = () => (S.profile.photoId ? thumbURL(S.profile.photoId) : null);

  function loadImage(blob) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => res({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('not an image this browser can read')); };
      img.src = url;
    });
  }
  // Browsers apply the EXIF rotation when drawing, so portrait phone photos stay upright.
  function scaled(img, max, quality) {
    const { w, h } = L.fitSize(img.naturalWidth, img.naturalHeight, max);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); // JPEG has no transparency: without this, see-through areas go black
    g.drawImage(img, 0, 0, w, h);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('could not shrink the photo'))), 'image/jpeg', quality));
  }
  async function addPhotoFile(file) {
    const date = L.exifDate(await file.slice(0, 256 * 1024).arrayBuffer()) || today();
    const { img, url } = await loadImage(file);
    try {
      const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), date, note: '', added: Date.now(),
        full: await scaled(img, 1600, 0.85), thumb: await scaled(img, 360, 0.8) };
      await PhotoDB.put(rec);
      photos.push(rec);
      return rec;
    } finally { URL.revokeObjectURL(url); }
  }
  async function addPhotos(files, asProfile) {
    let ok = 0, last = null;
    const failed = [];
    for (const f of files) {
      try { last = await addPhotoFile(f); ok++; } catch (e) { failed.push(f.name || 'a photo'); }
    }
    if (asProfile && last) { S.profile.photoId = last.id; save('profile'); }
    // Ask the browser to keep this site's storage even when the phone is short on space.
    if (ok && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    toast(failed.length ? `Added ${ok}; couldn't read ${failed.join(', ')}` : asProfile ? 'Profile photo set' : `Added ${ok} photo${ok === 1 ? '' : 's'}`);
    render();
  }
  function openPhoto(id) {
    const p = photos.find((x) => x.id === id); if (!p) return;
    if (fullURL) URL.revokeObjectURL(fullURL);
    fullURL = URL.createObjectURL(p.full);
    const kg = L.nearestWeight(S.log, p.date);
    const age = S.profile.birthday && p.date >= S.profile.birthday ? L.ageText(S.profile.birthday, p.date) : '';
    sheet(`<img class="photo-full" src="${fullURL}" alt="">
      <p class="muted">${esc([fmtDate(p.date), age, kg ? `${kg} kg` : ''].filter(Boolean).join(' · '))}</p>
      <div class="form-row"><label class="block">Date<input id="ph-date" type="date" value="${p.date}" max="${today()}"></label></div>
      <label class="block">Note<input id="ph-note" value="${esc(p.note)}" placeholder="First beach trip, new collar…"></label>
      <div class="form-row"><button class="btn" data-act="photo-save" data-id="${p.id}">Save</button>
      <button class="btn ghost" data-act="photo-profile" data-id="${p.id}" ${S.profile.photoId === p.id ? 'disabled' : ''}>${S.profile.photoId === p.id ? 'Profile photo' : 'Use as profile photo'}</button></div>
      <button class="link danger" data-act="photo-del" data-id="${p.id}">Delete photo</button>`);
  }

  // ---------- documents (own IndexedDB database, so the photo database never needs upgrading) ----------
  // Record: { id, kind, title, date, note, healthId, added (ms), type: 'application/pdf' | 'image/jpeg', blob }.
  // Unlike photos these ARE in the backup file: the app may hold the only copy.
  const DocDB = makeDB('dog-days-docs', 'docs');
  let docs = [];
  let docsState = 'loading'; // 'loading' | 'ready' | 'failed'. A backup only includes documents when 'ready'.
  const docsLoaded = DocDB.all().then((list) => { docs = list || []; docsState = 'ready'; }).catch(() => { docsState = 'failed'; });
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // `spot` (its title and the check's date) makes it a lump photo: images only, kept out of the Documents card.
  async function addDocFile(file, healthId, spot) {
    const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    const kind = L.docFileType(file.type, head);
    if (!kind || (spot && kind !== 'image')) throw new Error(spot ? 'only photos can be added' : 'only photos and PDFs can be added');
    let blob, date = today();
    if (kind === 'pdf') {
      if (file.size > L.DOC_MAX) throw new Error(`PDF is over ${L.fmtSize(L.DOC_MAX)}`);
      // Copy the bytes in, so the record doesn't depend on the picked file staying where it is.
      blob = new Blob([await file.arrayBuffer()], { type: 'application/pdf' });
    } else {
      date = L.exifDate(await file.slice(0, 256 * 1024).arrayBuffer()) || date;
      const { img, url } = await loadImage(file);
      try { blob = await scaled(img, 2200, 0.85); } finally { URL.revokeObjectURL(url); } // bigger than photos so small print stays readable
    }
    const h = S.health.find((e) => e.id === healthId);
    const title = h ? h.title : (kind === 'pdf' && file.name.replace(/\.[^.]+$/, '').trim()) || 'Document';
    const rec = spot ? { id: newId(), kind: L.SPOT_PHOTO, title: spot.title, date: spot.date, note: '', healthId: null, added: Date.now(), type: blob.type, blob }
      : { id: newId(), kind: h && h.type === 'vet' ? 'Vet record' : 'Other', title, date: h ? h.date : date, note: '', healthId: h ? h.id : null, added: Date.now(), type: blob.type, blob };
    await DocDB.put(rec);
    docs.push(rec);
    return rec;
  }
  async function addDocs(files, healthId) {
    await docsLoaded;
    if (docsState !== 'ready') return toast('Document storage is not available in this browser');
    let last = null, ok = 0;
    const failed = [];
    for (const f of files) {
      try { last = await addDocFile(f, healthId); ok++; } catch (e) { failed.push(`${f.name || 'file'}: ${e && e.name === 'QuotaExceededError' ? 'storage is full' : e.message}`); }
    }
    if (ok && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    render();
    if (healthId) healthSheet(healthId, healthForm()); // keep anything typed but not saved yet
    else if (ok === 1) openDoc(last.id);
    toast(failed.length ? `Added ${ok}. Couldn't add ${failed.join('; ')}` : ok === 1 ? 'Document added' : `Added ${ok} documents`);
  }
  const docRow = (d) => `<button class="row-btn" data-act="doc-open" data-id="${esc(d.id)}"><span>${d.type === 'application/pdf' ? '📄' : '🖼️'} ${esc(d.title)}<br><small>${esc(d.kind)} · ${esc(fmtDay(d.date))}</small></span></button>`;
  const byDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.added - a.added);

  function openDoc(id) {
    const d = docs.find((x) => x.id === id); if (!d) return;
    if (fullURL) URL.revokeObjectURL(fullURL);
    fullURL = URL.createObjectURL(d.blob);
    const isPdf = d.type === 'application/pdf';
    const linkable = S.health.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    sheet(`<h2>${esc(d.title)}</h2>
      ${isPdf ? '' : `<img class="photo-full" src="${fullURL}" alt="${esc(d.title)}">`}
      <div class="form-row"><a class="btn" href="${fullURL}" target="_blank" rel="noopener">${isPdf ? 'Open PDF' : 'Full size'}</a>
      <button class="btn ghost" data-act="doc-share" data-id="${esc(d.id)}">Share or save a copy</button></div>
      <p class="tiny">${isPdf ? 'PDF' : 'Photo'}, ${L.fmtSize(d.blob.size)}</p>
      <label class="block">Type<select id="doc-kind">${L.DOC_KINDS.map((k) => `<option ${k === d.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
      <div class="form-row"><label class="block">Name<input id="doc-title" value="${esc(d.title)}" maxlength="100"></label>
      <label class="block">Date on it<input id="doc-date" type="date" value="${d.date}"></label></div>
      <label class="block">Belongs to<select id="doc-health"><option value="">Nothing in the health log</option>${linkable.map((h) => `<option value="${esc(h.id)}" ${h.id === d.healthId ? 'selected' : ''}>${esc(h.title)} (${esc(fmtDay(h.date))})</option>`).join('')}</select></label>
      <label class="block">Note<input id="doc-note" value="${esc(d.note)}" placeholder="Policy number, renewal date…"></label>
      <button class="btn" data-act="doc-save" data-id="${esc(d.id)}">Save</button><br>
      <button class="link danger" data-act="doc-del" data-id="${esc(d.id)}">Delete document</button>`);
  }

  async function shareDoc(d) {
    const file = new File([d.blob], L.fileName(d), { type: d.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') downloadBlob(file.name, d.blob); }
    } else downloadBlob(file.name, d.blob);
  }

  const toBase64 = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  const fromBase64 = (b64, type) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });

  // ---------- health log ----------
  const healthForm = () => ($('#h-title') ? { type: $('#h-type').value, date: $('#h-date').value, title: $('#h-title').value.trim(), note: $('#h-note').value.trim(), until: $('#h-until').value } : null);
  function healthSheet(id, draft) {
    const e = S.health.find((x) => x.id === id);
    const v = draft || e || { type: 'vet', date: today(), title: '', note: '' };
    const mine = e ? docs.filter((d) => d.healthId === e.id).sort(byDate) : [];
    sheet(`<h2>${e ? 'Health entry' : 'Add to health log'}</h2>
      <div class="form-row"><label class="block">Type<select id="h-type">${Object.entries(L.HEALTH_TYPES).map(([k, t]) => `<option value="${k}" ${k === v.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="block"><span id="h-date-label">${v.type === 'med' ? 'First day' : 'Date'}</span><input id="h-date" type="date" value="${v.date}" max="${today()}"></label></div>
      <label class="block">What<input id="h-title" value="${esc(v.title)}" maxlength="100" placeholder="Check-up, itchy paws, antibiotic…"></label>
      <label class="block" id="h-until-row" ${v.type === 'med' ? '' : 'hidden'}>Last day (blank if ongoing)<input id="h-until" type="date" value="${v.until || ''}"></label>
      <label class="block">Details<textarea id="h-note" rows="4" placeholder="What the vet said, the dose on the label, what you noticed…">${esc(v.note)}</textarea></label>
      <button class="btn" data-act="health-save" data-id="${esc(e ? e.id : '')}">Save</button>
      ${e ? `<h3>Documents</h3>${mine.map(docRow).join('')}
        <label class="btn ghost">Attach a photo or PDF<input id="doc-input" data-health="${esc(e.id)}" type="file" accept="image/*,application/pdf" multiple hidden></label><br>
        <button class="link danger" data-act="health-del" data-id="${esc(e.id)}">Delete entry</button>`
        : '<p class="tiny">Once it is saved, tap the entry to attach photos or PDFs.</p>'}`);
  }

  let showAllHealth = false;
  function healthCard() {
    const all = L.healthTimeline(S.health, S.done);
    const list = showAllHealth ? all : all.slice(0, 10);
    const meds = L.currentMeds(S.health, today());
    const row = (e) => {
      if (e.care) return `<div class="h-care">✅ ${esc(e.title)}<br><small>${esc(fmtDay(e.date))} · from the care schedule</small></div>`;
      const n = docs.filter((d) => d.healthId === e.id).length;
      const when = fmtDay(e.date) + (e.type === 'med' ? (e.until ? ` to ${fmtDay(e.until)}` : ', ongoing') : '');
      return `<button class="row-btn" data-act="health-open" data-id="${esc(e.id)}"><span>${L.HEALTH_TYPES[e.type].split(' ')[0]} ${esc(e.title)}<br><small>${esc(when)}${e.note ? ` · ${esc(e.note.length > 60 ? e.note.slice(0, 60) + '…' : e.note)}` : ''}</small></span>${n ? `<span class="chip">📎 ${n}</span>` : ''}</button>`;
    };
    return `<section class="card"><h2>Health log</h2>
      ${meds.length ? `<p>On now: <b>${meds.map((m) => esc(m.title)).join(', ')}</b></p>` : ''}
      <button class="btn" data-act="health-new">Add entry</button>
      ${list.length ? list.map(row).join('') : '<p class="muted">Vet visits, medicines and symptoms go here. Anything you mark done in the care schedule shows up too.</p>'}
      ${all.length > 10 ? `<button class="link" data-act="health-all">${showAllHealth ? 'Show fewer' : `Show all ${all.length}`}</button>` : ''}</section>`;
  }

  // ---------- skin and lump tracker ----------
  const docById = (id) => docs.find((d) => d.id === id);
  function spotsCard() {
    const list = S.spots.slice().sort((a, b) => a.gone - b.gone || (L.spotInfo(a, today()).last < L.spotInfo(b, today()).last ? 1 : -1));
    return `<section class="card"><h2>Skin and lumps</h2>
      <p class="muted">Feel them over once a week. Have your vet look at every new lump, even a harmless-looking one.</p>
      <button class="btn" data-act="spot-new">Add a lump or spot</button>
      ${list.map((s) => {
        const i = L.spotInfo(s, today());
        const flag = s.gone ? 'Gone' : !s.vetSeen ? 'Show the vet' : i.bigger ? 'Bigger' : i.recheck ? 'Recheck' : '';
        return `<button class="row-btn" data-act="spot-open" data-id="${esc(s.id)}"><span>${esc(s.title)}<br><small>${esc([i.size, `checked ${relDays(i.last)}`].filter(Boolean).join(' · '))}</small></span>${flag ? `<span class="chip ${s.gone ? '' : 'st-soon'}">${flag}</span>` : ''}</button>`;
      }).join('')}</section>`;
  }
  const checkFields = () => `<div class="form-row"><label class="block">Date<input id="sp-date" type="date" value="${today()}" max="${today()}"></label>
      <label class="block">Widest part, mm<input id="sp-mm" type="number" min="0" step="0.5" inputmode="decimal" placeholder="optional"></label></div>
      <label class="block">What you notice<input id="sp-note" maxlength="300" placeholder="Firm, moves, sore, hair loss…"></label>
      <label class="btn ghost"><span id="sp-photo-label">Add a photo</span><input id="sp-photo" type="file" accept="image/*" hidden></label>
      <p class="tiny">Same distance and light each time, with a ruler or coin beside it.</p>`;
  function spotSheet(id) {
    const s = S.spots.find((x) => x.id === id);
    dropSheetURLs();
    if (!s) {
      return sheet(`<h2>New lump or spot</h2><label class="block">What and where<input id="sp-title" maxlength="80" placeholder="Lump, left shoulder"></label>
        ${checkFields()}<button class="btn" data-act="spot-save">Save</button>`);
    }
    const i = L.spotInfo(s, today()), checks = L.spotChecks(s);
    const img = (c) => { const d = c.docId && docById(c.docId); if (!d) return ''; const u = URL.createObjectURL(d.blob); sheetURLs.push(u); return `<button class="ph" data-act="spot-photo" data-id="${esc(d.id)}" data-spot="${esc(s.id)}"><img src="${u}" alt="Photo from ${esc(fmtDay(c.date))}"><small>${esc(fmtDay(c.date))}${c.mm ? `, ${c.mm} mm` : ''}</small></button>`; };
    const pics = checks.filter((c) => c.docId && docById(c.docId));
    sheet(`<h2>${esc(s.title)}</h2>
      ${i.size ? `<p><b>${esc(i.size)}</b></p>` : ''}
      ${pics.length > 1 ? `<h3>First and latest</h3><div class="photos two">${img(pics[0])}${img(pics[pics.length - 1])}</div>` : ''}
      <label class="inline"><input type="checkbox" data-act="spot-vet" data-id="${esc(s.id)}" ${s.vetSeen ? 'checked' : ''}> A vet has looked at it${s.vetSeen ? ` (${esc(fmtDay(s.vetSeen))})` : ''}</label>
      <label class="inline"><input type="checkbox" data-act="spot-gone" data-id="${esc(s.id)}" ${s.gone ? 'checked' : ''}> It's gone</label>
      <details class="why"><summary>When to phone the vet</summary><p>Any new lump. One you already know about, sooner if it is:</p><ul>${L.SPOT_SOONER.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <p>Nobody can tell a harmless lump from a serious one by looking, and some serious ones shrink and grow back, so getting smaller isn't an all-clear.</p>
        <p class="tiny">Sources: PDSA, University of Illinois. Checked Dec 2026.</p></details>
      <h3>Add a check</h3><p class="tiny">About once a month, or as often as your vet says.</p>${checkFields()}
      <button class="btn" data-act="spot-save" data-id="${esc(s.id)}">Save check</button>
      <h3>History</h3>${checks.slice().reverse().map((c) => `<div class="spot-check"><div><b>${esc(fmtDay(c.date))}</b>${c.mm ? ` · ${c.mm} mm` : ''}${c.note ? `<br>${esc(c.note)}` : ''}${c.docId && !docById(c.docId) ? '<br><small class="muted">Photo missing</small>' : ''}</div>${img(c)}
        ${checks.length > 1 ? `<button class="x" data-act="spot-check-del" data-id="${esc(c.id)}" data-spot="${esc(s.id)}" aria-label="Delete this check">×</button>` : ''}</div>`).join('')}
      <button class="link danger" data-act="spot-del" data-id="${esc(s.id)}">Delete all of this</button>`);
  }
  function spotPhoto(docId, spotId) {
    const d = docById(docId); if (!d) return;
    if (fullURL) URL.revokeObjectURL(fullURL);
    fullURL = URL.createObjectURL(d.blob);
    sheet(`<h2>${esc(d.title)}</h2><img class="photo-full" src="${fullURL}" alt=""><p class="muted">${esc(fmtDay(d.date))}</p>
      <button class="btn" data-act="doc-share" data-id="${esc(d.id)}">Share or save a copy</button>
      <button class="btn ghost" data-act="spot-open" data-id="${esc(spotId)}">Back</button>`);
  }
  async function saveSpotCheck(id) {
    const old = S.spots.find((x) => x.id === id);
    const title = old ? old.title : $('#sp-title').value.trim();
    const date = $('#sp-date').value, mmText = $('#sp-mm').value, mm = mmText ? Number(mmText) : null, note = $('#sp-note').value.trim(), file = $('#sp-photo').files[0];
    if (!title) return toast('Say what it is and where');
    if (!date || date > today()) return toast('Pick a date up to today');
    if (mm !== null && !(mm > 0 && mm < 1000)) return toast('Enter the size in mm');
    if (old && mm === null && !note && !file) return toast('Add a size, a note or a photo');
    let docId = null;
    if (file) {
      await docsLoaded;
      if (docsState !== 'ready') return toast('Photo storage is not available in this browser');
      try { docId = (await addDocFile(file, null, { title, date })).id; } catch (e) { return toast(`Photo not added: ${e && e.name === 'QuotaExceededError' ? 'storage is full' : e.message}`); }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    }
    const c = { id: newId(), date, mm, note, docId };
    if (old) { old.checks.push(c); old.gone = false; } else S.spots.push({ id: newId(), title, gone: false, vetSeen: null, checks: [c] });
    save('spots'); render();
    if (old) spotSheet(id); else closeSheet();
    toast(old ? 'Check saved' : 'Saved. Show your vet any new lump');
  }
  async function dropPhotos(ids) {
    for (const id of ids.filter(Boolean)) { await DocDB.del(id); docs = docs.filter((d) => d.id !== id); }
  }

  // ---------- vet visit sheet ----------
  const vetText = () => L.vetSheet({ profile: S.profile, done: S.done, log: S.log, health: S.health, spots: S.spots, asks: S.asks }, today());
  // ---------- behaviour (C-BARQ scores) ----------
  // The app never shows C-BARQ questions (copyright): it links to the survey and keeps the scores typed in from the report.
  // Numbers and changes only, never a judgement such as "normal" or "high".
  const bhFactors = () => L.behaviourFactors(S.cbarqSetup);
  const bhNum = (n) => String(Math.round(n * 100) / 100);
  const BH_TASKS = { cbarq1: 'Baseline', cbarq2: 'Follow-up', cbarqY: 'Yearly' };
  const BH_FOOTER = '<p class="tiny">Scores are owner-reported via C-BARQ (© James A. Serpell and the University of Pennsylvania). This app does not assess behaviour.</p>';
  const cbarqLink = (cls = 'btn ghost') => `<a class="${cls}" href="${L.CBARQ_URL}" target="_blank" rel="noopener">Open C-BARQ</a>`;
  function bhNote(trends) {
    const f = trends.filter((t) => t.flag);
    return f.length ? `<div class="bh-note"><p>This score has changed since the baseline. Discuss with your vet or a veterinary behaviourist.</p>
      <p class="tiny">${f.map((t) => `${esc(t.factor.label)}: ${bhNum(t.baseline)} to ${bhNum(t.latest)}`).join(' · ')}</p></div>` : '';
  }
  function behaviourCard() {
    const list = S.behaviour.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const row = (a) => `<button class="row-btn" data-act="bh-open" data-id="${esc(a.id)}"><span>${esc(fmtDay(a.date))}${a.task ? ` · ${BH_TASKS[a.task]}` : ''}<br>
      <small>${L.ageMonths(a.ageDays)} months old${a.rater ? ` · ${esc(a.rater)}` : ''} · ${Object.keys(a.scores).length} scores</small></span>${a.docId && docById(a.docId) ? '<span class="chip">📎</span>' : ''}</button>`;
    return `<section class="card"><h2>Behaviour</h2>
      <p class="muted">Fill in the C-BARQ behaviour survey on its website, then type the factor scores from your report here to follow them over time.</p>
      <div class="form-row">${cbarqLink()}<button class="btn" data-act="bh-new">Add scores</button></div>
      ${bhNote(L.behaviourTrends(S.behaviour, bhFactors()))}
      ${list.length ? list.map(row).join('') + '<button class="btn ghost" data-act="bh-trends">Trends</button>' : '<p class="muted">No scores yet.</p>'}
      <p><button class="link" data-act="bh-setup">Factor names, ranges and yearly reminder</button></p>${BH_FOOTER}</section>`;
  }

  // task: the care item this completes when opened from a reminder.
  function bhSheet(id, task) {
    const a = S.behaviour.find((x) => x.id === id);
    if (!a && !S.profile.birthday) {
      return sheet(`<h2>Add scores</h2><p>Add the birthday in Settings first. Each set of scores is saved with the age it was done at.</p><button class="btn" data-act="bh-settings">Open Settings</button>`);
    }
    const open = schedule().filter((i) => i.bh && i.status !== 'done').map((i) => i.id);
    const choices = L.CBARQ_TASKS.filter((t) => open.includes(t) || (a && a.task === t));
    const pick = a ? a.task : task !== undefined ? task : open.find((t) => t !== 'cbarqY') || null;
    const lastRater = (S.behaviour.slice().sort((x, y) => (x.date < y.date ? 1 : -1))[0] || {}).rater || '';
    const v = a || { date: today(), rater: lastRater, notes: '', scores: {} };
    const doc = a && a.docId && docById(a.docId);
    sheet(`<h2>${a ? 'C-BARQ scores' : 'Add C-BARQ scores'}</h2>
      <p class="tiny">Type each factor score from your C-BARQ report.</p>${cbarqLink('btn ghost sm')}
      <div class="form-row"><label class="block">Date completed<input id="bh-date" type="date" value="${v.date}" max="${today()}" min="${esc(S.profile.birthday || '')}"></label>
      <label class="block">Filled in by<input id="bh-rater" value="${esc(v.rater)}" maxlength="40" placeholder="Your name"></label></div>
      <label class="block">Counts as<select id="bh-task">${choices.map((t) => `<option value="${t}" ${t === pick ? 'selected' : ''}>C-BARQ ${BH_TASKS[t].toLowerCase()}</option>`).join('')}
        <option value="" ${pick ? '' : 'selected'}>An extra check</option></select></label>
      <small class="err" id="bh-e-date"></small>
      <h3>Scores</h3>
      ${bhFactors().filter((f) => f.active).map((f) => {
        const nr = !!a && !(f.key in a.scores);
        return `<div class="bh-f"><label class="block">${esc(f.label)} <small>(${f.min} to ${f.max})</small>
          <input id="bh-s-${f.key}" data-bh="${f.key}" inputmode="decimal" autocomplete="off" value="${nr || v.scores[f.key] == null ? '' : v.scores[f.key]}" ${nr ? 'disabled' : ''}></label>
          <label class="inline tiny"><input type="checkbox" data-bhnr="${f.key}" ${nr ? 'checked' : ''}> Not reported</label>
          <small class="err" id="bh-e-${f.key}"></small></div>`;
      }).join('')}
      <label class="block">Notes<textarea id="bh-notes" rows="3" placeholder="Anything going on at the time">${esc(v.notes)}</textarea></label>
      ${doc ? docRow(doc) : ''}
      <label class="btn ghost"><span id="bh-doc-label">${doc ? 'Replace the report' : 'Attach the report (photo or PDF)'}</span><input id="bh-doc" type="file" accept="image/*,application/pdf" hidden></label>
      <p id="bh-left" class="tiny"></p>
      <button class="btn" id="bh-save" data-act="bh-save" data-id="${esc(a ? a.id : '')}" disabled>Save</button>
      ${a ? `<br><button class="link danger" data-act="bh-del" data-id="${esc(a.id)}">Delete these scores</button>` : ''}`);
    bhRead();
  }
  // Checks the form as it's typed in: shows each problem under its field and only enables Save when all is well.
  // Empty boxes count as unfinished but get no message until something has been typed in them.
  function bhRead() {
    const out = { scores: {}, ok: true, left: 0 };
    for (const f of bhFactors().filter((x) => x.active)) {
      const inp = $(`#bh-s-${f.key}`), nr = $(`[data-bhnr="${f.key}"]`).checked;
      inp.disabled = nr;
      const r = nr ? {} : L.checkScore(inp.value, f);
      if (r.error) { out.ok = false; if (!inp.value.trim()) out.left++; }
      if (r.value != null) out.scores[f.key] = r.value;
      $(`#bh-e-${f.key}`).textContent = r.error && inp.value.trim() ? r.error : '';
      inp.setAttribute('aria-invalid', r.error && inp.value.trim() ? 'true' : 'false');
    }
    const date = $('#bh-date').value, bd = S.profile.birthday;
    const dateErr = !date ? 'Pick the date it was completed' : date > today() ? 'That date is in the future' : bd && date < bd ? 'That is before the birthday' : '';
    $('#bh-e-date').textContent = dateErr;
    if (dateErr) out.ok = false;
    $('#bh-left').textContent = out.left ? `${out.left} score${out.left === 1 ? '' : 's'} still to fill in (or tick "Not reported")` : '';
    $('#bh-save').disabled = !out.ok;
    return out;
  }
  async function bhSave(id) {
    const r = bhRead(); if (!r.ok) return;
    const old = S.behaviour.find((x) => x.id === id);
    const date = $('#bh-date').value;
    let docId = old ? old.docId : null;
    const file = $('#bh-doc').files[0];
    if (file) {
      await docsLoaded;
      if (docsState !== 'ready') return toast('Document storage is not available in this browser');
      try {
        const rec = await addDocFile(file, null);
        const next = { ...rec, kind: 'C-BARQ report', title: 'C-BARQ report', date };
        await DocDB.put(next); Object.assign(rec, next); docId = rec.id;
      } catch (e) { return toast(`Couldn't add the report: ${e && e.name === 'QuotaExceededError' ? 'storage is full' : e.message}`); }
    }
    // Scores for factors switched off since are kept.
    const on = new Set(bhFactors().filter((f) => f.active).map((f) => f.key));
    const kept = old ? Object.fromEntries(Object.entries(old.scores).filter(([k]) => !on.has(k))) : {};
    const e = { id: id || newId(), instrument: 'cbarq', date, ageDays: L.ageDaysAt(S.profile.birthday, date), rater: $('#bh-rater').value.trim(),
      notes: $('#bh-notes').value.trim(), docId, task: $('#bh-task').value || null, scores: { ...kept, ...r.scores } };
    if (!L.validAssessment(e)) return toast('Check the birthday in Settings, then try again');
    const i = S.behaviour.findIndex((x) => x.id === e.id);
    if (i >= 0) S.behaviour[i] = e; else S.behaviour.push(e);
    save('behaviour'); closeSheet(); toast(e.task ? `Saved. ${BH_TASKS[e.task]} check done` : 'Saved'); render();
  }

  function bhChart(t) {
    const W = 320, H = 96, l = 30, r = 12, top = 10, bot = 22;
    const { min, max } = t.factor, ps = t.points, m0 = ps[0].months, m1 = ps[ps.length - 1].months;
    // The y axis is always the factor's whole range, so small changes don't look big.
    const x = (m) => l + (W - l - r) * (m1 === m0 ? 0.5 : (m - m0) / (m1 - m0));
    const y = (s) => H - bot - (H - top - bot) * ((s - min) / (max - min));
    const pts = ps.map((p) => `${x(p.months).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t.factor.label)}: ${ps.map((p) => `${bhNum(p.score)} at ${p.months} months`).join(', ')}">
      <line x1="${l}" x2="${W - r}" y1="${y(min)}" y2="${y(min)}" stroke="var(--line)"/><line x1="${l}" x2="${W - r}" y1="${y(max)}" y2="${y(max)}" stroke="var(--line)"/>
      ${ps.length > 1 ? `<polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
      ${ps.map((p) => `<circle cx="${x(p.months).toFixed(1)}" cy="${y(p.score).toFixed(1)}" r="3.5" fill="var(--accent)"/>`).join('')}
      <text x="2" y="${y(max) + 5}" class="ax">${max}</text><text x="2" y="${y(min) + 5}" class="ax">${min}</text>
      <text x="${l}" y="${H - 3}" class="ax">${m0} mo</text>${m1 !== m0 ? `<text x="${W - r}" y="${H - 3}" class="ax" text-anchor="end">${m1} mo</text>` : ''}</svg>`;
  }
  function bhTrends() {
    const ts = L.behaviourTrends(S.behaviour, bhFactors()).filter((t) => t.points.length);
    const arrow = { up: '↑', down: '↓', same: '→' };
    const change = (t) => (t.change == null ? '–' : `<span class="${t.tone ? `bh-${t.tone}` : ''}">${arrow[t.dir]} ${t.change > 0 ? '+' : ''}${bhNum(t.change)}</span>`);
    sheet(`<h2>Behaviour trends</h2>${bhNote(ts)}
      ${ts.length ? `<table class="bh-table"><thead><tr><th>Factor</th><th>Baseline</th><th>Latest</th><th>Change</th></tr></thead><tbody>
        ${ts.map((t) => `<tr><td>${esc(t.factor.label)}</td><td>${bhNum(t.baseline)}</td><td>${t.points.length > 1 ? bhNum(t.latest) : '–'}</td><td>${change(t)}</td></tr>`).join('')}</tbody></table>
        <p class="tiny">Baseline is each factor's first score. Green and red only show whether the change is in the direction C-BARQ counts as better or worse; some factors have no direction.</p>
        ${ts.map((t) => `<h3>${esc(t.factor.label)}</h3>${bhChart(t)}`).join('')}<p class="tiny">Along the bottom: age in months.</p>` : '<p class="muted">No scores for the factors that are switched on.</p>'}
      ${BH_FOOTER}`);
  }
  function bhSetupSheet() {
    sheet(`<h2>Behaviour settings</h2>
      <label class="inline"><input type="checkbox" id="bh-yearly" ${S.cbarqSetup.yearly ? 'checked' : ''}> Remind me every year after the follow-up</label>
      <h3>Factors</h3><p class="tiny">Match the names and ranges to your C-BARQ report. Switched-off factors are left out of the form and trends; scores already saved for them are kept.</p>
      ${bhFactors().map((f) => `<div class="bh-set"><label class="inline"><input type="checkbox" data-bhon="${f.key}" ${f.active ? 'checked' : ''}> Show</label>
        <label class="block">Name<input data-bhlabel="${f.key}" value="${esc(f.label)}" maxlength="60"></label>
        <div class="form-row"><label class="block">Lowest<input data-bhmin="${f.key}" inputmode="decimal" value="${f.min}"></label>
        <label class="block">Highest<input data-bhmax="${f.key}" inputmode="decimal" value="${f.max}"></label></div></div>`).join('')}
      <button class="btn" data-act="bh-setup-save">Save</button><br><button class="link" data-act="bh-setup-reset">Put names and ranges back to the defaults</button>`);
  }
  function bhSetupSave() {
    const factors = {};
    for (const f of L.CBARQ_FACTORS) {
      const label = $(`[data-bhlabel="${f.key}"]`).value.trim(), lo = $(`[data-bhmin="${f.key}"]`).value.trim(), hi = $(`[data-bhmax="${f.key}"]`).value.trim();
      const min = Number(lo), max = Number(hi);
      if (!label) return toast('Every factor needs a name');
      if (lo === '' || hi === '' || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) return toast(`${label}: the lowest score must be a number below the highest`);
      const e = {};
      if (label !== f.label) e.label = label;
      if (min !== f.min) e.min = min;
      if (max !== f.max) e.max = max;
      if (!$(`[data-bhon="${f.key}"]`).checked) e.active = false;
      if (Object.keys(e).length) factors[f.key] = e;
    }
    const setup = { ...($('#bh-yearly').checked ? { yearly: true } : {}), ...(Object.keys(factors).length ? { factors } : {}) };
    if (!L.validBehaviourSetup(setup)) return toast('Could not save those settings');
    S.cbarqSetup = setup; save('cbarqSetup'); closeSheet(); toast('Saved'); render();
  }

  function vetCard() {
    const ideas = L.VET_ASKS.filter((t) => !S.asks.some((q) => q.text === t));
    return `<section class="card"><h2>Vet visit</h2>
      <p class="muted">Save questions as you think of them. The sheet adds symptoms, lumps, medicines, weights and vaccinations for you.</p>
      ${S.asks.map((q) => `<div class="ask"><span>${esc(q.text)}</span><button class="x" data-act="ask-del" data-id="${esc(q.id)}" aria-label="Remove question">×</button></div>`).join('')}
      <div class="form-row"><input id="ask-text" maxlength="200" placeholder="Add a question" aria-label="Add a question"><button class="btn sm" data-act="ask-add">Add</button></div>
      ${ideas.length ? `<details class="why ideas"><summary>Question ideas</summary><div class="tags">${ideas.map((t) => `<button class="tag" data-act="ask-idea" data-text="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div></details>` : ''}
      <button class="btn" data-act="vet-sheet">Open vet sheet</button></section>`;
  }
  function vetSheetView() {
    sheet(`<h2>For the vet</h2><pre class="sitter">${esc(vetText())}</pre>
      <div class="form-row"><button class="btn" data-act="vet-share">Share</button><button class="btn ghost" data-act="vet-copy">Copy</button></div>
      <p class="tiny">Lump photos aren't in the text. Show them from Skin and lumps, or share them one at a time.</p>
      <button class="btn ghost" data-act="vet-log">Log this visit</button>`);
  }

  // ---------- expenses ----------
  let showAllCosts = false;
  function costsCard() {
    const t = L.costTotals(S.costs, today());
    const all = S.costs.slice().reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)); // same day: newest entry first
    const list = showAllCosts ? all : all.slice(0, 5);
    const max = Math.max(...t.cats.map((c) => c.cents), 1);
    return `<section class="card"><h2>Expenses</h2>
      ${all.length ? `<div class="totals"><div><small>This month</small><b>${L.fmtMoney(t.month)}</b></div><div><small>Last 12 months</small><b>${L.fmtMoney(t.year)}</b></div></div>` : '<p class="muted">Log what your dog costs, and any insurance money you get back.</p>'}
      <button class="btn" data-act="cost-new">Add expense</button>
      ${t.cats.length ? `<h3>Last 12 months by type</h3>${t.cats.map((c) => `<div class="cost-cat"><span>${L.COSTS[c.cat]}</span><b>${L.fmtMoney(c.cents)}</b><i style="width:${Math.max(0, Math.round(100 * c.cents / max))}%"></i></div>`).join('')}` : ''}
      ${list.length ? `<h3>Recent</h3>${list.map((e) => `<button class="row-btn" data-act="cost-open" data-id="${esc(e.id)}"><span>${esc(e.note || L.COSTS[e.cat].replace(/^\S+ /, ''))}<br><small>${esc(fmtDay(e.date))}${e.cents < 0 ? ' · money back' : ''}</small></span><b class="amt">${L.fmtMoney(e.cents)}</b></button>`).join('')}` : ''}
      ${all.length > 5 ? `<button class="link" data-act="cost-all">${showAllCosts ? 'Show fewer' : `Show all ${all.length}`}</button>` : ''}
      ${all.length ? `<p class="tiny">${L.fmtMoney(t.all)} since you started logging.</p>` : ''}</section>`;
  }
  function costSheet(id) {
    const e = S.costs.find((x) => x.id === id);
    sheet(`<h2>${e ? 'Expense' : 'Add expense'}</h2>
      <div class="form-row"><label class="block">Amount<input id="co-amt" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${e ? (Math.abs(e.cents) / 100).toFixed(2) : ''}"></label>
      <label class="block">Date<input id="co-date" type="date" value="${e ? e.date : today()}" max="${today()}"></label></div>
      <label class="block">Type<select id="co-cat">${Object.entries(L.COSTS).map(([k, t]) => `<option value="${k}" ${e && e.cat === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="block">What for<input id="co-note" maxlength="100" value="${esc(e ? e.note : '')}" placeholder="optional"></label>
      <label class="inline"><input id="co-back" type="checkbox" ${e && e.cents < 0 ? 'checked' : ''}> Money back (insurance claim)</label>
      <button class="btn" data-act="cost-save" data-id="${esc(e ? e.id : '')}">Save</button>
      ${e ? `<br><button class="link danger" data-act="cost-del" data-id="${esc(e.id)}">Delete</button>` : '<p class="tiny">To keep the receipt, add it to Documents on the Care tab.</p>'}`);
  }

  // ---------- insurance and local rules ----------
  function insuranceCard() {
    const i = S.insurance, set = Object.keys(i).length > 0, next = L.nextRenewal(i, today());
    const waits = L.insuranceWaits(i, today());
    return `<section class="card"><h2>Insurance</h2>
      ${set ? `${i.insurer || i.policy ? `<p><b>${esc(i.insurer || 'Policy')}</b>${i.policy ? `<br>Policy ${esc(i.policy)}` : ''}</p>` : ''}
        ${i.phone ? callLink('📞', 'Claims:', '', i.phone) : ''}
        ${waits.map((w) => `<p>${w.active ? '✅' : '⏳'} ${w.title} ${w.active ? 'since' : 'from'} ${esc(fmtDay(w.from))}${w.active ? '' : ` (${relDays(w.from)})`}</p>`).join('')}
        ${next ? `<p>🔁 Renews ${esc(fmtDay(next))} (${relDays(next)})</p>` : ''}${i.note ? `<p class="muted">${esc(i.note)}</p>` : ''}
        ${waits.some((w) => !w.active) ? '<p class="tiny">Anything noticed during a waiting period may be left out of your cover as pre-existing.</p>' : ''}`
        : '<p class="muted">Keep the policy number, when each part of the cover starts, and the renewal date here.</p>'}
      <button class="btn ${set ? 'ghost' : ''}" data-act="ins-edit">${set ? 'Edit' : 'Add your policy'}</button>
      ${set ? '<p class="tiny">Dates are worked out from what you typed. Your policy has the final say.</p>' : ''}</section>`;
  }
  function insuranceSheet() {
    const i = S.insurance;
    const f = (id, label, type, extra = '') => `<label class="block">${label}<input id="in-${id}" type="${type}" value="${esc(i[id] ?? '')}" ${extra}></label>`;
    sheet(`<h2>Pet insurance</h2>
      ${f('insurer', 'Insurer', 'text', 'maxlength="60"')}
      <div class="form-row">${f('policy', 'Policy number', 'text', 'maxlength="40"')}${f('phone', 'Claims phone', 'tel', 'maxlength="20"')}</div>
      <div class="form-row">${f('start', 'Cover started', 'date')}${f('renews', 'Renews on', 'date')}</div>
      <h3>Waiting periods</h3><p class="tiny">These differ between policies, so copy them from yours. Leave blank if you're not sure.</p>
      <div class="form-row">${f('illDays', 'Illness, days', 'number', 'min="0" max="730" step="1" inputmode="numeric"')}${f('kneeMonths', 'Knee (cruciate), months', 'number', 'min="0" max="36" step="1" inputmode="numeric"')}</div>
      ${f('note', 'Note', 'text', 'maxlength="200" placeholder="Tick paralysis limit, excess…"')}
      <button class="btn" data-act="ins-save">Save</button>
      <p class="tiny">Some insurers let you apply to skip the knee wait, so it's worth asking.</p>
      ${Object.keys(i).length ? '<button class="link danger" data-act="ins-del">Remove insurance</button>' : ''}`);
  }
  function rulesCard() {
    return `<section class="card"><h2>Local rules</h2><p class="muted">For the City of Gold Coast and Queensland.</p>
      ${L.RULES.map((r) => `<details class="why rules"><summary>${esc(r.title)}</summary><ul>${r.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <p>${r.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('<br>')}</p></details>`).join('')}
      <p class="tiny">Read from the linked pages on 12 Dec 2026. Fines and rules change, so check the link before relying on one.</p></section>`;
  }

  const listHtml = (tag, list, cls) => `<${tag}${cls ? ` class="${cls}"` : ''}>${list.map((t) => `<li>${esc(t)}</li>`).join('')}</${tag}>`;
  const recipeRow = (r) => `<button class="row-btn" data-act="recipe" data-id="${r.id}"><span>${r.icon} <b>${esc(r.title)}</b><br><small>${esc(r.meta)}</small></span></button>`;
  function dinnerWarning() {
    const { birthday, name } = S.profile;
    if (!L.tooYoungForDinners(birthday, today())) return '';
    return `<p class="warn"><b>${birthday ? `Not for ${esc(name || 'your dog')} yet. These are for dogs 12 months and older.` : 'Not for puppies. These are for dogs 12 months and older.'}</b></p>`;
  }
  function recipesCard() {
    return `<section class="card"><h2>Recipes</h2>
      <h3>Treats</h3><p class="muted">Keep treats to 10% or less of the day's calories.</p>
      ${L.RECIPES.map(recipeRow).join('')}
      <h3>Adult dinners</h3>${dinnerWarning()}<p class="muted">Full meals for healthy adult dogs. Each one needs a supplement powder called CompleteMe Canine.</p>
      ${L.DINNERS.map(recipeRow).join('')}
      <details class="why rules"><summary>Simple extras with dinner</summary>${listHtml('ul', L.DINNER_EXTRAS)}
        <p>Small amounts, now and then. <a href="https://kb.rspca.org.au/categories/companion-animals/dogs/caring-for-my-dog/what-should-i-feed-my-dog" target="_blank" rel="noopener">RSPCA feeding advice</a></p></details>
      <h3>Never feed</h3>${listHtml('ul', L.TREAT_DONTS, 'dont')}
      <p class="tiny">Puppy or health problem? Ask your vet first. If they eat something on the ✕ list, tap SOS.</p></section>`;
  }
  function recipeSheet(id) {
    const d = L.DINNERS.find((x) => x.id === id), r = d || L.RECIPES.find((x) => x.id === id);
    if (!r) return;
    sheet(`<h2>${r.icon} ${esc(r.title)}</h2>${d ? dinnerWarning() : ''}<p class="muted">${esc(r.meta)}</p>
      <h3>You need</h3>${listHtml('ul', r.items)}<h3>Do this</h3>${listHtml('ol', r.steps)}${listHtml('ul', d ? L.DINNER_DONTS : L.TREAT_DONTS, 'dont')}
      ${d ? `<h3>How much</h3>${listHtml('ul', L.DINNER_PORTIONS)}` : ''}
      <h3>Good to know</h3>${listHtml('ul', d ? L.DINNER_NOTES : [...r.notes, 'New food? Start with one small piece. For a puppy, ask your vet first.'])}
      <p class="tiny">Recipe from <a href="${esc(r.link[1])}" target="_blank" rel="noopener">${esc(r.link[0])}</a>, read 12 Dec 2026.${d ? ' VNG also sells CompleteMe. They say the recipe meets the AAFCO standard for adult dogs.' : ''}</p>`);
  }

  function docsCard() {
    const groups = L.DOC_KINDS.map((k) => [k, docs.filter((d) => d.kind === k).sort(byDate)]).filter(([, l]) => l.length);
    const body = docsState === 'failed' ? '<p class="warn">This browser is blocking document storage, so documents can\'t be shown or added.</p>'
      : groups.length ? groups.map(([k, l]) => `<h3>${k}</h3>${l.map(docRow).join('')}`).join('')
        : '<p class="muted">Keep certificates, insurance, registration and receipts here as photos or PDFs.</p>';
    return `<section class="card"><h2>Documents</h2>
      ${docsState === 'failed' ? '' : '<label class="btn">Add a photo or PDF<input id="doc-input" type="file" accept="image/*,application/pdf" multiple hidden></label>'}
      ${body}<p class="tiny">Stored only on this phone, and included when you save a backup in Settings. Keep the originals of anything important.</p></section>`;
  }

  function header() {
    const p = S.profile;
    const sub = dogHome() ? L.ageText(p.birthday, today()) : p.homeDate ? `Comes home ${relDays(p.homeDate)}` : 'Getting ready';
    $('#title').textContent = p.name || 'Dog Days';
    $('#subtitle').textContent = sub;
    const src = profilePhoto(), av = $('#avatar');
    av.hidden = !src;
    if (src && av.getAttribute('src') !== src) av.src = src;
  }

  let renderedDay = null;
  function render() {
    renderedDay = today();
    header();
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    const v = { today: viewToday, train: viewTrain, care: viewCare, log: viewLog, more: viewMore }[tab]();
    $('#main').innerHTML = v;
    if (tab === 'today') { showToday(); drawFireworks(); }
  }

  // ---------- Today ----------
  function viewToday() {
    const jobs = dogHome() ? L.dayJobs(schedule(), L.tickCheck(S.log, today()), L.todaysTraining(S.sessions, S.progress, S.enabled, ageW(), today()), today()) : [];
    return (dogHome() ? nextUpCard(jobs[0]) + quickLogCard() + leftTodayCard(jobs.slice(1)) : readyCard())
      + `<section class="card"><h2>Timeline</h2><div id="timeline">${timelineHtml()}</div></section>`
      + '<section class="card"><details id="fw-card"' + (S.settings.fwOpen ? ' open' : '') + '><summary><h2>Fireworks nearby</h2><small id="fw-next"></small></summary><div id="fw">Loading the Qld fireworks list…</div></details></section>';
  }

  function readyCard() {
    const items = L.READY.flatMap((g) => g.items);
    const left = items.filter((i) => !S.ready[i.t]);
    const n = left[0];
    return `<section class="card hero"><p class="muted">${n ? 'Next up' : 'Getting ready'}</p><h2>${n ? esc(n.t) : 'Checklist finished'}</h2>
      ${n ? `<p>${esc(n.d)}</p><button class="btn" data-act="ready-done" data-item="${esc(n.t)}">Done</button>` : ''}
      <div class="progress"><span style="width:${Math.round(100 * (items.length - left.length) / items.length)}%"></span></div>
      <p class="muted">${items.length - left.length} of ${items.length} things done</p>
      <button class="link" data-act="tab" data-tab="more" data-scroll="ready">Open the checklist</button></section>`;
  }

  const tickHelp = () => `<details class="why tick-how"><summary>Where to feel</summary><ul>${L.TICK_SPOTS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      <p class="tiny">Use your fingertips against the skin, all over. Do it even when their tick treatment is up to date.</p></details>
      <button class="link" data-act="sos" data-id="tick">Found a tick?</button>`;
  // One job as { title, sub, late, button, extra }, for the big card or a row.
  function jobParts(job) {
    if (job.kind === 'tick') {
      const c = L.tickCheck(S.log, today());
      return { title: 'Daily tick check', sub: c.days == null ? 'Not logged yet' : c.days === 1 ? 'Last done yesterday' : `Last done ${c.days} days ago`, late: c.days > 1,
        button: ['All clear', 'data-act="q" data-type="tick"'], extra: tickHelp() };
    }
    const x = job.item;
    if (job.kind === 'train') return { title: x.title, sub: `Training, 2 to 5 minutes. Step ${x.step + 1}: ${x.stepTitle}`, button: ['Start', `data-act="plan" data-plan="${x.plan}"`] };
    return { title: x.title, sub: x.due === today() ? 'Due today' : `Was due ${fmtDate(x.due)}, ${relDays(x.due)}`, late: x.due < today(),
      button: careButton(x) };
  }
  function nextUpCard(job) {
    if (!job) return '<section class="card hero"><p class="muted">Next up</p><h2>All done for today</h2></section>';
    const j = jobParts(job);
    return `<section class="card hero"><p class="muted">Next up</p><h2>${esc(j.title)}</h2><p class="${j.late ? 'warn' : 'muted'}">${esc(j.sub)}</p>
      <button class="btn" ${j.button[1]}>${j.button[0]}</button>${j.extra || ''}</section>`;
  }
  function leftTodayCard(jobs) {
    if (!jobs.length) return '';
    return `<section class="card"><h2>Also today</h2>${jobs.map((job) => {
      const j = jobParts(job);
      return `<div class="job"><div><b>${esc(j.title)}</b><br><small class="${j.late ? 'warn' : ''}">${esc(j.sub)}</small></div><button class="btn sm" ${j.button[1]}>${j.button[0]}</button></div>${j.extra || ''}`;
    }).join('')}</section>`;
  }

  // Start the strip at today; the line runs off the left edge towards earlier entries.
  function showToday() { const ul = $('.tl'); ul.scrollLeft = ul.querySelector('.now').offsetLeft - 16; }
  function timelineHtml() {
    const t = L.timeline({ profile: S.profile, log: S.log, sessions: S.sessions, health: S.health, done: S.done, care: schedule(), insurance: S.insurance, fireworks: dogHome() ? fwNear : [] }, today());
    const far = (d) => Math.abs(L.diffDays(today(), d)) > 300;
    const clock = (e) => (/^\d{1,2}:\d{2}$/.test(e.time || '') ? `, ${fmtTime(`${e.date}T${e.time.padStart(5, '0')}`)}` : '');
    const when = (e) => (far(e.date) ? fmtDay(e.date) : `${fmtDate(e.date)}, ${relDays(e.date)}`) + clock(e);
    const row = (cls) => (e) => `<li class="${cls}"><small>${esc(when(e))}</small><br>${esc(e.text)}</li>`;
    const missing = !S.profile.homeDate && !S.profile.birthday ? 'birthday and homecoming date' : !S.profile.homeDate ? 'homecoming date' : !S.profile.birthday ? 'birthday' : '';
    return `<ul class="tl" tabindex="0" aria-label="Timeline, scrolls sideways">${t.past.map(row('past')).join('')}
      <li class="now"><small>Today</small><br><b>${t.now.length ? t.now.map((e) => esc(e.text + clock(e))).join(' · ') : 'Nothing logged yet'}</b></li>
      ${t.next.map(row('next')).join('')}</ul>
      ${missing ? `<p class="muted">Add the ${missing} in Settings to see what's coming up.</p><button class="btn" data-act="tab" data-tab="more">Open Settings</button>`
        : '<button class="link" data-act="tab" data-tab="care">Full care schedule</button>'}`;
  }

  function quickLogCard() {
    const t = today();
    const todays = S.log.filter((e) => e.t.startsWith(t));
    const meals = todays.filter((e) => e.type === 'feed').length;
    const walks = todays.filter((e) => e.type === 'walk').length;
    const mpd = L.mealsPerDay(ageW());
    let toilet = '';
    if (ageW() != null && ageW() < 30) {
      const last = S.log.filter((e) => e.type === 'wee' || e.type === 'poo' || e.type === 'accident').map((e) => e.t).sort().pop();
      const gap = L.toiletGapHours(ageW());
      if (last) {
        const [d, hm] = last.split('T'); const [y, mo, da] = d.split('-').map(Number); const [h, mi] = hm.split(':').map(Number);
        const next = new Date(y, mo - 1, da, h + gap, mi);
        const late = next < new Date();
        toilet = `<p class="${late ? 'warn' : 'muted'}">Toilet break ${late ? 'due now' : `next by about ${fmtTime(localStamp(next))}`}: every ${gap} h at this age, plus after sleeping, eating and play.</p>`;
      } else toilet = `<p class="muted">Log toilet trips to get a "next break" reminder here (every ${gap} h at this age).</p>`;
    }
    return `<section class="card"><h2>Quick log</h2>
      <div class="quick">
        <button data-act="q" data-type="feed"><b>🍽</b>Fed <small>${meals}/${mpd}</small></button>
        <button data-act="q" data-type="walk"><b>🦮</b>Walk <small>${walks}</small></button>
        <button data-act="q" data-type="wee"><b>💧</b>Wee</button>
        <button data-act="q" data-type="poo"><b>💩</b>Poo</button>
        <button data-act="q" data-type="accident"><b>🧻</b>Accident</button>
        <button data-act="weigh"><b>⚖️</b>Weight</button>
      </div>${toilet}</section>`;
  }

  // ---------- emergency ----------
  const callLink = (icon, label, name, phone) => `<a class="call" href="tel:${esc(phone.replace(/\s/g, ''))}">${icon} ${label} ${esc(name || '')} <span class="num">${esc(phone)}</span></a>`;
  function emergencyCalls() {
    const p = S.profile;
    return `${p.vetPhone ? callLink('📞', 'Vet:', p.vetName, p.vetPhone) : ''}${p.emPhone ? callLink('🚑', '24-hour vet:', p.emName, p.emPhone) : ''}
      ${p.vetPhone && p.emPhone ? '' : `<p class="tiny">Add your ${[p.vetPhone ? '' : 'vet', p.emPhone ? '' : 'nearest 24-hour vet'].filter(Boolean).join(' and ')} in Settings, so the number is here when you need it.</p>`}`;
  }
  const poisonsCall = () => `${callLink('☠️', 'Animal Poisons Helpline', '', '1300 869 738')}
      <p class="tiny">Open 24/7. Consultations from $79 (checked Dec 2026).</p>`;
  const erVets = () => L.ER_VETS.map((v) => `${callLink('🏥', '', v.name, v.phone)}<p class="tiny">${esc(v.hours)}. ${esc(v.address)}.</p>`).join('')
    + '<p class="tiny">Ring on the way so they can get ready. Checked Dec 2026; hours can change.</p>';
  const emergencyList = () => L.EMERGENCY.map((e) => `<button class="row-btn" data-act="sos" data-id="${e.id}"><span>${e.icon} <b>${esc(e.title)}</b></span></button>`).join('');
  function emergencySheet(id) {
    const e = L.EMERGENCY.find((x) => x.id === id);
    if (!e) return sheet(`<h2>Emergency</h2>${emergencyCalls()}${poisonsCall()}<h3>What's happened?</h3>${emergencyList()}<h3>After-hours vets, Gold Coast</h3>${erVets()}`);
    const ul = (tag, list) => `<${tag}>${list.map((t) => `<li>${esc(t)}</li>`).join('')}</${tag}>`;
    sheet(`<h2>${e.icon} ${esc(e.title)}</h2>${emergencyCalls()}${e.id === 'poison' ? poisonsCall() : ''}
      <details class="why"><summary>After-hours vets, Gold Coast</summary>${erVets()}</details>
      ${e.check ? `<h3>First</h3>${ul('ul', e.check)}` : ''}
      <h3>Do this</h3>${ul('ol', e.steps)}
      <ul class="dont">${e.dont.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      ${e.signs ? `<h3>Signs</h3>${ul('ul', e.signs)}` : ''}
      ${e.after ? `<h3>Afterwards</h3>${ul('ul', e.after)}` : ''}
      ${e.call ? callLink(e.call.icon, e.call.label, '', e.call.phone) : ''}
      ${e.list ? `<p>${esc(e.list)}</p>` : ''}
      <p class="tiny">First aid while you get to a vet, not instead of one. Sources: ${esc(e.src)}. Checked Dec 2026.</p>
      <button class="link" data-act="sos">All emergencies</button>`);
  }

  // ---------- fireworks ----------
  const FW_URL = 'https://www.data.qld.gov.au/api/3/action/datastore_search?resource_id=346d58fc-b7c1-4c38-bf4d-c9d5fb43ce7b&limit=1000';
  async function fetchFireworks(force) {
    const c = get('fw', null);
    if (c && !force && Date.now() - c.at < 6 * 3600e3) return c.list;
    const r = await fetch(FW_URL);
    if (!r.ok) throw new Error('fireworks ' + r.status);
    const j = await r.json();
    const list = L.parseFireworks(j.result.records);
    set('fw', { at: Date.now(), list });
    return list;
  }
  async function geocode(name) {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=10&language=en&format=json&countryCode=AU`);
    if (!r.ok) throw new Error('geocode ' + r.status);
    const j = await r.json();
    return (j.results || []).filter((x) => x.admin1 === 'Queensland');
  }
  function bestMatch(results, name) {
    const exact = results.filter((x) => x.name.toLowerCase() === name.toLowerCase());
    const pool = exact.length ? exact : results;
    return pool.find((x) => /^PPL/.test(x.feature_code)) || pool[0] || null;
  }
  async function fillGeo(list) {
    const geo = get('geo', {});
    const need = [...new Set(list.map(L.fwKey))].filter((k) => !(k in geo));
    for (let i = 0; i < need.length; i += 6) {
      const batch = need.slice(i, i + 6);
      const res = await Promise.all(batch.map((k) => { const name = k.split('|')[0]; return geocode(name).then((r) => bestMatch(r, name)).catch(() => undefined); }));
      if (res.every((m) => m === undefined)) break; // offline: try again next time
      batch.forEach((k, j) => { if (res[j] !== undefined) geo[k] = res[j] ? { lat: res[j].latitude, lon: res[j].longitude } : null; });
    }
    set('geo', geo);
    return geo;
  }

  let fwNear = [];
  async function drawFireworks(force) {
    const el = $('#fw'); if (!el) return;
    let list;
    try { list = await fetchFireworks(force); } catch (e) {
      const c = get('fw', null);
      if (!c) { $('#fw-next').textContent = 'List not loaded'; el.innerHTML = `<p class="muted">Couldn't load the list (offline?). <button class="link" data-act="fw-refresh">Try again</button></p>`; return; }
      list = c.list;
    }
    const soon = list.filter((f) => f.date >= today() && f.date <= L.addDays(today(), 14));
    const geo = await fillGeo(soon);
    if (!$('#fw')) return;
    const radius = Number(S.settings.radius) || 10;
    fwNear = L.nearbyFireworks(list, home(), geo, today(), 14, radius);
    $('#timeline').innerHTML = timelineHtml();
    showToday();
    $('#fw-next').textContent = fwNear.length ? `Next: ${fmtDate(fwNear[0].date)}, ${fwNear[0].suburb}` : 'None in the next 14 days';
    const rows = fwNear.map((f) => `<li><b>${fmtDate(f.date)}, ${/^\d{1,2}:\d{2}$/.test(f.time) ? fmtTime(`${f.date}T${f.time.padStart(5, '0')}`) : esc(f.time)}</b> ${esc(f.suburb)}${f.km != null ? ` <small>${f.km < 1 ? '<1' : Math.round(f.km)} km</small>` : ' <small>distance unknown</small>'}<br><small>${esc(f.address)}${f.eventType ? ` · ${esc(f.eventType)}` : ''}</small></li>`).join('');
    el.innerHTML = `
      <label class="inline">Within <select data-act="radius">${[3, 5, 10, 20].map((n) => `<option ${radius === n ? 'selected' : ''} value="${n}">${n} km</option>`).join('')}</select> of ${esc(home().name)}, next 14 days</label>${home().isDefault ? '<p class="tiny">Set your suburb in Settings for closer results.</p>' : ''}
      ${fwNear.length ? `<ul class="fw">${rows}</ul><button class="btn" data-act="fw-ics">Add to calendar (alert 2 h before)</button>` : '<p>None notified nearby. Illegal backyard fireworks won\'t show here, and New Year\'s Eve lists fill up late in December.</p>'}
      ${fwNear.some((f) => f.km == null) ? '<p class="tiny">"Distance unknown": the suburb couldn\'t be found on the map. Add your postcode in Settings to keep only ones in your postcode.</p>' : ''}
      <p class="tiny">Registered displays from the Qld Explosives Inspectorate (open data). Operators must notify at least 7 days ahead. <button class="link" data-act="fw-refresh">Refresh</button></p>`;
  }

  // ---------- Train ----------
  function viewTrain() {
    const out = [];
    const a = ageW();
    const phase = L.socialPhase(a);
    if (!dogHome() || (a != null && a < 30)) out.push(socialCard(phase));
    for (const p of L.PLANS) {
      if (p.puppyOnly && a != null && a > 30 && !S.enabled.includes(p.id)) continue;
      out.push(planCard(p));
    }
    return out.join('');
  }

  function socialCard(phase) {
    const total = L.SOCIAL.reduce((n, g) => n + g.items.length, 0);
    const done = L.SOCIAL.reduce((n, g) => n + g.items.filter((i) => (S.social[i] || 0) >= 1).length, 0);
    const open = openPlan === 'social';
    return `<section class="card"><button class="card-head" data-act="plan" data-plan="social"><h2>Socialisation</h2><span class="chip">${done}/${total}</span></button>
      <p class="muted">${esc(phase ? phase.text : 'Starts the day your puppy comes home. Calm, short and paired with treats; let them watch from a distance first.')}</p>
      ${open ? L.SOCIAL.map((g) => `<h3>${g.group}</h3><div class="tags">${g.items.map((i) => {
        const n = S.social[i] || 0;
        return `<button class="tag ${n >= 3 ? 'full' : n ? 'some' : ''}" data-act="soc" data-item="${esc(i)}">${esc(i)}${n ? ` <b>${n}</b>` : ''}</button>`;
      }).join('')}</div>`).join('') + `<p class="tiny">Tap after each good experience; aim for 3. Hold-press clears one. Before vaccinations are finished, carry the puppy and ask your vet which places are safe.</p>` : ''}
    </section>`;
  }

  function planCard(p) {
    const on = S.enabled.includes(p.id);
    const step = Math.min(S.progress[p.id] || 0, p.steps.length - 1);
    const s = p.steps[step];
    const open = openPlan === p.id;
    const advice = L.stepAdvice(S.sessions, p.id, step, S.stepStart[p.id] || 0);
    const recent = S.sessions.slice(S.stepStart[p.id] || 0).filter((x) => x.plan === p.id && x.step === step).slice(-6);
    let body = '';
    if (open) {
      body = `<div class="step"><div class="step-n">Step ${step + 1} of ${p.steps.length}</div><h3>${esc(s.t)}</h3><p>${esc(s.how)}</p><p class="goal"><b>Move on when:</b> ${esc(s.goal)}</p></div>
        ${advice === 'next' && step < p.steps.length - 1 ? `<p class="good">Three good sessions in a row. Ready for the next step. <button class="link" data-act="step" data-plan="${p.id}" data-d="1">Move on</button></p>` : ''}
        ${advice === 'back' ? `<p class="warn">Two hard sessions in a row. Go back a step for a few days to rebuild confidence. <button class="link" data-act="step" data-plan="${p.id}" data-d="-1">Step back</button></p>` : ''}
        <div class="timer" id="timer-${p.id}"><button class="btn" data-act="timer" data-plan="${p.id}">Start 2-minute timer</button></div>
        <p class="muted">How did it go?</p>
        <div class="rate">${['good', 'ok', 'hard'].map((r) => `<button data-act="rate" data-plan="${p.id}" data-r="${r}">${{ good: '👍 Good', ok: '👌 OK', hard: '😬 Hard' }[r]}</button>`).join('')}</div>
        ${recent.length ? `<p class="tiny">This step: ${recent.map((x) => ({ good: '👍', ok: '👌', hard: '😬' }[x.rating])).join(' ')}</p>` : ''}
        <div class="stepnav"><button class="link" data-act="step" data-plan="${p.id}" data-d="-1" ${step === 0 ? 'disabled' : ''}>‹ Previous step</button><button class="link" data-act="step" data-plan="${p.id}" data-d="1" ${step === p.steps.length - 1 ? 'disabled' : ''}>Next step ›</button></div>
        ${p.note ? `<p class="tiny">${esc(p.note)}</p>` : ''}
        <label class="block">Notes<textarea data-act="note" data-plan="${p.id}" rows="2" placeholder="What worked, distances, treats they love">${esc(S.notes[p.id] || '')}</textarea></label>
        <label class="inline"><input type="checkbox" data-act="enable" data-plan="${p.id}" ${on ? 'checked' : ''}> Include in "Training today"</label>`;
    }
    return `<section class="card ${on ? '' : 'off'}"><button class="card-head" data-act="plan" data-plan="${p.id}"><h2>${esc(p.title)}</h2><span class="chip">${step + 1}/${p.steps.length}</span></button>
      <p class="muted">${esc(open ? p.blurb : `Step ${step + 1}: ${s.t}`)}</p>${body}</section>`;
  }

  let timer = null;
  function startTimer(plan) {
    clearInterval(timer);
    let left = 120;
    const tick = () => {
      const el = $(`#timer-${plan}`);
      if (!el) { clearInterval(timer); return; }
      if (left <= 0) { clearInterval(timer); el.innerHTML = `<p class="good">Time's up. End on something easy they get right.</p>`; try { navigator.vibrate && navigator.vibrate(300); } catch (e) {} return; }
      el.innerHTML = `<div class="clock">${Math.floor(left / 60)}:${pad(left % 60)}</div><button class="link" data-act="timer-stop">Stop</button>`;
      left--;
    };
    tick(); timer = setInterval(tick, 1000);
  }

  // ---------- Care ----------
  function careRow(i) {
    const label = { overdue: 'Overdue', due: 'Due', soon: 'Soon', later: 'Later', done: 'Done' }[i.status];
    const when = i.status === 'done' ? `Done ${fmtDate(i.doneOn)}` : `${fmtDate(i.due)} · ${relDays(i.due)}`;
    return `<div class="care"><div><b>${esc(i.title)}</b><br><small>${esc(when)}</small></div>
      <span class="chip st-${i.status}">${label}</span>
      ${i.status !== 'done' ? `<button class="btn sm" ${careButton(i)[1]}>${careButton(i)[0]}</button>` : ''}</div>`;
  }
  // Weigh-ins open the scales; C-BARQ checks are done by saving scores; the rest just take a date.
  const careButton = (i) => (i.id === 'weigh' ? ['Weigh', 'data-act="weigh"'] : i.bh ? ['Add scores', `data-act="bh-new" data-task="${i.id}"`] : ['Done', `data-act="done" data-id="${i.id}"`]);

  const JUMPS = ['Vet visit', 'Health log', 'Skin and lumps', 'Behaviour', 'Documents', 'Insurance', 'Local rules', 'Recipes'];
  const jumpRow = () => `<nav class="tags jumps" aria-label="Jump to">${JUMPS.map((t) => `<button class="tag" data-act="jump" data-to="${t}">${t}</button>`).join('')}</nav>`;
  const viewCare = () => jumpRow() + scheduleCard() + vetCard() + healthCard() + spotsCard() + behaviourCard() + docsCard() + insuranceCard() + rulesCard() + recipesCard();
  function scheduleCard() {
    if (!hasSchedule()) {
      return `<section class="card"><h2>Care schedule</h2><p>Add the puppy's birthday and homecoming date in Settings (both are needed: every date counts from them). Vaccinations, worming, flea and tick, council registration and weigh-ins are then worked out from them.</p><button class="btn" data-act="tab" data-tab="more">Open Settings</button></section>`;
    }
    const items = schedule();
    return `<section class="card"><h2>Care schedule</h2>${items.map((i) => `${careRow(i)}
        <details class="why"><summary>Why and history</summary><p>${esc(i.why || '')}</p>${i.src ? `<p class="tiny">Source: ${esc(i.src)}</p>` : ''}
        ${(S.done[i.id] || []).length ? `<p class="tiny">Logged: ${(S.done[i.id] || []).slice().sort().reverse().map((d) => `${fmtDate(d)} <button class="x" data-act="undone" data-id="${i.id}" data-date="${d}" aria-label="Remove">×</button>`).join(' · ')}</p>` : ''}</details>`).join('')}
        <button class="btn" data-act="care-ics">Add reminders to calendar</button>
        <p class="tiny">Your vet's advice wins over these defaults. The calendar file adds each upcoming item at 8 am with an alert; download it again after changes.</p></section>`;
  }

  // ---------- Log ----------
  const TYPES = { feed: '🍽 Fed', walk: '🦮 Walk', wee: '💧 Wee', poo: '💩 Poo', accident: '🧻 Accident', weight: '⚖️ Weight', note: '📝 Note', tick: '🕷️ Tick check' };
  function viewLog() {
    const weights = S.log.filter((e) => e.type === 'weight').sort((a, b) => (a.t < b.t ? -1 : 1));
    const days = {};
    S.log.slice().sort((a, b) => (a.t < b.t ? 1 : -1)).slice(0, 200).forEach((e) => { (days[e.t.slice(0, 10)] ||= []).push(e); });
    const last7 = Object.keys(days).slice(0, 7);
    const toiletDays = last7.map((d) => ({ d, out: days[d].filter((e) => e.type === 'wee' || e.type === 'poo').length, acc: days[d].filter((e) => e.type === 'accident').length }));
    const diary = L.sortPhotos(photos);
    return `
      <section class="card"><h2>Photo diary</h2>
        <label class="btn">Choose photos<input id="photo-input" type="file" accept="image/*" multiple hidden></label>
        ${diary.length ? `<div class="photos">${diary.map((p) => `<button class="ph" data-act="photo-open" data-id="${p.id}"><img src="${thumbURL(p.id)}" alt="" loading="lazy"><small>${esc(fmtDate(p.date))}</small></button>`).join('')}</div>`
          : '<p class="muted">Pick photos from your library or take one. Each is dated from when it was taken and shown with the weight logged nearest that day.</p>'}
        <p class="tiny">Photos stay on this phone and aren't in the backup file; the originals stay in your camera roll.</p></section>
      <section class="card"><h2>Add an entry</h2>
        <div class="form-row"><select id="new-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <input id="new-time" type="datetime-local" value="${localStamp()}"></div>
        <div class="form-row"><input id="new-kg" type="number" step="0.1" min="0" inputmode="decimal" placeholder="kg (weight only)"><input id="new-note" placeholder="Note (optional)"></div>
        <button class="btn" data-act="add-entry">Add</button></section>
      ${weights.length ? `<section class="card"><h2>Weight</h2>${weights.length > 1 ? weightChart(weights) : ''}<p class="muted">Latest ${weights[weights.length - 1].kg} kg on ${fmtDate(weights[weights.length - 1].t.slice(0, 10))}.</p></section>` : ''}
      ${toiletDays.some((x) => x.out || x.acc) ? `<section class="card"><h2>Toilet training</h2><div class="bars">${toiletDays.slice().reverse().map((x) => `<div><span class="b-out" style="height:${Math.min(60, x.out * 8)}px"></span><span class="b-acc" style="height:${Math.min(60, x.acc * 8)}px"></span><small>${x.d.slice(8)}</small></div>`).join('')}</div><p class="tiny"><i class="k-out"></i> outside · <i class="k-acc"></i> accidents</p></section>` : ''}
      ${costsCard()}
      <section class="card"><h2>History</h2>${last7.length ? last7.map((d) => `<h3>${fmtDate(d)}</h3><ul class="entries">${days[d].map((e) => `<li><span>${fmtTime(e.t)}</span> ${TYPES[e.type] || e.type}${e.kg ? ` ${e.kg} kg` : ''}${e.note ? ` <small>${esc(e.note)}</small>` : ''}<button class="x" data-act="del" data-id="${e.id}" aria-label="Delete">×</button></li>`).join('')}</ul>`).join('') : '<p class="muted">Nothing logged yet.</p>'}</section>`;
  }

  function weightChart(ws) {
    const W = 320, H = 110, pd = 24;
    const t0 = new Date(ws[0].t).getTime(), t1 = new Date(ws[ws.length - 1].t).getTime() || t0 + 1;
    const k0 = Math.min(...ws.map((w) => w.kg)), k1 = Math.max(...ws.map((w) => w.kg));
    const x = (t) => pd + (W - 2 * pd) * (t1 === t0 ? 0.5 : (new Date(t).getTime() - t0) / (t1 - t0));
    const y = (k) => H - pd - (H - 2 * pd) * (k1 === k0 ? 0.5 : (k - k0) / (k1 - k0));
    const pts = ws.map((w) => `${x(w.t).toFixed(1)},${y(w.kg).toFixed(1)}`).join(' ');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight over time">
      <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
      ${ws.map((w) => `<circle cx="${x(w.t).toFixed(1)}" cy="${y(w.kg).toFixed(1)}" r="3.5" fill="var(--accent)"/>`).join('')}
      <text x="${pd}" y="14" class="ax">${k1} kg</text><text x="${pd}" y="${H - 6}" class="ax">${k0} kg</text></svg>`;
  }

  // ---------- More ----------
  function field(id, label, type = 'text', extra = '') {
    const v = S.profile[id] ?? '';
    return `<label class="block">${label}<input data-prof="${id}" type="${type}" value="${esc(v)}" ${extra}></label>`;
  }
  function viewMore() {
    const p = S.profile;
    const items = schedule();
    const sitter = L.sitterText(p, items, today());
    const pic = profilePhoto();
    const em = `<section class="card emergency"><h2>Emergency</h2>
      ${pic ? `<img class="em-photo" src="${pic}" alt="${esc(p.name || 'Your dog')}">` : ''}
      ${emergencyCalls()}${poisonsCall()}
      <button class="btn" data-act="sos">First-aid guide</button>
      ${p.chip ? `<p>Microchip: <b>${esc(p.chip)}</b></p>` : ''}</section>`;
    const ready = `<section class="card" id="ready"><h2>Getting-ready checklist</h2>${L.READY.map((g) => `<h3>${g.group}</h3>${g.items.map((i) => `<label class="check"><input type="checkbox" data-act="ready" data-item="${esc(i.t)}" ${S.ready[i.t] ? 'checked' : ''}><span><b>${esc(i.t)}</b><br><small>${esc(i.d)}</small></span></label>`).join('')}`).join('')}</section>`;
    const profile = `<section class="card"><h2>Your dog</h2>
      <div class="profile-pic">${pic ? `<img src="${pic}" alt="">` : '<span>🐶</span>'}
        <label class="btn ghost sm">${pic ? 'Change photo' : 'Choose photo'}<input id="profile-photo-input" type="file" accept="image/*" hidden></label></div>
      ${field('name', 'Name')}${field('breed', 'Breed')}
      <div class="form-row">${field('birthday', 'Birthday', 'date')}${field('homeDate', 'Homecoming day', 'date')}</div>
      <label class="inline"><input type="checkbox" data-prof="desexed" ${p.desexed ? 'checked' : ''}> Desexed</label>
      <h3>Flea, tick and heartworm product</h3>
      <div class="form-row">${field('preventiveName', 'Product name', 'text', 'placeholder="e.g. a monthly chew"')}
      <label class="block">Given every<select data-prof="preventiveDays">${[[30, 'Month'], [90, '3 months'], [14, '2 weeks'], [7, 'Week']].map(([d, t]) => `<option value="${d}" ${Number(p.preventiveDays || 30) === d ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <h3>Where you live</h3>
      <p class="muted">${p.suburb ? `Using ${esc(p.suburb.name)}.` : 'Using the Gold Coast until you set your suburb.'}</p>
      <div class="form-row"><input id="suburb-q" placeholder="Suburb, e.g. Palm Beach"><button class="btn sm" data-act="suburb-search">Find</button></div>
      <div id="suburb-results"></div>
      ${field('postcode', 'Postcode (fireworks back-up match)', 'text', 'inputmode="numeric" maxlength="4"')}
      <h3>Contacts</h3>
      <div class="form-row">${field('vetName', 'Vet clinic')}${field('vetPhone', 'Vet phone', 'tel')}</div>
      <div class="form-row">${field('emName', '24-hour vet')}${field('emPhone', '24-hour vet phone', 'tel')}</div>
      <div class="form-row">${field('chip', 'Microchip number', 'text', 'inputmode="numeric"')}${field('ownerPhone', 'Your phone (for sitters)', 'tel')}</div>
      <h3>For sitters</h3>
      ${field('food', 'Food and amounts')}${field('routine', 'Daily routine')}${field('meds', 'Medicines')}${field('quirks', 'Good to know (fears, habits)')}
    </section>`;
    const sitterCard = `<section class="card"><h2>Sitter sheet</h2><pre class="sitter">${esc(sitter)}</pre>
      <div class="form-row"><button class="btn" data-act="share">Share</button><button class="btn ghost" data-act="copy">Copy</button></div></section>`;
    const backup = `<section class="card"><h2>Backup</h2><p class="muted">Everything is stored only on this phone. Save a backup file now and then. It includes your documents and lump photos, but not the photo diary, and it isn't password protected, so keep it somewhere private.</p>
      <div class="form-row"><button class="btn" data-act="export">Save backup</button><label class="btn ghost">Restore<input type="file" accept="application/json" id="import" hidden></label></div></section>`;
    const about = `<section class="card"><h2>Sources</h2><ul class="tiny src">
      <li>Council registration: City of Gold Coast, register your dog (12 weeks + 14 days; renew by 31 Aug)</li>
      <li>Vaccinations: RSPCA Australia knowledge base, WSAVA guidelines</li>
      <li>Worming: University of Sydney vet hospital parasite calendar</li>
      <li>Breeder check: Queensland Dog Breeder Register (qdbr.daf.qld.gov.au)</li>
      <li>Staffy DNA tests: The Kennel Club (HC-HSF4), breed clubs (L-2-HGA)</li>
      <li>Fireworks: Qld open data, Upcoming fireworks displays (RSHQ)</li>
      <li>Local rules: City of Gold Coast, Queensland Government, RSPCA Queensland (linked in the card)</li>
      <li>Lump advice: PDSA, University of Illinois College of Veterinary Medicine</li>
      <li>First-aid guide: each card names its sources (RSPCA, RECOVER, AWLQ, Greencross, Vet Voice and others)</li>
      <li>Training: reward-based methods as recommended by RSPCA Australia</li>
      <li>Behaviour scores: C-BARQ, © James A. Serpell and the University of Pennsylvania (scores you type in; no survey text is kept)</li></ul></section>`;
    return em + (dogHome() ? '' : ready) + profile + sitterCard + (dogHome() ? ready : '') + backup + about;
  }

  // ---------- actions ----------
  function addLog(type, extra = {}) {
    S.log.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: localStamp(), type, ...extra });
    save('log');
  }

  function weighSheet() {
    sheet(`<h2>Weigh-in</h2><label class="block">Weight in kg<input id="kg" type="number" step="0.1" min="0" inputmode="decimal"></label>
      <p class="tiny">Hold the puppy on the bathroom scales, then subtract your own weight.</p><button class="btn" data-act="save-weight">Save</button>`);
  }

  const download = (name, text, type) => downloadBlob(name, new Blob([text], { type }));
  function downloadBlob(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (ev.target.id === 'sheet') return closeSheet();
    if (!b || b.tagName === 'SELECT' || b.tagName === 'TEXTAREA' || (b.tagName === 'INPUT' && b.type !== 'button')) return;
    const a = b.dataset.act;
    if (a === 'tab') { tab = b.dataset.tab; render(); if (b.dataset.scroll) setTimeout(() => { const e = document.getElementById(b.dataset.scroll); if (e) e.scrollIntoView({ behavior: 'smooth' }); }, 50); else window.scrollTo(0, 0); }
    else if (a === 'q') { addLog(b.dataset.type); toast(`${TYPES[b.dataset.type]} logged`); render(); }
    else if (a === 'weigh') weighSheet();
    else if (a === 'save-weight') {
      const kg = parseFloat($('#kg').value);
      if (!(kg > 0 && kg < 100)) return toast('Enter a weight in kg');
      addLog('weight', { kg: Math.round(kg * 10) / 10 }); closeSheet(); toast('Weight saved'); render();
    } else if (a === 'done') {
      const it = schedule().find((i) => i.id === b.dataset.id);
      sheet(`<h2>${esc(it.title)}</h2><label class="block">Date done<input id="done-date" type="date" value="${today()}" max="${today()}"></label><button class="btn" data-act="save-done" data-id="${it.id}">Save</button>`);
    } else if (a === 'save-done') {
      const d = $('#done-date').value; if (!d) return;
      (S.done[b.dataset.id] ||= []).push(d); save('done'); closeSheet(); toast('Saved'); render();
    } else if (a === 'undone') {
      const list = S.done[b.dataset.id] || [];
      const i = list.indexOf(b.dataset.date);
      if (i >= 0) list.splice(i, 1); // remove one entry, not every entry on that date
      save('done'); render();
    } else if (a === 'care-ics') {
      download('dog-days-care.ics', L.buildICS([...L.careEvents(schedule(), S.profile.name), ...L.insuranceEvents(S.insurance, S.profile.name, today())]), 'text/calendar'); toast('Open the file to add it to your calendar');
    } else if (a === 'fw-ics') {
      download('dog-days-fireworks.ics', L.buildICS(L.fireworksEvents(fwNear)), 'text/calendar'); toast('Open the file to add it to your calendar');
    } else if (a === 'fw-refresh') drawFireworks(true);
    else if (a === 'plan') { openPlan = openPlan === b.dataset.plan ? null : b.dataset.plan; if (tab !== 'train') { tab = 'train'; openPlan = b.dataset.plan; } render(); const e = b.dataset.plan && document.querySelector(`[data-plan="${b.dataset.plan}"].card-head`); if (e) e.scrollIntoView({ block: 'start' }); }
    else if (a === 'rate') {
      const p = L.PLANS.find((x) => x.id === b.dataset.plan);
      const step = Math.min(S.progress[p.id] || 0, p.steps.length - 1);
      S.sessions.push({ plan: p.id, step, date: today(), rating: b.dataset.r }); save('sessions'); toast('Session logged'); render();
    } else if (a === 'step') {
      const p = L.PLANS.find((x) => x.id === b.dataset.plan);
      S.progress[p.id] = Math.max(0, Math.min(p.steps.length - 1, (S.progress[p.id] || 0) + Number(b.dataset.d))); save('progress');
      S.stepStart[p.id] = S.sessions.length; save('stepStart'); render();
    } else if (a === 'timer') startTimer(b.dataset.plan);
    else if (a === 'timer-stop') { clearInterval(timer); render(); }
    else if (a === 'soc') { const k = b.dataset.item; S.social[k] = (S.social[k] || 0) + 1; save('social'); render(); }
    else if (a === 'del') { S.log = S.log.filter((e) => e.id !== b.dataset.id); save('log'); render(); }
    else if (a === 'add-entry') {
      const type = $('#new-type').value, t = $('#new-time').value || localStamp();
      const kg = parseFloat($('#new-kg').value), note = $('#new-note').value.trim();
      if (type === 'weight' && !(kg > 0)) return toast('Enter the weight in kg');
      S.log.push({ id: Date.now().toString(36), t: t.slice(0, 16), type, ...(type === 'weight' ? { kg: Math.round(kg * 10) / 10 } : {}), ...(note ? { note } : {}) });
      save('log'); toast('Added'); render();
    } else if (a === 'suburb-search') {
      const q = $('#suburb-q').value.trim(); if (!q) return;
      const box = $('#suburb-results'); box.textContent = 'Searching…';
      try {
        const res = await geocode(q);
        box.innerHTML = res.length ? res.slice(0, 6).map((r, i) => `<button class="row-btn" data-act="suburb-pick" data-i="${i}"><span>${esc(r.name)}<br><small>${esc([r.admin2, r.admin1].filter(Boolean).join(', '))}</small></span></button>`).join('') : '<p class="muted">No Queensland match.</p>';
        box._res = res;
      } catch (e) { box.textContent = 'Search failed (offline?)'; }
    } else if (a === 'suburb-pick') {
      const r = $('#suburb-results')._res[Number(b.dataset.i)];
      S.profile.suburb = { name: r.name, lat: r.latitude, lon: r.longitude, postcode: (r.postcodes || [])[0] || '' };
      save('profile'); toast(S.profile.postcode || S.profile.suburb.postcode ? `Using ${r.name}` : `Using ${r.name}. Add your postcode below too`); render();
    } else if (a === 'share') {
      const text = L.sitterText(S.profile, schedule(), today());
      if (navigator.share) { try { await navigator.share({ title: `${dogName()}: sitter notes`, text }); } catch (e) { /* cancelled */ } }
      else { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch (e) { toast('Copy failed'); } }
    } else if (a === 'copy') {
      try { await navigator.clipboard.writeText(L.sitterText(S.profile, schedule(), today())); toast('Copied'); } catch (e) { toast('Copy failed'); }
    } else if (a === 'photo-open') openPhoto(b.dataset.id);
    else if (a === 'photo-save' || a === 'photo-profile') {
      const p = photos.find((x) => x.id === b.dataset.id); if (!p) return;
      const date = $('#ph-date').value, note = $('#ph-note').value.trim();
      if (date) p.date = date;
      p.note = note;
      try { await PhotoDB.put(p); } catch (e) { return toast('Could not save: storage is full or blocked'); }
      if (a === 'photo-profile') { S.profile.photoId = p.id; save('profile'); }
      closeSheet(); toast(a === 'photo-profile' ? 'Profile photo set' : 'Saved'); render();
    } else if (a === 'photo-del') {
      if (!confirm('Delete this photo from the app? The original in your camera roll is not affected.')) return;
      const id = b.dataset.id;
      try { await PhotoDB.del(id); } catch (e) { return toast('Could not delete'); }
      photos = photos.filter((x) => x.id !== id);
      if (thumbURLs.has(id)) { URL.revokeObjectURL(thumbURLs.get(id)); thumbURLs.delete(id); }
      if (S.profile.photoId === id) { delete S.profile.photoId; save('profile'); }
      closeSheet(); toast('Photo deleted'); render();
    } else if (a === 'sos') emergencySheet(b.dataset.id);
    else if (a === 'ready-done') { S.ready[b.dataset.item] = true; save('ready'); toast('Ticked off the checklist'); render(); }
    else if (a === 'recipe') recipeSheet(b.dataset.id);
    else if (a === 'jump') { const h = [...document.querySelectorAll('#main h2')].find((x) => x.textContent === b.dataset.to); if (h) h.closest('.card').scrollIntoView(); }
    else if (a === 'ins-edit') insuranceSheet();
    else if (a === 'cost-new') costSheet();
    else if (a === 'cost-open') costSheet(b.dataset.id);
    else if (a === 'cost-all') { showAllCosts = !showAllCosts; render(); }
    else if (a === 'cost-save') {
      const cents = L.parseMoney($('#co-amt').value), date = $('#co-date').value;
      if (!cents) return toast('Enter an amount like 45 or 45.50');
      if (!date || date > today()) return toast('Pick a date up to today');
      const e = { id: b.dataset.id || newId(), date, cents: $('#co-back').checked ? -cents : cents, cat: $('#co-cat').value, note: $('#co-note').value.trim() };
      const i = S.costs.findIndex((x) => x.id === e.id);
      if (i >= 0) S.costs[i] = e; else S.costs.push(e);
      save('costs'); closeSheet(); toast('Saved'); render();
    } else if (a === 'cost-del') {
      if (!confirm('Delete this expense?')) return;
      S.costs = S.costs.filter((e) => e.id !== b.dataset.id); save('costs'); closeSheet(); toast('Deleted'); render();
    }
    else if (a === 'ins-save') {
      const ins = {};
      for (const k of ['insurer', 'policy', 'phone', 'start', 'renews', 'note']) { const v = $(`#in-${k}`).value.trim(); if (v) ins[k] = v; }
      for (const k of ['illDays', 'kneeMonths']) { const el = $(`#in-${k}`); if (el.value !== '' || el.validity.badInput) ins[k] = Number(el.value || NaN); }
      if (!L.validInsurance(ins)) return toast('Waiting periods need whole numbers: up to 730 days, or 36 months');
      if (!ins.start && (ins.illDays != null || ins.kneeMonths != null)) return toast('Add the date your cover started');
      S.insurance = ins; save('insurance'); closeSheet(); toast('Saved'); render();
    } else if (a === 'ins-del') {
      if (!confirm('Remove the insurance details from the app? Your documents are kept.')) return;
      S.insurance = {}; save('insurance'); closeSheet(); toast('Removed'); render();
    }
    else if (a === 'ask-add' || a === 'ask-idea') {
      const text = a === 'ask-idea' ? b.dataset.text : $('#ask-text').value.trim();
      if (!text) return toast('Type a question first');
      S.asks.push({ id: newId(), text }); save('asks'); render(); toast('Question added');
    } else if (a === 'ask-del') { S.asks = S.asks.filter((q) => q.id !== b.dataset.id); save('asks'); render(); }
    else if (a === 'vet-sheet') vetSheetView();
    else if (a === 'vet-share' && navigator.share) { try { await navigator.share({ title: `${dogName()}: vet visit`, text: vetText() }); } catch (e) { /* cancelled */ } }
    else if (a === 'vet-share' || a === 'vet-copy') { try { await navigator.clipboard.writeText(vetText()); toast('Copied'); } catch (e) { toast('Copy failed'); } }
    else if (a === 'vet-log') healthSheet(null, { type: 'vet', date: today(), title: 'Vet visit', note: S.asks.map((q) => q.text).join('\n') });
    else if (a === 'bh-new') bhSheet(null, b.dataset.task);
    else if (a === 'bh-open') bhSheet(b.dataset.id);
    else if (a === 'bh-save') { b.disabled = true; try { await bhSave(b.dataset.id); } finally { b.disabled = false; } } // one save per tap while a report is added
    else if (a === 'bh-del') {
      if (!confirm('Delete these scores? The report stays in Documents.')) return;
      S.behaviour = S.behaviour.filter((x) => x.id !== b.dataset.id); save('behaviour'); closeSheet(); toast('Deleted'); render();
    } else if (a === 'bh-trends') bhTrends();
    else if (a === 'bh-setup') bhSetupSheet();
    else if (a === 'bh-setup-save') bhSetupSave();
    else if (a === 'bh-setup-reset') {
      if (!confirm('Put all factor names and ranges back to the defaults?')) return;
      S.cbarqSetup = S.cbarqSetup.yearly ? { yearly: true } : {}; save('cbarqSetup'); bhSetupSheet(); render(); toast('Back to the defaults');
    } else if (a === 'bh-settings') { closeSheet(); tab = 'more'; render(); window.scrollTo(0, 0); }
    else if (a === 'spot-new') spotSheet();
    else if (a === 'spot-open') spotSheet(b.dataset.id);
    else if (a === 'spot-photo') spotPhoto(b.dataset.id, b.dataset.spot);
    else if (a === 'spot-save') { b.disabled = true; try { await saveSpotCheck(b.dataset.id); } finally { b.disabled = false; } } // one save per tap while a photo is shrinking
    else if (a === 'spot-check-del') {
      const s = S.spots.find((x) => x.id === b.dataset.spot), c = s && s.checks.find((x) => x.id === b.dataset.id);
      if (!c || s.checks.length < 2 || !confirm(`Delete this check${c.docId ? ' and its photo' : ''}?`)) return;
      try { await dropPhotos([c.docId]); } catch (e) { return toast('Could not delete'); }
      s.checks = s.checks.filter((x) => x !== c); save('spots'); render(); spotSheet(s.id);
    } else if (a === 'spot-del') {
      const s = S.spots.find((x) => x.id === b.dataset.id);
      if (!s || !confirm(`Delete "${s.title}" with all its checks and photos? This app may hold the only copy.`)) return;
      try { await dropPhotos(s.checks.map((c) => c.docId)); } catch (e) { return toast('Could not delete'); }
      S.spots = S.spots.filter((x) => x !== s); save('spots'); closeSheet(); toast('Deleted'); render();
    }
    else if (a === 'health-new') healthSheet();
    else if (a === 'health-open') healthSheet(b.dataset.id);
    else if (a === 'health-all') { showAllHealth = !showAllHealth; render(); }
    else if (a === 'health-save') {
      const { type, date, title, note, until } = healthForm();
      if (!title) return toast('Say what it was');
      if (!date) return toast('Pick a date');
      if (type === 'med' && until && until < date) return toast('The last day is before the first day');
      const e = { id: b.dataset.id || newId(), type, date, title, note, ...(type === 'med' && until ? { until } : {}) };
      const i = S.health.findIndex((x) => x.id === e.id);
      if (i >= 0) S.health[i] = e; else S.health.push(e);
      save('health'); closeSheet(); toast('Saved'); render();
    } else if (a === 'health-del') {
      const linked = docs.filter((d) => d.healthId === b.dataset.id);
      if (!confirm(`Delete this health entry?${linked.length ? ' Its documents are kept.' : ''}`)) return;
      try { for (const d of linked) { await DocDB.put({ ...d, healthId: null }); d.healthId = null; } } catch (e) { return toast('Could not delete'); }
      S.health = S.health.filter((e) => e.id !== b.dataset.id);
      save('health'); closeSheet(); toast('Entry deleted'); render();
    } else if (a === 'doc-open') openDoc(b.dataset.id);
    else if (a === 'doc-share') { const d = docs.find((x) => x.id === b.dataset.id); if (d) shareDoc(d); }
    else if (a === 'doc-save') {
      const d = docs.find((x) => x.id === b.dataset.id); if (!d) return;
      const title = $('#doc-title').value.trim();
      if (!title) return toast('Give it a name');
      const next = { ...d, kind: $('#doc-kind').value, title, date: $('#doc-date').value || d.date, note: $('#doc-note').value.trim(), healthId: $('#doc-health').value || null };
      try { await DocDB.put(next); } catch (e) { return toast('Could not save: storage is full or blocked'); }
      Object.assign(d, next); closeSheet(); toast('Saved'); render();
    } else if (a === 'doc-del') {
      if (!confirm('Delete this document? This app may hold the only copy.')) return;
      try { await DocDB.del(b.dataset.id); } catch (e) { return toast('Could not delete'); }
      docs = docs.filter((d) => d.id !== b.dataset.id); closeSheet(); toast('Document deleted'); render();
    } else if (a === 'export') {
      const data = { app: 'dog-days', version: 1, saved: new Date().toISOString() };
      BACKUP_KEYS.forEach((k) => { data[k] = S[k]; });
      await docsLoaded;
      // Leave `docs` out entirely if they couldn't be read: an empty list would wipe them on restore.
      if (docsState === 'ready') {
        try { data.docs = await Promise.all(docs.map(async ({ blob, ...d }) => ({ ...d, data: await toBase64(blob) }))); }
        catch (e) { return toast('Backup not saved: a document could not be read'); }
      } else if (!confirm('Your documents can\'t be read right now. Save a backup without them?')) return;
      download(`dog-days-backup-${today()}.json`, JSON.stringify(data), 'application/json');
    }
  });

  // Long-press a socialisation tag (finger held still for 0.6 s) to take one off.
  // Any movement, cancel (the browser taking over for a scroll) or scroll aborts it, and the
  // "swallow the click that follows" flag only lasts until that click or the next press.
  const press = { timer: null, x: 0, y: 0, swallow: false };
  const cancelPress = () => { clearTimeout(press.timer); press.timer = null; };
  document.addEventListener('pointerdown', (ev) => {
    press.swallow = false; cancelPress();
    const b = ev.target.closest('[data-act="soc"]'); if (!b) return;
    press.x = ev.clientX; press.y = ev.clientY;
    press.timer = setTimeout(() => {
      press.timer = null; press.swallow = true;
      const k = b.dataset.item; S.social[k] = Math.max(0, (S.social[k] || 0) - 1); save('social'); render(); toast('Took one off');
    }, 600);
  });
  document.addEventListener('pointermove', (ev) => { if (press.timer && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 8) cancelPress(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => document.addEventListener(t, cancelPress));
  window.addEventListener('scroll', cancelPress, { passive: true });
  document.addEventListener('click', (ev) => {
    // The click that ends a long-press (whatever element is under the finger after the re-render) is not a tap.
    if (press.swallow) { press.swallow = false; ev.stopImmediatePropagation(); }
  }, true);

  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.prof) {
      const k = t.dataset.prof;
      S.profile[k] = t.type === 'checkbox' ? t.checked : k === 'preventiveDays' ? Number(t.value) : t.value.trim();
      save('profile'); header();
      if (['birthday', 'homeDate', 'name'].includes(k)) toast('Saved');
    } else if (t.dataset.act === 'radius') { S.settings.radius = Number(t.value); save('settings'); drawFireworks(); }
    else if (t.dataset.act === 'ready') { S.ready[t.dataset.item] = t.checked; save('ready'); }
    else if (t.dataset.act === 'enable') {
      const id = t.dataset.plan;
      S.enabled = t.checked ? [...new Set([...S.enabled, id])] : S.enabled.filter((x) => x !== id);
      save('enabled'); render();
    } else if (t.dataset.act === 'note') { S.notes[t.dataset.plan] = t.value; save('notes'); }
    else if (t.id === 'photo-input' || t.id === 'profile-photo-input') {
      const files = [...t.files]; t.value = '';
      if (files.length) { toast(files.length > 1 ? `Adding ${files.length} photos…` : 'Adding photo…'); addPhotos(files, t.id === 'profile-photo-input'); }
    } else if (t.id === 'doc-input') {
      const files = [...t.files], hid = t.dataset.health || null; t.value = '';
      if (files.length) { toast('Adding…'); addDocs(files, hid); }
    } else if (t.dataset.bhnr || t.id === 'bh-date') bhRead();
    else if (t.id === 'bh-doc') $('#bh-doc-label').textContent = t.files.length ? 'Report chosen ✓' : 'Attach the report (photo or PDF)';
    else if (t.id === 'sp-photo') $('#sp-photo-label').textContent = t.files.length ? 'Photo chosen ✓' : 'Add a photo';
    else if (t.dataset.act === 'spot-vet' || t.dataset.act === 'spot-gone') {
      const s = S.spots.find((x) => x.id === t.dataset.id); if (!s) return;
      if (t.dataset.act === 'spot-vet') s.vetSeen = t.checked ? today() : null; else s.gone = t.checked;
      save('spots'); render(); toast('Saved');
    } else if (t.id === 'h-type') {
      const med = t.value === 'med';
      $('#h-until-row').hidden = !med; $('#h-date-label').textContent = med ? 'First day' : 'Date';
    } else if (t.id === 'import') {
      const f = t.files[0]; t.value = ''; if (!f) return;
      f.text().then(async (txt) => {
        const d = JSON.parse(txt);
        if (!d || d.app !== 'dog-days') throw new Error('not a Dog Days backup');
        // Check every key's shape before saving anything, so a bad file can't leave the app unable to start.
        const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
        const bad = BACKUP_KEYS.filter((k) => k in d && !(ARRAY_KEYS.includes(k) ? Array.isArray(d[k]) : isObj(d[k])));
        if (bad.length) throw new Error(`damaged: ${bad.join(', ')}`);
        if (Array.isArray(d.log) && d.log.some((e) => !e || typeof e.t !== 'string' || typeof e.type !== 'string')) throw new Error('damaged: log entries');
        if (isObj(d.done) && Object.values(d.done).some((v) => !Array.isArray(v) || v.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x)))) throw new Error('damaged: care dates');
        if (d.health && !d.health.every(L.validHealth)) throw new Error('damaged: health log');
        if (d.spots && !d.spots.every(L.validSpot)) throw new Error('damaged: skin and lumps');
        if (d.asks && !d.asks.every(L.validAsk)) throw new Error('damaged: vet questions');
        if ('insurance' in d && !L.validInsurance(d.insurance)) throw new Error('damaged: insurance');
        if (d.costs && !d.costs.every(L.validCost)) throw new Error('damaged: expenses');
        if (d.behaviour && !d.behaviour.every(L.validAssessment)) throw new Error('damaged: behaviour scores');
        if ('cbarqSetup' in d && !L.validBehaviourSetup(d.cbarqSetup)) throw new Error('damaged: behaviour settings');
        // Backups made before documents existed have no `docs`; those leave this phone's documents alone.
        if ('docs' in d && !(Array.isArray(d.docs) && d.docs.every(L.validDoc))) throw new Error('damaged: documents');
        await docsLoaded;
        if (d.docs && docsState !== 'ready') throw new Error('document storage is not available');
        const n = d.docs ? d.docs.length : 0;
        if (!confirm(`Replace everything in the app with this backup? ${d.docs ? `The ${docs.length} document${docs.length === 1 ? '' : 's'} and lump photos here will be swapped for the ${n} in the backup.` : 'It has no documents in it, so the ones on this phone stay.'}`)) return;
        // Documents first: if they don't fit, nothing has been changed yet.
        if (d.docs) {
          const list = d.docs.map(({ id, kind, title, date, note, healthId, added, type, data }) => ({ id, kind, title, date, note, healthId: healthId || null, added, type, blob: fromBase64(data, type) }));
          try { await DocDB.replaceAll(list); } catch (e) { throw new Error('not enough storage for the documents'); }
          docs = list;
        }
        BACKUP_KEYS.forEach((k) => { if (k in d) { S[k] = d[k]; save(k); } });
        toast('Backup restored'); render();
      }).catch((e) => toast('Could not read that file: ' + e.message));
    }
  });

  // The score form checks itself as you type.
  document.addEventListener('input', (ev) => { if (ev.target.dataset.bh || ev.target.id === 'bh-date') bhRead(); });

  $('.tabbar').addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    tab = b.dataset.tab; openPlan = null; render(); window.scrollTo(0, 0);
  });
  $('#sheet-close').addEventListener('click', closeSheet);

  render();
  // Remember whether fireworks are folded away (toggle doesn't bubble, so listen on the way down).
  document.addEventListener('toggle', (ev) => { if (ev.target.id === 'fw-card' && ev.target.open !== !!S.settings.fwOpen) { S.settings.fwOpen = ev.target.open; save('settings'); } }, true);
  // Phones keep the app open overnight: redraw Today when it's reopened on a new day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tab === 'today' && renderedDay !== today()) render(); });
  docsLoaded.then(() => { if (tab === 'care') render(); });
  // Photos load after the first paint; if storage is unavailable the rest of the app still works.
  PhotoDB.all().then((list) => { photos = list || []; if (photos.length || S.profile.photoId) render(); })
    .catch(() => { photos = []; });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
