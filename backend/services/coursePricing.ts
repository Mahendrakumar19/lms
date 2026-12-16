export function coursePriceInPaise(course: { discountedPrice?: number; price?: number; fee?: string }): number | null {
  const legacyFee = String(course.fee ?? '').trim();
  const amount = [course.discountedPrice, course.price].map(Number).find(value => Number.isFinite(value) && value > 0);
  const fee = /^(?:₹|INR\s*|Rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2})?)$/i.exec(legacyFee);
  const rupees = amount ?? (fee ? Number(fee[1].replace(/,/g, '')) : 0);
  if (rupees > 0) return Math.max(1, Math.round(rupees * 100));
  return !legacyFee || /^free$/i.test(legacyFee) || fee ? 0 : null;
}
