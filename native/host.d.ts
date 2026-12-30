// Only the parts of the host libraries that the component uses. Apps bring the real packages, which this one does not install.
declare module 'react-native' {
  import type { ComponentType } from 'react';
  export type ViewStyle = Record<string, unknown>;
  export type StyleProp<T> = T | null | undefined | false | readonly StyleProp<T>[];
  export const View: ComponentType<any>, Text: ComponentType<any>, Pressable: ComponentType<any>;
  export const StyleSheet: { absoluteFill: any; create<T>(styles: T): T };
  export const PanResponder: { create(handlers: Record<string, (event: any, gesture: any) => unknown>): { panHandlers: object } };
  export const AccessibilityInfo: { isReduceMotionEnabled(): Promise<boolean>; addEventListener(name: string, listener: (on: boolean) => void): { remove(): void } };
  export const AppState: { currentState: string; addEventListener(name: string, listener: (state: string) => void): { remove(): void } };
  export const Linking: { openURL(url: string): Promise<unknown> };
  export const PixelRatio: { get(): number };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
}
declare module '@shopify/react-native-skia' {
  import type { ComponentType } from 'react';
  export const Skia: any;
  export const SkiaPictureView: ComponentType<any>;
}
