/**
 * Formatting utilities for Peekbazar.
 * Currency, dates, numbers in both English and Marathi.
 */

/** Format currency in Indian notation. */
export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/** Format a Marathi number (०–९). */
export function toMarathiDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => '०१२३४५६७८९'[parseInt(d)]);
}

/** Bilingual quantity display. */
export function formatQuantityBilingual(qty: number, unit: string): string {
  const unitMrMap: Record<string, string> = {
    Quintal: 'क्विंटल',
    Kg: 'किलो',
    Dozen: 'डझन',
    Tonne: 'टन',
    Bunches: 'जुड्या',
  };
  const mrUnit = unitMrMap[unit] || unit;
  return `${qty.toLocaleString('en-IN')} ${unit} / ${toMarathiDigits(qty)} ${mrUnit}`;
}

/** Convert "posted ago" to Marathi. */
export function postedAgoMr(postedAgo: string): string {
  if (postedAgo.includes('Just now')) return 'आत्ताच';
  if (postedAgo.includes('min')) return postedAgo.replace('mins ago', 'मिनिटांपूर्वी').replace('min ago', 'मिनिटापूर्वी');
  if (postedAgo.includes('hr')) return postedAgo.replace('hrs ago', 'तासांपूर्वी').replace('hr ago', 'तासापूर्वी');
  if (postedAgo.includes('day')) return postedAgo.replace('days ago', 'दिवसांपूर्वी').replace('1 day ago', 'कालचे').replace('day ago', 'दिवसापूर्वी');
  if (postedAgo === 'Yesterday') return 'कालचे';
  return postedAgo;
}

/** Get market trend arrow and color class. */
export function getTrendDisplay(trend: 'rising' | 'stable' | 'falling'): {
  icon: string;
  colorClass: string;
  labelEn: string;
  labelMr: string;
} {
  switch (trend) {
    case 'rising':
      return { icon: 'trending_up', colorClass: 'text-secondary', labelEn: 'Rising', labelMr: 'वाढत' };
    case 'falling':
      return { icon: 'trending_down', colorClass: 'text-error', labelEn: 'Falling', labelMr: 'घसरत' };
    default:
      return { icon: 'trending_flat', colorClass: 'text-on-surface-variant', labelEn: 'Stable', labelMr: 'स्थिर' };
  }
}

/** Grade badge styling. */
export function gradeStyle(grade: string): { bg: string; text: string } {
  const g = grade.toLowerCase();
  if (g.includes('a-1') || g.includes('premium')) {
    return { bg: 'bg-primary-container', text: 'text-on-primary-container' };
  }
  if (g.includes('organic') || g.includes('gi')) {
    return { bg: 'bg-secondary-container', text: 'text-on-secondary-container' };
  }
  if (g.includes('export')) {
    return { bg: 'bg-tertiary-fixed', text: 'text-on-tertiary-fixed' };
  }
  return { bg: 'bg-surface-container', text: 'text-on-surface-variant' };
}

/** Truncate text with ellipsis. */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).trim()}…`;
}
