// A key for one tap of a button. The same tap after a lost answer carries the same key, so it never counts twice.
export const newTapKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
