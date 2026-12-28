// Scoring for the blind cross-check (ops/specs/phase-2.md, "Cross-check, 2b"). Pure, so the unit tests can break it.
//
// A round is one answer file: { "marin-004": { "riktig": [..], "feil": [..], "ugyldig": { "answer": "reason" } } }.
// The first time a question is scored in a round, its verdicts are recorded and never computed again. The total
// therefore shows the bank as it was before the fixes, and adding aliases afterwards cannot raise it.

/** What the checker is allowed to see: id and text, and whether the author marked the question as open. */
export function eksporter(sporsmal, apne = []) {
  const kjent = new Set(sporsmal.map((q) => q.id));
  const ukjent = apne.filter((id) => !kjent.has(id));
  const rader = sporsmal.map((q) => ({ id: q.id, tekst: q.tekst, ...(apne.includes(q.id) ? { apen: true } : {}) }));
  return { rader, ukjent };
}

/**
 * Scores what has not been scored before.
 * @param svar the round's answer file
 * @param gammel the verdicts recorded earlier for this round, or {}
 * @param godtar (id, tekst) => boolean, the matcher
 */
export function vurder(svar, gammel, godtar) {
  const vedtak = { ...gammel };
  const ignorert = [];
  for (const [id, liste] of Object.entries(svar)) {
    const riktig = liste.riktig ?? [];
    const feil = liste.feil ?? [];
    if (Object.hasOwn(gammel, id)) {
      const sett = gammel[id];
      for (const tekst of riktig) if (!Object.hasOwn(sett.riktig, tekst)) ignorert.push({ id, tekst });
      continue;
    }
    if (riktig.length === 0) continue;
    const dom = (tekster) => Object.fromEntries(tekster.map((t) => [t, godtar(id, t)]));
    vedtak[id] = { riktig: dom(riktig), feil: dom(feil) };
  }
  return { vedtak, ignorert };
}

const andel = (godtatt, gyldige) => (gyldige ? Math.floor((godtatt / gyldige) * 1000) / 10 : 0);

function tell(svar, vedtak, id) {
  const ugyldig = new Set(Object.keys(svar[id]?.ugyldig ?? {}));
  const gyldige = Object.entries(vedtak[id].riktig).filter(([t]) => !ugyldig.has(t));
  return {
    gyldige: gyldige.length,
    godtatt: gyldige.filter(([, ok]) => ok).length,
    avvist: gyldige.filter(([, ok]) => !ok).map(([t]) => t),
    godtattFeil: Object.entries(vedtak[id].feil).filter(([t, ok]) => ok && !ugyldig.has(t)).map(([t]) => t),
  };
}

/**
 * @param filer [{ fil, ids, apne, runder: [{ nr, svar, vedtak }] }], runder in ascending order
 * `total` is null when something is missing, so half a cross-check can never pass the gate.
 */
export function oppsummer(filer) {
  const errors = [];
  const warnings = [];
  const rader = [];
  const bom = [];
  let godtatt = 0;
  let gyldige = 0;

  for (const { fil, ids, apne = [], runder } of filer) {
    const kjent = new Set(ids);
    for (const { nr, svar, vedtak } of runder) {
      for (const [id, liste] of Object.entries(svar)) {
        if (!kjent.has(id)) errors.push(`${fil}, round ${nr}: unknown id ${id}`);
        const u = liste.ugyldig;
        if (u !== undefined && (Array.isArray(u) || typeof u !== 'object' || Object.values(u).some((v) => !String(v).trim()))) {
          errors.push(`${fil}, round ${nr}: ${id} "ugyldig" must be { "answer": "reason" }`);
        }
      }
      const sum = Object.keys(vedtak).filter((id) => kjent.has(id)).map((id) => tell(svar, vedtak, id));
      const g = sum.reduce((s, x) => s + x.gyldige, 0);
      const a = sum.reduce((s, x) => s + x.godtatt, 0);
      rader.push({ fil, runde: nr, sporsmal: sum.length, gyldige: g, godtatt: a, prosent: andel(a, g) });
    }
    for (const id of ids) {
      const runde = runder.findLast((r) => Object.hasOwn(r.vedtak, id));
      if (!runde) {
        errors.push(`${fil}: no answers for ${id}`);
        continue;
      }
      const x = tell(runde.svar, runde.vedtak, id);
      godtatt += x.godtatt;
      gyldige += x.gyldige;
      if (x.avvist.length || x.godtattFeil.length) {
        bom.push({ fil, id, runde: runde.nr, avvist: x.avvist, godtattFeil: x.godtattFeil });
      }
      const forste = runder[0].vedtak[id];
      const minst = apne.includes(id) ? 20 : 10;
      const antall = forste ? tell(runder[0].svar, runder[0].vedtak, id).gyldige : 0;
      if (forste && antall < minst) warnings.push(`${fil}: ${id} has ${antall} valid answers, asked for ${minst}`);
    }
  }
  if (!gyldige) errors.push('no valid answers at all');
  return { rader, bom, errors, warnings, godtatt, gyldige, total: errors.length ? null : andel(godtatt, gyldige) };
}

/** ops/checks/kryssjekk.md. check:content reads the last line. */
export function rapport(r) {
  const linjer = [
    '# Cross-check',
    '',
    'Accepted / valid right answers. Verdicts are recorded the first time each answer is scored (before fixes).',
    '',
    '| File | Round | Questions | Valid | Accepted | % |',
    '|---|---|---|---|---|---|',
    ...r.rader.map((x) => `| ${x.fil} | ${x.runde} | ${x.sporsmal} | ${x.gyldige} | ${x.godtatt} | ${x.prosent} |`),
    '',
    `Counted (newest round per question): ${r.godtatt} of ${r.gyldige}.`,
    '',
    '## Misses (newest round)',
    '',
    ...r.bom.map(
      (x) =>
        `- ${x.id} (round ${x.runde}): ` +
        [
          x.avvist.length ? `rejected ${x.avvist.map((t) => JSON.stringify(t)).join(', ')}` : '',
          x.godtattFeil.length ? `wrong but accepted ${x.godtattFeil.map((t) => JSON.stringify(t)).join(', ')}` : '',
        ].filter(Boolean).join('; '),
    ),
    ...(r.warnings.length ? ['', '## Warnings', '', ...r.warnings.map((w) => `- ${w}`)] : []),
    ...(r.errors.length ? ['', '## Incomplete, so no total', '', ...r.errors.map((e) => `- ${e}`)] : []),
    '',
    ...(r.total === null ? [] : [`TOTAL: ${r.total} %`]),
  ];
  return `${linjer.join('\n')}\n`;
}
