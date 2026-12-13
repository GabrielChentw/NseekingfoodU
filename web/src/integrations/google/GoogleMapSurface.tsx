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
import "./google-map.css";

export function GoogleMapSurface({ markers, selectedId, onSelect, onReadyChange }: MapSurfaceProps & {
  onReadyChange: (ready: boolean) => void;
}) {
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
    const mapsWindow = window as Window & { gm_authFailure?: () => void };
    const previousAuthFailure = mapsWindow.gm_authFailure;
    const registry = markersRef.current;
    const clearMap = () => {
      for (const instance of registry.values()) instance.setMap(null);
      registry.clear();
      mapRef.current = null;
      mapsApiRef.current = null;
    };
    const fail = () => {
      if (cancelled) return;
      cancelled = true;
      clearMap();
      setStatus("error");
      setErrorMessage("Google 地圖暫時無法載入，仍可從下方清單選擇店家。");
      onReadyChange(false);
    };
    const onAuthFailure = () => {
      fail();
      previousAuthFailure?.();
    };
    mapsWindow.gm_authFailure = onAuthFailure;

    loadGoogleMapsApi(apiKey)
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        const map = new maps.Map(containerRef.current, {
          center: NCU_CENTER,
          zoom: 16,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        if (cancelled) return;
        mapsApiRef.current = maps;
        mapRef.current = map;
        setStatus("ready");
        onReadyChange(true);
      })
      .catch(fail);

    return () => {
      cancelled = true;
      clearMap();
      if (mapsWindow.gm_authFailure === onAuthFailure) mapsWindow.gm_authFailure = previousAuthFailure;
    };
  }, [onReadyChange]);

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
    return <p className="notice" role="status">{errorMessage}</p>;
  }

  return (
    <div className="google-map" role="region" aria-label="Google 店家地圖">
      <div ref={containerRef} className="google-map-canvas" />
      {status === "loading" && <p className="google-map-loading" role="status">載入 Google 地圖…</p>}
    </div>
  );
}
