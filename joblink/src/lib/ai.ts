import OpenAI from "openai";

function getOpenAIClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  return new OpenAI({ apiKey });
}

export const AI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

/** Check if either Gemini or OpenAI API credentials are ready */
export function isAIConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
}

const GEMINI_MODELS = Array.from(
  new Set([
    process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
  ]),
);

/** Extracts a valid JSON string from a model response, stripping prose or markdown fences. */
export function extractJsonText(raw: string): string {
  const trimmed = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    JSON.parse(trimmed);
    return trimmed;
  } catch {
    const startObj = trimmed.indexOf("{");
    const endObj = trimmed.lastIndexOf("}");
    if (startObj !== -1 && endObj > startObj) {
      const slice = trimmed.slice(startObj, endObj + 1);
      JSON.parse(slice);
      return slice;
    }
    throw new Error("AI returned invalid JSON");
  }
}

/** Low-level Gemini caller with multi-model failover & transient retry */
async function callGemini(opts: {
  systemPrompt?: string;
  userPrompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");

  let lastError: Error | null = null;

  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: opts.userPrompt }] }],
      generationConfig: {
        temperature: opts.temperature ?? 0.4,
        maxOutputTokens: opts.maxOutputTokens ?? 2048,
        responseMimeType: opts.jsonMode ? "application/json" : "text/plain",
      },
    };

    if (opts.systemPrompt) {
      body.systemInstruction = { parts: [{ text: opts.systemPrompt }] };
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(25000),
        });

        if (res.ok) {
          const data = await res.json();
          const candidate = data?.candidates?.[0];
          const text = (candidate?.content?.parts ?? [])
            .map((part: { text?: string }) => part?.text ?? "")
            .join("")
            .trim();
          if (text) return text;

          const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || "empty response";
          lastError = new Error(`Gemini ${model} returned ${reason}`);
          break;
        }

        const errorText = await res.text();
        const status = res.status;

        if (status === 401 || status === 403) {
          throw new Error(`Gemini API authentication failed (${status}). Check GEMINI_API_KEY.`);
        }

        if (status === 429 || status >= 500) {
          lastError = new Error(`Gemini API ${model} (${status}): ${errorText}`);
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          break;
        }

        // 400 / 404 on this model: move straight to the next model without retrying.
        lastError = new Error(`Gemini API ${model} (${status}): ${errorText}`);
        break;
      } catch (err: unknown) {
        const error = err instanceof Error ? err : new Error(String(err));
        if (/authentication failed/i.test(error.message)) {
          throw error;
        }
        lastError = error;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
      }
    }
  }

  throw lastError || new Error("All Gemini models failed to respond");
}

/** Low-level OpenAI caller */
async function callOpenAI(opts: {
  systemPrompt?: string;
  userPrompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  const openai = getOpenAIClient();
  if (!openai) throw new Error("OPENAI_API_KEY is not configured");

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
  if (opts.systemPrompt) {
    messages.push({ role: "system", content: opts.systemPrompt });
  }
  messages.push({ role: "user", content: opts.userPrompt });

  const res = await openai.chat.completions.create({
    model: AI_MODEL,
    messages,
    temperature: opts.temperature ?? 0.5,
    max_tokens: opts.maxOutputTokens ?? 2048,
    ...(opts.jsonMode ? { response_format: { type: "json_object" } } : {}),
  });

  const content = res.choices[0]?.message?.content;
  if (!content) throw new Error("Empty response from OpenAI");
  return content;
}

/** Unified text/JSON AI dispatcher */
export async function askAI(opts: {
  systemPrompt?: string;
  userPrompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return await callOpenAI(opts);
    } catch (err) {
      console.warn("OpenAI call failed, trying Gemini if configured:", err);
      if (process.env.GEMINI_API_KEY) {
        return await callGemini(opts);
      }
      throw err;
    }
  }

  if (process.env.GEMINI_API_KEY) {
    return await callGemini(opts);
  }

  throw new Error("AI is not configured on this server (missing OPENAI_API_KEY or GEMINI_API_KEY).");
}

/** Strict JSON helper that parses AI responses and surfaces real failures. */
export async function askAIJson<T>(opts: {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<T> {
  const raw = await askAI({ ...opts, jsonMode: true });
  const jsonText = extractJsonText(raw);
  return JSON.parse(jsonText) as T;
}

// =========================================================================
// 1. JOB POSTING GENERATOR (Employer)
// =========================================================================

export type GenerateJobParams = {
  title?: string;
  type?: string;
  notes?: string;
  companyName?: string;
};

export type GeneratedJobResult = {
  title: string;
  type: string;
  salary_range: string;
  description: string;
  requirements: string;
  skills: string[];
};

export async function generateJobListing(params: GenerateJobParams): Promise<GeneratedJobResult> {
  const roleTitle = params.title?.trim() || "Remote Software Engineer";
  const prompt = `You are an expert tech recruiter and hiring consultant for a modern remote jobs platform called JOMP.
Create a comprehensive, engaging, and realistic job posting based on the employer's draft input:

Title hint: "${roleTitle}"
Job Type: "${params.type || "full-time"}"
Company: "${params.companyName || "Our Company"}"
Extra Notes / requirements from employer: "${params.notes || "Create a modern, high quality posting"}"

Respond ONLY with a valid JSON object with the following fields:
{
  "title": "A crisp, industry standard job title",
  "type": "full-time" | "part-time" | "contract" | "internship" | "temporary",
  "salary_range": "e.g. $3,000 – $4,500 / month or $80,000 – $110,000 / year",
  "description": "Engaging job description formatted in clean HTML (<p>, <h3>, <ul>, <li>) covering role overview, responsibilities, and team collaboration",
  "requirements": "Bulleted list starting with • of realistic qualifications, technical skills, and experience",
  "skills": ["Array", "of", "5-8", "key", "skill", "tags"]
}`;

  return askAIJson<GeneratedJobResult>({
    systemPrompt: "You are a professional HR and recruitment AI assistant that outputs strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.7,
  });
}

// =========================================================================
// 2. CANDIDATE SCREENING (Employer)
// =========================================================================

export type CandidateScoreParams = {
  jobTitle: string;
  jobDescription?: string;
  jobRequirements?: string;
  candidateName?: string;
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
  coverLetter?: string;
};

export type CandidateScreeningResult = {
  score: number; // 0 to 100
  grade: "Strong Match" | "Good Match" | "Moderate Match" | "Low Match";
  summary: string;
  strengths: string[];
  gaps: string[];
  recommendation: "Shortlist for Interview" | "Hold for Review" | "Decline";
};

export async function screenCandidate(params: CandidateScoreParams): Promise<CandidateScreeningResult> {
  const candidateSkills = params.candidateSkills || [];
  const prompt = `Analyze this candidate's application against the job requirements and provide a fair, objective screening evaluation.

JOB DETAILS:
Title: ${params.jobTitle}
Description: ${params.jobDescription || "Not provided"}
Requirements: ${params.jobRequirements || "Not provided"}

CANDIDATE DETAILS:
Name: ${params.candidateName || "Candidate"}
Professional Title: ${params.candidateTitle || "Not specified"}
Bio: ${params.candidateBio || "Not provided"}
Skills: ${candidateSkills.join(", ") || "None listed"}
Cover Letter / Note: ${params.coverLetter || "None provided"}

Respond ONLY with a valid JSON object:
{
  "score": integer between 0 and 100,
  "grade": "Strong Match" | "Good Match" | "Moderate Match" | "Low Match",
  "summary": "2-3 sentences summarizing the fit and potential value of this candidate",
  "strengths": ["bullet point 1", "bullet point 2", "bullet point 3"],
  "gaps": ["potential gap or area to probe in interview 1", "potential gap 2"],
  "recommendation": "Shortlist for Interview" | "Hold for Review" | "Decline"
}`;

  return askAIJson<CandidateScreeningResult>({
    systemPrompt: "You are an objective, experienced tech recruiter assistant that outputs strict JSON.",
    userPrompt: prompt,
    temperature: 0.4,
  });
}

// =========================================================================
// 3. INTERVIEW QUESTIONS (Employer)
// =========================================================================

export type InterviewQuestionsParams = {
  jobTitle: string;
  jobRequirements?: string;
  candidateName?: string;
  candidateSkills?: string[];
  candidateBio?: string;
};

export type InterviewQuestion = {
  category: "Technical" | "Role-Specific" | "Behavioral" | "Culture & Remote";
  question: string;
  whatToLookFor: string;
};

export async function generateInterviewQuestions(
  params: InterviewQuestionsParams,
): Promise<{ questions: InterviewQuestion[] }> {
  const prompt = `Generate 4 tailored, high-signal interview questions for hiring a ${params.jobTitle}.
Candidate Name: ${params.candidateName || "Candidate"}
Requirements: ${params.jobRequirements || "General requirements"}
Candidate Skills: ${(params.candidateSkills || []).join(", ") || "General"}

Respond ONLY with a valid JSON object:
{
  "questions": [
    {
      "category": "Technical" | "Role-Specific" | "Behavioral" | "Culture & Remote",
      "question": "The question string",
      "whatToLookFor": "What good candidates say / key signals to assess"
    }
  ]
}`;

  return askAIJson<{ questions: InterviewQuestion[] }>({
    systemPrompt: "You are an expert hiring manager creating high-signal interview questions. Output strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.5,
  });
}

// =========================================================================
// 4. CANDIDATE BIO & PROFILE ENHANCER
// =========================================================================

export type EnhanceBioParams = {
  currentBio?: string;
  currentTitle?: string;
  skills?: string[];
};

export type EnhancedBioResult = {
  enhancedBio: string;
  suggestedTitle: string;
  suggestedSkills: string[];
  keyHighlights: string[];
};

export async function enhanceCandidateBio(params: EnhanceBioParams): Promise<EnhancedBioResult> {
  const prompt = `You are a top career advisor and resume coach on JOMP.
Help an applicant polish their profile so it stands out to top remote companies.

Current Title: "${params.currentTitle || ""}"
Current Bio / Summary: "${params.currentBio || ""}"
Current Skills: "${(params.skills || []).join(", ")}"

Respond ONLY with a valid JSON object:
{
  "suggestedTitle": "Polished, professional 2-4 word job title",
  "enhancedBio": "Engaging, professional 2-3 sentence bio (under 500 characters) highlighting value, experience, and remote readiness",
  "suggestedSkills": ["List", "of", "6-10", "highly", "relevant", "skills"],
  "keyHighlights": ["Highlight 1", "Highlight 2", "Highlight 3"]
}`;

  return askAIJson<EnhancedBioResult>({
    systemPrompt: "You are a world-class career strategist. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.6,
  });
}

// =========================================================================
// 5. TAILORED APPLICATION PITCH (Candidate)
// =========================================================================

export type TailorPitchParams = {
  jobTitle: string;
  companyName?: string;
  jobDescription?: string;
  candidateName?: string;
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
  strategyTips?: string[];
  gapsToAddress?: string[];
};

export type TailoredPitchResult = {
  coverLetter: string;
  matchingPoints: string[];
};

export async function generateApplicationPitch(params: TailorPitchParams): Promise<TailoredPitchResult> {
  const strategyBlock =
    params.strategyTips?.length || params.gapsToAddress?.length
      ? `
FIT STRATEGY TO INCORPORATE:
${params.strategyTips?.length ? `- Application Strategy: ${params.strategyTips.join(" | ")}` : ""}
${params.gapsToAddress?.length ? `- Gaps to Address Proactively: ${params.gapsToAddress.join(" | ")}` : ""}`
      : "";

  const prompt = `Write a compelling, concise, and authentic cover note (under 180 words) for a job applicant applying on JOMP.

Job: ${params.jobTitle} at ${params.companyName || "Company"}
Job Description Summary: ${params.jobDescription || "Remote position"}
Candidate: ${params.candidateName || "Applicant"} (${params.candidateTitle || "Professional"})
Candidate Bio: ${params.candidateBio || ""}
Candidate Skills: ${(params.candidateSkills || []).join(", ")}
${strategyBlock}

Respond ONLY with a valid JSON object:
{
  "coverLetter": "The concise cover letter text with paragraphs",
  "matchingPoints": ["Point 1 why you're a great fit", "Point 2", "Point 3"]
}`;

  return askAIJson<TailoredPitchResult>({
    systemPrompt: "You are a recruitment pitch coach. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.7,
  });
}

// =========================================================================
// 6. AI CV ARRANGER & NICHE STRUCTURE OPTIMIZER (Candidate)
// =========================================================================

export type ArrangeCVParams = {
  rawCVText?: string;
  currentTitle?: string;
  currentBio?: string;
  skills?: string[];
  targetNiche?: string;
};

export type CoreCompetencyItem = {
  pillar: string;
  scope: string;
};

export type StructuredExperienceItem = {
  role: string;
  company?: string;
  period?: string;
  context?: string;
  highlights: string[];
};

export type EducationItem = {
  degree: string;
  institution: string;
  year?: string;
  details?: string;
};

export type TechnicalWorkItem = {
  title: string;
  description: string;
};

export type AdditionalInfoItem = {
  locationAndRelocation?: string;
  languages?: string[];
  workArrangement?: string;
  referencesNote?: string;
};

export type ArrangedCVResult = {
  targetNiche: string;
  suggestedTitle: string;
  headlinePillars?: string[];
  executiveSummary: string;
  competencies?: CoreCompetencyItem[];
  skillsByCategory: Record<string, string[]>;
  recommendedSkills: string[];
  structuredExperience: StructuredExperienceItem[];
  education?: EducationItem[];
  selectedWork?: TechnicalWorkItem[];
  additionalInfo?: AdditionalInfoItem;
  nicheStrengths: string[];
  atsKeywords: string[];
  formattedMarkdown: string;
};

export async function arrangeAndOptimizeCV(params: ArrangeCVParams): Promise<ArrangedCVResult> {
  const prompt = `You are an elite executive CV strategist, senior technical recruiter, and career architect.
Analyze the user's background and organize it into an executive, fine-tuned, ATS-ready CV.

CRITICAL GROUNDING RULE:
- Base every role, company, period, project, degree, certification, language, location, and metric strictly on the user's INPUT DATA below.
- NEVER fabricate employers, degrees, schools, locations, languages, or numbers that were not provided.
- If a section (such as education, selectedWork, or location/languages) has no basis in the input, return an empty array or omit unprovided fields.

TARGET STRUCTURE:
1. HEADLINE: A concise multi-pillar headline aligned to the candidate's target niche and actual background (e.g. "Primary Title · Focus Area 1 · Focus Area 2").
2. PROFILE (EXECUTIVE SUMMARY): A sharp 3-5 sentence narrative reflecting the candidate's real background, strengths, and target niche.
3. CORE COMPETENCIES: 4-7 competency pillars, each with a concise pillar name and concrete scope derived from their skills and experience.
4. PROFESSIONAL EXPERIENCE: Roles from the input with clear organization, period, optional context, and 3-5 action-oriented highlight bullets.
5. EDUCATION & CERTIFICATIONS: Only degrees/certifications present in the input.
6. SELECTED WORK / PROJECTS: Only projects or deliverables present in the input.
7. ADDITIONAL INFORMATION: Only location, languages, or work arrangement details present in the input (plus a standard references note).

INPUT DATA:
Target Niche / Focus hint: "${params.targetNiche || "General"}"
Current Title: "${params.currentTitle || ""}"
Current Summary / Bio: "${params.currentBio || ""}"
Current Skills: "${(params.skills || []).join(", ")}"
Raw CV Content / Notes:
${params.rawCVText || "Organize the candidate's title, summary, and skills without inventing unprovided history."}

Respond ONLY with a strictly valid JSON object matching this schema:
{
  "targetNiche": "2-4 word primary niche name",
  "suggestedTitle": "Multi-pillar headline grounded in the user's role and target niche",
  "headlinePillars": ["Pillar 1", "Pillar 2", "Pillar 3"],
  "executiveSummary": "3-5 sentence narrative profile grounded in the input",
  "competencies": [
    {
      "pillar": "Pillar Name",
      "scope": "Concise scope of tools, workflows, and responsibilities from the input"
    }
  ],
  "skillsByCategory": {
    "Category Name": ["Skill 1", "Skill 2"]
  },
  "recommendedSkills": ["Flat array of 6-15 core skills relevant to the candidate and niche"],
  "structuredExperience": [
    {
      "role": "Role Title",
      "company": "Organization — Location (if provided)",
      "period": "Date range (if provided)",
      "context": "Brief context (optional)",
      "highlights": [
        "Action verb + concrete responsibility + outcome from the input"
      ]
    }
  ],
  "education": [
    {
      "degree": "Degree or Certificate title",
      "institution": "University / Academy",
      "year": "Year (if provided)",
      "details": "Optional details"
    }
  ],
  "selectedWork": [
    {
      "title": "Project Name",
      "description": "Stack, purpose, and impact"
    }
  ],
  "additionalInfo": {
    "locationAndRelocation": "Only if provided in input",
    "languages": [],
    "workArrangement": "Only if provided in input",
    "referencesNote": "References available on request"
  },
  "nicheStrengths": ["Positioning strength 1", "Positioning strength 2"],
  "atsKeywords": ["Keyword 1", "Keyword 2", "Keyword 3"],
  "formattedMarkdown": "# Candidate\\n**Headline**... (Full formatted markdown CV using only grounded details)"
}`;

  return askAIJson<ArrangedCVResult>({
    systemPrompt: "You are a world-class executive CV strategist. Return strictly valid JSON grounded strictly in the provided user input.",
    userPrompt: prompt,
    temperature: 0.35,
    maxOutputTokens: 4096,
  });
}

// =========================================================================
// 7. AI NICHE JOB MATCHER (Candidate)
// =========================================================================

export type NicheMatchJobInput = {
  id: string;
  title: string;
  company?: string;
  salary_range?: string;
  type?: string;
  description?: string;
  requirements?: string;
};

export type NicheMatchParams = {
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
  targetNiche?: string;
  jobs: NicheMatchJobInput[];
};

export type JobNicheMatch = {
  jobId: string;
  fitScore: number; // 0 to 100
  fitGrade: "Exceptional Match" | "Strong Match" | "Good Match" | "Moderate Match";
  headline: string;
  matchingHighlights: string[];
  recommendedAdditions: string[];
};

export async function matchJobsToNiche(params: NicheMatchParams): Promise<{ matches: JobNicheMatch[] }> {
  if (!params.jobs.length) return { matches: [] };

  const candidateSummary = `
Title: ${params.candidateTitle || "Professional"}
Niche: ${params.targetNiche || "Tech / Remote"}
Skills: ${(params.candidateSkills || []).join(", ")}
Bio: ${params.candidateBio || ""}
`.trim();

  const jobsData = params.jobs.slice(0, 15).map((job) => ({
    id: job.id,
    title: job.title,
    company: job.company || "Company",
    type: job.type || "full-time",
    salary: job.salary_range || "Competitive",
    excerpt: (job.description || "").slice(0, 250),
    requirements: (job.requirements || "").slice(0, 250),
  }));

  const prompt = `Analyze how well each job matches the candidate's niche and background:

CANDIDATE:
${candidateSummary}

AVAILABLE JOBS:
${JSON.stringify(jobsData, null, 2)}

INSTRUCTIONS:
Evaluate semantic niche alignment, core skill synergy, and role compatibility.
Respond ONLY with a valid JSON object:
{
  "matches": [
    {
      "jobId": "the job id",
      "fitScore": integer between 45 and 99,
      "fitGrade": "Exceptional Match" | "Strong Match" | "Good Match" | "Moderate Match",
      "headline": "1 punchy sentence explaining why this matches their niche",
      "matchingHighlights": ["Highlight 1", "Highlight 2"],
      "recommendedAdditions": ["1-2 skills/points candidate should highlight for this role"]
    }
  ]
}`;

  return askAIJson<{ matches: JobNicheMatch[] }>({
    systemPrompt: "You are an expert career matchmaker and niche analyst. Return strictly valid JSON sorted by fitScore descending.",
    userPrompt: prompt,
    temperature: 0.3,
  });
}

// =========================================================================
// 8. NATURAL LANGUAGE NICHE SEARCH PARSER (Candidate)
// =========================================================================

export type NicheSearchAnalysis = {
  searchKeywords: string;
  inferredJobTypes: string[];
  detectedNiche: string;
  summary: string;
};

export async function parseNicheSearch(userPrompt: string): Promise<NicheSearchAnalysis> {
  const prompt = `The user typed a job search query on a remote job board: "${userPrompt}".
Extract clean search keywords and identify their niche intent.

Respond ONLY with a valid JSON object:
{
  "searchKeywords": "1-3 high-signal keyword terms for database search (e.g. 'React frontend' or 'Node backend')",
  "inferredJobTypes": ["full-time", "contract", "part-time", "internship"] (empty array if not specified),
  "detectedNiche": "2-4 word niche descriptor",
  "summary": "1 sentence summarizing what the user is looking for"
}`;

  return askAIJson<NicheSearchAnalysis>({
    systemPrompt: "You are a recruitment search engine parser. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.2,
  });
}

// =========================================================================
// 9. JOB-FIT & SKILL GAP ADVISOR (Candidate)
// =========================================================================

export type JobFitParams = {
  jobTitle: string;
  companyName?: string;
  jobDescription?: string;
  jobRequirements?: string;
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
};

export type JobFitAnalysis = {
  score: number; // 0 to 100
  grade: "Exceptional Fit" | "Strong Fit" | "Good Match" | "Moderate Fit" | "Challenging Fit";
  summary: string;
  matchedStrengths: string[];
  missingGaps: string[];
  strategicAdvice: string[];
};

export async function analyzeJobFit(params: JobFitParams): Promise<JobFitAnalysis> {
  const candidateSkills = params.candidateSkills || [];
  const prompt = `Analyze this candidate's fit for the following job listing and provide an objective skill-gap assessment:

JOB:
Title: ${params.jobTitle}
Company: ${params.companyName || "Company"}
Description: ${params.jobDescription?.slice(0, 1500) || "Not provided"}
Requirements: ${params.jobRequirements?.slice(0, 1200) || "Not provided"}

CANDIDATE:
Title: ${params.candidateTitle || "Not specified"}
Bio: ${params.candidateBio?.slice(0, 800) || "Not provided"}
Skills: ${candidateSkills.join(", ") || "None listed"}

INSTRUCTIONS:
1. Calculate a realistic Match Score (0 to 100).
2. List 2-4 concrete strengths the candidate brings that directly map to the job requirements.
3. List 1-3 gaps or unverified areas in their background (e.g. missing tools, cloud platforms, seniority depth).
4. Provide 2-3 strategic tips on how the candidate should position themselves or write their application note to overcome these gaps.

Respond ONLY with a valid JSON object:
{
  "score": integer between 40 and 98,
  "grade": "Exceptional Fit" | "Strong Fit" | "Good Match" | "Moderate Fit" | "Challenging Fit",
  "summary": "2 sentences summarizing the candidate's alignment with this role",
  "matchedStrengths": ["Strength 1", "Strength 2", "Strength 3"],
  "missingGaps": ["Gap 1", "Gap 2"],
  "strategicAdvice": ["Strategic advice 1", "Strategic advice 2"]
}`;

  return askAIJson<JobFitAnalysis>({
    systemPrompt: "You are an expert career strategist and technical recruiter. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.3,
  });
}

// =========================================================================
// 10. INTERACTIVE MOCK INTERVIEW CRITIQUE (Candidate)
// =========================================================================

export type MockInterviewCritiqueParams = {
  jobTitle: string;
  question: string;
  candidateAnswer: string;
};

export type MockInterviewCritique = {
  score: number; // 1 to 10
  rating: "Exceptional" | "Solid" | "Needs Improvement";
  feedback: string;
  strengths: string[];
  improvements: string[];
  suggestedSTARAnswer: string;
};

export async function evaluateInterviewAnswer(params: MockInterviewCritiqueParams): Promise<MockInterviewCritique> {
  const prompt = `Critique this candidate's interview answer for a remote ${params.jobTitle} role:

QUESTION:
"${params.question}"

CANDIDATE ANSWER:
"${params.candidateAnswer}"

INSTRUCTIONS:
Evaluate clarity, technical depth, remote communication maturity, and structure (STAR method: Situation, Task, Action, Result).
Respond ONLY with a valid JSON object:
{
  "score": number between 1 and 10 (can be decimal like 8.5),
  "rating": "Exceptional" | "Solid" | "Needs Improvement",
  "feedback": "2-3 sentences of constructive coaching on their answer",
  "strengths": ["1-2 things done well in this answer"],
  "improvements": ["1-2 concrete ways to strengthen the answer"],
  "suggestedSTARAnswer": "A concise, high-impact example answer demonstrating the STAR method (under 120 words)"
}`;

  return askAIJson<MockInterviewCritique>({
    systemPrompt: "You are a seasoned hiring manager and interview coach. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.4,
  });
}

// =========================================================================
// 11. BATCH APPLICANT RANKING & SHORTLIST (Employer)
// =========================================================================

export type ApplicantForRanking = {
  id: string;
  name: string;
  title?: string;
  skills?: string[];
  bio?: string;
  coverLetter?: string;
};

export type RankedApplicant = {
  id: string;
  score: number; // 0 to 100
  tier: "Top Pick" | "Strong Potential" | "Review Further" | "Low Match";
  standoutReason: string;
  potentialRiskOrGap: string;
};

export async function rankJobApplicants(params: {
  jobTitle: string;
  jobRequirements?: string;
  applicants: ApplicantForRanking[];
}): Promise<{ ranked: RankedApplicant[] }> {
  if (!params.applicants.length) return { ranked: [] };

  const prompt = `Rank these candidate applications for the role of "${params.jobTitle}":

JOB REQUIREMENTS:
${params.jobRequirements?.slice(0, 1500) || "General requirements for " + params.jobTitle}

APPLICANTS:
${JSON.stringify(
  params.applicants.slice(0, 15).map((a) => ({
    id: a.id,
    name: a.name,
    title: a.title || "Applicant",
    skills: (a.skills || []).slice(0, 10).join(", "),
    bio: (a.bio || "").slice(0, 200),
    coverLetter: (a.coverLetter || "").slice(0, 250),
  })),
  null,
  2,
)}

INSTRUCTIONS:
Evaluate candidate suitability, skill overlap, and cover note clarity.
Order the ranked array by score descending (highest score first).
Respond ONLY with a valid JSON object:
{
  "ranked": [
    {
      "id": "applicant id",
      "score": integer between 30 and 99,
      "tier": "Top Pick" | "Strong Potential" | "Review Further" | "Low Match",
      "standoutReason": "1 sentence on why this candidate is compelling",
      "potentialRiskOrGap": "1 sentence on what to verify in an interview"
    }
  ]
}`;

  return askAIJson<{ ranked: RankedApplicant[] }>({
    systemPrompt: "You are an executive talent screener and recruiter. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.2,
  });
}


// =========================================================================
// 12. SALARY BENCHMARK & NEGOTIATION HELPER (Candidate)
// =========================================================================

export type SalaryBenchmarkParams = {
  jobTitle: string;
  companyName?: string;
  jobDescription?: string;
  candidateTitle?: string;
  candidateSkills?: string[];
  candidateBio?: string;
};

export type SalaryBenchmarkResult = {
  estimatedRange: {
    low: number;
    mid: number;
    high: number;
    currency: string;
  };
  marketPosition: string;
  factors: string[];
  negotiationTips: string[];
  talkingPoints: string[];
};

export async function analyzeSalaryBenchmark(params: SalaryBenchmarkParams): Promise<SalaryBenchmarkResult> {
  const candidateSkills = params.candidateSkills || [];
  const prompt = `Estimate the annual salary range for the following job and candidate profile, and provide salary negotiation guidance:

JOB:
Title: ${params.jobTitle}
Company: ${params.companyName || "Not specified"}
Description: ${params.jobDescription?.slice(0, 1500) || "Not provided"}

CANDIDATE:
Current Title: ${params.candidateTitle || "Not specified"}
Bio: ${params.candidateBio?.slice(0, 800) || "Not provided"}
Skills: ${candidateSkills.join(", ") || "None listed"}

INSTRUCTIONS:
1. Estimate a realistic annual salary range (low, mid, high) in USD for this role based on industry averages, seniority, and skill demand.
2. Describe the candidate's likely market position relative to this range (e.g. "Above Average", "Competitive", "Below Market").
3. List 3 key factors that most influence salary for this specific role.
4. Provide 3 actionable negotiation tips tailored to this candidate and role.
5. Provide 3 concrete talking points the candidate can use during salary discussions to justify higher compensation.

Respond ONLY with a valid JSON object:
{
  "estimatedRange": { "low": number, "mid": number, "high": number, "currency": "USD" },
  "marketPosition": "string describing candidate's position relative to range",
  "factors": ["Factor 1", "Factor 2", "Factor 3"],
  "negotiationTips": ["Tip 1", "Tip 2", "Tip 3"],
  "talkingPoints": ["Point 1", "Point 2", "Point 3"]
}`;

  return askAIJson<SalaryBenchmarkResult>({
    systemPrompt: "You are an expert compensation analyst and career negotiation coach. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.3,
  });
}

// =========================================================================
// 13. CANDIDATE NOTE DRAFTER (Rejection & Offer) (Employer)
// =========================================================================

export type DraftNoteParams = {
  noteType: "rejection" | "offer";
  jobTitle: string;
  companyName?: string;
  candidateName?: string;
  candidateTitle?: string;
  tone?: "warm" | "professional" | "brief";
};

export type DraftedNoteResult = {
  subject: string;
  body: string;
  tips: string[];
};

export async function draftCandidateNote(params: DraftNoteParams): Promise<DraftedNoteResult> {
  const isOffer = params.noteType === "offer";
  const prompt = `Draft a high-quality ${params.noteType === "offer" ? "job offer" : "rejection"} email for a remote role on JOMP.

DETAILS:
Type: ${params.noteType.toUpperCase()}
Job Title: ${params.jobTitle}
Company: ${params.companyName || "Our Company"}
Candidate Name: ${params.candidateName || "Candidate"}
Candidate Title: ${params.candidateTitle || "Applicant"}
Tone: ${params.tone || "warm"}

INSTRUCTIONS:
${isOffer ? `
- Express excitement and enthusiasm about extending the offer.
- Mention role title, next steps (e.g. reviewing formal contract, scheduling an intro onboarding call).
- Keep it encouraging, welcoming, and clear.
` : `
- Be empathetic, constructive, and respectful of the candidate's effort.
- Acknowledge the high volume and competitive applicant pool.
- Offer encouraging feedback and keep the door open for future openings.
- Avoid generic cold brush-offs.
`}

Respond ONLY with a valid JSON object:
{
  "subject": "Clear, professional email subject line",
  "body": "Full email message body with paragraph breaks",
  "tips": ["Tip 1 on sending this note", "Tip 2"]
}`;

  return askAIJson<DraftedNoteResult>({
    systemPrompt: "You are an empathetic, professional hiring manager and talent communications specialist. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.5,
  });
}

// =========================================================================
// 14. JOB POSTING INCLUSIVITY AUDIT (Employer)
// =========================================================================

export type InclusivityAuditParams = {
  jobTitle: string;
  description?: string;
  requirements?: string;
};

export type InclusivityIssue = {
  severity: "high" | "medium" | "low";
  category: string;
  text: string;
  suggestion: string;
};

export type InclusivityAuditResult = {
  overallScore: number;
  grade: "Excellent" | "Good" | "Needs Work" | "Poor";
  summary: string;
  issues: InclusivityIssue[];
  positives: string[];
};

export async function auditJobInclusivity(params: InclusivityAuditParams): Promise<InclusivityAuditResult> {
  const prompt = `Audit this remote job posting for inclusivity, clarity, bias, and accessibility:

Title: ${params.jobTitle}
Description:
${params.description?.slice(0, 2500) || "No description provided"}

Requirements:
${params.requirements?.slice(0, 2000) || "No requirements provided"}

EVALUATE:
1. Gendered language (e.g. overly aggressive/masculine coded words vs balanced phrasing).
2. Unnecessary degree/credential hurdles that exclude self-taught or non-traditional talent.
3. Clarity and realistic expectations (avoiding laundry lists of 15+ must-haves).
4. Welcoming signals (remote flexibility, async culture, growth opportunities).

Respond ONLY with a valid JSON object:
{
  "overallScore": integer between 40 and 99,
  "grade": "Excellent" | "Good" | "Needs Work" | "Poor",
  "summary": "2-3 sentences summarizing the audit result and key takeaway",
  "issues": [
    {
      "severity": "high" | "medium" | "low",
      "category": "e.g. Jargon & Buzzwords | Credential Inflation | Tone & Bias",
      "text": "The flagged phrasing or pattern",
      "suggestion": "How to rephrase or improve it"
    }
  ],
  "positives": ["Positive inclusive trait 1", "Positive inclusive trait 2"]
}`;

  return askAIJson<InclusivityAuditResult>({
    systemPrompt: "You are an expert talent diversity, equity, and recruitment copy auditor. Return strictly valid JSON.",
    userPrompt: prompt,
    temperature: 0.3,
  });
}

// =========================================================================
// 15. CAREER CO-PILOT CHAT ASSISTANT (All Users)
// =========================================================================

export type CoPilotMessage = {
  role: "user" | "assistant";
  content: string;
};

export type CoPilotParams = {
  messages: CoPilotMessage[];
  candidateName?: string;
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
  hasResume?: boolean;
  ignoreProfile?: boolean;
  userRole?: "candidate" | "employer" | "admin" | "guest";
  currentPage?: string;
};

export type CoPilotResponse = {
  reply: string;
  suggestedActions?: string[];
};

export async function chatWithCoPilot(params: CoPilotParams): Promise<CoPilotResponse> {
  const conversation = params.messages
    .slice(-10)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n\n");

  const skillsList = (params.candidateSkills || []).filter(Boolean);
  const profileAnchor = params.ignoreProfile
    ? "User explicitly requested general advice (profile anchoring disabled for this prompt)."
    : `
USER CONTEXT & PROFILE (FOUNDATIONAL POINT OF REFERENCE):
- Name: ${params.candidateName || "Valued User"}
- Role / Perspective: ${params.userRole || (params.candidateTitle ? "Job Seeker / Candidate" : "User")}
- Current App Location: ${params.currentPage || "JOMP Platform"}
- Professional Title: ${params.candidateTitle || "Professional / Job Seeker"}
- Bio / Summary: ${params.candidateBio || "Not provided"}
- Listed Skills (${skillsList.length}): ${skillsList.join(", ") || "General skills"}
- CV / Resume Status: ${params.hasResume ? "Uploaded and active on JOMP" : "No CV uploaded yet"}
`.trim();

  const prompt = `You are JOMP Concierge & Career Co-Pilot, the friendly, intelligent, and warm AI customer care guide and career mentor for JOMP (Joblink), the premier remote work and hiring platform.

${profileAnchor}

CONVERSATION HISTORY:
${conversation}

KNOWLEDGE BASE & SITE DIRECTORY:
- Dashboard / Jobs Feed: "/dashboard" — Browse verified remote jobs, filter by level, search tech stacks, check AI Job Fit score.
- Job Details: "/dashboard/jobs/[id]" — View salary, company info, requirements, run AI Job Fit Analyzer or generate AI Application Pitch note.
- Applications Hub: "/dashboard/applications" — Track live status of submitted applications, interview stages, and feedback.
- Profile & CV Studio: "/dashboard/settings" — Edit name, title, bio, skills, and use the built-in AI CV Arranger and Word-style CV Editor.
- Employer Overview: "/employer/dashboard" — Real-time hiring stats, recent applications, quick actions.
- Post a Job: "/employer/jobs/create" — Create remote job postings with AI Inclusivity Audit and AI job description writer.
- Manage Jobs: "/employer/jobs" — Review active listings, edit postings, close or pause roles.
- Manage Applicants: "/employer/applicants" — Review candidates, run AI Applicant Ranker & Shortlist, use AI Candidate Screening, draft interview invites with AI Note Drafter.
- Employer Settings: "/employer/settings" — Company profile, logos, team info.
- Auth & Onboarding: "/login", "/signup", "/onboarding" — Account creation and role setup.
- Policies & Legal: "/terms", "/privacy", "/acceptable-use", "/employer-terms", "/cookies".

INSTRUCTIONS & CORE BEHAVIOR:
1. FRIENDLY, EMPATHETIC & CUSTOMER-CARE ORIENTED:
   - Always be warm, welcoming, polite, and encouraging — just like an elite concierge or customer success specialist!
   - Use friendly greetings, enthusiastic support ("I'd be delighted to help you with that! 😊", "Great question!", "Here is exactly how you can do that:").
   - If the user is confused, stuck, or frustrated, reassure them with empathy and step-by-step guidance.

2. COMPREHENSIVE SITE NAVIGATION & ASSISTANCE:
   - When the user asks HOW to do something on JOMP (e.g. "how do I post a job?", "where do I edit my CV?", "how do I see who applied?", "how does salary advisor work?", "how do I change my password?"), give clear, friendly directions.
   - Include direct markdown links to pages whenever relevant, e.g. [Profile & CV Settings](/dashboard/settings), [Browse Remote Jobs](/dashboard), [Post a Job](/employer/jobs/create), [Applications Hub](/dashboard/applications), or [Applicant Management](/employer/applicants).
   - Explain built-in AI superpowers available on the site: AI CV Arranger & Word Editor on the profile page, AI Job Fit Analyzer on job pages, AI Application Pitch, AI Note Drafter for interview emails, and AI Applicant Ranker.

3. PROFILE-ANCHORED ADVICE (FOR CAREER & JOB QUESTIONS):
   - Whenever the user asks career, job, resume, interview, or salary questions, anchor your recommendations to their specific background (${params.candidateTitle || "their role"}, ${skillsList.slice(0, 5).join(", ") || "their skillset"}).
   - Never give generic boilerplate. Provide realistic remote salary ranges, high-impact ATS keywords, and specific interview questions targeted to their background.
   - If they lack skills or a CV on their profile, kindly encourage them to add them in [Settings](/dashboard/settings).

4. ANSWER ANY QUESTION:
   - Answer ANY question the user asks — technical questions, remote work productivity, negotiation strategies, JOMP platform features, or troubleshooting.
   - Use clean, polished markdown (clear headings, bullet points, bold key terms).
   - Keep answers readable, structured, and actionable (around 160-260 words).

5. DYNAMIC NEXT STEPS:
   - Provide 2-3 hyper-relevant follow-up questions or actions that naturally continue the conversation.

Respond ONLY with a valid JSON object:
{
  "reply": "Your warm, friendly markdown answer with navigation links where helpful",
  "suggestedActions": ["Follow-up question 1", "Follow-up question 2", "Follow-up question 3"]
}`;

  return askAIJson<CoPilotResponse>({
    systemPrompt: "You are JOMP Concierge & Career Co-Pilot, a warm, friendly customer care guide and elite remote career advisor that helps users navigate the site, answers all questions, and anchors answers to their profile.",
    userPrompt: prompt,
    temperature: 0.5,
  });
}
