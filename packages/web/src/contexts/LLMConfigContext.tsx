import React, { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';

const STORAGE_KEY = 'kickstart-llm-config';

interface StoredConfig {
  configId: string;
  provider: string;
  model: string;
  endpoint: string;
}

interface LLMConfigContextValue {
  configId: string | null;
  provider: string | null;
  model: string | null;
  endpoint: string | null;
  setConfig: (config: { configId: string; provider: string; model: string; endpoint: string }) => void;
  clearConfig: () => void;
}

const LLMConfigContext = createContext<LLMConfigContextValue | null>(null);

function readSaved(): StoredConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredConfig;
    if (parsed.configId && parsed.provider && parsed.model && parsed.endpoint) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function LLMConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfigState] = useState<StoredConfig | null>(readSaved);

  useEffect(() => {
    if (config) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [config]);

  const setConfig = useCallback((c: StoredConfig) => {
    setConfigState(c);
  }, []);

  const clearConfig = useCallback(() => {
    setConfigState(null);
  }, []);

  return (
    <LLMConfigContext.Provider value={{
      configId: config?.configId ?? null,
      provider: config?.provider ?? null,
      model: config?.model ?? null,
      endpoint: config?.endpoint ?? null,
      setConfig,
      clearConfig,
    }}>
      {children}
    </LLMConfigContext.Provider>
  );
}

export function useLLMConfig(): LLMConfigContextValue {
  const ctx = useContext(LLMConfigContext);
  if (!ctx) throw new Error('useLLMConfig must be used within a LLMConfigProvider');
  return ctx;
}
