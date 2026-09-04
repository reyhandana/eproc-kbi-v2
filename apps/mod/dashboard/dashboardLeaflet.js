/**
 * Leaflet heat plugin memakai UMD dan membutuhkan instance L pada global.
 * Dynamic import tetap di level modul agar plugin dimuat setelah global disiapkan.
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** Instance Leaflet yang ditempel ke global untuk kompatibilitas plugin heatmap. */
globalThis.L = L;

await import('leaflet.heat');

export default L;
