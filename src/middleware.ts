import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

const pk = process.env["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY"]?.trim() ?? "";
const sk = process.env["CLERK_SECRET_KEY"]?.trim() ?? "";
const hasClerk = pk.startsWith("pk_") && sk.startsWith("sk_");

const runClerk = clerkMiddleware();

export default function middleware(req: NextRequest, ev: NextFetchEvent) {
  if (!hasClerk) {
    return NextResponse.next();
  }
  return runClerk(req, ev);
}

export const config = {
  matcher: [
    // Skip Next.js internals and all static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
