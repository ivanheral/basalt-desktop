import { create } from "zustand";
import { createConfigSlice } from "./configSlice";
import { createProfileSlice } from "./profileSlice";
import { createServerSlice } from "./serverSlice";
import type { BasaltStore } from "./storeTypes";
import { createUpdaterSlice } from "./updaterSlice";
import { createWizardSlice } from "./wizardSlice";

export type { BasaltStore, ToastMessage } from "./storeTypes";

/** Store global de Basalt Desktop compuesto por slices (config, profiles, server, wizard, updater). */
export const useBasaltStore = create<BasaltStore>()((...args) => ({
  ...createConfigSlice(...args),
  ...createProfileSlice(...args),
  ...createServerSlice(...args),
  ...createWizardSlice(...args),
  ...createUpdaterSlice(...args),
}));
