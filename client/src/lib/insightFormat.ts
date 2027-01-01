import { money } from "./format.ts";

export const insightNumber = (n: number, unit: string) => /^[A-Z]{3}$/.test(unit)
  ? money(n, unit, { digits: 0 })
  : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n)} ${unit}`;
