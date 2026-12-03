import { cookies } from 'next/headers'

export function isAdvancedWorkspace() {
  return cookies().get('rpm-workspace-mode')?.value === 'advanced'
}
