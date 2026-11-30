import { Haptics, ImpactStyle } from '@capacitor/haptics';

/**
 * Light haptic feedback for routine taps (nav tabs, toggles, list items).
 * Haptics are optional when the browser or device cannot vibrate.
 */
export const hapticsLight = () => {
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
};

/**
 * Medium haptic feedback for meaningful actions (send message, create channel).
 */
export const hapticsMedium = () => {
  void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
};

/**
 * Heavy haptic feedback for destructive or major actions (delete, logout).
 */
export const hapticsHeavy = () => {
  void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
};

/**
 * Selection haptic for scrolling through lists or changing selection.
 */
export const hapticsSelection = () => {
  void Haptics.selectionStart().catch(() => {});
};
