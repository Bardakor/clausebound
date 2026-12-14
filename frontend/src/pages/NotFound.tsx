import { Button, ButtonLink } from '@/components/Button'
import { Page } from '@/components/Page'

export function NotFound() {
  return (
    <Page
      title="This page does not exist"
      lead="The address may be wrong, or the claim was in a workspace that has expired."
    >
      <ButtonLink to="/claims">See the claims</ButtonLink>
    </Page>
  )
}

/** Shown when a page fails to load or render, for example after a new version was deployed. */
export function Crashed() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-24">
      <Page title="This page stopped working" lead="Nothing you signed is lost. Reload to continue.">
        <Button onClick={() => window.location.reload()}>Reload the page</Button>
      </Page>
    </main>
  )
}
