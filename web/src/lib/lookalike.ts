import type { Address } from "viem";

export interface KnownPayee {
  handle: string;
  displayName: string;
  account: Address;
}

/** True when two addresses share a prefix or suffix long enough to fool a hurried glance. */
export function addressLooksLike(a: string, b: string): boolean {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return false;
  if (x.length < 10 || y.length < 10) return false;
  return x.slice(0, 8) === y.slice(0, 8) || x.slice(-6) === y.slice(-6);
}

export function lookalikeWarnings(target: Address, known: KnownPayee[]): string[] {
  const hits = known.filter((p) => addressLooksLike(target, p.account));
  return hits.map(
    (p) =>
      `This address looks similar to registered payee @${p.handle} (${p.displayName}). Check the full address before you pay.`,
  );
}
