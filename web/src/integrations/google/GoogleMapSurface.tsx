import { useEffect, useRef, useState } from "react";
import type { MapSurfaceProps } from "../../map/map-surface";
import {
  NCU_CENTER,
  loadGoogleMapsApi,
  syncMapMarkers,
  type GoogleMapInstance,
  type GoogleMapsApi,
  type GoogleMarkerInstance,
} from "./google-map-controller";

export function GoogleMapSurface({ markers, selectedId, onSelect }: MapSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const mapsApiRef = useRef<GoogleMapsApi | null>(null);
  const markersRef = useRef(new Map<string, GoogleMarkerInstance>());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? "";
    if (!apiKey.trim()) {
      setStatus("error");
      setErrorMessage("未設定 Google Maps 金鑰，請改由下方清單選擇店家。");
      return;
    }

    let cancelled = false;
    loadGoogleMapsApi(apiKey)
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        mapsApiRef.current = maps;
        mapRef.current = new maps.Map(containerRef.current, {
          center: NCU_CENTER,
          zoom: 16,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setStatus("error");
        setErrorMessage("Google 地圖暫時無法載入，仍可從下方清單選擇店家。");
      });

    return () => {
      cancelled = true;
      for (const instance of markersRef.current.values()) {
        instance.setMap(null);
      }
      markersRef.current.clear();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (status !== "ready" || !mapsApiRef.current || !mapRef.current) return;
    syncMapMarkers({
      maps: mapsApiRef.current,
      map: mapRef.current,
      registry: markersRef.current,
      markers,
      selectedId,
      onSelect: (id) => onSelectRef.current(id),
    });
  }, [status, markers, selectedId]);

  if (status === "error") {
    return (
      <div className="fixture-map" role="region" aria-label="店家清單備援模式">
        <p role="status">{errorMessage}</p>
        <div>
          {markers.map((marker) => (
            <button
              key={marker.id}
              type="button"
              aria-pressed={selectedId === marker.id}
              onClick={() => onSelect(marker.id)}
            >
              {marker.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="fixture-map" aria-label="Google 店家地圖">
      <div ref={containerRef} style={{ width: "100%", height: "100%", minHeight: "260px" }} />
    </div>
  );
}