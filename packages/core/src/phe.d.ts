// Types for the three phe (MIT) entry points evaluator.ts uses. phe is plain
// CommonJS with no Node built-ins; each module's export is the evaluator function.
// phe returns 1 (royal flush) .. 7462 (worst high card): lower is better.
// phe does NOT validate: the cards must be distinct ids in 0..51. Duplicates
// return 0 and out-of-range ids return arbitrary table entries.
declare module 'phe/lib/evaluator5.js' {
  const evaluate5: (a: number, b: number, c: number, d: number, e: number) => number;
  export default evaluate5;
}
declare module 'phe/lib/evaluator6.js' {
  const evaluate6: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
  export default evaluate6;
}
declare module 'phe/lib/evaluator7.js' {
  const evaluate7: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
  export default evaluate7;
}
