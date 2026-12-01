declare const idBrand: unique symbol;
type Id<Kind extends string> = string & { readonly [idBrand]: Kind };

export const meadow = {
  id: "windmill-meadow" as Id<"hunting-ground">,
  name: "風車草原",
  monsters: [
    { id: "grass-rat" as Id<"monster">, name: "草鼠" },
    { id: "thorn-bee" as Id<"monster">, name: "刺蜂" },
  ],
  materials: [
    { id: "rat-tail" as Id<"material">, name: "鼠尾" },
    { id: "bee-stinger" as Id<"material">, name: "蜂針" },
  ],
} as const;
