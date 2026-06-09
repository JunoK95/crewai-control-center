import { create } from "zustand";
import { api } from "../lib/api";
import type { Crew } from "../lib/types";

// Holds the list of crews persisted in the DB, shared between the sidebar and
// the save flow so the list refreshes immediately after a save/delete.
interface SavedCrewsState {
  crews: Crew[];
  loading: boolean;
  refresh: () => Promise<void>;
}

export const useSavedCrews = create<SavedCrewsState>((set) => ({
  crews: [],
  loading: false,
  refresh: async () => {
    set({ loading: true });
    try {
      set({ crews: await api.listCrews() });
    } catch {
      /* backend may be down; sidebar shows empty */
    } finally {
      set({ loading: false });
    }
  },
}));
