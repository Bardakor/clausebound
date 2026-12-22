/** What a browser tab, a search result and a shared link say about a page. React moves it to the head. */
export function Head({ title, description, path }: { title: string; description?: string; path?: string }) {
  return (
    <>
      <title>{title}</title>
      {description && <meta name="description" content={description} />}
      {path && <link rel="canonical" href={import.meta.env.VITE_SITE_URL + path} />}
    </>
  )
}
