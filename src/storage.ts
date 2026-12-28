// Inside another site's page (itch.io), browsers may refuse storage: the game then simply forgets.
export const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
export const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not allowed here */ } };
