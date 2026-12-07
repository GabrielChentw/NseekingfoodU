import type { MapSurfaceProps } from "./map-surface";

export function FixtureMapSurface({ markers, selectedId, onSelect }: MapSurfaceProps) {
  return <div className="fixture-map" aria-label="店家位置示意">
    <span className="campus">國立中央大學</span>
    <span className="map-caption">位置示意</span>
    {markers.map(marker => {
      const left = Math.min(82, Math.max(16, 18 + (marker.position.lng - 121.19) * 8200));
      const top = Math.min(82, Math.max(15, 75 - (marker.position.lat - 24.965) * 9000));
      return <button key={marker.id} type="button" className="map-pin" style={{ left: left + "%", top: top + "%" }}
        aria-pressed={selectedId === marker.id} aria-label={"地圖上查看" + marker.label} title={marker.label}
        onClick={() => onSelect(marker.id)}><span aria-hidden="true" /></button>;
    })}
  </div>;
}
