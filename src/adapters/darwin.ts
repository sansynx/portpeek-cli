import { listViaLsof } from './lsof.js';
import type { PortAdapter } from '../types.js';

export const darwinAdapter: PortAdapter = {
  listListeners: listViaLsof,
};
