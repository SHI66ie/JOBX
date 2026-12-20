import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { getStoredRoles, getUserRoles, hasCompletedOnboarding } from "@/utils/auth";
import { loadCandidateProfile } from "@/lib/public-user";
import OnboardingForm from "./onboarding-form";
import EmployerOnboardingForm from "./employer-onboarding-form";

function nameFromUser(user: {
  user_metadata?: Record<string, string | undefined>;
}) {
  const meta = user.user_metadata || {};
  if (meta.first_name || meta.last_name) {
    return { firstName: meta.first_name || "", lastName: meta.last_name || "" };
  }
  const full = String(meta.full_name || meta.name || "").trim();
  const [firstName, ...rest] = full.split(" ");
  return { firstName: firstName || "", lastName: rest.join(" ") };
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams?: Promise<{ role?: string }> | { role?: string };
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const params = await Promise.resolve(searchParams || {});
  const roles = getUserRoles(user);
  const storedRoles = getStoredRoles(user);
  // First-time accounts may pick a role. Existing accounts can only onboard
  // for a role they already hold; dual-role accounts keep both paths.
  const canTake = (role: "employer" | "candidate") => storedRoles.length === 0 || storedRoles.includes(role);
  const defaultEmployer = roles.includes("employer") && !roles.includes("candidate");
  const isEmployer =
    params.role === "employer"
      ? canTake("employer")
      : params.role === "candidate"
        ? !canTake("candidate") && canTake("employer")
        : defaultEmployer;

  // Finished accounts see the success screen rather than a server redirect.
  // Completing onboarding sets auth cookies, which re-renders this page; a
  // redirect here would yank people off the success screen.
  const isComplete = hasCompletedOnboarding(user, isEmployer ? "employer" : "candidate");

  const [names, profile] = await Promise.all([
    Promise.resolve(nameFromUser(user)),
    loadCandidateProfile(supabase, user),
  ]);
  const initialData = {
    firstName: profile.firstName || names.firstName,
    lastName: profile.lastName || names.lastName,
    email: user.email || "",
    title: profile.title,
    bio: profile.bio,
    skills: profile.skills.join(", "),
  };

  return isEmployer ? (
    <EmployerOnboardingForm initialData={initialData} isComplete={isComplete} />
  ) : (
    <OnboardingForm initialData={initialData} isComplete={isComplete} />
  );
}
