// localStorage under `vut:v1`, with an in-memory fallback (private mode, full or blocked storage).
// Statistics come in Phase 2; Phase 1 only remembers that the first-move hints have been seen.

const NOKKEL = 'vut:v1';

export interface Lagret {
  hintSett: boolean;
}

export type Lager = Pick<Storage, 'getItem' | 'setItem'>;

function nettleserlager(): Lager | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function lagLagring(lager: Lager | undefined = nettleserlager()) {
  let minne: Lagret = { hintSett: false };
  try {
    const raa: unknown = JSON.parse(lager?.getItem(NOKKEL) ?? 'null');
    if (raa && typeof raa === 'object') minne = { hintSett: (raa as Partial<Lagret>).hintSett === true };
  } catch {
    // Unreadable or corrupt: start fresh.
  }
  return {
    les: (): Lagret => minne,
    skriv(nytt: Partial<Lagret>): void {
      minne = { ...minne, ...nytt };
      try {
        lager?.setItem(NOKKEL, JSON.stringify(minne));
      } catch {
        // Keep it in memory.
      }
    },
  };
}
