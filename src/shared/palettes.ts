export interface ColorPalette {
  id: string;
  name: string;
  subtitle: string;
  source: string;
  colors: {
    name: string;
    hex: string;
  }[];
}

/**
 * Curated color palettes from specialized stationery and design systems:
 * 1. Zebra Mildliner™ (World's #1 Japanese study highlighter system used in GoodNotes/Notion)
 * 2. Catppuccin™ (Community pastel design system, Latte/Macchiato flavor)
 * 3. Nord™ (Arctic design system: Frost & Aurora)
 * 4. Morandi (Earthy muted editorial tones from painter Giorgio Morandi)
 */
export const PREDEFINED_PALETTES: ColorPalette[] = [
  {
    id: 'mildliner',
    name: 'Zebra Mildliner™ Pastel',
    subtitle: 'Destacadores japoneses de estudio (GoodNotes / Notion)',
    source: 'Zebra Pen & Stationery Aesthetic',
    colors: [
      { name: 'Mild Blue', hex: '#98D5E8' },
      { name: 'Mild Blue Green', hex: '#A1D0CA' },
      { name: 'Mild Yellow', hex: '#F0F4A3' },
      { name: 'Mild Pink', hex: '#FFB6D9' },
      { name: 'Mild Orange', hex: '#FFDFB5' },
      { name: 'Mild Smoke Red', hex: '#E3B1C3' },
      { name: 'Mild Iris Lavender', hex: '#C6B6D3' }
    ]
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin™ Pastel',
    subtitle: 'Paleta comunitaria de diseño suave de alto contraste',
    source: 'Catppuccin Design System',
    colors: [
      { name: 'Sapphire', hex: '#74c7ec' },
      { name: 'Green', hex: '#a6e3a1' },
      { name: 'Peach', hex: '#fab387' },
      { name: 'Mauve', hex: '#cba6f7' },
      { name: 'Red', hex: '#f38ba8' },
      { name: 'Teal', hex: '#94e2d5' },
      { name: 'Lavender', hex: '#b4befe' }
    ]
  },
  {
    id: 'nord',
    name: 'Nord™ Frost & Aurora',
    subtitle: 'Inspiración ártica nórdica limpia y equilibrada',
    source: 'Nord Theme Specification',
    colors: [
      { name: 'Frost Cyan', hex: '#88C0D0' },
      { name: 'Frost Blue', hex: '#81A1C1' },
      { name: 'Aurora Green', hex: '#A3BE8C' },
      { name: 'Aurora Yellow', hex: '#EBCB8B' },
      { name: 'Aurora Orange', hex: '#D08770' },
      { name: 'Aurora Purple', hex: '#B48EAD' },
      { name: 'Aurora Red', hex: '#BF616A' }
    ]
  },
  {
    id: 'morandi',
    name: 'Morandi Editorial',
    subtitle: 'Tonos terrosos y apagados elegantes para agendas digitales',
    source: 'Giorgio Morandi Color Theory',
    colors: [
      { name: 'Morandi Blue', hex: '#99B9C6' },
      { name: 'Morandi Green', hex: '#A9B4A1' },
      { name: 'Morandi Pink', hex: '#DAC5C3' },
      { name: 'Morandi Lavender', hex: '#B7A9B3' },
      { name: 'Morandi Terracotta', hex: '#DB787A' },
      { name: 'Morandi Beige', hex: '#D8D3C9' },
      { name: 'Morandi Gray', hex: '#BFBEBD' }
    ]
  },
  {
    id: 'rosepine',
    name: 'Rosé Pine Dawn',
    subtitle: 'Editorial suave y cálida para sesiones largas',
    source: 'Rosé Pine Palette',
    colors: [
      { name: 'Foam', hex: '#9CCFD8' },
      { name: 'Pine', hex: '#56949F' },
      { name: 'Gold', hex: '#EA9D34' },
      { name: 'Rose', hex: '#D7827E' },
      { name: 'Iris', hex: '#907AA9' },
      { name: 'Love', hex: '#B4637A' },
      { name: 'Muted', hex: '#9893A5' }
    ]
  },
  {
    id: 'okabe',
    name: 'Okabe-Ito (Dalto-Amigable)',
    subtitle: 'Paleta científica de accesibilidad y alto contraste',
    source: 'Okabe & Ito Color Universal Design',
    colors: [
      { name: 'Sky Blue', hex: '#56B4E9' },
      { name: 'Bluish Green', hex: '#009E73' },
      { name: 'Yellow', hex: '#F0E442' },
      { name: 'Orange', hex: '#E69F00' },
      { name: 'Reddish Purple', hex: '#CC79A7' },
      { name: 'Blue', hex: '#0072B2' },
      { name: 'Vermilion', hex: '#D55E00' }
    ]
  }
];

/**
 * Parses palette hex colors from Coolors.co URLs, Color Hunt URLs, or arbitrary #HEX lists.
 */
export function parsePaletteInput(raw: string): string[] | null {
  const text = (raw || '').trim();
  if (!text) return null;

  const coolors = text.match(/coolors\.co\/(?:palette\/)?([0-9a-fA-F]{6}(?:-[0-9a-fA-F]{6})+)/i);
  if (coolors) {
    return coolors[1].split('-').slice(0, 10).map((h) => `#${h.toUpperCase()}`);
  }

  const colorHunt = text.match(/colorhunt\.co\/palette\/([0-9a-fA-F]{24})/i);
  if (colorHunt) {
    const chunks = colorHunt[1].match(/.{6}/g) || [];
    return chunks.map((h) => `#${h.toUpperCase()}`);
  }

  const hexMatches = text.match(/#?[0-9a-fA-F]{6}\b/g);
  if (hexMatches && hexMatches.length >= 2) {
    const unique = Array.from(new Set(hexMatches.map((h) => (h.startsWith('#') ? h : `#${h}`).toUpperCase())));
    if (unique.length >= 2) return unique.slice(0, 10);
  }

  return null;
}

export function buildCustomPalette(name: string, hexColors: string[], source: string = 'Coolors.co'): ColorPalette {
  const cleanName = (name || 'Paleta Personalizada').trim().slice(0, 48) || 'Paleta Personalizada';
  const validHexes = hexColors
    .map((h) => (h.startsWith('#') ? h : `#${h}`).toUpperCase())
    .filter((h) => /^#[0-9A-F]{6}$/.test(h));
  const finalHexes = validHexes.length >= 2 ? validHexes : PREDEFINED_PALETTES[0].colors.map((c) => c.hex);

  return {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    subtitle: `Importada desde ${source}`,
    source,
    colors: finalHexes.map((hex, i) => ({ name: `Color ${i + 1}`, hex }))
  };
}

export function canDeletePalette(currentAvailableCount: number): boolean {
  return currentAvailableCount > 1;
}

export function getAvailablePalettes(
  customPalettes: ColorPalette[] = [],
  hiddenPaletteIds: string[] = []
): ColorPalette[] {
  const hiddenSet = new Set(hiddenPaletteIds);
  const combined = [...PREDEFINED_PALETTES, ...customPalettes].filter((p) => !hiddenSet.has(p.id));
  return combined.length > 0 ? combined : [PREDEFINED_PALETTES[0]];
}

export function getPaletteById(id: string, customPalettes: ColorPalette[] = []): ColorPalette {
  return (
    customPalettes.find((p) => p.id === id) ||
    PREDEFINED_PALETTES.find((p) => p.id === id) ||
    PREDEFINED_PALETTES[0]
  );
}
