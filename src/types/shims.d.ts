/**
 * Ambient module declarations for the optional native / Expo dependencies.
 *
 * The pure analysis pipeline and the unit tests do not depend on any native
 * module, so the project type-checks and tests run without installing the full
 * React Native / Expo toolchain. On a real device the actual packages (declared
 * in package.json and installed via `npx expo install`) provide precise types;
 * these shims only keep the UI layer compiling in a headless CI environment.
 */

declare module 'react-native' {
  import * as React from 'react';
  export type StyleProp<T> = T | T[] | false | null | undefined;
  export interface ViewStyle {
    [key: string]: any;
  }
  export interface TextStyle {
    [key: string]: any;
  }
  export const View: React.ComponentType<any>;
  export const Text: React.ComponentType<any>;
  export const ScrollView: React.ComponentType<any>;
  export const TouchableOpacity: React.ComponentType<any>;
  export const Pressable: React.ComponentType<any>;
  export const SafeAreaView: React.ComponentType<any>;
  export const ActivityIndicator: React.ComponentType<any>;
  export const StyleSheet: {
    create<T extends { [key: string]: any }>(styles: T): T;
    hairlineWidth: number;
    flatten(...styles: any[]): any;
    absoluteFillObject: any;
  };
  export const Platform: { OS: string; select<T>(spec: any): T };
  export const Dimensions: {
    get(dim: 'window' | 'screen'): { width: number; height: number };
  };
  export const Alert: {
    alert(title: string, message?: string, buttons?: any[], options?: any): void;
  };
  const ReactNative: any;
  export default ReactNative;
}

declare module 'expo' {
  export function registerRootComponent(component: any): void;
}

declare module 'expo-status-bar' {
  import * as React from 'react';
  export const StatusBar: React.ComponentType<any>;
}

declare module 'expo-clipboard' {
  export function setStringAsync(text: string): Promise<boolean>;
  export function getStringAsync(): Promise<string>;
}

declare module 'expo-document-picker' {
  export interface DocumentPickerAsset {
    uri: string;
    name: string;
    size?: number;
    mimeType?: string;
  }
  export interface DocumentPickerResult {
    canceled: boolean;
    assets: DocumentPickerAsset[] | null;
  }
  export function getDocumentAsync(options?: {
    type?: string | string[];
    copyToCacheDirectory?: boolean;
    multiple?: boolean;
  }): Promise<DocumentPickerResult>;
}

declare module 'react-native-svg' {
  import * as React from 'react';
  export const Svg: React.ComponentType<any>;
  export const Line: React.ComponentType<any>;
  export const Circle: React.ComponentType<any>;
  export const Rect: React.ComponentType<any>;
  export const Path: React.ComponentType<any>;
  export const G: React.ComponentType<any>;
  export const Polyline: React.ComponentType<any>;
  export const Text: React.ComponentType<any>;
  const Svg2: React.ComponentType<any>;
  export default Svg2;
}
