import { create } from "zustand";
import { createConfigSlice } from "./configSlice";
import { createProfileSlice } from "./profileSlice";
import { createServerSlice } from "./serverSlice";
import type { BasaltStore } from "./storeTypes";

export type { BasaltStore, ToastMessage } from "./storeTypes";

/** Store global de Basalt GUI compuesto por slices (config, profiles, server). */
export const useBasaltStore = create<BasaltStore>()((...args) => ({
  ...createConfigSlice(...args),
  ...createProfileSlice(...args),
  ...createServerSlice(...args),
}));
