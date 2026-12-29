import { redirect } from "next/navigation";
import { ClerkSignUpPanel } from "@/components/ClerkSignUpPanel";
import { hasClerkConfigured } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default function SignUpCatchAllPage() {
  if (!hasClerkConfigured()) {
    redirect("/login");
  }
  return <ClerkSignUpPanel />;
}
