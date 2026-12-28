import type { Address } from '@gripterm/core';
import { count, record, text } from './shape';

export const address = record<Address>({ machine: text, number: count });
