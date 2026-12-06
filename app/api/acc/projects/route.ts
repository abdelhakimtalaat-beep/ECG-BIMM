import { handle, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { accessToken, pickerProjects } from '@/lib/accApi';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
/** Administrator: every ACC project the connected account can see, to choose which ones to track. */
export async function GET() {
  return handle(async () => {
    await requireUser(['admin']);
    return ok({ projects: await pickerProjects(await accessToken()) });   /* every hub */
  });
}
