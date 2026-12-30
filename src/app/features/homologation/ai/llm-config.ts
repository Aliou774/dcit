export interface LlmConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  /** Adresse de l'API (ou d'un serveur relais interne). */
  endpoint: string;
}

export const DEFAULT_LLM: LlmConfig = { enabled: false, apiKey: '', model: 'claude-sonnet-4-5', endpoint: 'https://api.anthropic.com' };
const KEY = 'artp.homol.ai';

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_LLM, ...(JSON.parse(raw) as Partial<LlmConfig>) };
  } catch {
    /* stockage indisponible */
  }
  return { ...DEFAULT_LLM };
}

export function saveLlmConfig(c: LlmConfig): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* ignoré */
  }
}

export const llmReady = (c: LlmConfig) => c.enabled && c.apiKey.trim().length > 10;
