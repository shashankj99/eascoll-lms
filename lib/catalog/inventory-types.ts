export const inventoryStates = {
  available: "Available",
  on_loan: "On loan",
  lost: "Lost",
  damaged: "Damaged",
  under_repair: "Under repair",
  withdrawn: "Withdrawn",
} as const;

export const editableCopyStates = ["available", "lost", "damaged", "withdrawn"] as const;
export type CopyState = keyof typeof inventoryStates;
export type EditableCopyState = (typeof editableCopyStates)[number];
