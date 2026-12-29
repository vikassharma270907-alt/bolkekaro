"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { createContext, useContext, useEffect, useRef } from "react";

const ClerkEnabledContext = createContext(false);

export function useClerkEnabled(): boolean {
  return useContext(ClerkEnabledContext);
}

function ClerkSessionSync() {
  const { isLoaded, userId } = useAuth();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!isLoaded) return;
    const current = userId ?? null;
    const prev = prevUserIdRef.current;
    prevUserIdRef.current = current;
    if (prev === undefined || prev === current) return;

    if (prev !== null) {
      try {
        window.localStorage.removeItem("bolkekaro:wins:v1");
        window.localStorage.removeItem("bolkekaro:presets:v1");
      } catch {
        // Ignore storage errors
      }
    }
    window.dispatchEvent(new Event("bolkekaro:auth-changed"));
  }, [isLoaded, userId]);

  return null;
}

interface AppAuthProviderProps {
  publishableKey: string;
  children: React.ReactNode;
}

export function AppAuthProvider({ publishableKey, children }: AppAuthProviderProps) {
  if (!publishableKey) {
    return (
      <ClerkEnabledContext.Provider value={false}>{children}</ClerkEnabledContext.Provider>
    );
  }
  return (
    <ClerkEnabledContext.Provider value={true}>
      <ClerkProvider
        publishableKey={publishableKey}
        signInUrl="/login"
        signUpUrl="/sign-up"
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
        afterSignOutUrl="/"
        appearance={{
          variables: {
            colorPrimary: "#B84323",
            colorBackground: "#FFFFFF",
            borderRadius: "12px",
          },
        }}
      >
        <ClerkSessionSync />
        {children}
      </ClerkProvider>
    </ClerkEnabledContext.Provider>
  );
}
