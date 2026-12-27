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
