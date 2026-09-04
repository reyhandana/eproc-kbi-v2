/**
 * Leaflet + heatmap + markercluster: set L global dulu agar plugin UMD menempel.
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';

/** Ekspos L ke global untuk plugin UMD. */
globalThis.L = L;

await import('leaflet.heat');
await import('leaflet.markercluster');

export { L };
export default L;
