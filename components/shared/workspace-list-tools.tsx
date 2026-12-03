import type { ReactNode } from 'react'
import { isAdvancedWorkspace } from '@/lib/workspace-mode'

export function WorkspaceListTools({ children }: { children: ReactNode }) {
  if (isAdvancedWorkspace()) return <>{children}</>
  return <details className="mb-4 text-sm">
    <summary className="w-fit cursor-pointer rounded-md border px-3 py-1.5 text-muted-foreground hover:bg-accent">
      Действия со списком
    </summary>
    <div className="mt-2">{children}</div>
  </details>
}
