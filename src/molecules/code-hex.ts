/** ITS CODE, as hex: made-up groups of four digits for a film's code line. @see CodeLine */
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** A group of hex: four digits. */
export const hex = (r: number) => Math.floor(r * 0xffff).toString(16).toUpperCase().padStart(4, "0");

/** Its code, running past: groups of hex, made up once. */
export function codeLine(seed: number, n: number): string[] {
  return Array.from({ length: n }, (_, k) => hex(hash(seed + k)));
}
