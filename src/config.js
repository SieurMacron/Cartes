export const SUPABASE_URL = 'https://edwqltpkmfvzghndjyze.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_QrEh2DKRqIwj_7pa1nLs3w_a2g1GXBD';
// Adresse du dossier de l'application (fonctionne quel que soit le nom du dépôt).
export const BASE = new URL('./', document.baseURI).pathname;

export const RARITIES = ['commune', 'rare', 'epique', 'legendaire'];
export const RARITY = {
  commune: { label: 'Commune', plural: 'Communes', color: '#A7ADB3', light: '#DADDE0', dark: '#6E747A', text: '#C3C8CD', rank: 1 },
  rare: { label: 'Rare', plural: 'Rares', color: '#3FBF5A', light: '#9BE7A8', dark: '#23803A', text: '#6FD585', rank: 2 },
  epique: { label: 'Épique', plural: 'Épiques', color: '#9B4DDB', light: '#D2A6F2', dark: '#5E2591', text: '#C08BEB', rank: 3 },
  legendaire: { label: 'Légendaire', plural: 'Légendaires', color: '#F2C230', light: '#FCE79A', dark: '#B5850F', text: '#F2C230', rank: 4 },
};
