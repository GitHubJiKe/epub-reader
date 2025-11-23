export enum ThemeType {
  Light = 'light',
  Dark = 'dark',
  Sepia = 'sepia',
}

export interface Book {
  id: string; // usually a timestamp or uuid
  title: string;
  author: string;
  cover?: string; // base64 or blob url
  data: ArrayBuffer; // The raw epub file
  addedAt: number;
  lastRead?: number;
  progressCfi?: string;
  percentage?: number;
}

export interface Annotation {
  id: string;
  bookId: string;
  cfiRange: string;
  text: string;
  note: string;
  color: string; // hex color for highlight
  created: number;
}

export interface ReaderSettings {
  theme: ThemeType;
  fontSize: number; // percentage, e.g., 100
  lineHeight: number;
  fontFamily: string;
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: ThemeType.Light,
  fontSize: 100,
  lineHeight: 1.6,
  fontFamily: 'Helvetica, Arial, sans-serif',
};