import { Haptics, ImpactStyle } from '@capacitor/haptics';

/**
 * Light haptic feedback for routine taps (nav tabs, toggles, list items).
 * Safe to call on web — Capacitor is a no-op outside a native WebView.
 */
export const hapticsLight = () => {
  void Haptics.impact({ style: ImpactStyle.Light });
};

/**
 * Medium haptic feedback for meaningful actions (send message, create channel).
 */
export const hapticsMedium = () => {
  void Haptics.impact({ style: ImpactStyle.Medium });
};

/**
 * Heavy haptic feedback for destructive or major actions (delete, logout).
 */
export const hapticsHeavy = () => {
  void Haptics.impact({ style: ImpactStyle.Heavy });
};

/**
 * Selection haptic for scrolling through lists or changing selection.
 */
export const hapticsSelection = () => {
  void Haptics.selectionStart();
};
