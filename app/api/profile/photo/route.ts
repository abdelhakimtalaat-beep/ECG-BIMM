import { handle, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, one, tx } from '@/lib/db';
import { sniffImage } from '@/lib/files';

export const dynamic = 'force-dynamic';
const MAX = 2 * 1024 * 1024;
/** The signed-in person's OWN photo (nobody else's), served from here so it also works for general-access users. */
export async function GET() {
  return handle(async () => {
    const me = await requireUser();
    const a = await one<any>(`select a.mime, a.data from users u join attachments a on a.id=u.photo_id where u.id=$1`, [me.id]);
    if (!a) throw new ApiError(404, 'No photo');
    return new Response(new Uint8Array(a.data), { headers: { 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  });
}
/** Saves the cropped photo (the browser sends a JPEG of at most 400 px). Optional: a person without a photo simply shows his initial. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireUser(); const buf = Buffer.from(await req.arrayBuffer());
    const mime = sniffImage(buf); if (!mime) throw new ApiError(400, 'Only PNG, JPEG or WebP images are accepted');
    if (buf.length > MAX) throw new ApiError(400, 'The photo must be 2 MB or smaller');
    const id = await tx(async (c) => {
      const old = (await c.query('select photo_id from users where id=$1 for update', [me.id])).rows[0];
      const a = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) values('user_photo','profile-photo',$1,$2,$3,$4) returning id`, [mime, buf.length, buf, me.email])).rows[0];
      await c.query('update users set photo_id=$1 where id=$2', [a.id, me.id]);
      if (old?.photo_id) await c.query('delete from attachments where id=$1', [old.photo_id]);
      await audit(c, me.email, 'photo', 'profile', me.id, 'Profile photo updated');
      return a.id as string;
    });
    return ok({ photo_id: id });
  });
}
export async function DELETE() {
  return handle(async () => {
    const me = await requireUser();
    await tx(async (c) => {
      const old = (await c.query('select photo_id from users where id=$1 for update', [me.id])).rows[0];
      if (old?.photo_id) { await c.query('update users set photo_id=null where id=$1', [me.id]); await c.query('delete from attachments where id=$1', [old.photo_id]); await audit(c, me.email, 'photo', 'profile', me.id, 'Profile photo removed'); }
    });
    return ok();
  });
}
