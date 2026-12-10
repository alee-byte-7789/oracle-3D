import { useSyncExternalStore } from "react";
import { savedPlaces } from "./saved";

/** Live list of the user's saved places. */
export function useSavedPlaces() {
  return useSyncExternalStore(savedPlaces.subscribe, savedPlaces.all);
}
