import { ClerkSignInPanel } from "@/components/ClerkSignInPanel";
import { hasClerkConfigured } from "@/lib/auth";
import LegacyLoginClient from "./LegacyLoginClient";

export const dynamic = "force-dynamic";

export default function LoginCatchAllPage() {
  if (hasClerkConfigured()) {
    return <ClerkSignInPanel />;
  }
  return <LegacyLoginClient />;
}
