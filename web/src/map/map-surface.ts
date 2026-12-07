export type MapSurfaceProps = {
  markers: ReadonlyArray<{ id: string; label: string; position: { lat: number; lng: number } }>;
  selectedId: string | null;
  onSelect: (restaurantId: string) => void;
};
