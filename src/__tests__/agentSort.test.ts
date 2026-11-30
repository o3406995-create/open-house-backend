import { describe, it, expect } from "@jest/globals"
import { sortAgentsByName } from "../helper/agentSort.js"

const agent = (id: number, name: string) => ({ agent_id: id, user: { name } })

describe("sortAgentsByName", () => {
  it("sorts by the name of the account, whatever the capitals and the space", () => {
    const sorted = sortAgentsByName([agent(1, "Beta Person"), agent(2, "alpha person"), agent(3, "  Gamma   Person")])

    expect(sorted.map((item) => item.agent_id)).toEqual([2, 1, 3])
  })

  it("puts the profile that was made first before the other when the names are the same", () => {
    const sorted = sortAgentsByName([agent(5, "Same Person"), agent(3, "same  person")])

    expect(sorted.map((item) => item.agent_id)).toEqual([3, 5])
  })

  it("does not change the list that it was given", () => {
    const list = [agent(1, "Beta"), agent(2, "Alpha")]

    sortAgentsByName(list)

    expect(list.map((item) => item.agent_id)).toEqual([1, 2])
  })

  it("answers an empty list for an empty list", () => {
    expect(sortAgentsByName([])).toEqual([])
  })
})
