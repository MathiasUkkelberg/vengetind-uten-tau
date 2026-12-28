// Small DOM helpers. Text always goes in as text nodes, never as HTML.

export function finn<T extends Element = HTMLElement>(velger: string, rot: ParentNode = document): T {
  const treff = rot.querySelector<T>(velger);
  if (!treff) throw new Error(`mangler ${velger}`);
  return treff;
}

export function lag<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributter: Record<string, string> = {},
  ...barn: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [navn, verdi] of Object.entries(attributter)) element.setAttribute(navn, verdi);
  element.append(...barn);
  return element;
}

export const knapp = (handling: string, variant: 'primar' | 'sekundar' | 'stille', tekst: string): HTMLButtonElement =>
  lag('button', { class: 'knapp', type: 'button', 'data-variant': variant, 'data-handling': handling }, tekst);

/** Sets the text only when it differs, so nothing is re-rendered or re-announced for no reason. */
export function settTekst(element: Element, tekst: string): void {
  if (element.textContent !== tekst) element.textContent = tekst;
}

export function settAttr(element: Element, navn: string, verdi: string | undefined): void {
  if (verdi === undefined) element.removeAttribute(navn);
  else if (element.getAttribute(navn) !== verdi) element.setAttribute(navn, verdi);
}

export const fokuser = (element: HTMLElement): void => element.focus({ preventScroll: true });

/** Taps are ignored this long after a screen appears, so the second half of a double tap does nothing. */
const VERN_MS = 350;
const vernTid = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/** aria-disabled, not disabled: the buttons stay in the tab order. */
export function vern(knapper: readonly HTMLElement[]): void {
  for (const k of knapper) {
    clearTimeout(vernTid.get(k));
    k.setAttribute('aria-disabled', 'true');
    vernTid.set(k, setTimeout(() => k.removeAttribute('aria-disabled'), VERN_MS));
  }
}

/**
 * A click that ignores the second half of a double tap and taps on a protected button.
 * detail is 0 for Enter and Space: a keyboard can't double tap, so it is never held back.
 */
export function klikk(k: HTMLElement, kjor: () => void): void {
  k.addEventListener('click', (e) => {
    if (e.detail !== 0 && (e.detail > 1 || k.getAttribute('aria-disabled') === 'true')) return;
    kjor();
  });
}
