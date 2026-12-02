// Types et libelles partages par les ecrans de commandes de la vendeuse.

export type OrderItem = {
  id: string;
  product_code: string;
  product_name: string;
  variant_options: Record<string, string> | null;
  unit_price_fcfa: number;
  quantity: number;
};

export type Order = {
  id: string;
  reference: string;
  status: string;
  customer_name: string;
  customer_phone_e164: string;
  delivery_area: string;
  delivery_note: string | null;
  items_total_fcfa: number;
  deposit_fcfa: number;
  balance_due_fcfa: number;
  created_at: string;
  order_items: OrderItem[];
};

export type StageKey = 'acompte' | 'expedier' | 'livraison' | 'terminee' | 'autres';

type StageInfo = { label: string; chip: string; fg: string; bg: string; hint: string };

export const stages: Record<StageKey, StageInfo> = {
  acompte: {
    label: 'Acompte en attente', chip: 'Attend l’acompte', fg: 'text-ls-orange', bg: 'bg-ls-orange-bg',
    hint: 'La cliente n’a pas encore payé son acompte.',
  },
  expedier: {
    label: 'À expédier', chip: 'À expédier', fg: 'text-ls-blue', bg: 'bg-ls-blue-bg',
    hint: 'Acompte confirmé : prépare le colis et choisis le livreur.',
  },
  livraison: {
    label: 'En livraison', chip: 'En livraison', fg: 'text-ls-violet', bg: 'bg-ls-violet-bg',
    hint: 'Le colis est parti. La cliente confirmera la réception.',
  },
  terminee: {
    label: 'Terminées', chip: 'Livrée', fg: 'text-ls-green', bg: 'bg-ls-green-bg',
    hint: 'Payées et remises. Elles restent dans l’historique.',
  },
  autres: {
    label: 'Annulées / litiges', chip: 'À regarder', fg: 'text-ls-coral-dark', bg: 'bg-ls-coral-soft',
    hint: 'Commandes annulées, ou problème signalé par la cliente.',
  },
};

export const stageOrder: StageKey[] = ['acompte', 'expedier', 'livraison', 'terminee', 'autres'];

// Statuts de la base (orders.status) -> etape affichee.
export function stageOf(status: string): StageKey {
  switch (status) {
    case 'en_attente_acompte':
    case 'acompte_declare':
      return 'acompte';
    case 'acompte_confirme':
      return 'expedier';
    case 'en_livraison':
      return 'livraison';
    case 'livree_payee':
      return 'terminee';
    default:
      return 'autres';
  }
}

export const statusLabels: Record<string, string> = {
  en_attente_acompte: 'En attente d’acompte',
  acompte_declare: 'Acompte déclaré',
  acompte_confirme: 'Acompte confirmé',
  en_livraison: 'En livraison',
  livree_payee: 'Livrée et payée',
  annulee: 'Annulée',
  litige: 'Litige',
};

export function variantLabel(options: Record<string, unknown> | null | undefined) {
  if (!options || typeof options !== 'object') return '';
  return Object.values(options).map((value) => String(value)).join(' · ');
}

// "07 12 34 56 78" -> "+2250712345678". Accepte aussi "+225..." et "00225...".
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s.\-()]/g, '');
  if (/^\+[1-9][0-9]{7,14}$/.test(compact)) return compact;
  if (/^00[1-9][0-9]{7,14}$/.test(compact)) return `+${compact.slice(2)}`;
  if (/^[0-9]{10}$/.test(compact)) return `+225${compact}`;
  return null;
}

// "+2250712345678" -> "07 12 34 56 78" (numeros ivoiriens), sinon inchange.
export function displayPhone(e164: string) {
  const local = e164.startsWith('+225') ? e164.slice(4) : null;
  if (local && /^[0-9]{10}$/.test(local)) return local.replace(/(\d{2})(?=\d)/g, '$1 ');
  return e164;
}

// Couleur de vignette stable, deduite du code produit (aucune photo ici).
const tints = ['#F4D9C6', '#D7E4D3', '#E9D8F0', '#F3E7B8', '#D6E2F0', '#EDE3D8'];
export function tintFor(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return tints[hash % tints.length];
}
