"use client";

import { ClerkProvider } from "@clerk/nextjs";

interface AppAuthProviderProps {
  publishableKey: string;
  children: React.ReactNode;
}

export function AppAuthProvider({ publishableKey, children }: AppAuthProviderProps) {
  if (!publishableKey) {
    return <>{children}</>;
  }
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/login"
      signUpUrl="/login"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      appearance={{
        variables: {
          colorPrimary: "#B84323",
          colorBackground: "#FFFFFF",
          borderRadius: "12px",
        },
      }}
    >
      {children}
    </ClerkProvider>
  );
}
