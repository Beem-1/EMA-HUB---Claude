/**
 * Centralized White-Label & Institutional Branding for the Participant PWA.
 *
 * Synced with `web-dashboard/src/config/brand.ts` — edit once per institutional
 * deployment or override via EXPO_PUBLIC_BRAND_* environment variables.
 */

export const BRAND = {
  appName: process.env.EXPO_PUBLIC_BRAND_NAME || 'EMA Hub',
  organizationName:
    process.env.EXPO_PUBLIC_BRAND_ORG || 'Clinical Research Companion',
  privacyBadge:
    process.env.EXPO_PUBLIC_BRAND_PRIVACY_BADGE || '100% Anonymous Study Participation',
  colors: {
    // Primitive & Semantic Botanical Sage + Obsidian Pill palette
    sage: '#8BA66B',
    sageDeep: '#46632E',
    sageDarkHero: '#3F5A2B',
    sageSoft: '#C5D2B5',
    sageSubtle: '#E3EAD9',
    canvas: '#EEF1EA',
    backdrop: '#DCE4D3',
    surface: '#FFFFFF',
    surfaceMuted: '#F6F8F3',
    ink: '#0F0F0F',
    inkSecondary: '#4A5246',
    inkMuted: '#586352', // ≥5.1:1 on white, canvas, sageSubtle and surfaceMuted
    border: '#DCE3D5',
    borderStrong: '#C5D2B5',
    warmAlert: '#B84327', // deep terracotta: white-on-fill and text on white ≥5.4:1
    warmAlertBg: '#FCEEE9',
    danger: '#C53030',
    dangerBg: '#FEE2E2',
    success: '#46632E',
    successBg: '#E4EEDB',
  },
  fonts: {
    display: "'Red Hat Display', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    body: "'Red Hat Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    mono: "'Red Hat Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  radius: {
    card: 24,
    lg: 18,
    md: 14,
    pill: 999,
  },
};
