import { describe, expect, it, vi } from "vitest";
import {
  buildMapsScriptUrl,
  syncMapMarkers,
  type GoogleMapInstance,
  type GoogleMapsApi,
  type GoogleMarkerInstance,
} from "../../web/src/integrations/google/google-map-controller";

describe("GoogleMapSurface controller", () => {
  it("builds zh-TW Maps JS URL and rejects empty API keys", () => {
    expect(() => buildMapsScriptUrl("  ")).toThrow(/VITE_GOOGLE_MAPS_API_KEY/);
    const url = buildMapsScriptUrl("fake-maps-key");
    expect(url).toContain("key=fake-maps-key");
    expect(url).toContain("language=zh-TW");
    expect(url).toContain("region=TW");
  });

  it("creates markers, forwards click selection, highlights selectedId, and cleans up removed markers", () => {
    const clickHandlers = new Map<string, () => void>();
    const created: Array<{ title: string; zIndex?: number; setMap: ReturnType<typeof vi.fn>; setZIndex: ReturnType<typeof vi.fn> }> = [];

    const maps: GoogleMapsApi = {
      Map: vi.fn() as unknown as GoogleMapsApi["Map"],
      Marker: vi.fn((opts) => {
        const setMap = vi.fn();
        const setZIndex = vi.fn();
        const instance: GoogleMarkerInstance = {
          setMap,
          setPosition: vi.fn(),
          setTitle: vi.fn(),
          setZIndex,
          addListener: vi.fn((event, handler) => {
            if (event === "click") clickHandlers.set(opts.title, handler);
          }),
        };
        created.push({ title: opts.title, zIndex: opts.zIndex, setMap, setZIndex });
        return instance;
      }) as unknown as GoogleMapsApi["Marker"],
    };

    const panTo = vi.fn();
    const map: GoogleMapInstance = { panTo };
    const registry = new Map<string, GoogleMarkerInstance>();
    const onSelect = vi.fn();

    syncMapMarkers({
      maps,
      map,
      registry,
      markers: [
        { id: "r1", label: "紅樓牛肉麵", position: { lat: 24.97, lng: 121.193 } },
        { id: "r2", label: "粥王", position: { lat: 24.967, lng: 121.196 } },
      ],
      selectedId: "r2",
      onSelect,
    });

    expect(registry.size).toBe(2);
    expect(panTo).toHaveBeenCalledWith({ lat: 24.967, lng: 121.196 });

    // Simulate clicking marker r1
    clickHandlers.get("紅樓牛肉麵")?.();
    expect(onSelect).toHaveBeenCalledWith("r1");

    // Update markers: remove r2, select r1
    syncMapMarkers({
      maps,
      map,
      registry,
      markers: [{ id: "r1", label: "紅樓牛肉麵", position: { lat: 24.97, lng: 121.193 } }],
      selectedId: "r1",
      onSelect,
    });

    expect(registry.size).toBe(1);
    expect(created[1]?.setMap).toHaveBeenCalledWith(null);
    expect(created[0]?.setZIndex).toHaveBeenCalledWith(100);
  });
});