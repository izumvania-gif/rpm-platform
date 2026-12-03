'use server'

import { cookies } from 'next/headers'

export async function setAdvancedWorkspace(advanced: boolean) {
  cookies().set('rpm-workspace-mode', advanced === true ? 'advanced' : 'focused', {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    httpOnly: true,
  })
}
