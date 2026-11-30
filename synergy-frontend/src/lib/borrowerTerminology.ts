export type RecordCategory = 'credit' | 'banking' | 'loans' | 'assets' | 'other';
export function borrowerSource(domain?: string | null) {
  switch ((domain || '').toUpperCase()) {
    case 'CREDIT': return 'Credit bureau information';
    case 'CASHFLOW': case 'OPEN_BANKING': return 'Open banking';
    case 'IDENTITY': return 'Identity verification';
    default: return 'Financial information';
  }
}
export function accountCategory(type?: string | null): RecordCategory {
  switch ((type || '').toLowerCase()) {
    case 'loan': case 'credit': return 'loans';
    case 'depository': case 'investment': return 'assets';
    default: return 'other';
  }
}
export function borrowerAccountName(name?: string | null) {
  return (name || '').replace(/\b(?:plaid|surepass|setu|entrust|onfido)\b/gi, '').trim() || 'Financial account';
}
export function countryFlag(code: string) {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...Array.from(code, c => 127397 + c.charCodeAt(0))) : '';
}
