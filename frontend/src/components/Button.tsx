import type { ComponentProps } from 'react'
import { Link } from 'react-router'

type Look = 'solid' | 'ink' | 'plain' | 'quiet'

/** Ink is reserved for what only a person can do. */
const LOOK: Record<Look, string> = {
  solid: 'bg-print text-desk hover:bg-print/85',
  ink: 'bg-ink text-on-ink hover:bg-ink/88',
  plain: 'bg-sheet text-print ring-1 ring-line shadow-[0_1px_2px_rgb(0_0_0/0.04)] hover:bg-well',
  quiet: 'text-print underline decoration-line-strong underline-offset-4 hover:decoration-print',
}

const look = (name: Look, extra = '') =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-control text-sm font-medium whitespace-nowrap
  transition-[background-color,scale,text-decoration-color] duration-150 active:scale-[0.98]
  disabled:pointer-events-none disabled:opacity-50
  ${name === 'quiet' ? '-mx-1 px-1' : 'px-4 forced-colors:border'} ${LOOK[name]} ${extra}`

export function Button({
  look: name = 'solid',
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { look?: Look }) {
  return <button type={type} className={look(name, className)} {...props} />
}

export function ButtonLink({
  look: name = 'solid',
  className,
  ...props
}: Omit<ComponentProps<typeof Link>, 'className'> & { look?: Look; className?: string }) {
  return <Link className={look(name, className)} {...props} />
}
