// Wire-format types for /api/chat. Keep in sync with policy_db_reference.md section 3.

export type Role = "student" | "hdr" | "staff";

// UI label to API value: the backend calls the Researcher role "hdr".
export const ROLE_LABELS: Record<Role, string> = {
  student: "Student",
  staff: "Staff",
  hdr: "Researcher",
};

export const ROLES: Role[] = ["student", "staff", "hdr"];

export interface ChatTurn {
  query: string;
  answer: string;
  // Only the last entry's ids are read server-side, where they drive reuse mode.
  citation_ids?: string[];
}

export interface ChatRequest {
  query: string;
  role?: Role | null;
  history: ChatTurn[];
}

export interface Citation {
  id: string;
  label: string;
  snippet: string;
  url: string;
}

export interface ChatResponse {
  text: string;
  citations: Citation[];
  escalation: boolean;
  escalation_reason: string | null;
}

// The 500 response body. `detail` is already written for a user, so show it as-is.
export interface ApiErrorBody {
  detail: string;
}
