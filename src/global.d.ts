/// <reference types="vite/client" />
import type { LuxeApi } from '../shared/types';

declare global {
  interface Window {
    luxe: LuxeApi;
  }
}
export {};
