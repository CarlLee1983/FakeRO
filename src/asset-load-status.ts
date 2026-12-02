export type AssetLoadStatus =
  | { readonly type: "loading"; readonly progress?: number }
  | { readonly type: "failed" }
  | { readonly type: "ready" };
