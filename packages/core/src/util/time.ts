export const MS_PER_SEC = 1000;
export const SEC_PER_MIN = 60;
export const MIN_PER_HOUR = 60;
export const HOURS_PER_DAY = 24;
export const SEC_PER_HOUR = 3600;
export const SEC_PER_DAY = 86_400;
export const MS_PER_MIN = SEC_PER_MIN * MS_PER_SEC;
export const MS_PER_HOUR = SEC_PER_HOUR * MS_PER_SEC;
export const MS_PER_DAY = SEC_PER_DAY * MS_PER_SEC;

export const iso = (ms: number): string => new Date(ms).toISOString();
