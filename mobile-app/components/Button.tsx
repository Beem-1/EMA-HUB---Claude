import { ActivityIndicator, Pressable } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { BRAND } from '../constants/brand';
import { Text } from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: keyof typeof Feather.glyphMap;
  /** Icon placement relative to the label. */
  iconPosition?: 'start' | 'end';
  style?: StyleProp<ViewStyle>;
}

const COLORS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: BRAND.colors.ink, fg: BRAND.colors.surface, border: BRAND.colors.ink },
  secondary: { bg: BRAND.colors.surface, fg: BRAND.colors.ink, border: BRAND.colors.border },
  ghost: { bg: 'transparent', fg: BRAND.colors.ink, border: 'transparent' },
  danger: { bg: BRAND.colors.dangerBg, fg: BRAND.colors.danger, border: 'transparent' },
};

/** The participant app button: pill-shaped, 52 px (md) or 44 px (sm) tall touch target. */
export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  iconPosition = 'end',
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const c = COLORS[variant];
  const inactive = disabled || loading;
  const iconEl = icon ? <Feather name={icon} size={size === 'sm' ? 15 : 17} color={c.fg} /> : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: loading }}
      disabled={inactive}
      style={({ pressed }) => [
        {
          backgroundColor: c.bg,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: BRAND.radius.pill,
          minHeight: size === 'sm' ? 44 : 52,
          paddingHorizontal: size === 'sm' ? BRAND.space[4] : BRAND.space[6],
          paddingVertical: BRAND.space[2],
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: BRAND.space[2],
          opacity: inactive && !loading ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={c.fg} />
      ) : (
        <>
          {iconPosition === 'start' && iconEl}
          <Text
            style={{
              color: c.fg,
              fontSize: size === 'sm' ? BRAND.fontSize.md : BRAND.fontSize.base,
              fontWeight: '600',
            }}
          >
            {label}
          </Text>
          {iconPosition === 'end' && iconEl}
        </>
      )}
    </Pressable>
  );
}
