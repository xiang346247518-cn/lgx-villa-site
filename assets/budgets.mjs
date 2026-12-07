export const budgets = Object.freeze([
  { id: 'under-10', zh: '10万以下', en: 'Under 100k', min: 0, max: 10 },
  { id: '10-20', zh: '10至20万', en: '100–200k', min: 10, max: 20 },
  { id: '20-50', zh: '20至50万', en: '200–500k', min: 20, max: 50 },
  { id: '50-100', zh: '50至100万', en: '500k–1m', min: 50, max: 100 },
  { id: '100-500', zh: '100至500万', en: '1–5m', min: 100, max: 500 },
  { id: '500-plus', zh: '500万以上', en: '5m and above', min: 500, max: Infinity },
]);

export function budgetFor(cost) {
  if (typeof cost !== 'number' || !Number.isFinite(cost)) return undefined;
  return budgets.find(({ min, max }) => min <= cost && cost < max);
}
