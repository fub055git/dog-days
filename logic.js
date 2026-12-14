// Dog Days: pure functions and content. No DOM, no storage, so tests can load it directly.
// Dates are local calendar days as 'YYYY-MM-DD' strings throughout.
(function (root) {
  const DAY = 864e5;

  // ---------- dates ----------
  function ms(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function addDays(d, n) { return iso(ms(d) + n * DAY); }
  function diffDays(a, b) { return Math.round((ms(b) - ms(a)) / DAY); } // b − a
  function addMonths(d, n) {
    const [y, m, dd] = d.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1 + n, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(dd, last));
    return iso(first.getTime());
  }
  const maxDate = (...ds) => ds.filter(Boolean).sort().pop();
  function ageWeeks(birthday, today) { return birthday ? diffDays(birthday, today) / 7 : null; }
  function ageText(birthday, today) {
    if (!birthday) return '';
    const days = diffDays(birthday, today);
    if (days < 0) return 'not born yet';
    if (days < 7 * 16) return `${Math.floor(days / 7)} weeks old`;
    const months = Math.floor(days / 30.44);
    if (months < 24) return `${months} months old`;
    return `${Math.floor(days / 365.25)} years old`;
  }

  // Getting-ready mode until the puppy's homecoming day.
  function hasDog(profile, today) { return !!(profile && profile.homeDate && profile.homeDate <= today); }

  // ---------- care schedule ----------
  // done: { itemId: ['YYYY-MM-DD', ...] }  (sorted or not; we sort)
  function lastDone(done, id) { const a = (done[id] || []).slice().sort(); return a[a.length - 1] || null; }

  function status(due, today) {
    const n = diffDays(today, due);
    if (n < 0) return 'overdue';
    if (n <= 3) return 'due';
    if (n <= 14) return 'soon';
    return 'later';
  }

  const SRC = {
    rego: 'City of Gold Coast: register within 14 days of 12 weeks old (or of moving to the city); renew by 31 August',
    vax: 'RSPCA Australia / WSAVA: puppy doses about 4 weeks apart, the last at 16 weeks or older. Your vet sets the exact plan',
    worm: 'Sydney Uni vet hospital: every 2 weeks to 12 weeks old; then monthly to 6 months; then every 3 months. Check your product label',
  };

  function careSchedule(profile, done, today, extra = {}) {
    const p = profile || {};
    const bd = p.birthday;
    // Everything is anchored to the homecoming day; without it the dates would slide forward daily.
    if (!bd || !p.homeDate) return [];
    const home = p.homeDate;
    const items = [];
    // occ: how many times this item has been done, so each occurrence gets a stable calendar UID.
    // late: the last day of a due window; until then a passed due date is 'due', not 'overdue'.
    const push = (o) => items.push({ occ: (done[o.id] || []).length, ...o,
      status: o.doneOn ? 'done' : o.late && o.due <= today && today <= o.late ? 'due' : status(o.late && today > o.late ? o.late : o.due, today) });

    // First vet check
    const vet = lastDone(done, 'vetcheck');
    push({ id: 'vetcheck', title: 'First vet check', due: addDays(home, 3), doneOn: vet, once: true,
      why: 'Within a few days of coming home. Bring the vaccination card and worming record.' });

    // Microchip into your name
    const chip = lastDone(done, 'chip');
    push({ id: 'chip', title: 'Put the microchip in your name', due: addDays(home, 7), doneOn: chip, once: true,
      why: 'The seller chips the puppy before sale. Update the registry with your details so a lost dog comes back to you.' });

    // Vaccinations: show each dose; the next undone one carries a due date.
    const v1 = lastDone(done, 'vax1'), v2 = lastDone(done, 'vax2'), v3 = lastDone(done, 'vax3');
    push({ id: 'vax1', title: 'Puppy vaccination 1 of 3', due: addDays(bd, 56), doneOn: v1, once: true,
      why: 'Usually at 6–8 weeks; the breeder often gives this one. Log the date from the vaccination card.', src: SRC.vax });
    if (v1) push({ id: 'vax2', title: 'Puppy vaccination 2 of 3', due: addDays(v1, 28), doneOn: v2, once: true,
      why: 'About 4 weeks after the first.', src: SRC.vax });
    if (v2) push({ id: 'vax3', title: 'Puppy vaccination 3 of 3', due: maxDate(addDays(v2, 28), addDays(bd, 112)), doneOn: v3, once: true,
      why: 'About 4 weeks after the second, and not before 16 weeks old. Ask your vet when the puppy can walk where other dogs go.', src: SRC.vax });
    if (v3) {
      const boost = lastDone(done, 'annual');
      push({ id: 'annual', title: boost ? 'Yearly health check' : 'First booster and health check',
        due: boost ? addDays(boost, 365) : maxDate(addDays(bd, 365), addDays(v3, 182)),
        why: boost ? 'Your vet will say which vaccines are due this year.' : 'Around 12 months old (some vets do it at 6 months).', src: SRC.vax });
    }

    // Intestinal worming: interval depends on age at the last dose.
    const w = lastDone(done, 'worm');
    let wDue;
    if (!w) wDue = maxDate(home, addDays(bd, 14));
    else {
      const wk = ageWeeks(bd, w);
      wDue = wk < 12 ? addDays(w, 14) : wk < 26 ? addMonths(w, 1) : addMonths(w, 3);
    }
    push({ id: 'worm', title: 'Intestinal wormer', due: wDue,
      why: w ? 'Dose is by weight, so weigh first.' : 'Ask the breeder when the last dose was and log it here.', src: SRC.worm });

    // Flea, tick and heartworm preventive
    const prevDays = Number(p.preventiveDays) || 30;
    const pv = lastDone(done, 'prev');
    push({ id: 'prev', title: `Flea, tick and heartworm preventive${p.preventiveName ? ` (${p.preventiveName})` : ''}`,
      due: pv ? (prevDays === 30 ? addMonths(pv, 1) : prevDays === 90 ? addMonths(pv, 3) : addDays(pv, prevDays)) : home,
      why: 'Paralysis ticks live on the Gold Coast all year. Check the head and neck daily too, even with a preventive.' });

    // Council registration, then yearly renewal by 31 August
    const rg = lastDone(done, 'rego');
    if (!rg) {
      push({ id: 'rego', title: 'Register with the council', due: addDays(maxDate(addDays(bd, 84), home), 14),
        why: 'Within 14 days of 12 weeks old. The first registration is free for dogs under 1 year (2026–27 fees). Get the tag on the collar.', src: SRC.rego });
    } else {
      let y = Number(rg.slice(0, 4));
      if (`${y}-08-31` <= rg) y += 1;
      push({ id: 'rego', title: 'Renew council registration', due: `${y}-08-31`, why: 'Renewals are due by 31 August.', src: SRC.rego });
    }

    // Pet insurance: a nudge to compare policies 3 weeks before it renews
    const ren = nextRenewal(extra.insurance, today);
    if (ren) {
      // Already compared in the run-up to this renewal? Then it's next year's.
      const on = (lastDone(done, 'insure') || '') > addDays(ren, -60) ? addMonths(ren, 12) : ren;
      push({ id: 'insure', title: 'Compare pet insurance', due: addDays(on, -21),
        why: `Your policy renews on ${Number(on.slice(8))}/${Number(on.slice(5, 7))}/${on.slice(0, 4)}. Check the new price, but be careful about switching: a new insurer can treat anything already noticed as pre-existing.` });
    }

    // Desexing conversation
    const dx = lastDone(done, 'desex');
    if (!p.desexed) push({ id: 'desex', title: 'Ask your vet about desexing', due: addMonths(bd, 5), doneOn: dx, once: true,
      why: 'Timing varies by dog; it also lowers the council fee.' });

    // C-BARQ behaviour checks, done by saving scores that name the check (extra.behaviour).
    // Baseline at 6 months; follow-up from 12 months, only overdue after 18; then yearly if switched on.
    const bh = (id) => (extra.behaviour || []).filter((a) => a.task === id).map((a) => a.date).sort();
    const b1 = bh('cbarq1'), b2 = bh('cbarq2'), bY = bh('cbarqY');
    const bWhy = 'Fill in C-BARQ on its website, then add the scores from your report here.';
    push({ id: 'cbarq1', title: 'C-BARQ check: baseline', due: addDays(bd, CBARQ_DAYS.baseline), doneOn: b1[b1.length - 1] || null, once: true, occ: b1.length, bh: true,
      why: `${bWhy} The first one, at about 6 months old, is what later scores are compared with.` });
    push({ id: 'cbarq2', title: 'C-BARQ check: follow-up', due: addDays(bd, CBARQ_DAYS.follow), late: addDays(bd, CBARQ_DAYS.followLate), doneOn: b2[b2.length - 1] || null, once: true, occ: b2.length, bh: true,
      why: `${bWhy} Any time between 12 and 18 months old.` });
    if (extra.cbarqYearly && b2.length) push({ id: 'cbarqY', title: 'C-BARQ check: yearly', due: addMonths(maxDate(b2[b2.length - 1], bY[bY.length - 1]), 12), occ: bY.length, bh: true,
      why: `${bWhy} Optional; switch it off in the Behaviour card.` });

    // Weigh-ins: weekly as a puppy, monthly as an adult
    const lastW = extra.lastWeight || null;
    const puppy = ageWeeks(bd, today) < 52;
    push({ id: 'weigh', occ: extra.weightCount || 0, title: 'Weigh-in', due: lastW ? (puppy ? addDays(lastW, 7) : addMonths(lastW, 1)) : home, auto: true,
      why: puppy ? 'Weekly while growing. Wormer and preventive doses go by weight.' : 'Monthly.' });

    const order = { overdue: 0, due: 1, soon: 2, later: 3, done: 4 };
    return items.sort((a, b) => order[a.status] - order[b.status] || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  }

  // ---------- feeding and toilet rules of thumb ----------
  function mealsPerDay(ageW) { return ageW == null ? 2 : ageW < 12 ? 4 : ageW < 26 ? 3 : 2; }
  // Common rule of thumb: a puppy can hold on about (age in months + 1) hours, up to 8, while awake.
  function toiletGapHours(ageW) {
    if (ageW == null) return 4;
    return Math.max(1, Math.min(8, Math.floor(ageW / 4.345) + 1));
  }

  // ---------- training ----------
  const PLANS = [
    { id: 'basics', title: 'Puppy basics', blurb: 'Name, toilet, sit, settle, handling, short times alone.', puppyOnly: true, steps: [
      { t: 'Name game', how: 'Say the name once in a happy voice. The moment they look at you, say "yes" and give a treat. Ten goes, then stop.', goal: 'Looks at you 8 times out of 10 at home.' },
      { t: 'Hand touch', how: 'Hold a flat palm near the nose. Nose touches palm → "yes" + treat. Move your hand a little further each time.', goal: 'Touches your palm 8 times out of 10 from 1 metre away.' },
      { t: 'Sit', how: 'Lure the nose up and back with a treat until the bottom drops; "yes" + treat. After a few goes, use the same hand movement with no treat in it, then reward from the other hand.', goal: '8 out of 10 sits from the hand signal alone.' },
      { t: 'Settle on a mat', how: 'Put a mat down. Reward any paw on it, then lying on it. Drop calm treats between their paws while they stay lying down. Build from 10 seconds to 2 minutes.', goal: 'Lies on the mat for 2 minutes while you sit nearby.' },
      { t: 'Handling', how: 'Touch an ear, a paw, the mouth, the collar, the tail. Each touch → treat. Keep touches short; stop before they wriggle.', goal: 'Relaxed for all five touches, two days in a row.' },
      { t: 'Short times alone', how: 'Give a chew behind a baby gate, step out of sight for a moment, come back calmly. Build up: 1 minute, 5 minutes, 15 minutes.', goal: 'Calm for 15 minutes alone with a chew.' },
    ], note: 'Toilet training runs alongside this: use the Toilet button on the Today tab. Mouthing is normal: swap in a toy, and pause play if teeth touch skin.' },
    { id: 'lead', title: 'Loose-lead walking', blurb: 'Staffies are strong; start before they are.', steps: [
      { t: 'Pay the spot', how: 'Standing still indoors, feed treats at the seam of your trouser leg whenever they are next to you. Fast and generous.', goal: '20 treats in a minute with them glued to your leg.' },
      { t: 'One step at a time', how: 'Take one step; treat at your leg. Then two steps, then three. Go back a step if they get ahead.', goal: '10 steps with a slack lead in the house.' },
      { t: 'Be a tree', how: 'In the yard: the moment the lead goes tight, stop. When it goes slack, say "yes", treat at your leg and walk on.', goal: '5 minutes in the yard with fewer than 3 stops.' },
      { t: 'U-turns', how: 'Say "this way" cheerfully and turn around; treat when they catch up at your leg. This becomes your escape move on walks.', goal: 'Turns with you straight away 8 times out of 10.' },
      { t: 'Quiet street', how: 'Short walk (5–10 min) at a quiet time, treating often at your leg. Use "be a tree" and U-turns.', goal: 'Mostly slack lead for a whole short walk.' },
      { t: 'Add distractions', how: 'Walk past a parked bike, a bin or a person at a distance where they can still take treats. Close the distance over several days.', goal: 'Slack lead past a person on the other side of the street.' },
    ], note: 'A well-fitted harness spares the neck while they learn.' },
    { id: 'recall', title: 'Recall', blurb: 'Coming when called, so off-lead areas are safe.', steps: [
      { t: 'Charge the word', how: 'Say "come" (or blow a whistle), then give a jackpot treat right away. They don\'t have to move yet. Ten times a session.', goal: 'Ears and head snap round when they hear it.' },
      { t: 'Short indoor recalls', how: 'A helper gently holds the puppy; you call once from 2–3 m and run backwards. Party when they arrive.', goal: 'Comes straight away 9 times out of 10.' },
      { t: 'Yard recalls', how: 'Call from 3–5 m when they are sniffing something boring. Never call for something they dislike (bath, going inside).', goal: 'Comes away from mild sniffing 8 times out of 10.' },
      { t: 'Collar grab and release', how: 'When they arrive, hold the collar for a second, treat, then let them go back to playing. Coming back shouldn\'t end the fun.', goal: 'Comes in and waits for the collar touch happily.' },
      { t: 'Long line', how: 'Use a 5–10 m long line at a quiet park. Call when they are not looking at anything exciting.', goal: '8 out of 10 at the end of the line.' },
      { t: 'With distractions', how: 'On the long line, call away from things at a distance (other dogs, people). Only use off-lead in fenced or signed off-lead areas until this is solid.', goal: 'Comes away from a dog 20 m away.' },
    ], note: 'Only call once. If they don\'t come, go and get them calmly and make the next one easier.' },
    { id: 'calm', title: 'Calm at home', blurb: 'Greeting without jumping, settling, less barking.', steps: [
      { t: 'Four paws on the floor', how: 'When they run up, treat on the floor while all four paws are down. If they jump, turn away, then reward the moment paws land.', goal: 'Greets you without jumping 8 times out of 10.' },
      { t: 'Visitor arrivals', how: 'Lead on or behind a gate when someone arrives. Treat for calm; the visitor says hello only when paws are down.', goal: 'Calm greeting with one visitor.' },
      { t: 'Settle with noise', how: 'Mat settle while a doorbell or knock plays quietly on your phone. Turn it up only when they stay relaxed.', goal: 'Stays on the mat through a doorbell sound.' },
      { t: 'Thanks, that\'ll do', how: 'After one or two barks, say "thanks", call them to you and treat the quiet. Don\'t yell: it sounds like barking along.', goal: 'Stops and comes to you after 2 barks.' },
      { t: 'Daily brain work', how: 'Sniff games, a lick mat, scatter feeding or a frozen Kong. Tired brains bark less, and it\'s the hot-day walk replacement.', goal: '10 minutes of enrichment every day for a week.' },
    ] },
    { id: 'react', title: 'Calm on walks', blurb: 'For lunging or barking at dogs, people or traffic. With a puppy, this is prevention.', steps: [
      { t: 'Find the distance', how: 'On a walk, notice how far away a dog or person can be while yours can still eat treats and look at you. Write that distance in the notes.', goal: 'You know their comfortable distance.' },
      { t: 'Look at that', how: 'At that distance: the moment they look at the trigger, say "yes" and treat. Looking calmly is the behaviour you want.', goal: 'Looks, then turns back to you for the treat, 5 times in a row.' },
      { t: 'Emergency U-turn', how: 'Practise "this way" and a quick turn at home until it\'s automatic, then use it whenever something is too close.', goal: 'Turns instantly on the cue, on a walk.' },
      { t: '1-2-3 walking', how: 'Count "1, 2, 3" out loud and treat on 3 as you walk past a trigger at a distance. The rhythm keeps them with you.', goal: 'Walks past a trigger across the road without reacting.' },
      { t: 'Close the gap slowly', how: 'Only after three good sessions in a row, move a few metres closer. Back off if they stop taking treats.', goal: 'Your notes show the distance shrinking.' },
    ], note: 'If reactions are intense or getting worse, see a vet behaviourist. Some Staffies get choosier about other dogs as adults; lots of calm, positive puppy meetings help.' },
  ];

  // sessions: [{ plan, step, date, rating: 'good'|'ok'|'hard' }] in the order they were logged.
  // since: index into sessions where this step was last entered, so ratings from an earlier
  // visit to the same step (e.g. before a step back) don't count.
  function stepAdvice(sessions, plan, step, since = 0) {
    const s = sessions.slice(since).filter((x) => x.plan === plan && x.step === step);
    const last = s.slice(-3);
    if (last.length === 3 && last.every((x) => x.rating === 'good')) return 'next';
    const last2 = s.slice(-2);
    if (step > 0 && last2.length === 2 && last2.every((x) => x.rating === 'hard')) return 'back';
    return 'stay';
  }

  // Up to `n` plans for today: puppy basics first while young, then whichever was practised longest ago.
  function todaysTraining(sessions, progress, enabled, ageW, today, n = 3) {
    const lastDate = (id) => sessions.filter((s) => s.plan === id).reduce((a, s) => (s.date > a ? s.date : a), '');
    let plans = PLANS.filter((p) => enabled.includes(p.id) && !(p.puppyOnly && ageW != null && ageW > 30));
    const doneToday = (id) => sessions.some((s) => s.plan === id && s.date === today);
    plans = plans.slice().sort((a, b) => {
      if (a.id === 'basics' && ageW != null && ageW < 26) return -1;
      if (b.id === 'basics' && ageW != null && ageW < 26) return 1;
      return lastDate(a.id) < lastDate(b.id) ? -1 : lastDate(a.id) > lastDate(b.id) ? 1 : 0;
    });
    // n a day in total: a finished one isn't replaced by the next plan in line.
    const finished = plans.filter((p) => doneToday(p.id));
    const left = plans.filter((p) => !doneToday(p.id)).slice(0, Math.max(0, n - finished.length));
    return [...left, ...finished].map((p) => {
      const step = Math.min(progress[p.id] || 0, p.steps.length - 1);
      return { plan: p.id, title: p.title, step, stepTitle: p.steps[step].t, done: doneToday(p.id) };
    });
  }

  const SOCIAL = [
    { group: 'People', items: ['Men with beards or hats', 'Children (calm, from a distance first)', 'People in hi-vis or uniforms', 'Someone with an umbrella or walking stick', 'Visitors at the front door'] },
    { group: 'Surfaces', items: ['Grass', 'Sand', 'Tiles and slippery floors', 'Wet ground', 'Metal grate or drain cover', 'A wobbly board or cushion'] },
    { group: 'Sounds', items: ['Traffic', 'Thunderstorm recording (quiet, then louder)', 'Fireworks recording (quiet, then louder)', 'Vacuum cleaner', 'Lawn mower or leaf blower', 'Hair dryer'] },
    { group: 'Places', items: ['Car ride', 'Vet visit just for treats', 'Outside a café', 'Pet shop', 'Beach (ask your vet first)', 'Puppy preschool'] },
    { group: 'Animals', items: ['A calm, vaccinated adult dog', 'Puppies at preschool', 'A cat from a distance', 'Birds (ibis, magpies)'] },
    { group: 'Handling', items: ['Nail trim (one nail is fine)', 'Brushing', 'Bath', 'Ears and teeth checked', 'Harness on and off', 'Being lifted'] },
    { group: 'Things', items: ['Bikes and scooters', 'Skateboards', 'Prams', 'Wheelie bins on bin day', 'Ceiling fans'] },
  ];
  // AVSAB position statement: socialisation is easiest before about 14–16 weeks; keep going to 6 months.
  function socialPhase(ageW) {
    if (ageW == null) return null;
    if (ageW < 16) return { key: 'prime', text: 'Prime time: new things are easiest to accept before about 16 weeks. Aim for a few calm new things every day.' };
    if (ageW < 26) return { key: 'keep', text: 'Keep going to 6 months: repeat the list, especially anything that worried them.' };
    return { key: 'keep-up', text: 'Keep it topped up with regular calm outings.' };
  }

  const READY = [
    { group: 'Choosing', items: [
      { t: 'Rescue or breeder?', d: 'Staffies are common at RSPCA Qld and AWLQ. An older rescue comes with a known temperament.' },
      { t: 'Check the supply number', d: 'Qld ads must show a supply number. Check it at qdbr.daf.qld.gov.au; it is also in the microchip record.' },
      { t: 'Meet the puppy with its mother', d: 'See where they live. Walk away from car-park handovers and deposits for puppies you haven\'t seen.' },
      { t: 'Ask for DNA certificates', d: 'Both parents, for L-2-HGA and HC (hereditary cataract). Ask for the paperwork, not a verbal "clear".' },
      { t: 'Paperwork to take home', d: 'Vaccination card, worming dates, microchip number, food brand and amounts.' },
    ] },
    { group: 'Before homecoming', items: [
      { t: 'Choose a vet', d: 'Book the first check for the first few days home. Save the number in Settings, with the nearest 24-hour vet.' },
      { t: 'Decide on pet insurance', d: 'Before the first vet visit: anything found then can be excluded later as pre-existing.' },
      { t: 'Book puppy preschool', d: 'Many vet clinics run them, often from the first vaccination.' },
      { t: 'Supplies', d: 'Crate or pen, bed, bowls, the breeder\'s food, harness, lead, collar and ID tag, chew toys, enzyme cleaner, treat pouch, brush, nail clippers.' },
      { t: 'Puppy-proof the house', d: 'Cords, toxic plants, chemicals, bin lids, gaps in the fence, pool fence.' },
      { t: 'Cane toad plan', d: 'Toads come out at night in the yard. Supervise evening toilet trips; if your dog mouths a toad, wipe the gums with a damp cloth and call a vet.' },
      { t: 'Plan the first week', d: 'Someone home, a toilet spot, a quiet sleeping spot near you at night.' },
      { t: 'Fill in the dog\'s details', d: 'Birthday and homecoming date in Settings turn on the care schedule.' },
    ] },
  ];

  // ---------- fireworks (Qld open data: Upcoming fireworks displays) ----------
  const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
  function parseFwDate(s) {
    const m = String(s || '').match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
    if (!m || !MONTHS[m[2].toLowerCase()]) return null;
    return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  function parseFireworks(records) {
    return (records || []).map((r) => ({
      date: parseFwDate(r['Display Date']),
      time: String(r['Times(s)'] || r['Time(s)'] || '').trim(),
      suburb: titleCase(r.Suburb).trim(),
      postcode: r.PCode != null ? String(r.PCode) : '',
      address: String(r['Display Address'] || '').trim(),
      eventType: r['Event Type'] || '',
      displayType: r['Display Type'] || '',
    })).filter((f) => f.date);
  }
  function haversineKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  const fwKey = (f) => `${f.suburb}|${f.postcode}`;
  // geo: { 'Suburb|4217': { lat, lon } | null }. home: { lat, lon, postcode }.
  // A display whose suburb couldn't be placed is kept if its postcode matches home's, or, when
  // home has no postcode, kept with km = null ("distance unknown") rather than silently dropped.
  function nearbyFireworks(list, home, geo, today, days = 14, radiusKm = 10) {
    const end = addDays(today, days);
    const homePc = home && home.postcode ? String(home.postcode) : '';
    return list.filter((f) => f.date >= today && f.date <= end).map((f) => {
      const g = geo[fwKey(f)];
      const km = g && home && home.lat != null ? haversineKm(home, g) : null;
      return { ...f, km };
    }).filter((f) => (f.km != null ? f.km <= radiusKm : !homePc || f.postcode === homePc))
      .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
  }

  // ---------- calendar file ----------
  const icsEsc = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const stamp = (d, hhmm = '0800') => d.replace(/-/g, '') + 'T' + hhmm + '00';
  // RFC 5545 §3.1: content lines longer than 75 octets are folded with CRLF + a space.
  function fold(line) {
    const enc = new TextEncoder();
    const out = [];
    let cur = '', bytes = 0;
    for (const ch of line) {
      const n = enc.encode(ch).length;
      const limit = out.length ? 74 : 75; // continuation lines start with a space
      if (bytes + n > limit) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += n;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function buildICS(events, now = new Date()) {
    const dt = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    // SEQUENCE grows with export time, so a re-imported event replaces the older copy with the same UID.
    const seq = Math.floor(now.getTime() / 60000);
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dog Days//EN', 'CALSCALE:GREGORIAN'];
    for (const e of events) {
      lines.push('BEGIN:VEVENT', `UID:${e.uid}@dog-days`, `DTSTAMP:${dt}`, `SEQUENCE:${seq}`,
        `DTSTART:${stamp(e.date, e.time || '0800')}`, `DURATION:PT${e.minutes || 30}M`,
        `SUMMARY:${icsEsc(e.title)}`);
      if (e.note) lines.push(`DESCRIPTION:${icsEsc(e.note)}`);
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(e.title)}`, `TRIGGER:-PT${e.alarmMin || 0}M`, 'END:VALARM', 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }
  // UID is the item plus how many times it's been done: the same reminder keeps its UID when its
  // date moves, and the next occurrence (after it's done) gets a new one.
  function careEvents(items, dogName) {
    return items.filter((i) => i.status !== 'done').map((i) => ({
      uid: `${i.id}-n${i.occ || 0}`, date: i.due, title: `${dogName || 'Dog'}: ${i.title}`, note: i.why || '',
    }));
  }
  function fireworksEvents(list) {
    return list.filter((f) => /^\d{1,2}:\d{2}$/.test(f.time)).map((f) => ({
      uid: `fw-${f.date}-${f.time.replace(':', '')}-${f.postcode}`, date: f.date, time: f.time.replace(':', '').padStart(4, '0'), minutes: 20, alarmMin: 120,
      title: `Fireworks in ${f.suburb}: dog inside`, note: `${f.address}, ${f.suburb}. Bring the dog in, close windows, TV or music on, a chew ready.`,
    }));
  }

  // ---------- sitter sheet ----------
  function sitterText(p, items, today) {
    const L = [];
    const name = p.name || 'The dog';
    L.push(`${name}${p.breed ? `, ${p.breed}` : ''}${p.birthday ? `, ${ageText(p.birthday, today)}` : ''}`);
    if (p.food) L.push(`Food: ${p.food}`);
    if (p.routine) L.push(`Routine: ${p.routine}`);
    if (p.quirks) L.push(`Good to know: ${p.quirks}`);
    if (p.meds) L.push(`Medicines: ${p.meds}`);
    const due = items.filter((i) => i.status !== 'done' && diffDays(today, i.due) <= 14 && !i.auto);
    if (due.length) L.push('Due soon: ' + due.map((i) => `${i.title} (${i.due})`).join('; '));
    L.push('');
    if (p.vetName || p.vetPhone) L.push(`Vet: ${[p.vetName, p.vetPhone].filter(Boolean).join(', ')}`);
    if (p.emName || p.emPhone) L.push(`24-hour vet: ${[p.emName, p.emPhone].filter(Boolean).join(', ')}`);
    L.push('Animal Poisons Helpline: 1300 869 738');
    if (p.chip) L.push(`Microchip: ${p.chip}`);
    if (p.ownerPhone) L.push(`Owner: ${p.ownerPhone}`);
    L.push('');
    L.push('Hot days: walk early or late only; if the footpath is too hot for the back of your hand for 7 seconds, it is too hot for paws.');
    L.push('Paralysis ticks: feel over the head and neck daily. Wobbly back legs, a changed bark or retching → vet straight away.');
    return L.join('\n');
  }

  // ---------- photos ----------
  // Scale (w, h) down so the longest side is at most max; never scales up.
  function fitSize(w, h, max) {
    const k = Math.min(1, max / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  // Date a JPEG photo was taken, from EXIF DateTimeOriginal (or DateTime), as 'YYYY-MM-DD'; null if absent.
  // iPhone hands web pages JPEGs (it converts HEIC when picking), usually with EXIF kept.
  function exifDate(buf) {
    const v = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 <= v.byteLength) {
      const marker = v.getUint16(off);
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null; // bad marker or image data started
      const len = v.getUint16(off + 2);
      if (marker === 0xffe1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966) return readExif(v, off + 10, off + 2 + len);
      off += 2 + len;
    }
    return null;
  }
  function readExif(v, tiff, end) {
    try {
      const le = v.getUint16(tiff) === 0x4949;
      const u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le);
      const entries = (ifd) => { const n = u16(tiff + ifd); return Array.from({ length: n }, (_, i) => tiff + ifd + 2 + i * 12); };
      const ascii = (e) => {
        const count = u32(e + 4), at = count > 4 ? tiff + u32(e + 8) : e + 8;
        let s = ''; for (let i = 0; i < count - 1 && at + i < end; i++) s += String.fromCharCode(v.getUint8(at + i));
        return s;
      };
      const ifd0 = entries(u32(tiff + 4));
      let found = null;
      const exifPtr = ifd0.find((e) => u16(e) === 0x8769);
      if (exifPtr) { const e = entries(u32(exifPtr + 8)).find((x) => u16(x) === 0x9003); if (e) found = ascii(e); }
      if (!found) { const e = ifd0.find((x) => u16(x) === 0x0132); if (e) found = ascii(e); }
      const m = found && found.match(/^(\d{4}):(\d{2}):(\d{2})/);
      return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}` : null;
    } catch (e) { return null; }
  }

  // Weight logged closest to `date`, within `days` either side; null if none.
  function nearestWeight(log, date, days = 7) {
    let best = null;
    for (const e of log) {
      if (e.type !== 'weight' || !(e.kg > 0)) continue;
      const d = Math.abs(diffDays(e.t.slice(0, 10), date));
      if (d <= days && (!best || d < best.d)) best = { kg: e.kg, d };
    }
    return best ? best.kg : null;
  }

  // Diary order: newest date first, then most recently added.
  function sortPhotos(list) {
    return list.slice().sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (b.added || 0) - (a.added || 0)));
  }

  // ---------- health log ----------
  // Entry: { id, type, date, title, note, until? }. `until` is the last day of a medicine (blank = ongoing).
  const HEALTH_TYPES = { vet: '🩺 Vet visit', med: '💊 Medicine', symptom: '🤒 Symptom', other: '📋 Other' };
  const CARE_TITLES = {
    vetcheck: 'First vet check', chip: 'Microchip put in your name', vax1: 'Puppy vaccination 1 of 3', vax2: 'Puppy vaccination 2 of 3',
    vax3: 'Puppy vaccination 3 of 3', annual: 'Booster or yearly health check', worm: 'Intestinal wormer',
    prev: 'Flea, tick and heartworm preventive', rego: 'Council registration', insure: 'Compared pet insurance', desex: 'Asked the vet about desexing',
  };
  const isStr = (v) => typeof v === 'string';
  // A real calendar day, not just the right shape ('2026-02-31' fails).
  const isDay = (v) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(ms(v)) && iso(ms(v)) === v;
  function validHealth(e) {
    return !!e && isStr(e.id) && !!e.id && Object.hasOwn(HEALTH_TYPES, e.type) && isDay(e.date) && isStr(e.title) && !!e.title.trim()
      && isStr(e.note) && (e.until == null || (e.type === 'med' && isDay(e.until) && e.until >= e.date));
  }
  // Health entries plus everything ticked off in the care schedule, newest first.
  // Care rows carry `care: true`: they are edited in the schedule, not here.
  function healthTimeline(health, done) {
    const care = Object.entries(done).flatMap(([id, dates]) => (CARE_TITLES[id] ? dates.map((date) => ({ care: true, date, title: CARE_TITLES[id] })) : []));
    return health.concat(care).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }
  function currentMeds(health, today) {
    return health.filter((e) => e.type === 'med' && e.date <= today && (!e.until || e.until >= today));
  }

  // ---------- expenses ----------
  // { id, date, cents, cat, note }. Whole cents, so totals never drift; money back (an insurance claim) is negative.
  const COSTS = { vet: '🩺 Vet', meds: '💊 Medicine and ticks', food: '🥣 Food and treats', insurance: '🛡️ Insurance', gear: '🦮 Gear and toys', training: '🎯 Training', care: '🏠 Grooming and sitting', council: '🏛️ Council', buy: '🐶 Buying or adopting', other: '📋 Other' };
  const MAX_CENTS = 10000000; // $100,000: catches a missed decimal point
  // '$1,234.5' → 123450; null if it isn't a plain amount above zero.
  function parseMoney(text) {
    const t = String(text).trim().replace(/^\$\s*/, '');
    if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t)) return null;
    const [d, c = ''] = t.replace(/,/g, '').split('.');
    const cents = Number(d) * 100 + Number(c.padEnd(2, '0'));
    return cents > 0 && cents <= MAX_CENTS ? cents : null;
  }
  const fmtMoney = (cents) => `${cents < 0 ? '−' : ''}$${Math.floor(Math.abs(cents) / 100).toString().replace(/\B(?=(\d{3})+$)/g, ',')}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;
  function validCost(e) {
    return !!e && isStr(e.id) && !!e.id && isDay(e.date) && Number.isInteger(e.cents) && e.cents !== 0 && Math.abs(e.cents) <= MAX_CENTS
      && Object.hasOwn(COSTS, e.cat) && isStr(e.note);
  }
  // Net totals for this calendar month, the last 12 months (with a split by category) and all time.
  function costTotals(list, today) {
    const sum = (l) => l.reduce((n, e) => n + e.cents, 0);
    const from = addDays(addMonths(today, -12), 1);
    const year = list.filter((e) => e.date >= from && e.date <= today);
    const cats = Object.keys(COSTS).map((cat) => ({ cat, cents: sum(year.filter((e) => e.cat === cat)) })).filter((c) => c.cents !== 0).sort((a, b) => b.cents - a.cents);
    return { month: sum(list.filter((e) => e.date.slice(0, 7) === today.slice(0, 7) && e.date <= today)), year: sum(year), all: sum(list), cats };
  }

  // ---------- insurance ----------
  // { insurer, policy, phone, start: day, illDays, kneeMonths, renews: day, note }; every part is optional.
  // Waiting periods differ by policy, so they are typed in, never assumed.
  function validInsurance(i) {
    const str = (v) => v === undefined || isStr(v), day = (v) => v === undefined || isDay(v);
    const num = (v, max) => v === undefined || (Number.isInteger(v) && v >= 0 && v <= max);
    return !!i && typeof i === 'object' && !Array.isArray(i) && str(i.insurer) && str(i.policy) && str(i.phone) && str(i.note)
      && day(i.start) && day(i.renews) && num(i.illDays, 730) && num(i.kneeMonths, 36);
  }
  // The renewal date on or after today, rolling a past date forward a year at a time.
  function nextRenewal(ins, today) {
    if (!ins || !ins.renews) return null;
    let n = 0;
    while (addMonths(ins.renews, 12 * n) < today) n++;
    return addMonths(ins.renews, 12 * n);
  }
  // When each waiting period ends, and whether cover has started.
  function insuranceWaits(ins, today) {
    if (!ins || !ins.start) return [];
    const out = [];
    if (ins.illDays != null) out.push({ id: 'ill', title: 'Illness cover', from: addDays(ins.start, ins.illDays) });
    if (ins.kneeMonths != null) out.push({ id: 'knee', title: 'Knee (cruciate) cover', from: addMonths(ins.start, ins.kneeMonths) });
    return out.map((w) => ({ ...w, active: w.from <= today }));
  }
  function insuranceEvents(ins, dogName, today) {
    return insuranceWaits(ins, today).filter((w) => !w.active).map((w) => ({ uid: `ins-${w.id}`, date: w.from, title: `${dogName || 'Dog'}: ${w.title.toLowerCase()} should start`, note: 'Worked out from the dates you typed in. Your policy has the exact date.' }));
  }

  // ---------- local rules ----------
  // City of Gold Coast and Queensland only. Every line was read on the linked page on 12 Dec 2026.
  const GC = 'https://www.goldcoast.qld.gov.au/';
  const QLD_DOGS = 'https://www.qld.gov.au/family/family-and-parents/government/pets/dogs-and-cats/dog-laws';
  const QLD_WELFARE = 'https://www.business.qld.gov.au/industries/farms-fishing-forestry/agriculture/livestock/animal-welfare/law/';
  const RULES = [
    { title: 'Out and about', items: [
      'Lead on everywhere, unless a sign says it is an off-leash area.',
      'On-the-spot fine for a dog not under effective control in public: $863.',
      'Registration tag on the collar whenever you are out.',
      'Carry bags and pick up. You can be fined if you don\'t.',
      'Off-leash areas: lead on going in and out, someone 17 or older supervising, and a dog that obeys your voice.',
    ], links: [['Off-leash areas and map', GC + 'Services/Animals-pets/Dog-exercise-areas'], ['Queensland dog laws', QLD_DOGS]] },
    { title: 'Beaches', items: [
      'On a lead, most beaches are fine. Look for dog prohibited signs.',
      'Never within 200 metres of the flags.',
      'Off lead only in the signed areas at Tallebudgera, Palm Beach and The Spit. Check the sign for times.',
    ], links: [['What\'s allowed on beaches', GC + 'Things-to-do/Gold-Coast-beaches/Whats-allowed-on-Gold-Coast-beaches']] },
    { title: 'At home', items: [
      'Microchipped by 8 weeks old.',
      'Registered from 12 weeks old, or within 14 days of moving to the city. Renew by 31 August.',
      'More than 2 dogs needs a permit.',
      'Fences they can\'t get over, under or through, with gates latched. Electronic fences don\'t count.',
      'Barking limits: 6 minutes in any hour from 7 am to 10 pm, and 3 minutes in any half hour overnight.',
    ], links: [['Dog requirements and permits', GC + 'Services/Animals-pets/Animal-ownership-requirements/Dog-requirements-permits']] },
    { title: 'In the car', items: [
      'Never leave them in a hot car. It is animal cruelty: up to $345,400 or 3 years in prison.',
      'On a ute or trailer they must be tethered or in an enclosed cage.',
      'Only their head can be out of the window.',
    ], links: [['Cruelty law', QLD_WELFARE + 'cruelty'], ['Ute and window rules (RSPCA Queensland)', 'https://www.rspcaqld.org.au/news-and-events/news/animal-care-and-protection-act-amendments-2022']] },
    { title: 'Gear and breed', items: [
      'Prong collars are illegal to own or use: up to $17,270.',
      'Staffies are not on Queensland\'s prohibited breed list, but pit bull terriers are. Keep papers that show the breed.',
    ], links: [['Banned devices', QLD_WELFARE + 'prohibited'], ['Prohibited breeds', QLD_DOGS]] },
  ];

  // ---------- skin and lump tracker ----------
  // Spot: { id, title, gone, vetSeen: day | null, checks: [{ id, date, mm: number | null, note, docId: id | null }] }.
  // docId points at a photo in the documents store. Advice: PDSA and University of Illinois, read 12 Dec 2026.
  // A lump that shrinks is NOT good news by itself (mast cell tumours come and go), so nothing here says so.
  const SPOT_PHOTO = 'Skin or lump photo';
  const SPOT_RECHECK = 30; // PDSA: measure "about once a month"
  const SPOT_SOONER = ['Getting bigger', 'Changing in look or feel', 'Moving less under the skin', 'Bleeding or weeping', 'Bothering them, or affecting how they move'];
  function validSpot(s) {
    return !!s && isStr(s.id) && !!s.id && isStr(s.title) && !!s.title.trim() && typeof s.gone === 'boolean' && (s.vetSeen === null || isDay(s.vetSeen))
      && Array.isArray(s.checks) && s.checks.length > 0 && s.checks.every((c) => !!c && isStr(c.id) && !!c.id && isDay(c.date)
        && (c.mm === null || (Number.isFinite(c.mm) && c.mm > 0 && c.mm < 1000)) && isStr(c.note) && (c.docId === null || isStr(c.docId)));
  }
  const spotChecks = (s) => s.checks.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); // oldest first
  function spotInfo(s, today) {
    const checks = spotChecks(s), last = checks[checks.length - 1], sized = checks.filter((c) => c.mm);
    const a = sized[0], b = sized[sized.length - 1];
    const days = a && b ? diffDays(a.date, b.date) : 0;
    const size = !b ? '' : a === b ? `${b.mm} mm` : a.mm === b.mm ? `${b.mm} mm, same size over ${days} day${days === 1 ? '' : 's'}` : `${a.mm} mm → ${b.mm} mm over ${days} day${days === 1 ? '' : 's'}`;
    return { last: last.date, size, bigger: !!b && b.mm > sized[0].mm, recheck: !s.gone && diffDays(last.date, today) >= SPOT_RECHECK };
  }

  // ---------- vet visit sheet ----------
  const VET_ASKS = [
    'Do they need the leptospirosis vaccine?',
    'Which flea, tick and heartworm product suits them?',
    'When can they walk where other dogs go?',
    'When should they be desexed?',
    'Is their weight on track?',
    'Can you check the first-aid cards in my app?',
  ];
  const validAsk = (q) => !!q && isStr(q.id) && !!q.id && isStr(q.text) && !!q.text.trim();
  // Plain text to show, share or copy. Covers everything since the last vet visit before today (or the last 90 days).
  function vetSheet(d, today) {
    const { profile: p, done, log, health, spots, asks } = d;
    const out = [];
    const dm = (day) => { const [y, m, n] = day.split('-').map(Number); return `${n} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`; };
    const section = (title, lines) => { if (lines.length) out.push('', title, ...lines.map((l) => `- ${l}`)); };
    const noted = (e) => `${dm(e.date)}: ${e.title}${e.note ? ` (${e.note})` : ''}`;
    const desc = (a, b) => (a.date < b.date ? 1 : -1);

    out.push([p.name || 'My dog', p.breed, p.birthday && p.birthday <= today ? ageText(p.birthday, today) : '', p.desexed ? 'desexed' : 'not desexed'].filter(Boolean).join(', '));
    if (p.chip) out.push(`Microchip ${p.chip}`);
    section('Questions', asks.map((q) => q.text));

    const lastVisit = health.filter((e) => e.type === 'vet' && e.date < today).map((e) => e.date).concat((done.vetcheck || []).filter((x) => x < today)).sort().pop();
    const since = lastVisit || addDays(today, -90);
    const recent = health.filter((e) => e.date >= since && e.date <= today).sort(desc);
    section(`Symptoms and notes since ${dm(since)}${lastVisit ? ' (last vet visit)' : ''}`, recent.filter((e) => e.type === 'symptom' || e.type === 'other').map(noted));
    section('Skin and lumps', spots.filter((s) => !s.gone).map((s) => {
      const i = spotInfo(s, today), first = spotChecks(s)[0], note = spotChecks(s).filter((c) => c.note).pop();
      return `${s.title}: first noted ${dm(first.date)}${i.size ? `, ${i.size}` : ''}, ${s.vetSeen ? `seen by a vet ${dm(s.vetSeen)}` : 'not yet seen by a vet'}${note ? ` (${note.note})` : ''}`;
    }));
    const meds = currentMeds(health, today);
    section('Medicines now', meds.map((m) => `${m.title}, since ${dm(m.date)}${m.until ? ` until ${dm(m.until)}` : ''}${m.note ? ` (${m.note})` : ''}`));
    section('Medicines finished since then', health.filter((e) => e.type === 'med' && e.until && e.until >= since && e.until < today).map((m) => `${m.title}, ${dm(m.date)} to ${dm(m.until)}`));

    const w = log.filter((e) => e.type === 'weight' && e.kg > 0 && e.t.slice(0, 10) <= today).sort((a, b) => (a.t < b.t ? 1 : -1)).slice(0, 4);
    section('Weight', w.map((e) => `${dm(e.t.slice(0, 10))}: ${e.kg} kg`));
    const last = (id) => (done[id] || []).slice().sort().pop();
    section('Vaccinations and prevention', [
      ...['vax1', 'vax2', 'vax3', 'annual'].filter(last).map((id) => `${CARE_TITLES[id]}: ${dm(last(id))}`),
      last('worm') ? `Intestinal wormer: last ${dm(last('worm'))}` : 'Intestinal wormer: none logged',
      last('prev') ? `Flea, tick and heartworm${p.preventiveName ? ` (${p.preventiveName})` : ''}: last ${dm(last('prev'))}` : 'Flea, tick and heartworm: none logged',
    ]);
    section('Food', p.food ? [p.food] : []);
    return out.join('\n');
  }

  // ---------- emergency guide ----------
  // Every line comes from the pages named in `src`, read in full on 12 Dec 2026, except the poison
  // card's "don't make them vomit yourself", which is our caution (Vet Voice describes it as the vet's step).
  // Where sources differ, only what they share is used. The screen always shows the vet's number first.
  // CPR follows the 2024 RECOVER veterinary guidelines (read in full); checks and airway steps are from PDSA.
  // Optional parts: `check` (shown before the steps), `signs`, `after`, `call` (an extra number).
  // Treat recipes, reworded from the linked pages (read 12 Dec 2026).
  const RECIPES = [
    { id: 'pumpkin', icon: '🎃', title: 'Pumpkin cookies', meta: '150°C, 12 minutes, makes 20',
      items: ['145 g plain pumpkin purée', '55 g grated carrot', '60 g applesauce (no xylitol)', '160 g rice flour', '25 g oats', '20 g plain flour, for rolling'],
      steps: ['Heat the oven to 150°C and line a tray.', 'Blend the pumpkin, carrot and applesauce until smooth.', 'Mix the rice flour and oats, then stir in the blend to make a dough.', 'Roll out to about 6 mm on the plain flour and cut 20 biscuits.', 'Bake for 12 minutes, turning them just after halfway. Cool before serving.'],
      notes: ['Adult dogs under 15 kg: one a day. Over 15 kg: two a day. Give 10% less of their normal food.', 'Freeze the extras.'],
      link: ['PDSA (vet-approved)', 'https://pdsa.org.uk/what-we-do/blog/homemade-pet-treats-for-cats-and-dogs-pumpkin-cookies'] },
    { id: 'pbpumpkin', icon: '🥜', title: 'Peanut butter and pumpkin biscuits', meta: '175°C, 5 to 10 minutes, makes about 25',
      items: ['½ cup peanut butter (no xylitol)', '1 cup plain pumpkin purée', 'Up to 1½ cups flour'],
      steps: ['Heat the oven to 175°C and line a tray.', 'Mix the peanut butter and pumpkin.', 'Add flour a bit at a time until it makes a dough.', 'Roll out and cut small.', 'Bake for 5 to 10 minutes until firm. Cool before serving.'],
      notes: ['About 50 to 60 calories each at full size, so smaller is better.', 'Keeps 5 days in an airtight container, 2 weeks in the fridge or 3 months in the freezer.', 'Not for dogs prone to pancreatitis, because of the fat.'],
      link: ['Dr Buzby\'s (written by a vet)', 'https://toegrips.com/holiday-dog-treat/'] },
    { id: 'kumara', icon: '🍠', title: 'Peanut butter and sweet potato cookies', meta: '180°C, 20 minutes',
      items: ['1 cup flour', '½ cup rolled oats', '1 egg', '4 tablespoons peanut butter (no xylitol)', '½ cup mashed sweet potato'],
      steps: ['Heat the oven to 180°C and line a tray.', 'Mix everything and knead into a dough, adding a little water if it needs it.', 'Roll out to 5 mm and cut.', 'Bake for about 20 minutes until golden and firm. Cool before serving.'],
      notes: ['The recipe doesn\'t say how long they keep.'],
      link: ['SPCA New Zealand', 'https://spca.nz/advice-and-welfare/article/homemade-treats-for-your-dog'] },
    { id: 'pupcakes', icon: '🧁', title: 'Birthday pupcakes', meta: '180°C, 20 to 25 minutes',
      items: ['2 large bananas', '½ cup peanut butter (no xylitol)', '¼ cup coconut oil', '½ cup finely grated carrot', '3 cups finely ground oats', 'Up to ½ cup unsweetened soy milk, if it\'s dry'],
      steps: ['Heat the oven to 180°C and line a cupcake tray.', 'Mash the bananas with the peanut butter, then stir in the coconut oil.', 'Add the carrot and ground oats. Loosen with a dash of soy milk if needed.', 'Spoon into the tray and bake for 20 to 25 minutes until golden. Cool before serving.'],
      notes: ['High in fat, so share small pieces on special days.', 'The recipe doesn\'t say how long they keep.'],
      link: ['RSPCA Queensland', 'https://www.rspcaqld.org.au/blog/trending-now/pupcake-recipe'] },
  ];
  const DINNER_EXTRAS = ['Boiled chicken or lamb, with no bones or onion', 'Cooked pumpkin or carrot', 'Plain rice or pasta', 'Tinned sardines, tuna or salmon in spring water, with no bones'];
  // Adult dinners: VNG's guide (board-certified veterinary nutritionists, Sydney). Complete only with every ingredient, so each
  // recipe carries the oils and supplement. Amounts are the guide's own; don't adjust them here.
  const dinner = (id, icon, title, items, cook) => ({ id, icon, title, meta: 'Makes about 1 kg',
    items: [...items, '3 mL fish oil (three 1000 mg capsules)', '3 teaspoons hemp seed oil', '15 g CompleteMe Canine powder (3¾ level teaspoons)'],
    steps: ['Gently cook the meat in a splash of water (20 to 50 mL).', cook, 'Mix it all together with the pan juices and both oils.', 'Let it cool, then stir in the CompleteMe.', 'Divide into portions. Put 3 days\' worth in the fridge and freeze the rest.'],
    link: ['VNG adult dog feeding guide', 'https://www.vngpets.com/pages/feeding-guide-for-healthy-dogs-and-puppies'] });
  const DINNERS = [
    dinner('dchicken', '🍗', 'Chicken and sweet potato', ['500 g skinless, boneless chicken breast', '300 g sweet potato', '80 g zucchini', '50 g kale', '50 g blueberries', '¼ teaspoon ground turmeric'], 'Steam or microwave the chopped vegetables until very soft.'),
    dinner('dbeef', '🥩', 'Beef and pumpkin', ['500 g beef mince (5% fat)', '200 g pumpkin', '100 g broccoli', '100 g apple, no core or seeds', '80 g spinach or chard', '2 to 3 tinned sardines in spring water'], 'Steam or microwave the chopped vegetables until very soft. Dice the apple.'),
    dinner('droo', '🦘', 'Kangaroo and quinoa', ['500 g kangaroo mince', '300 g cooked quinoa', '100 g pumpkin', '50 g cauliflower', '30 g kale', '2 tablespoons plain yoghurt (no xylitol)'], 'Cook the quinoa as the packet says. Steam or microwave the chopped vegetables until very soft.'),
  ];
  const DINNER_PORTIONS = ['5 to 10 kg dog: 250 to 650 g a day', '10 to 25 kg dog: 600 to 1200 g a day', '25 to 45 kg dog: 1100 to 2000 g a day'];
  const DINNER_NOTES = [
    'Split the day\'s amount over their usual meals. Weigh them weekly at first, and give 10 to 15% less if they gain or more if they lose.',
    'You can do part of the day\'s food as this and the rest as a complete dog food.',
    'Keeps 3 days in the fridge or 3 months in the freezer. Throw out leftovers after 30 minutes in the bowl.',
    'Talk to your vet before switching.',
  ];
  const DINNER_DONTS = [
    'Don\'t leave out the CompleteMe or the oils. Without them the meal is missing nutrients.',
    'Don\'t swap ingredients or guess amounts. Weigh them in grams.',
    'Don\'t add CompleteMe to bought dog food, or use it with other vitamins. Too much is harmful.',
    'Don\'t feed these to puppies, pregnant or nursing dogs, or dogs with a health condition.',
  ];
  // Warn unless the birthday shows they are 12 months or older.
  const tooYoungForDinners = (birthday, today) => !birthday || today < addMonths(birthday, 12);
  const TREAT_DONTS = [
    'Don\'t use peanut butter or applesauce with xylitol (also called birch sugar). Check the label.',
    'Don\'t use onion, garlic, grapes, raisins or sultanas, chocolate, macadamias, avocado or mushrooms.',
    'Don\'t give raw bread dough or cooked bones.',
  ];

  // Gold Coast after-hours vets. Phones: council's dog attacks page. Hours: see README. Confirmed 24/7 first.
  const ER_VETS = [
    { name: 'SASH Gold Coast', phone: '07 5584 7300', address: 'Shop 6/20 Scottsdale Dr, Robina (enter The Home Hub from Christine Ave)', hours: 'Open 24 hours, every day' },
    { name: 'Animal Emergency Centre', phone: '07 5593 4544', address: '4/492 Scottsdale Dr, Varsity Lakes', hours: 'Nights, weekends and public holidays. Listings disagree about weekdays in the day, so call first' },
    { name: 'Animal Emergency Service', phone: '07 5559 1599', address: '104 Eastlake St, Carrara', hours: 'Mon to Thu 6pm to 8am, Fri 6pm to Mon 8am, public holidays 24 hours. Closed weekdays in the day' },
  ];
  const EMERGENCY = [
    { id: 'cpr', icon: '❤️', title: 'Not breathing (CPR)',
      check: ['Shout and rub their side. No response?', 'Watch the chest. Is it moving?', 'If they are breathing, don\'t do CPR. Go to the vet now.'],
      steps: [
        'Not responding and not breathing: start now. Get someone to phone the vet and bring the car.',
        'Open the mouth, pull the tongue forward and take out anything you can see.',
        'Lay them on their side on something firm and flat.',
        'Grown Staffy: lock your elbows, one hand on top of the other, on the widest part of the chest. Small puppy: wrap one hand around the chest behind the front legs, thumb on one side and fingers on the other.',
        'Push down a third to a half of the chest\'s width, about 2 pushes a second (the beat of Stayin\' Alive). Let the chest spring right back each time.',
        'After 30 pushes, hold the mouth shut, seal your lips around the nostrils and give 2 breaths, just enough to see the chest rise. If that isn\'t safe, keep pushing without breaths.',
        'Repeat 30 pushes and 2 breaths for 2 minutes. Then check for breathing, taking less than 10 seconds, and swap with someone if you can.',
        'Keep going until they breathe or a vet takes over. In the car, only if someone else is driving.'],
      dont: ['Don\'t do CPR on a dog that is breathing. It can badly hurt them.', 'Don\'t stop pushing for longer than you have to.'],
      src: 'RECOVER 2024 veterinary CPR guidelines, PDSA, American Heart Association' },
    { id: 'tick', icon: '🕷️', title: 'Paralysis tick',
      signs: ['Wobbly or weak back legs', 'Changed bark', 'Retching, coughing or vomiting', 'Drooling', 'Fast or difficult breathing'],
      steps: ['Remove the tick straight away with a tick remover or tweezers, by its head.', 'Phone the vet and go as soon as you can.', 'Give no food, water or anything else by mouth: they may not be able to swallow safely.', 'On the way, or while you wait, feel for more ticks.'],
      dont: ['Don\'t wait to see if the signs pass.'],
      src: 'RSPCA Australia, RSPCA Queensland, University of Sydney vet hospital' },
    { id: 'snake', icon: '🐍', title: 'Snake bite',
      signs: ['Sudden weakness or collapse, sometimes followed by seeming normal', 'Twitching or trembling', 'Vomiting or drooling', 'Wide pupils', 'Fast or difficult breathing', 'Bleeding, or dark or bloody urine'],
      steps: ['Keep them calm and still. Carry them to the car.', 'Go to the vet straight away. Phone so they can get ready.', 'If you already know where the bite is, put a firm pressure bandage over, above and below it.', 'Bite on the face or neck: take the collar off.'],
      dont: ['Don\'t lose time hunting for the bite.', 'Don\'t wash the bite.', 'Don\'t use a tourniquet.', 'Don\'t try to catch or kill the snake.'],
      src: 'Animal Welfare League Queensland, RSPCA NSW, Greencross Vets' },
    { id: 'heat', icon: '🥵', title: 'Heatstroke',
      signs: ['Panting that won\'t stop', 'Drooling', 'Red or pale gums', 'Vomiting or diarrhoea', 'Weak, dizzy or confused', 'Tremors, seizures or collapse'],
      steps: ['Move them somewhere cool and shaded.', 'Wet their fur with cool or tepid water: belly, groin and paws.', 'Fan them, or use air conditioning.', 'Offer small sips of water. Don\'t force it.', 'Go to the vet straight away, even if they seem better.'],
      dont: ['Don\'t use ice or ice-cold water. It can make things worse.'],
      src: 'RSPCA Australia, RSPCA Queensland, RSPCA NSW' },
    { id: 'toad', icon: '🐸', title: 'Cane toad',
      signs: ['Heavy drooling or frothing', 'Very red, slimy gums', 'Vomiting', 'Trouble walking or breathing', 'Stiff muscles or seizures'],
      steps: ['Having a seizure or unconscious? Skip the wiping and go straight to an emergency vet.', 'Otherwise, wipe the gums, tongue and inside of the mouth with a wet cloth. Rinse the cloth after each wipe.', 'Keep wiping for 10 to 15 minutes, then go to the vet.'],
      dont: ['Don\'t use a hose or tap: water can get into the lungs.'],
      src: 'Greencross Vets, RSPCA Queensland' },
    { id: 'poison', icon: '☠️', title: 'Ate something poisonous',
      signs: ['Twitching, tremors or seizures', 'Vomiting', 'Weak or unsteady', 'There may be no signs yet'],
      steps: ['Phone the vet or the Animal Poisons Helpline now, even if they look well.', 'Snail or rat bait, even just suspected: go straight to the vet.', 'Take the packet with you so the vet knows what it was.'],
      dont: ['Don\'t wait for signs.', 'Don\'t make them vomit yourself. That\'s the vet\'s call.'],
      list: 'Common culprits: grapes and raisins, macadamias, xylitol (sugar-free gum and lollies), chocolate, onion and garlic, alcohol, people\'s medicines, snail and rat bait, lilies and azaleas.',
      src: 'Vet Voice (Australian Veterinary Association), Animal Poisons Helpline, RSPCA Australia, RSPCA Queensland, RSPCA NSW, Dogs Australia' },
    { id: 'fight', icon: '⚡', title: 'Dog fight',
      check: ['Your safety first: keep your hands, face and body out of it.', 'Move children well out of the way.'],
      steps: [
        'Make a sudden loud noise: bang metal together, sound a horn, or shout in a deep voice.',
        'Hose them, or tip a bucket of water over their heads.',
        'Push something big between them: a board, baby gate, chair or bin lid.',
        'Last resort, with two people, and only if neither dog is holding on: each take one dog from behind, lift the back legs like a wheelbarrow, and walk backwards, turning away. Keep moving until they are shut apart, or they can turn and bite you.',
        'If one dog has bitten and won\'t let go, don\'t pull them apart: it tears the wound. Citronella spray at the biting dog\'s nose can make it let go.'],
      dont: ['Don\'t grab collars.', 'Don\'t put your hands near their mouths.', 'Don\'t pull tails.', 'Don\'t hit or kick them. They can turn on you.', 'Don\'t scream in a high voice.'],
      list: 'Some trainers choke a latched-on dog off with a lead. It can badly injure the dog and get you bitten, so learn it, or a break stick, from a trainer first.',
      after: ['Shut them apart, out of sight of each other.', 'Check your dog all over. Any bite needs a vet, even a tiny hole.', 'If a person was bitten, see a doctor. If it is life-threatening, phone 000.', 'Report an attack to the council.'],
      call: { icon: '🏛️', label: 'Gold Coast dog attacks:', phone: '07 5667 5990' },
      src: 'American Kennel Club, Preventive Vet, Vet Help Direct, Vetstreet, City of Gold Coast, Queensland Government' },
  ];

  // ---------- daily tick check ----------
  const TICK_SPOTS = ['Face, ears and neck, where most ticks are', 'Under the collar', 'Gums and lips', 'Armpits and groin', 'Between the toes', 'Under the tail'];
  // Days since the last check (0 = done today); null if never.
  function tickCheck(log, today) {
    const last = log.filter((e) => e.type === 'tick' && e.t.slice(0, 10) <= today).map((e) => e.t).sort().pop();
    return last ? { days: diffDays(last.slice(0, 10), today), last } : { days: null, last: null };
  }

  // ---------- Today page ----------
  // What's left to do today, most pressing first: care that is due or overdue, the tick check, then training.
  function dayJobs(care, tick, training, today) {
    return [
      // A job with a long window (the C-BARQ follow-up) waits behind the rest until it's overdue.
      ...care.filter((i) => i.status !== 'done' && i.due <= today)
        .sort((a, b) => (a.status === 'due' && !!a.late) - (b.status === 'due' && !!b.late) || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)).map((item) => ({ kind: 'care', item })),
      ...(tick.days === 0 ? [] : [{ kind: 'tick' }]),
      ...training.filter((t) => !t.done).map((item) => ({ kind: 'train', item })),
    ];
  }
  // { past, now, next }, each oldest first: [{ date, text, time? }]. Meals, walks and other daily jobs only count for today,
  // or they would push the things worth remembering off the list.
  function timeline({ profile, log, sessions, health, done, care, insurance, fireworks = [] }, today, nPast = 3, nNext = 5) {
    const p = profile || {}, who = p.name || 'Your dog', all = [];
    const add = (date, text, time) => all.push({ date, text, ...(time ? { time } : {}) });
    for (const e of log) {
      const d = e.t.slice(0, 10);
      if (e.type === 'weight') add(d, `Weighed ${e.kg} kg`);
      else if (e.type === 'note' && e.note) add(d, e.note);
    }
    for (const e of healthTimeline(health, done)) add(e.date, e.title);
    if (p.homeDate) add(p.homeDate, p.homeDate > today ? `${who} comes home` : `${who} came home`);
    if (p.birthday) {
      let n = 1;
      while (addMonths(p.birthday, 12 * n) < today) n++;
      add(addMonths(p.birthday, 12 * n), `${who} turns ${n}`);
    }
    for (const i of care) if (i.status !== 'done' && i.due > today) add(i.due, i.title);
    for (const w of insuranceWaits(insurance, today)) if (!w.active) add(w.from, `${w.title} should start`);
    for (const f of fireworks.slice(0, 2)) add(f.date, `Fireworks in ${f.suburb}`, f.time);
    all.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const todays = log.filter((e) => e.t.slice(0, 10) === today);
    const times = (label, n) => (n ? [{ date: today, text: n > 1 ? `${label} ×${n}` : label }] : []);
    const count = (type) => todays.filter((e) => e.type === type).length;
    return {
      past: all.filter((e) => e.date < today).slice(-nPast),
      now: [...times('Fed', count('feed')), ...times('Walk', count('walk')), ...times('Tick check', Math.min(1, count('tick'))),
        ...times('Training', sessions.filter((s) => s.date === today).length), ...all.filter((e) => e.date === today)],
      next: all.filter((e) => e.date > today).slice(0, nNext),
    };
  }

  // ---------- behaviour scores (C-BARQ) ----------
  // C-BARQ is © James A. Serpell and the University of Pennsylvania, all rights reserved. The app never holds its
  // questions: the owner fills it in on the C-BARQ site and types the factor scores from their report in here.
  const CBARQ_URL = 'https://vetapps.vet.upenn.edu/cbarq/';
  const INSTRUMENTS = { cbarq: 'C-BARQ' }; // room for 'mini_cbarq' later, with its own factor list
  // Factor names from the C-BARQ About page (read 14 Dec 2026). It doesn't give the score range: 0 to 4 is assumed.
  // Confirm names and ranges against the first C-BARQ report; they can be edited in the app.
  // higher: what a rise means, 'worse', 'better' or 'neutral' (neutral gets no good/bad colour).
  const CBARQ_FACTORS = [
    ['stranger_aggression', 'Stranger-directed aggression', 'worse'],
    ['owner_aggression', 'Owner-directed aggression', 'worse'],
    ['dog_aggression', 'Dog-directed aggression', 'worse'],
    ['dog_fear', 'Dog-directed fear', 'worse'],
    ['familiar_dog_aggression', 'Dog rivalry (familiar dog aggression)', 'worse'],
    ['stranger_fear', 'Stranger-directed fear', 'worse'],
    ['nonsocial_fear', 'Nonsocial fear', 'worse'],
    ['separation', 'Separation-related behaviour', 'worse'],
    ['touch_sensitivity', 'Touch sensitivity', 'worse'],
    ['excitability', 'Excitability', 'neutral'],
    ['attachment', 'Attachment and attention-seeking', 'neutral'],
    ['trainability', 'Trainability', 'better'],
    ['chasing', 'Chasing', 'neutral'],
    ['energy', 'Energy level', 'neutral'],
  ].map(([key, label, higher]) => ({ key, label, min: 0, max: 4, higher }));
  // A rise this big in a 'worse' factor since the baseline shows the vet note.
  const BEHAVIOUR_ALERT = 0.5;
  const CBARQ_DAYS = { baseline: 183, follow: 365, followLate: 540 };
  const CBARQ_TASKS = ['cbarq1', 'cbarq2', 'cbarqY'];

  // setup: { yearly, factors: { key: { label, min, max, active } } } holds only the owner's changes.
  function behaviourFactors(setup) {
    const ed = (setup && setup.factors) || {};
    return CBARQ_FACTORS.map((f, i) => ({ ...f, active: true, sort: i, ...(ed[f.key] || {}) }));
  }
  const round2 = (n) => Math.round(n * 100) / 100;
  // One typed score against its factor: { value } or { error }.
  function checkScore(text, f) {
    const s = String(text ?? '').trim();
    if (!s) return { error: 'Enter the score, or tick "Not reported"' };
    if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(s)) return { error: 'Numbers only, like 1.25' };
    if ((s.split('.')[1] || '').length > 2) return { error: 'Up to 2 decimal places' };
    const v = Number(s);
    if (v < f.min || v > f.max) return { error: `Between ${f.min} and ${f.max}` };
    return { value: v };
  }
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  function validFactorEdit(e) {
    return !!e && typeof e === 'object' && Object.keys(e).every((k) => ['label', 'min', 'max', 'active'].includes(k))
      && (e.label === undefined || (isStr(e.label) && !!e.label.trim() && e.label.length <= 60))
      && (e.active === undefined || typeof e.active === 'boolean')
      && (e.min === undefined || isNum(e.min)) && (e.max === undefined || isNum(e.max))
      && (e.min === undefined || e.max === undefined || e.min < e.max);
  }
  function validBehaviourSetup(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
    if (s.yearly !== undefined && typeof s.yearly !== 'boolean') return false;
    if (s.factors === undefined) return true;
    if (!s.factors || typeof s.factors !== 'object' || Array.isArray(s.factors)) return false;
    return Object.entries(s.factors).every(([k, e]) => CBARQ_FACTORS.some((f) => f.key === k) && validFactorEdit(e)
      && (e.min ?? 0) < (e.max ?? 4));
  }
  // An assessment: { id, instrument, date, ageDays, rater, notes, docId, task, scores: { factorKey: number } }.
  // A factor marked "not reported" has no entry in scores. task: the care item it completes, or null.
  function validAssessment(a) {
    return !!a && isStr(a.id) && !!a.id && Object.hasOwn(INSTRUMENTS, a.instrument) && isDay(a.date)
      && Number.isInteger(a.ageDays) && a.ageDays >= 0 && isStr(a.rater) && isStr(a.notes)
      && (a.docId === null || (isStr(a.docId) && !!a.docId)) && (a.task === null || CBARQ_TASKS.includes(a.task))
      && !!a.scores && typeof a.scores === 'object' && !Array.isArray(a.scores)
      && Object.entries(a.scores).every(([k, v]) => CBARQ_FACTORS.some((f) => f.key === k) && isNum(v));
  }
  function ageDaysAt(birthday, date) { return birthday && date >= birthday ? diffDays(birthday, date) : null; }
  const ageMonths = (days) => Math.round((days / 30.44) * 10) / 10;

  // Per active factor, oldest first: { factor, points: [{ date, months, score }], baseline, latest, change, dir, tone, flag }.
  // The baseline is the factor's first reported score. Numbers only: no judgement beyond the colour of a change.
  function behaviourTrends(list, factors, threshold = BEHAVIOUR_ALERT) {
    const sorted = list.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return factors.filter((f) => f.active).map((f) => {
      const points = sorted.filter((a) => isNum(a.scores[f.key])).map((a) => ({ date: a.date, months: ageMonths(a.ageDays), score: a.scores[f.key] }));
      const base = points[0], last = points[points.length - 1];
      const change = points.length > 1 ? round2(last.score - base.score) : null;
      const dir = change == null ? null : change > 0 ? 'up' : change < 0 ? 'down' : 'same';
      const tone = !dir || dir === 'same' || f.higher === 'neutral' ? null : (dir === 'up') === (f.higher === 'better') ? 'good' : 'bad';
      return { factor: f, points, baseline: base ? base.score : null, latest: last ? last.score : null, change, dir, tone,
        flag: f.higher === 'worse' && change != null && change >= threshold - 1e-9 };
    });
  }

  // ---------- documents ----------
  const DOC_KINDS = ['Vaccination certificate', 'Microchip', 'Council registration', 'Insurance', 'Vet record', 'Test result', 'C-BARQ report', 'Breeder or rescue papers', 'Receipt', 'Other'];
  const DOC_MAX = 15 * 1024 * 1024;
  // What a picked file really is, from its first bytes: 'pdf', 'image' or null (refused).
  function docFileType(type, head) {
    const s = String.fromCharCode(...head.slice(0, 5));
    if (s === '%PDF-') return 'pdf';
    return /^image\//.test(type || '') ? 'image' : null;
  }
  // A document as it sits in a backup file. Only PDF and JPEG are let in: a stored web page
  // would run with access to the app's data when opened.
  function validDoc(d) {
    if (!d || !isStr(d.id) || !d.id || !(DOC_KINDS.includes(d.kind) || d.kind === SPOT_PHOTO) || !isStr(d.title) || !d.title.trim() || !isDay(d.date)
      || !isStr(d.note) || !Number.isFinite(d.added) || !(d.healthId == null || isStr(d.healthId)) || !isStr(d.data)) return false;
    const start = { 'application/pdf': 'JVBERi', 'image/jpeg': '/9j/' }[d.type];
    return !!start && d.data.startsWith(start) && d.data.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(d.data);
  }
  function fileName(d) {
    const base = `${d.title} ${d.date}`.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return `${base}.${d.type === 'application/pdf' ? 'pdf' : 'jpg'}`;
  }
  const fmtSize = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

  root.DogLogic = {
    COSTS, parseMoney, fmtMoney, validCost, costTotals,
    validInsurance, nextRenewal, insuranceWaits, insuranceEvents, RULES,
    SPOT_PHOTO, SPOT_SOONER, validSpot, spotChecks, spotInfo, VET_ASKS, validAsk, vetSheet,
    RECIPES, DINNERS, DINNER_PORTIONS, DINNER_NOTES, DINNER_DONTS, tooYoungForDinners, DINNER_EXTRAS, TREAT_DONTS, EMERGENCY, ER_VETS, TICK_SPOTS, tickCheck,
    CBARQ_URL, INSTRUMENTS, CBARQ_FACTORS, BEHAVIOUR_ALERT, CBARQ_DAYS, CBARQ_TASKS, behaviourFactors, checkScore, validFactorEdit,
    validBehaviourSetup, validAssessment, ageDaysAt, ageMonths, behaviourTrends,
    dayJobs, timeline, HEALTH_TYPES, CARE_TITLES, validHealth, healthTimeline, currentMeds,
    DOC_KINDS, DOC_MAX, docFileType, validDoc, fileName, fmtSize,
    fitSize, exifDate, nearestWeight, sortPhotos,
    addDays, diffDays, addMonths, ageWeeks, ageText, hasDog, careSchedule, status, mealsPerDay, toiletGapHours,
    PLANS, stepAdvice, todaysTraining, SOCIAL, socialPhase, READY,
    parseFireworks, parseFwDate, nearbyFireworks, haversineKm, fwKey,
    buildICS, careEvents, fireworksEvents, sitterText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.DogLogic;
})(typeof window !== 'undefined' ? window : globalThis);
