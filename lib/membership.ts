import type { User } from "firebase/auth";
export async function membership(user: User, action: string, data: Record<string,unknown> = {}) {
  const response = await fetch("/api/membership", {
    method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+await user.getIdToken()},
    body: JSON.stringify({ action,...data })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Service unavailable. Please try again.");
  return result;
}
