import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, 'data', `${f}.json`), 'utf8'));
export const db = () => ({ staff: read('staff'), jobs: read('jobs'), customers: read('customers'), catalog: read('catalog'), van_stock: read('van_stock') });
export const TODAY = '2026-12-07';
export const DANA = 'Dana Whitfield', MARCUS = 'Marcus Ortiz', PRIYA = 'Priya Shah';
