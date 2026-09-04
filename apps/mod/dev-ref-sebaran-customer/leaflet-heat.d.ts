/**
 * Deklarasi tipe minimal untuk leaflet.heat (plugin Leaflet).
 */
import 'leaflet';

declare module 'leaflet' {
  interface HeatLatLngTuple extends Array<number> {
    0: number;
    1: number;
    2?: number;
  }

  interface HeatMapOptions {
    minOpacity?: number;
    maxZoom?: number;
    max?: number;
    radius?: number;
    blur?: number;
    gradient?: Record<number, string>;
  }

  interface HeatLayer extends Layer {
    setLatLngs(latlngs: HeatLatLngTuple[]): this;
    addLatLng(latlng: HeatLatLngTuple): this;
  }

  function heatLayer(latlngs: HeatLatLngTuple[], options?: HeatMapOptions): HeatLayer;
}

declare module 'leaflet.heat';
