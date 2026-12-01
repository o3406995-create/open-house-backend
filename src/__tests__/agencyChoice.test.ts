import { describe, it, expect, jest, beforeEach } from "@jest/globals"
import { resolveAgency, toNewAgencyData, type AgencyOperations } from "../repositories/agencyChoice.js"

// The three questions that finding or making an agency asks of the database are fakes
const findById = jest.fn<AgencyOperations["findById"]>()
const findByPostcode = jest.fn<AgencyOperations["findByPostcode"]>()
const create = jest.fn<AgencyOperations["create"]>()
const operations: AgencyOperations = { findById, findByPostcode, create }

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }

beforeEach(() => {
  findById.mockReset()
  findByPostcode.mockReset()
  create.mockReset()
  findById.mockResolvedValue({ agency_id: 9 })
  findByPostcode.mockResolvedValue([])
  create.mockResolvedValue({ agency_id: 11 })
})

describe("resolveAgency", () => {
  it("keeps the agency that there is, and asks the database nothing", async () => {
    const result = await resolveAgency(3, { kind: "keep" }, operations)

    expect(result).toEqual({ found: true, agencyId: 3 })
    expect(findById).not.toHaveBeenCalled()
    expect(findByPostcode).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it("moves to an agency that exists", async () => {
    const result = await resolveAgency(3, { kind: "existing", agencyId: 9 }, operations)

    expect(result).toEqual({ found: true, agencyId: 9 })
    expect(findById).toHaveBeenCalledWith(9)
    expect(create).not.toHaveBeenCalled()
  })

  it("says that the agency was not found, and makes nothing", async () => {
    findById.mockResolvedValue(null)

    const result = await resolveAgency(3, { kind: "existing", agencyId: 99 }, operations)

    expect(result).toEqual({ found: false })
    expect(create).not.toHaveBeenCalled()
  })

  it("uses the agency that has the same name in the same postcode, whatever the capitals and the spacing", async () => {
    findByPostcode.mockResolvedValue([{ agency_id: 21, name: "  riverside   REALTY " }])

    const result = await resolveAgency(3, { kind: "new", agency: NEW_AGENCY }, operations)

    expect(result).toEqual({ found: true, agencyId: 21 })
    expect(findByPostcode).toHaveBeenCalledWith("4101")
    expect(create).not.toHaveBeenCalled()
  })

  it("uses the one that was made first when several have the same name", async () => {
    findByPostcode.mockResolvedValue([
      { agency_id: 30, name: "Riverside Realty" },
      { agency_id: 21, name: "riverside realty" },
    ])

    const result = await resolveAgency(3, { kind: "new", agency: NEW_AGENCY }, operations)

    expect(result).toEqual({ found: true, agencyId: 21 })
  })

  it("makes a new agency when no agency in that postcode has that name", async () => {
    findByPostcode.mockResolvedValue([{ agency_id: 22, name: "Another Realty" }])

    const result = await resolveAgency(3, { kind: "new", agency: NEW_AGENCY }, operations)

    expect(result).toEqual({ found: true, agencyId: 11 })
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(toNewAgencyData(NEW_AGENCY))
  })

  it("makes a new agency when that postcode has none", async () => {
    const result = await resolveAgency(3, { kind: "new", agency: NEW_AGENCY }, operations)

    expect(result).toEqual({ found: true, agencyId: 11 })
  })

  it("passes an error of the database on", async () => {
    create.mockRejectedValue(new Error("boom"))

    await expect(resolveAgency(3, { kind: "new", agency: NEW_AGENCY }, operations)).rejects.toThrow("boom")
  })
})

describe("toNewAgencyData", () => {
  it("writes null for what was not given", () => {
    expect(toNewAgencyData(NEW_AGENCY)).toEqual({
      name: "Riverside Realty",
      address: null,
      suburb: "West End",
      state: "QLD",
      postcode: "4101",
      phone: null,
      email: null,
      website: null,
    })
  })

  it("keeps the address, the phone, the e-mail and the website that were given", () => {
    expect(
      toNewAgencyData({
        ...NEW_AGENCY,
        address: "1 River Road",
        phone: "07 3000 0000",
        email: "hello@riverside.example.com",
        website: "https://riverside.example.com",
      }),
    ).toMatchObject({
      address: "1 River Road",
      phone: "07 3000 0000",
      email: "hello@riverside.example.com",
      website: "https://riverside.example.com",
    })
  })
})
