import { PLOT_STATUS_META } from '../config/mapConfig.js';

/**
 * Format Indian Rupee currency cleanly (e.g., 2500000 -> ₹25,00,000).
 */
export function formatINR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

/**
 * Compact currency format for tooltips and tight mobile chips (e.g., ₹25.0 L).
 */
export function formatINRCompact(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  if (num >= 10000000) {
    return `₹${(num / 10000000).toFixed(2).replace(/\.00$/, '')} Cr`;
  }
  if (num >= 100000) {
    return `₹${(num / 100000).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} L`;
  }
  return formatINR(num);
}

export function formatAreaSqYards(area) {
  const num = Number(area);
  if (!Number.isFinite(num)) return '0 Sq. Yards';
  return `${num.toLocaleString('en-IN')} Sq. Yards`;
}

export function formatPricePerSqYard(price, area) {
  const p = Number(price);
  const a = Number(area);
  if (!Number.isFinite(p) || !Number.isFinite(a) || a <= 0) return '—';
  return `${formatINR(Math.round(p / a))}/sq.yd`;
}

export function getStatusMeta(status) {
  const normalized = String(status || 'available').toLowerCase();
  return PLOT_STATUS_META[normalized] || PLOT_STATUS_META.available;
}

export function formatDistanceFeetAndMeters(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '0 ft (0 m)';
  const feet = meters / 0.3048;
  return `${feet.toFixed(1)} ft (${meters.toFixed(1)} m)`;
}

export function formatAreaSqYardsFromSqMeters(sqMeters) {
  if (!Number.isFinite(sqMeters) || sqMeters <= 0) return '0 Sq. Yards';
  const sqYards = sqMeters / 0.83612736;
  const sqFeet = sqMeters / 0.09290304;
  return `${sqYards.toFixed(1)} Sq. Yards (${Math.round(sqFeet).toLocaleString('en-IN')} Sq. Ft)`;
}
