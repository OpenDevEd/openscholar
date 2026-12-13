"use client";

import { api } from "@/convex/_generated/api";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";

export type Person = { name: string; imageUrl: string | null };

export const useProfileSetup = () => useProtectedQuery(api.users.profileSetup.get, {});
