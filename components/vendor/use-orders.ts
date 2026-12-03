'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Order } from '@/components/vendor/orders';

// Les 50 dernieres commandes de la vendeuse connectee (GET /api/orders).
export function useOrders(token: string) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Aucun setState avant le premier await : lancee par un effet.
  const fetchOrders = useCallback(async () => {
    try {
      const response = await fetch('/api/orders', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(result?.data)) {
        throw new Error(result?.error?.message || 'Impossible de charger les commandes.');
      }
      setOrders(result.data as Order[]);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les commandes.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Faux positif : fetchOrders ne modifie l'etat qu'apres un await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchOrders();
  }, [fetchOrders]);

  const reload = useCallback(async () => {
    setLoading(true);
    await fetchOrders();
  }, [fetchOrders]);

  return { orders, loading, error, reload };
}
