import LandingPage from "@/components/landing/LandingPage";
import { getLandingStats } from "@/lib/landing-stats";

// The homepage HTML is cached for 60 seconds. Visitors get the cached page
// right away, and Netlify refreshes it in the background.
export const revalidate = 60;

export default async function Home() {
  const stats = await getLandingStats();
  return <LandingPage stats={stats} />;
}
