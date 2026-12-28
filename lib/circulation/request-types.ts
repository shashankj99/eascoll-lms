export const staffRequestsPath = "/workspace/library/requests";
export const myRequestsPath = "/workspace/loans/requests";

export type RequestAction =
  | "hold" | "renew" | "cancel-hold" | "cancel-renewal"
  | "ready" | "close-hold" | "approve" | "decline";

export type RequestState = { message: string; success: boolean };
