import type { PortAdapter } from '../types.js';
import { darwinAdapter } from './darwin.js';
import { linuxAdapter } from './linux.js';
import { win32Adapter } from './win32.js';

export function getAdapter(platform = process.platform): PortAdapter {
  switch (platform) {
    case 'win32':
      return win32Adapter;
    case 'linux':
    case 'android':
      return linuxAdapter;
    case 'darwin':
    default:
      return darwinAdapter;
  }
}
