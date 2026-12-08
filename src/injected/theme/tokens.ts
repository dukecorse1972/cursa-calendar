import { ThemeMode, ThemeTokens } from '../../shared/types';

export const LIGHT_THEME: ThemeTokens = {
  background: '#ffffff',
  surface: '#f8fafd',
  surfaceHover: '#f1f3f4',
  border: '#dadce0',
  text: '#1f1f1f',
  secondaryText: '#5f6368',
  accent: '#1a73e8',
  selected: '#e8f0fe',
  disabled: '#9aa0a6'
};

export const DARK_THEME: ThemeTokens = {
  background: '#1f1f1f',
  surface: '#282a2d',
  surfaceHover: '#35373b',
  border: '#444746',
  text: '#e8eaed',
  secondaryText: '#9aa0a6',
  accent: '#8ab4f8',
  selected: '#004a77',
  disabled: '#5f6368'
};

export const SEPIA_THEME: ThemeTokens = {
  background: '#e2d8c3',
  surface: '#eae1ce',
  surfaceHover: '#dad0b9',
  border: '#bfb196',
  text: '#2a231c',
  secondaryText: '#5f5446',
  accent: '#824d22',
  selected: '#d1c1a3',
  disabled: '#8c7f6e'
};

export function getTokens(mode: ThemeMode): ThemeTokens {
  if (mode === 'DARK') return DARK_THEME;
  if (mode === 'SEPIA') return SEPIA_THEME;
  return LIGHT_THEME;
}
