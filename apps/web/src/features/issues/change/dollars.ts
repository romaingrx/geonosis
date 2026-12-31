const MICROS = 1_000_000;

export const dollars = (microUsd: number): string => String(microUsd / MICROS);
