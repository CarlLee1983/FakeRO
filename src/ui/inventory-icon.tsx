import frames from "../../assets/art/ui/inventory-icons.json";

const atlasUrl = new URL("../../assets/art/ui/inventory-icons.png", import.meta.url).href;

export function InventoryIcon({ id }: { id: string }) {
  const frame = Object.hasOwn(frames, id) ? frames[id as keyof typeof frames] : undefined;
  if (!frame) return <span class="inventory-icon inventory-icon-fallback" aria-hidden="true" />;
  return (
    <span
      class="inventory-icon"
      aria-hidden="true"
      style={{
        backgroundImage: `url(${atlasUrl})`,
        backgroundPosition: `-${frame[0]}px -${frame[1]}px`,
      }}
    />
  );
}
