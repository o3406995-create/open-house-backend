// A search, or a name, as it is compared: no space at the ends, runs of white space as one space, no difference between
// capitals and small letters. It is done here and not in the database, because whether two spellings are equal there
// depends on its collation (the local MySQL says yes, TiDB says no).
export function normalizeSearch(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase()
}

export interface SearchableAccount {
  name: string
  email: string
}

// Whether a part of the name or a part of the e-mail is what was searched for. The name and the e-mail are looked at one
// by one, never joined. An empty search matches every account.
export function matchesAccountSearch(account: SearchableAccount, search: string): boolean {
  const wanted = normalizeSearch(search)

  if (wanted === "") return true

  return normalizeSearch(account.name).includes(wanted) || normalizeSearch(account.email).includes(wanted)
}

// One page of a list that is already whole and in order. The first page is 1. A page after the end is empty.
export function pageOf<T>(items: T[], page: number, pageSize: number): T[] {
  return items.slice((page - 1) * pageSize, page * pageSize)
}
