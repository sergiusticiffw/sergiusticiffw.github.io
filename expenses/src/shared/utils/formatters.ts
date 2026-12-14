/**
 * Centralized formatting utilities for consistent display across the app
 */

/**
 * Format a number as currency with the user's locale and currency symbol
 * @param value - The number to format
 * @param currency - Currency code (default: MDL)
 * @param options - Additional formatting options
 */
export const formatCurrency = (
  value: number | string,
  currency: string = 'MDL',
  options: {
    showSymbol?: boolean;
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
  } = {}
): string => {
  const language = localStorage.getItem('language') || 'en';
  const locale = language === 'ro' ? 'ro-RO' : 'en-US';

  const numValue = typeof value === 'string' ? parseFloat(value) : value;

  if (isNaN(numValue)) {
    return '-';
  }

  const {
    showSymbol = true,
    minimumFractionDigits = 0,
    maximumFractionDigits = 2,
  } = options;

  // Format the number
  const formatted = numValue.toLocaleString(locale, {
    minimumFractionDigits,
    maximumFractionDigits,
  });

  // Add currency symbol if requested
  if (showSymbol && currency) {
    return `${formatted} ${currency}`;
  }

  return formatted;
};

/**
 * Format a number with proper negative sign (no space)
 * @param value - The number to format
 */
export const formatNumber = (value: number | string): string => {
  const language = localStorage.getItem('language') || 'en';
  const locale = language === 'ro' ? 'ro-RO' : 'en-US';

  const numValue = typeof value === 'string' ? parseFloat(value) : value;

  if (isNaN(numValue)) {
    return '-';
  }

  return numValue.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
};

/**
 * Format a large number with compact notation for chart axes
 * @param value - The number to format
 */
export const formatCompactNumber = (value: number): string => {
  const language = localStorage.getItem('language') || 'en';
  const locale = language === 'ro' ? 'ro-RO' : 'en-US';

  if (isNaN(value)) {
    return '-';
  }

  // For values >= 1000, use compact notation
  if (Math.abs(value) >= 1000) {
    return new Intl.NumberFormat(locale, {
      notation: 'compact',
      compactDisplay: 'short',
      maximumFractionDigits: 1,
    }).format(value);
  }

  return value.toLocaleString(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
};

/**
 * Format a date in DD.MM.YYYY format (Romanian/Moldovan standard)
 * @param date - Date string (YYYY-MM-DD) or Date object
 * @param options - Formatting options
 */
export const formatDate = (
  date: string | Date,
  options?: { addTime?: boolean }
): string => {
  // Parse date string safely - add noon offset to avoid timezone issues
  const dateObj = typeof date === 'string' 
    ? new Date(date.includes('T') ? date : `${date}T12:00:00`)
    : date;

  if (isNaN(dateObj.getTime())) {
    return '-';
  }

  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();

  const formatted = `${day}.${month}.${year}`;
  
  if (options?.addTime) {
    const hours = String(dateObj.getHours()).padStart(2, '0');
    const minutes = String(dateObj.getMinutes()).padStart(2, '0');
    return `${formatted} ${hours}:${minutes}`;
  }

  return formatted;
};

/**
 * Format a date as a long readable string (e.g., "LUNI, 20 DECEMBRIE")
 * @param date - Date string (YYYY-MM-DD) or Date object
 */
export const formatDateLong = (date: string | Date): string => {
  const language = localStorage.getItem('language') || 'en';
  const locale = language === 'ro' ? 'ro-RO' : 'en-US';

  const dateObj = typeof date === 'string' ? new Date(date) : date;

  if (isNaN(dateObj.getTime())) {
    return '-';
  }

  return dateObj.toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).toUpperCase();
};

/**
 * Format a month-year string (e.g., "December 2026")
 * @param monthKey - Month key in "Month YYYY" format
 */
export const formatMonthYear = (monthKey: string): string => {
  const language = localStorage.getItem('language') || 'en';
  const locale = language === 'ro' ? 'ro-RO' : 'en-US';

  const date = new Date(monthKey);

  if (isNaN(date.getTime())) {
    return monthKey;
  }

  return date.toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });
};

/**
 * Get the user's currency from auth context or default to MDL
 */
export const getUserCurrency = (): string => {
  // This will be replaced with actual currency from auth context
  return 'MDL';
};
