import { createAdminClient } from "@/utils/supabase/admin";

export const AI_TOOL_LABELS: Record<string, string> = {
  generate_job: "Job description writer",
  screen_candidate: "Candidate screening",
  interview_questions: "Interview question generator",
  enhance_bio: "Profile bio enhancer",
  tailor_pitch: "Application pitch writer",
  arrange_cv: "AI CV arranger",
  match_jobs: "AI job matcher",
  niche_search: "AI job search parser",
  analyze_job_fit: "Job fit analyzer",
  interview_answer: "Mock interview coach",
  rank_applicants: "Applicant ranker",
  analyze_salary: "Salary advisor",
  draft_note: "Candidate note drafter",
  audit_inclusivity: "Job inclusivity audit",
  copilot_chat: "Career co-pilot chat",
};

export function aiToolLabel(tool: string): string {
  return AI_TOOL_LABELS[tool] ?? tool.replace(/_/g, " ");
}

export function activeAiModel(): string | null {
  if (process.env.OPENAI_API_KEY) {
    return process.env.OPENAI_MODEL || "gpt-4o-mini";
  }
  if (process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  }
  return null;
}

function canWriteAnalytics(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .* does not exist/i.test(error.message ?? "") ||
    /could not find the table/i.test(error.message ?? "")
  );
}

export type ActivityInput = {
  userId?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  eventType: string;
  description: string;
  metadata?: Record<string, unknown>;
  sourceKey?: string | null;
};

/** Writes one row to public.activity_events. Never throws into the user action. */
export async function logActivity(input: ActivityInput): Promise<void> {
  if (!canWriteAnalytics()) return;

  try {
    const admin = await createAdminClient();
    const { error } = await admin.from("activity_events").insert({
      actor_user_id: input.userId ?? null,
      actor_email: input.userEmail?.trim().toLowerCase() || null,
      actor_role: input.userRole ?? null,
      event_type: input.eventType,
      description: input.description.slice(0, 500),
      metadata: input.metadata ?? {},
      source_key: input.sourceKey ?? null,
    });
    if (error && !isMissingTable(error) && error.code !== "23505") {
      console.warn("Activity log write failed:", error.message);
    }
  } catch (err) {
    console.warn("Activity log write failed:", err instanceof Error ? err.message : err);
  }
}

export type AiUsageInput = {
  userId?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  tool: string;
  status: "success" | "error";
  durationMs: number;
  errorMessage?: string | null;
};

/** Writes one AI call result and a linked activity row. Never throws into the user action. */
export async function logAiUsage(input: AiUsageInput): Promise<void> {
  if (!canWriteAnalytics()) return;

  const durationMs = Math.max(0, Math.round(input.durationMs));
  const errorMessage = input.errorMessage ? input.errorMessage.slice(0, 500) : null;
  const label = aiToolLabel(input.tool);
  const model = activeAiModel();

  try {
    const admin = await createAdminClient();
    const { error } = await admin.from("ai_usage_logs").insert({
      user_id: input.userId ?? null,
      user_email: input.userEmail?.trim().toLowerCase() || null,
      user_role: input.userRole ?? null,
      tool: input.tool,
      model,
      status: input.status,
      duration_ms: durationMs,
      error_message: errorMessage,
    });
    if (error && !isMissingTable(error)) {
      console.warn("AI usage log write failed:", error.message);
    }
  } catch (err) {
    console.warn("AI usage log write failed:", err instanceof Error ? err.message : err);
  }

  await logActivity({
    userId: input.userId,
    userEmail: input.userEmail,
    userRole: input.userRole,
    eventType: "ai_tool_used",
    description:
      input.status === "success"
        ? `Used AI tool: ${label}`
        : `AI tool failed: ${label}${errorMessage ? ` (${errorMessage})` : ""}`,
    metadata: {
      tool: input.tool,
      status: input.status,
      duration_ms: durationMs,
      model,
    },
  });
}
