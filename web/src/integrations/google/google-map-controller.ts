export type MapMarkerItem = {
  id: string;
  label: string;
  position: { lat: number; lng: number };
};

export type GoogleMarkerInstance = {
  setMap(map: GoogleMapInstance | null): void;
  setPosition(position: { lat: number; lng: number }): void;
  setTitle(title: string): void;
  setZIndex?(zIndex: number): void;
  addListener(eventName: string, handler: () => void): void;
};

export type GoogleMapInstance = {
  panTo?(position: { lat: number; lng: number }): void;
};

export type GoogleMapsApi = {
  Map: new (
    container: HTMLElement,
    options: {
      center: { lat: number; lng: number };
      zoom: number;
      mapTypeControl?: boolean;
      streetViewControl?: boolean;
      fullscreenControl?: boolean;
    },
  ) => GoogleMapInstance;
  Marker: new (options: {
    map: GoogleMapInstance;
    position: { lat: number; lng: number };
    title: string;
    zIndex?: number;
  }) => GoogleMarkerInstance;
};

export const NCU_CENTER = { lat: 24.9681, lng: 121.1954 };

export function buildMapsScriptUrl(apiKey: string): string {
  const key = apiKey.trim();
  if (!key) {
    throw new Error("Missing VITE_GOOGLE_MAPS_API_KEY");
  }
  const params = new URLSearchParams({
    key,
    v: "weekly",
    language: "zh-TW",
    region: "TW",
  });
  return `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
}

export function syncMapMarkers(params: {
  maps: GoogleMapsApi;
  map: GoogleMapInstance;
  registry: Map<string, GoogleMarkerInstance>;
  markers: ReadonlyArray<MapMarkerItem>;
  selectedId: string | null;
  onSelect: (restaurantId: string) => void;
}): void {
  const { maps, map, registry, markers, selectedId, onSelect } = params;
  const nextIds = new Set(markers.map((m) => m.id));

  for (const [id, instance] of registry.entries()) {
    if (!nextIds.has(id)) {
      instance.setMap(null);
      registry.delete(id);
    }
  }

  for (const item of markers) {
    const isSelected = item.id === selectedId;
    const existing = registry.get(item.id);
    if (existing) {
      existing.setPosition(item.position);
      existing.setTitle(item.label);
      existing.setZIndex?.(isSelected ? 100 : 1);
    } else {
      const marker = new maps.Marker({
        map,
        position: item.position,
        title: item.label,
        zIndex: isSelected ? 100 : 1,
      });
      marker.addListener("click", () => onSelect(item.id));
      registry.set(item.id, marker);
    }
  }

  if (selectedId) {
    const selected = markers.find((m) => m.id === selectedId);
    if (selected) {
      map.panTo?.(selected.position);
    }
  }
}

let pendingLoad: Promise<GoogleMapsApi> | null = null;

export function loadGoogleMapsApi(apiKey: string): Promise<GoogleMapsApi> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Google Maps requires a browser environment"));
  }

  const win = window as unknown as { google?: { maps?: GoogleMapsApi } };
  if (win.google?.maps) {
    return Promise.resolve(win.google.maps);
  }

  if (pendingLoad) {
    return pendingLoad;
  }

  let scriptUrl: string;
  try {
    scriptUrl = buildMapsScriptUrl(apiKey);
  } catch (err) {
    return Promise.reject(err);
  }

  pendingLoad = new Promise<GoogleMapsApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (win.google?.maps) {
        resolve(win.google.maps);
      } else {
        pendingLoad = null;
        reject(new Error("Google Maps SDK loaded without google.maps"));
      }
    };
    script.onerror = () => {
      pendingLoad = null;
      reject(new Error("Failed to load Google Maps JavaScript API"));
    };
    document.head.appendChild(script);
  });

  return pendingLoad;
}