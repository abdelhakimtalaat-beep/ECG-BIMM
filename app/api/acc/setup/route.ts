import { handle, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { accessToken, setupRequests } from '@/lib/accApi';
import { audit } from '@/lib/db';

export const maxDuration = 60;
/** Administrator: (re)create the daily extract request of every ACC project that matches a portal project number. */
export async function POST() {
  return handle(async () => {
    const me = await requireUser(['admin']);
    const r = await setupRequests(await accessToken());   /* each project's request goes to its own hub */ await audit(null, me.email, 'update', 'acc', null, `ACC set-up: ${r.message.slice(0, 200)}`); return ok(r);
  });
}
