import { ProfileView } from "@/components/ProfileView";
import { getNationalProfile } from "@/lib/data";

export default function HomePage() {
  return <ProfileView profile={getNationalProfile()} />;
}
