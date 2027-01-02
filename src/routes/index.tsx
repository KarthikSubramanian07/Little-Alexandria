import { createFileRoute } from '@tanstack/react-router'
import { Landing } from '../components/Landing'
import { meQuery, useMe } from '../lib/queries'
import { textParam } from '../lib/search'

export const Route = createFileRoute('/')({
  validateSearch: (search): { error?: string } => ({ error: textParam(search.error) }),
  loader: ({ context }) => context.queryClient.ensureQueryData(meQuery).catch(() => null),
  component: Home,
})

function Home() {
  const { data: user } = useMe()
  const { error } = Route.useSearch()
  return <Landing user={user ?? null} error={error} />
}
