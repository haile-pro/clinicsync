import { useEffect, useState } from 'react';
const et = 'Africa/Addis_Ababa';
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: et,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const calendar = new Intl.DateTimeFormat('en-US', {
  timeZone: et,
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});
export const time = (input: string | number) => clock.format(new Date(input));
export const date = (input: string | number) => calendar.format(new Date(input));
export const elapsed = (start: string, end: string | number) =>
  Math.max(0, Math.floor((new Date(end).valueOf() - Date.parse(start)) / 60000));
export function duration(min: number) {
  if (min < 60) return min + ' min';
  if (min >= 1440) return Math.floor(min / 1440) + 'd ' + Math.floor((min % 1440) / 60) + 'h';
  return Math.floor(min / 60) + 'h ' + (min % 60) + 'm';
}
export function useNow() {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, []);
  return Date.now();
}
