// The tab remembers only a section and its owner. Resuming always uses the existing account login.
const storageKey = 'loewenass-customer-pause';
export function rememberCustomerPause(userId: string, page: string) {
  try { sessionStorage.setItem(storageKey, JSON.stringify({userId, page})); } catch {}
}
export function hasCustomerPause() {
  try { return Boolean(sessionStorage.getItem(storageKey)); } catch { return false; }
}
export function finishCustomerPause(userId: string) {
  try {
    const raw = sessionStorage.getItem(storageKey);
    sessionStorage.removeItem(storageKey);
    if (!raw) return;
    const record = JSON.parse(raw);
    if (record.userId !== userId || typeof record.page !== 'string' || !/^[a-z-]{1,32}$/.test(record.page)) return;
    const url = new URL(window.location.href);
    url.searchParams.set('page', record.page);
    window.history.replaceState({}, '', url);
  } catch {}
}
