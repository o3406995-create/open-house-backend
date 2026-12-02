// An account as the repository reads it for an admin
export interface AccountRow {
  user_id: number
  name: string
  email: string
  phone: string | null
  role: string
  status: string
  created_at: Date
}

// What an agent adds to its account
export interface AgentInfoRow {
  user_id: number
  agent_id: number
  agency: { agency_id: number; name: string }
}

// Built field by field on purpose: the password is never read, and so never here. An account that is not an agent, or an
// agent account that has no profile yet, has null for the agent and the agency.
export function toAdminAccount(user: AccountRow, agent: AgentInfoRow | undefined) {
  return {
    userId: user.user_id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: user.status,
    createdAt: user.created_at,
    agentId: agent ? agent.agent_id : null,
    agency: agent ? { agencyId: agent.agency.agency_id, name: agent.agency.name } : null,
  }
}
