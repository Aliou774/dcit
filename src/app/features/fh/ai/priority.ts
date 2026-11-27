export type Priority = 'CRITIQUE' | 'ELEVEE' | 'MOYENNE' | 'FAIBLE';

export const PRIORITY_LABEL: Record<Priority, string> = { CRITIQUE: 'Critique', ELEVEE: 'Élevée', MOYENNE: 'Moyenne', FAIBLE: 'Faible' };
export const PRIORITY_TONE: Record<Priority, string> = { CRITIQUE: 'both', ELEVEE: 'freq', MOYENNE: 'lb', FAIBLE: 'ok' };

/** Règles violées ET atypique → critique ; règles seules → élevée ; atypique seul → moyenne ; sinon faible. */
export function priorityOf(rulesViolated: boolean, atypical: boolean): Priority {
  return rulesViolated ? (atypical ? 'CRITIQUE' : 'ELEVEE') : atypical ? 'MOYENNE' : 'FAIBLE';
}
