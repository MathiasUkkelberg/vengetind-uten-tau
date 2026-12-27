// Question bank rules from docs/CONTENT_SPEC.md. Pure, so the unit tests can break it on purpose.
const CATEGORIES = ['fjell', 'ski', 'klatring', 'trening', 'marin', 'norge', 'natur'];

export function fold(text) {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/å|aa/g, 'a')
    .replace(/ø|oe/g, 'o')
    .replace(/æ|ae/g, 'a')
    .replace(/é/g, 'e')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isTextList = (v) => v === undefined || (Array.isArray(v) && v.every(isText));

/**
 * @param {Record<string, unknown>} files category name -> parsed JSON
 * @returns {{ errors: string[], warnings: string[], total: number }}
 */
export function checkContent(files, rules, phase) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  const texts = new Map();
  const shares = [0, 0, 0, 0, 0, 0];
  let total = 0;

  for (const [name, list] of Object.entries(files)) {
    if (!CATEGORIES.includes(name)) errors.push(`${name}.json: unknown category file`);
    if (!Array.isArray(list)) {
      errors.push(`${name}.json: top level must be an array`);
      continue;
    }
    total += list.length;
    for (const q of list) {
      const at = `${name}.json ${q?.id ?? '(no id)'}`;
      const err = (m) => errors.push(`${at}: ${m}`);
      if (typeof q !== 'object' || q === null) {
        err('not an object');
        continue;
      }
      if (!new RegExp(`^${name}-\\d{3}$`).test(q.id)) err(`id must look like ${name}-001`);
      if (ids.has(q.id)) err('duplicate id');
      ids.add(q.id);
      if (q.kategori !== name) err(`kategori "${q.kategori}" does not match the file`);
      if (!(q.grep in rules.minAnswers)) err(`unknown grep "${q.grep}"`);
      if (!isText(q.tekst)) err('tekst is missing');
      else {
        if ([...q.tekst].length > rules.maxTextLength) err(`tekst is over ${rules.maxTextLength} characters`);
        const key = fold(q.tekst);
        if (texts.has(key)) err(`same question as ${texts.get(key)}`);
        texts.set(key, q.id);
      }
      if (!isText(q.kilde)) err('kilde (source) is missing');
      if (!isTextList(q.feil)) err('feil must be a list of strings');
      if (!Array.isArray(q.svar)) {
        err('svar must be a list');
        continue;
      }
      const need = rules.minAnswers[q.grep] ?? 0;
      if (q.svar.length < need) err(`${q.grep} needs ${need} answers, has ${q.svar.length}`);

      const owner = new Map();
      const friction = new Set();
      q.svar.forEach((a, i) => {
        if (!isText(a?.s)) return err(`answer ${i + 1} has no text`);
        if (![1, 2, 3, 4, 5].includes(a.f)) err(`"${a.s}": friksjon must be 1-5`);
        else {
          friction.add(a.f);
          shares[a.f]++;
        }
        if (!isTextList(a.a)) return err(`"${a.s}": aliases must be a list of strings`);
        for (const form of [a.s, ...(a.a ?? [])]) {
          const key = fold(form);
          if (!key) err(`"${form}" is empty after normalising`);
          else if (owner.has(key) && owner.get(key) !== i) {
            err(`"${form}" matches both "${q.svar[owner.get(key)].s}" and "${a.s}"`);
          } else owner.set(key, i);
        }
      });
      for (const wrong of Array.isArray(q.feil) ? q.feil : []) {
        if (isText(wrong) && owner.has(fold(wrong))) err(`"${wrong}" is listed as both wrong and right`);
      }
      if (friction.size < rules.minDistinctFriction) {
        err(`needs at least ${rules.minDistinctFriction} different friksjon values`);
      }
    }
  }

  const minKeys = Object.keys(rules.minTotalByPhase).map(Number).filter((k) => k <= phase);
  const minTotal = rules.minTotalByPhase[Math.max(...minKeys)];
  if (total < minTotal) errors.push(`volume: phase ${phase} needs ${minTotal} questions, found ${total}`);

  if (phase >= rules.minPerFileFromPhase) {
    for (const name of rules.files) {
      const n = Array.isArray(files[name]) ? files[name].length : 0;
      if (n < rules.minPerFile) errors.push(`volume: ${name}.json needs ${rules.minPerFile}, has ${n}`);
    }
  }

  const perGrip = [
    ['', Object.values(files).flatMap((l) => (Array.isArray(l) ? l : [])), rules.minPerGripByPhase],
    ['marin ', Array.isArray(files.marin) ? files.marin : [], rules.minMarinPerGripByPhase],
  ];
  for (const [label, list, table] of perGrip) {
    const keys = Object.keys(table).map(Number).filter((k) => k <= phase);
    if (!keys.length) continue;
    for (const [grep, min] of Object.entries(table[Math.max(...keys)])) {
      const n = list.filter((q) => q?.grep === grep).length;
      if (n < min) errors.push(`volume: phase ${phase} needs ${min} ${label}${grep} questions, found ${n}`);
    }
  }

  const answers = shares.reduce((a, b) => a + b, 0);
  if (answers) {
    for (const [f, [lo, hi]] of Object.entries(rules.frictionShare)) {
      const share = shares[f] / answers;
      if (share < lo || share > hi) {
        const msg = `friksjon ${f} is ${(share * 100).toFixed(1)} % of answers (allowed ${lo * 100}-${hi * 100} %)`;
        (phase >= rules.frictionShareFromPhase ? errors : warnings).push(msg);
      }
    }
  }
  return { errors, warnings, total };
}
