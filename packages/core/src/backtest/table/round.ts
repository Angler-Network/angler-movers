/** A figure rounded to `decimals` places, so a stored percent or share is not 17 digits long. */
export const round = (value: number, decimals: number): number => Number(value.toFixed(decimals));
