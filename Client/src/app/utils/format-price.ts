/**
 * Formata valores monetários no padrão brasileiro (ex.: "R$ 49,90").
 * Centralizado para evitar divergência entre `R$ 49.90` e `R$ 49,90` entre telas.
 */
export function formatBrl(value: number | null | undefined, empty = '—'): string {
  if (value == null || !Number.isFinite(value)) return empty;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
