/** "1 spēle", "21 spēle", but "2 spēles" and "11 spēles". */
export const count = (n: number, one: string, many: string) =>
  `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : many}`;
