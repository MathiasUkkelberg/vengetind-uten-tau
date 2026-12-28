// Sharing: our own spoiler-free text, the picture, the duel link and the protest issue link.
import type { Resultat } from '../contracts';
import { kodDuell } from '../engine/index';
import { SKYLINE } from '../terrain/skyline';
import { klikk, knapp, settTekst } from './dom';
import { t } from './tekst';

export const REPO = 'https://github.com/MathiasUkkelberg/vengetind-uten-tau';

export function delTekst(r: Resultat, adresse: string): string {
  const tur = t(`del.tur.${r.modus}`, { turNr: r.turNr ?? '' });
  const utfall = t(`del.utfall.${r.utfall}`);
  const verdier = { tur, utfall, moh: r.moh, stil: r.stil, tak: r.tak, glipp: r.glipp };
  return [
    t('del.linje1', verdier),
    t('del.linje2', verdier),
    t('del.linje3', verdier),
    r.roligTempo ? t('del.rolig') : '',
    adresse,
  ].filter(Boolean).join('\n');
}

export function duellLenke(r: Resultat, adresse: string): string {
  const { seed, dato, utfall, moh, stil, figur } = r;
  const kode = kodDuell({ seed, dato, utfall, moh, stil, figur });
  return kode ? `${adresse}#duell=${encodeURIComponent(kode)}` : '';
}

/** Sent to GitHub only when the player taps the link: the question id, the question and the answer. */
export function protestLenke(id: string, sporsmal: string, svar: string): string {
  const verdier = { id, sporsmal, svar };
  return `${REPO}/issues/new?title=${encodeURIComponent(t('protest.sakTittel', verdier))}&body=${encodeURIComponent(
    t('protest.sakTekst', verdier),
  )}`;
}

export function lagDeling(rot: HTMLElement, lesOpp: (tekst: string) => void) {
  const del = knapp('del', 'sekundar', t('del.knapp'));
  const kopier = knapp('kopier', 'sekundar', t('del.kopier'));
  const lagre = knapp('lagre-bilde', 'sekundar', t('del.lagreBilde'));
  const utfordre = knapp('utfordre', 'sekundar', t('duell.utfordre'));
  rot.replaceChildren(del, kopier, lagre, utfordre);

  let resultat: Resultat | undefined;
  let bilde: Blob | undefined;
  let nummer = 0;
  const adresse = () => new URL(import.meta.env.BASE_URL, location.origin).href;

  // Fetch the share-image chunk and its fonts while still online: WebKit cannot load them later offline.
  void import('../styles/delebilde').then((m) => m.lastSkrift()).catch(() => undefined);

  /** Says what happened on the button itself, for a moment. */
  function kvitter(k: HTMLButtonElement, vanlig: string, tekst: string): void {
    settTekst(k, tekst);
    lesOpp(tekst);
    setTimeout(() => settTekst(k, vanlig), 2000);
  }
  function kopierTekst(tekst: string, k: HTMLButtonElement, vanlig: string): void {
    const feil = () => kvitter(k, vanlig, t('del.feil'));
    if (!navigator.clipboard) return feil();
    navigator.clipboard.writeText(tekst).then(() => kvitter(k, vanlig, t('del.kopiert')), feil);
  }
  /** Must run inside the tap. Falls back to copying when there is no share sheet, or it refuses. */
  function delUt(data: ShareData, tekst: string, k: HTMLButtonElement, vanlig: string): void {
    if (!navigator.share) return kopierTekst(tekst, k, vanlig);
    navigator.share(data).catch((feil: unknown) => {
      if ((feil as Error).name !== 'AbortError') kopierTekst(tekst, k, vanlig);
    });
  }

  klikk(del, () => {
    if (!resultat) return;
    const tekst = delTekst(resultat, adresse());
    const data: ShareData = { text: tekst };
    if (bilde && navigator.canShare) {
      const fil = new File([bilde], 'vengetind-uten-tau.png', { type: 'image/png' });
      if (navigator.canShare({ files: [fil] })) data.files = [fil];
    }
    delUt(data, tekst, del, t('del.knapp'));
  });
  klikk(kopier, () => {
    if (resultat) kopierTekst(delTekst(resultat, adresse()), kopier, t('del.kopier'));
  });
  klikk(lagre, () => {
    if (!bilde) return;
    const url = URL.createObjectURL(bilde);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vengetind-uten-tau.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  klikk(utfordre, () => {
    if (!resultat) return;
    const lenke = duellLenke(resultat, adresse());
    if (!lenke) return;
    const tekst = delTekst(resultat, lenke);
    delUt({ text: tekst }, tekst, utfordre, t('duell.utfordre'));
  });

  return {
    knapper: [del, kopier, lagre, utfordre],
    /** The picture is made now, so it is ready when the button is tapped. */
    vis(r: Resultat): void {
      resultat = r;
      bilde = undefined;
      lagre.hidden = true;
      utfordre.hidden = !duellLenke(r, adresse());
      const mitt = ++nummer;
      import('../styles/delebilde')
        .then((m) => m.lagDelebilde(r, SKYLINE))
        .then((blob) => {
          if (mitt !== nummer) return;
          bilde = blob;
          lagre.hidden = false;
        })
        .catch((feil) => console.warn('delebildet kunne ikke lages', feil));
    },
  };
}
