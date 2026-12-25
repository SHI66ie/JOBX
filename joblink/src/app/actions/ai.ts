"use server";

import {
  generateJobListing,
  screenCandidate,
  generateInterviewQuestions,
  enhanceCandidateBio,
  generateApplicationPitch,
  arrangeAndOptimizeCV,
  matchJobsToNiche,
  parseNicheSearch,
  analyzeJobFit,
  evaluateInterviewAnswer,
  rankJobApplicants,
  analyzeSalaryBenchmark,
  draftCandidateNote,
  auditJobInclusivity,
  chatWithCoPilot,
  type GenerateJobParams,
  type GeneratedJobResult,
  type CandidateScoreParams,
  type CandidateScreeningResult,
  type InterviewQuestionsParams,
  type InterviewQuestion,
  type EnhanceBioParams,
  type EnhancedBioResult,
  type TailorPitchParams,
  type TailoredPitchResult,
  type ArrangeCVParams,
  type ArrangedCVResult,
  type NicheMatchParams,
  type JobNicheMatch,
  type NicheSearchAnalysis,
  type JobFitParams,
  type JobFitAnalysis,
  type MockInterviewCritiqueParams,
  type MockInterviewCritique,
  type ApplicantForRanking,
  type RankedApplicant,
  type SalaryBenchmarkParams,
  type SalaryBenchmarkResult,
  type DraftNoteParams,
  type DraftedNoteResult,
  type InclusivityAuditParams,
  type InclusivityAuditResult,
  type CoPilotParams,
  type CoPilotResponse,
} from "@/lib/ai";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { generateAICVPdf, type CVPdfData } from "@/lib/cv-pdf";
import { logActivity, logAiUsage } from "@/lib/admin-events";
import { checkAiAccess, getPremiumStatus } from "@/lib/premium";
import { RESUME_BUCKET } from "@/lib/resumes";
import { isMissingColumnError, persistCandidateProfile, publicErrorMessage } from "@/lib/public-user";
import { mergeSkills } from "@/lib/profile";
import { revalidatePath } from "next/cache";

function getErrorMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!message) return fallback;
  if (/GEMINI_API_KEY|OPENAI_API_KEY|not configured/i.test(message)) {
    return "AI assistant is not configured on this server yet.";
  }
  if (/authentication failed|401|403/i.test(message)) {
    return "AI service credentials failed. Check the configured API key.";
  }
  if (/429|quota|rate limit/i.test(message)) {
    return "AI service is busy right now. Please try again in a moment.";
  }
  if (/timeout|aborted/i.test(message)) {
    return "AI request timed out. Please try again.";
  }
  return fallback;
}

async function requireAuthUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("You must be signed in to use AI assistant features.");
  }
  return user;
}

function userRoleOf(user: User | null): string | null {
  const role = user?.user_metadata?.role;
  return typeof role === "string" ? role : null;
}

/**
 * Runs one AI tool call, maps its error message, and records success, latency,
 * and failures for /admin/ai. Logging never blocks or breaks the user request.
 */
async function runAiAction<T>(
  tool: string,
  fallback: string,
  run: () => Promise<T>,
): Promise<{ data?: T; error?: string }> {
  const startedAt = Date.now();
  let user: User | null = null;
  try {
    user = await requireAuthUser();

    // Free candidate accounts have a daily AI cap. Premium is unlimited.
    // Employers and admins are not on the candidate Premium plan.
    const role = userRoleOf(user);
    if (role !== "admin" && role !== "employer") {
      const access = await checkAiAccess(user.id);
      if (!access.allowed) {
        const limitMessage = `You have used all ${access.limit} free AI actions for today. Upgrade to Premium for unlimited AI tools.`;
        await logAiUsage({
          userId: user.id,
          userEmail: user.email,
          userRole: role,
          tool,
          status: "error",
          durationMs: Date.now() - startedAt,
          errorMessage: limitMessage,
        });
        return { error: limitMessage };
      }
    }

    const data = await run();
    await logAiUsage({
      userId: user.id,
      userEmail: user.email,
      userRole: userRoleOf(user),
      tool,
      status: "success",
      durationMs: Date.now() - startedAt,
    });
    return { data };
  } catch (err: unknown) {
    const message = getErrorMessage(err, fallback);
    await logAiUsage({
      userId: user?.id,
      userEmail: user?.email,
      userRole: userRoleOf(user),
      tool,
      status: "error",
      durationMs: Date.now() - startedAt,
      errorMessage: message,
    });
    console.error(`AI ${tool} error:`, err);
    return { error: message };
  }
}

export async function actionGenerateJob(params: GenerateJobParams): Promise<{ data?: GeneratedJobResult; error?: string }> {
  return runAiAction("generate_job", "Failed to generate job posting", async () => {
    const cleanParams: GenerateJobParams = {
      title: params.title?.trim().slice(0, 120),
      type: params.type?.trim().slice(0, 50),
      notes: params.notes?.trim().slice(0, 2000),
      companyName: params.companyName?.trim().slice(0, 100),
    };
    return generateJobListing(cleanParams);
  });
}

export async function actionScreenCandidate(params: CandidateScoreParams): Promise<{ data?: CandidateScreeningResult; error?: string }> {
  return runAiAction("screen_candidate", "Failed to screen candidate", async () => {
    const cleanParams: CandidateScoreParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      jobDescription: params.jobDescription?.trim().slice(0, 4000),
      jobRequirements: params.jobRequirements?.trim().slice(0, 3000),
      candidateName: params.candidateName?.trim().slice(0, 100),
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      candidateBio: params.candidateBio?.trim().slice(0, 2000),
      candidateSkills: params.candidateSkills?.slice(0, 20).map((s) => s.trim().slice(0, 50)),
      coverLetter: params.coverLetter?.trim().slice(0, 2000),
    };
    return screenCandidate(cleanParams);
  });
}

export async function actionGenerateInterviewQuestions(params: InterviewQuestionsParams): Promise<{ data?: { questions: InterviewQuestion[] }; error?: string }> {
  return runAiAction("interview_questions", "Failed to generate interview questions", async () => {
    const cleanParams: InterviewQuestionsParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      jobRequirements: params.jobRequirements?.trim().slice(0, 3000),
      candidateName: params.candidateName?.trim().slice(0, 100),
      candidateSkills: params.candidateSkills?.slice(0, 20).map((s) => s.trim().slice(0, 50)),
      candidateBio: params.candidateBio?.trim().slice(0, 2000),
    };
    return generateInterviewQuestions(cleanParams);
  });
}

export async function actionEnhanceBio(params: EnhanceBioParams): Promise<{ data?: EnhancedBioResult; error?: string }> {
  return runAiAction("enhance_bio", "Failed to enhance bio", async () => {
    const cleanParams: EnhanceBioParams = {
      currentTitle: params.currentTitle?.trim().slice(0, 100),
      currentBio: params.currentBio?.trim().slice(0, 2000),
      skills: params.skills?.slice(0, 30).map((s) => s.trim().slice(0, 50)),
    };
    return enhanceCandidateBio(cleanParams);
  });
}

export async function actionTailorPitch(params: TailorPitchParams): Promise<{ data?: TailoredPitchResult; error?: string }> {
  return runAiAction("tailor_pitch", "Failed to generate pitch", async () => {
    const cleanParams: TailorPitchParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      companyName: params.companyName?.trim().slice(0, 100),
      jobDescription: params.jobDescription?.trim().slice(0, 4000),
      candidateName: params.candidateName?.trim().slice(0, 100),
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      candidateBio: params.candidateBio?.trim().slice(0, 2000),
      candidateSkills: params.candidateSkills?.slice(0, 20).map((s) => s.trim().slice(0, 50)),
      strategyTips: params.strategyTips?.slice(0, 5).map((s) => s.trim().slice(0, 300)).filter(Boolean),
      gapsToAddress: params.gapsToAddress?.slice(0, 5).map((s) => s.trim().slice(0, 300)).filter(Boolean),
    };
    return generateApplicationPitch(cleanParams);
  });
}

export async function actionArrangeCV(params: ArrangeCVParams): Promise<{ data?: ArrangedCVResult; error?: string }> {
  return runAiAction("arrange_cv", "Failed to arrange CV", async () => {
    const cleanParams: ArrangeCVParams = {
      rawCVText: params.rawCVText?.slice(0, 10000),
      currentTitle: params.currentTitle?.trim().slice(0, 100),
      currentBio: params.currentBio?.trim().slice(0, 3000),
      skills: params.skills?.slice(0, 40).map((s) => s.trim().slice(0, 50)),
      targetNiche: params.targetNiche?.trim().slice(0, 100),
    };
    return arrangeAndOptimizeCV(cleanParams);
  });
}

export async function actionMatchJobsToNiche(params: NicheMatchParams): Promise<{ data?: { matches: JobNicheMatch[] }; error?: string }> {
  return runAiAction("match_jobs", "Failed to match jobs to niche", async () => {
    const cleanParams: NicheMatchParams = {
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      candidateBio: params.candidateBio?.trim().slice(0, 3000),
      candidateSkills: params.candidateSkills?.slice(0, 30).map((s) => s.trim().slice(0, 50)),
      targetNiche: params.targetNiche?.trim().slice(0, 100),
      jobs: params.jobs.slice(0, 15).map((j) => ({
        id: j.id,
        title: j.title.slice(0, 100),
        company: j.company?.slice(0, 100),
        salary_range: j.salary_range?.slice(0, 50),
        type: j.type?.slice(0, 50),
        description: j.description?.slice(0, 1000),
        requirements: j.requirements?.slice(0, 1000),
      })),
    };
    return matchJobsToNiche(cleanParams);
  });
}

export async function actionParseNicheSearch(prompt: string): Promise<{ data?: NicheSearchAnalysis; error?: string }> {
  return runAiAction("niche_search", "Failed to analyze niche search query", async () => {
    const cleanPrompt = prompt.trim().slice(0, 300);
    return parseNicheSearch(cleanPrompt);
  });
}

export async function actionAnalyzeJobFit(params: JobFitParams): Promise<{ data?: JobFitAnalysis; error?: string }> {
  return runAiAction("analyze_job_fit", "Failed to analyze job fit", async () => {
    const cleanParams: JobFitParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      companyName: params.companyName?.trim().slice(0, 100),
      jobDescription: params.jobDescription?.slice(0, 4000),
      jobRequirements: params.jobRequirements?.slice(0, 3000),
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      candidateBio: params.candidateBio?.slice(0, 2000),
      candidateSkills: params.candidateSkills?.slice(0, 25).map((s) => s.trim().slice(0, 50)),
    };
    return analyzeJobFit(cleanParams);
  });
}

export async function actionEvaluateInterviewAnswer(
  params: MockInterviewCritiqueParams,
): Promise<{ data?: MockInterviewCritique; error?: string }> {
  return runAiAction("interview_answer", "Failed to critique interview answer", async () => {
    const cleanParams: MockInterviewCritiqueParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      question: params.question.trim().slice(0, 500),
      candidateAnswer: params.candidateAnswer.trim().slice(0, 3000),
    };
    return evaluateInterviewAnswer(cleanParams);
  });
}

export async function actionRankJobApplicants(params: {
  jobTitle: string;
  jobRequirements?: string;
  applicants: ApplicantForRanking[];
}): Promise<{ data?: { ranked: RankedApplicant[] }; error?: string }> {
  return runAiAction("rank_applicants", "Failed to rank job applicants", async () => {
    const cleanParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      jobRequirements: params.jobRequirements?.slice(0, 3000),
      applicants: params.applicants.slice(0, 20).map((a) => ({
        id: a.id,
        name: a.name.slice(0, 100),
        title: a.title?.slice(0, 100),
        skills: a.skills?.slice(0, 15),
        bio: a.bio?.slice(0, 1000),
        coverLetter: a.coverLetter?.slice(0, 1500),
      })),
    };
    return rankJobApplicants(cleanParams);
  });
}

/**
 * Generates a JOMP-watermarked PDF from AI CV data, uploads it to the user's private
 * storage folder, saves resume_url to their auth metadata and public profile row,
 * and returns a short-lived signed viewing URL.
 *
 * The watermark cannot be removed — subscribe tier will clear it in a future update.
 */

export async function actionAnalyzeSalary(params: SalaryBenchmarkParams): Promise<{ data?: SalaryBenchmarkResult; error?: string }> {
  return runAiAction("analyze_salary", "Failed to analyze salary benchmark", async () => {
    const cleanParams: SalaryBenchmarkParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      companyName: params.companyName?.trim().slice(0, 100),
      jobDescription: params.jobDescription?.slice(0, 3000),
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      candidateBio: params.candidateBio?.slice(0, 1500),
      candidateSkills: params.candidateSkills?.slice(0, 25).map((s) => s.trim().slice(0, 50)),
    };
    return analyzeSalaryBenchmark(cleanParams);
  });
}

export async function actionDraftCandidateNote(params: DraftNoteParams): Promise<{ data?: DraftedNoteResult; error?: string }> {
  return runAiAction("draft_note", "Failed to draft candidate note", async () => {
    const cleanParams: DraftNoteParams = {
      noteType: params.noteType,
      jobTitle: params.jobTitle.trim().slice(0, 120),
      companyName: params.companyName?.trim().slice(0, 100),
      candidateName: params.candidateName?.trim().slice(0, 100),
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      tone: params.tone,
    };
    return draftCandidateNote(cleanParams);
  });
}

export async function actionAuditJobInclusivity(params: InclusivityAuditParams): Promise<{ data?: InclusivityAuditResult; error?: string }> {
  return runAiAction("audit_inclusivity", "Failed to audit job posting", async () => {
    const cleanParams: InclusivityAuditParams = {
      jobTitle: params.jobTitle.trim().slice(0, 120),
      description: params.description?.slice(0, 4000),
      requirements: params.requirements?.slice(0, 3000),
    };
    return auditJobInclusivity(cleanParams);
  });
}

export async function actionChatCoPilot(params: CoPilotParams): Promise<{ data?: CoPilotResponse; error?: string }> {
  return runAiAction("copilot_chat", "Failed to get Co-Pilot response", async () => {
    const cleanMessages = (params.messages || []).slice(-10).map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(m.content || "").slice(0, 1500),
    }));
    const cleanParams: CoPilotParams = {
      messages: cleanMessages,
      candidateName: params.candidateName?.trim().slice(0, 100),
      candidateTitle: params.candidateTitle?.trim().slice(0, 100),
      candidateBio: params.candidateBio?.slice(0, 2000),
      candidateSkills: params.candidateSkills?.slice(0, 25).map((s) => s.trim().slice(0, 50)),
      hasResume: Boolean(params.hasResume),
      ignoreProfile: Boolean(params.ignoreProfile),
      userRole: params.userRole,
      currentPage: params.currentPage?.trim().slice(0, 100),
    };
    return chatWithCoPilot(cleanParams);
  });
}

export async function actionSaveAICV(params: {
  cvData: CVPdfData;
  profileUpdate: {
    firstName: string;
    lastName: string;
    title: string;
    bio: string;
    skills: string[];
  };
}): Promise<{ error?: string; resumePath?: string; viewUrl?: string | null }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { error: "Please sign in again." };
    }

    // 1. Premium accounts get a clean PDF. Free accounts get the JOMP watermark.
    const premium = await getPremiumStatus(user.id);
    const pdfBytes = generateAICVPdf({ ...params.cvData, watermark: !premium.active });

    // 2. Upload to the private resumes bucket
    const fileName = `ai-cv-${Date.now()}.pdf`;
    const objectPath = `${user.id}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from(RESUME_BUCKET)
      .upload(objectPath, pdfBytes, {
        contentType: "application/pdf",
        cacheControl: "3600",
        upsert: true,
      });

    if (uploadError) {
      console.error("AI CV upload failed:", uploadError.message);
      return { error: "Failed to save AI-generated CV. Please try again." };
    }

    // 3. Persist profile fields on public.users (not user_metadata) to keep the JWT cookie small.
    const first_name = params.profileUpdate.firstName.trim().slice(0, 60);
    const last_name = params.profileUpdate.lastName.trim().slice(0, 60);
    const title = params.profileUpdate.title.trim().slice(0, 100);
    const bio = params.profileUpdate.bio.trim().slice(0, 600);
    const skills = mergeSkills(params.profileUpdate.skills).slice(0, 30);
    const resume_url = objectPath;

    const { error: profileError } = await persistCandidateProfile(
      supabase,
      user,
      { first_name, last_name, bio, title, skills, resume_url },
      { first_name, last_name },
    );
    if (profileError) {
      return { error: profileError };
    }

    // 4. Store the structured CV JSON on the users row, not in user_metadata:
    //    metadata ships inside the session JWT and bloats the session cookie.
    const { error: cvError } = await supabase
      .from("users")
      .update({ cv_data: params.cvData })
      .eq("id", user.id);
    if (cvError) {
      if (!isMissingColumnError(cvError)) {
        return { error: publicErrorMessage(cvError, "Could not save CV data. Please try again.", "profile") };
      }
      // cv_data column not migrated yet — keep the old behaviour so the CV isn't lost.
      console.warn("Could not persist cv_data on users row:", cvError.message);
      const { error: fallbackAuthError } = await supabase.auth.updateUser({
        data: { saved_cv_data: params.cvData },
      });
      if (fallbackAuthError) {
        return { error: fallbackAuthError.message };
      }
    } else if (user.user_metadata?.saved_cv_data != null) {
      await supabase.auth.updateUser({ data: { saved_cv_data: null } });
    }

    // 5. Sign a short-lived URL for immediate preview/download
    const { data: signedData } = await supabase.storage
      .from(RESUME_BUCKET)
      .createSignedUrls([objectPath], 3600);
    const viewUrl = signedData?.[0]?.signedUrl ?? null;

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      userRole: userRoleOf(user),
      eventType: "cv_saved",
      description: "Saved an AI-assisted CV",
      metadata: { resume_path: objectPath },
    });

    revalidatePath("/dashboard", "layout");
    return { resumePath: objectPath, viewUrl };
  } catch (err: unknown) {
    console.error("Save AI CV Error:", err);
    return { error: getErrorMessage(err, "Failed to save AI-generated CV") };
  }
}

/**
 * Loads the user's latest structured CV JSON (if any)
 */
export async function actionLoadSavedCV(): Promise<{ data?: CVPdfData | null; error?: string }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { error: "Please sign in again." };
    }

    // Prefer the users row; fall back to the legacy metadata copy so CVs saved
    // before the migration still load.
    const { data: row, error: cvLoadError } = await supabase
      .from("users")
      .select("cv_data")
      .eq("id", user.id)
      .maybeSingle();
    if (cvLoadError && !isMissingColumnError(cvLoadError)) {
      console.warn("Could not load cv_data from users row:", cvLoadError.message);
    }
    const saved =
      (row?.cv_data as CVPdfData) || (user.user_metadata?.saved_cv_data as CVPdfData) || null;
    return { data: saved };
  } catch (err: unknown) {
    return { error: getErrorMessage(err, "Failed to load CV data") };
  }
}



