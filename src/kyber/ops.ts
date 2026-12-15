import { N } from './params';

/**
 * Live operation counts for the Glass Box. The NTT, its inverse, BaseCaseMultiply and the schoolbook product
 * add to these as they run, so the room shows measured work, not a formula. A multiplication here means one
 * product of two numbers mod q.
 */
export interface OpCounts {
  /** Forward NTTs (Algorithm 9) and the multiplications inside them. */
  ntt: number;
  nttMuls: number;
  /** Inverse NTTs (Algorithm 10), including the final scale by 128^-1. */
  nttInverse: number;
  nttInverseMuls: number;
  /** Polynomial products in the NTT domain (Algorithm 11) and their BaseCaseMultiply work (Algorithm 12). */
  multiplyNtts: number;
  baseCaseMuls: number;
  /** Schoolbook products in R_q, the slow reference that ML-KEM itself never uses. */
  schoolbook: number;
  schoolbookMuls: number;
}

const zero = (): OpCounts => ({
  ntt: 0,
  nttMuls: 0,
  nttInverse: 0,
  nttInverseMuls: 0,
  multiplyNtts: 0,
  baseCaseMuls: 0,
  schoolbook: 0,
  schoolbookMuls: 0,
});

/** The running totals. The arithmetic adds to them; read them with readOps(). */
export const ops: OpCounts = zero();

const keys = Object.keys(ops) as (keyof OpCounts)[];

/** A snapshot of the running totals. */
export const readOps = (): OpCounts => ({ ...ops });

/** Set the running totals back to zero. */
export function resetOps(): void {
  Object.assign(ops, zero());
}

/** Run something and return what it cost. Calls can nest; the running totals keep counting. */
export function countOps<T>(run: () => T): { result: T; ops: OpCounts } {
  const before = readOps();
  const result = run();
  const used = zero();
  for (const key of keys) used[key] = ops[key] - before[key];
  return { result, ops: used };
}

/** Every multiplication in a set of counts. */
export const totalMuls = (c: OpCounts) => c.nttMuls + c.nttInverseMuls + c.baseCaseMuls + c.schoolbookMuls;

/** What the same polynomial products would cost done the schoolbook way: 256 x 256 = 65,536 each. */
export const schoolbookEquivalent = (c: OpCounts) => c.multiplyNtts * N * N;