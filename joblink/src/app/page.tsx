import LandingPage from "@/components/landing/LandingPage";
import { getLandingStats } from "@/lib/landing-stats";

export const dynamic = "force-dynamic";

export default async function Home() {
  const stats = await getLandingStats();
  return <LandingPage stats={stats} />;
}
