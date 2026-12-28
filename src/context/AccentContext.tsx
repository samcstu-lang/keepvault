import React, { createContext, useContext } from 'react';
import { ACCENT_PRESETS, AccentPreset } from '../theme';
import { AccentId } from '../types';

const AccentContext = createContext<AccentPreset>(ACCENT_PRESETS.indigo);

export function AccentProvider({
  accentId,
  children,
}: {
  accentId: AccentId;
  children: React.ReactNode;
}) {
  const preset = ACCENT_PRESETS[accentId] ?? ACCENT_PRESETS.indigo;
  return (
    <AccentContext.Provider value={preset}>{children}</AccentContext.Provider>
  );
}

export function useAccent(): AccentPreset {
  return useContext(AccentContext);
}
