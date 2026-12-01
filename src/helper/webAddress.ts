import { AGENT_PROFILE_WEB_PROTOCOLS } from "../constants/agentProfile.js"

// Whether a text is a link that starts with http: or https:. Read by the URL parser of the platform, and not by a
// pattern, so that what is accepted is what a browser would read the same way.
export function isWebAddress(value: string): boolean {
  try {
    const url = new URL(value)
    return (AGENT_PROFILE_WEB_PROTOCOLS as readonly string[]).includes(url.protocol)
  } catch {
    return false
  }
}
