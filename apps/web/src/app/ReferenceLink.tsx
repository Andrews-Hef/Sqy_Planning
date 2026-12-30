import type { Permission } from '@rassemble/shared'
import type { ComponentProps } from 'react'
import { Link } from 'react-router-dom'
import { useAccess } from './useAccess'

/** A referenced person or plan can be named without granting access to the underlying page. */
export function ReferenceLink({ permission, children, ...props }: ComponentProps<typeof Link> & { permission: Permission }) {
  const { can } = useAccess()
  return can(permission) ? <Link {...props}>{children}</Link> : <span className={props.className}>{children}</span>
}
