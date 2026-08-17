export interface ThreadsAccount {
  id: string
  providerAccountId: string
  threadsUsername: string | null
  threadsName: string | null
  threadsImage: string | null
  threadsFollowerCount: number
  connectedAt: string
}

export interface SessionUser {
  id: string
  name: string | null
  email: string | null
  image: string | null
  accounts: ThreadsAccount[]
}
