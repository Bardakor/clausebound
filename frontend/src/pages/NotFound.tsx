import { Button, ButtonLink } from '@/components/Button'
import { Page } from '@/components/Page'

export function NotFound() {
  return (
    <Page
      title="This page does not exist"
      lead="The address may be wrong, or the claim was on a desk that has closed."
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <ButtonLink to="/">Go to the first page</ButtonLink>
        <ButtonLink to="/claims" look="quiet">
          See the claims
        </ButtonLink>
      </div>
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
