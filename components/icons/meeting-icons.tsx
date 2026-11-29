// The services a meeting link can be on, by its address: their own marks, and a camera for any other.

import { Video } from "@/components/icons";

export type MeetingService = "zoom" | "meet" | "teams" | "other";

/** Which service a meeting link is on. */
export function serviceOf(url: string): MeetingService {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (host === "zoom.us" || host.endsWith(".zoom.us") || host.endsWith(".zoomgov.com")) return "zoom";
  if (host === "meet.google.com") return "meet";
  if (host === "teams.microsoft.com" || host === "teams.live.com" || host.endsWith(".teams.microsoft.com")) return "teams";
  return "other";
}

/** Whether a link is a sign-up page rather than the call: Zoom's registration for a meeting or a webinar. */
export const isSignUp = (url: string) => serviceOf(url) === "zoom" && /\/(meeting|webinar)\/register\//.test(url);

/** Zoom's app mark: its camera, white on its blue. */
function ZoomMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="6" fill="#0B5CFF" />
      <path fill="#fff" d="M5 9.2A1.7 1.7 0 0 1 6.7 7.5h6.6a1.7 1.7 0 0 1 1.7 1.7v5.6a1.7 1.7 0 0 1-1.7 1.7H6.7A1.7 1.7 0 0 1 5 14.8Zm11 1.4 2.4-1.9c.4-.3 1-.1 1 .5v5.6c0 .6-.6.8-1 .5L16 13.4Z" />
    </svg>
  );
}

/** Google Meet's mark (Simple Icons). */
function MeetMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="#00832D" aria-hidden>
      <path d="M5.53 2.13 0 7.75h5.53zm.398 0v5.62h7.608v3.65l5.47-4.45c-.014-1.22.031-2.25-.025-3.46-.148-1.09-1.287-1.47-2.236-1.36zM23.1 4.32c-.802.295-1.358.995-2.047 1.49-2.506 2.05-4.982 4.12-7.468 6.19 3.025 2.59 6.04 5.18 9.065 7.76 1.218.671 1.428-.814 1.328-1.64v-13a.828.828 0 0 0-.877-.825zM.038 8.15v7.7h5.53v-7.7zm13.577 8.1H6.008v5.62c3.864-.006 7.737.011 11.58-.009 1.02-.07 1.618-1.12 1.468-2.07v-2.51l-5.47-4.68v3.65zm-13.577 0c.02 1.44-.041 2.88.033 4.31.162.948 1.158 1.43 2.047 1.31h3.464v-5.62z" />
    </svg>
  );
}

/** The mark for a meeting link's service. Teams has no mark it lets others draw, so it takes the camera. */
export function MeetingMark({ url, className }: { url: string; className?: string }) {
  const service = serviceOf(url);
  if (service === "zoom") return <ZoomMark className={className} />;
  if (service === "meet") return <MeetMark className={className} />;
  return <Video className={className} />;
}
