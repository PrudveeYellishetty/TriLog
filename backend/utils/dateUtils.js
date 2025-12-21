import { toZonedTime, fromZonedTime, format } from 'date-fns-tz';
import { startOfDay, endOfDay, parseISO } from 'date-fns';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/**
 * Get the UTC start and end times for a given date string in a specific timezone.
 * Useful for querying the database for a full day's events.
 * 
 * @param {string} dateStr - Date string in YYYY-MM-DD format
 * @param {string} timezone - Timezone string (e.g., 'Asia/Kolkata')
 * @returns {Object} { start: Date, end: Date } in UTC
 */
export const getDateRangeForTimezone = (dateStr, timezone = DEFAULT_TIMEZONE) => {
  // Create a date object at the start of the day in the given timezone
  // We append T00:00:00 to ensure we are talking about the start of that day
  const localStart = new Date(`${dateStr}T00:00:00`);
  const localEnd = new Date(`${dateStr}T23:59:59.999`);

  // Convert these "local" times (which JS might interpret in server local time, but we treat as "zoned" time)
  // actually, fromZonedTime takes a date/string and treats it as if it is in that timezone, then returns UTC date.
  
  const utcStart = fromZonedTime(`${dateStr} 00:00:00`, timezone);
  const utcEnd = fromZonedTime(`${dateStr} 23:59:59.999`, timezone);

  return {
    start: utcStart,
    end: utcEnd
  };
};

/**
 * Get the current date string (YYYY-MM-DD) in the specified timezone.
 * 
 * @param {string} timezone - Timezone string
 * @returns {string} Date string YYYY-MM-DD
 */
export const getCurrentDateInTimezone = (timezone = DEFAULT_TIMEZONE) => {
  const now = new Date();
  const zonedDate = toZonedTime(now, timezone);
  return format(zonedDate, 'yyyy-MM-dd', { timeZone: timezone });
};

/**
 * Parse a time string (HH:mm) on a specific date in a timezone to a UTC Date object.
 * 
 * @param {string} timeStr - Time in HH:mm format
 * @param {string} dateStr - Date in YYYY-MM-DD format
 * @param {string} timezone - Timezone string
 * @returns {Date} UTC Date object
 */
export const parseTimeInTimezone = (timeStr, dateStr, timezone = DEFAULT_TIMEZONE) => {
  if (!timeStr) return null;
  const dateTimeStr = `${dateStr} ${timeStr}:00`;
  return fromZonedTime(dateTimeStr, timezone);
};

/**
 * Format a UTC Date object to a time string (HH:mm) in a specific timezone.
 * 
 * @param {Date} date - UTC Date object
 * @param {string} timezone - Timezone string
 * @returns {string} Time string HH:mm
 */
export const formatTimeInTimezone = (date, timezone = DEFAULT_TIMEZONE) => {
  if (!date) return null;
  const zonedDate = toZonedTime(date, timezone);
  return format(zonedDate, 'HH:mm', { timeZone: timezone });
};
