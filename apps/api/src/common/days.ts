/** A day of the calendar written YYYY-MM-DD. False for 2027-02-30, and for years outside 1900 to 8999, always a typing mistake. */
export const isRealDay = (d: string) => d >= '1900' && d < '9000' && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d
