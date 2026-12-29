export function formatMoney(lakhs: number): string {
  if (lakhs < 100) return `₹${lakhs}L`;
  return `₹${Number((lakhs / 100).toFixed(2))}Cr`;
}

export const formatOvers = (balls: number): string => `${Math.floor(balls / 6)}.${balls % 6}`;
