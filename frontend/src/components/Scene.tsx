import { type ReactNode, useEffect, useRef } from 'react'

const COLUMNS = 'relative grid grid-cols-1 items-start lg:grid-cols-12'

/**
 * Parts of the product shown as overlapping surfaces, on twelve columns. Each surface is placed by its
 * own classes, all in one row, so they cover each other and the tallest sets the height.
 *
 * Surfaces arrive from the back to the front: at once with `opening`, for the first screen, and
 * otherwise when the scene is reached. Without JavaScript nothing is ever hidden.
 */
export function Scene({
  opening = false,
  className = '',
  children,
}: {
  opening?: boolean
  className?: string
  children: ReactNode
}) {
  const scene = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = scene.current
    if (!element || opening || element.getBoundingClientRect().top < window.innerHeight) return
    element.dataset.waiting = ''
    const show = () => {
      delete element.dataset.waiting
      observer.disconnect()
    }
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && show(), {
      rootMargin: '0px 0px -20%',
    })
    observer.observe(element)
    window.addEventListener('beforeprint', show)
    return () => {
      show()
      window.removeEventListener('beforeprint', show)
    }
  }, [opening])
  return (
    <div ref={scene} data-opening={opening || undefined} className={`${COLUMNS} ${className}`}>
      {children}
    </div>
  )
}

const DEPTH = {
  back: 'plane-back z-0',
  middle: 'plane-middle z-10',
  front: 'plane-front z-20',
  float: 'plane-float z-30',
}

/** One surface of a scene. The one at the back only sets the place, so nobody can tab into it. */
export function Plane({
  depth,
  bare = false,
  className = '',
  children,
}: {
  depth: keyof typeof DEPTH
  /** Leaves the surface to the content, which brings its own. */
  bare?: boolean
  className?: string
  children: ReactNode
}) {
  const surface = bare ? '' : 'overflow-clip rounded-sheet bg-sheet ring-1 ring-line'
  const lift = bare || depth === 'back' ? '' : 'shadow-lift'
  return (
    <div
      inert={depth === 'back'}
      aria-hidden={depth === 'back' || undefined}
      className={`plane min-w-0 lg:row-start-1 ${DEPTH[depth]} ${surface} ${lift} ${className}`}
    >
      {children}
    </div>
  )
}
