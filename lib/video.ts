// How a course video link is shown on the video screen. Pure; unit tested.
export type VideoSrc = { kind: 'file' | 'embed' | 'external'; src: string; open: string; note?: string };
/** Sites that refuse to be shown inside another page (Autodesk Construction Cloud, Teams, Zoom): their link opens in its own tab. */
const NO_FRAME = /(^|\.)(autodesk\.com|teams\.microsoft\.com|zoom\.us)$/;
const FILE = /\.(mp4|webm|ogv|ogg|m4v|mov)$/i;
/** What the person pasted as a video link, cleaned: the whole embed code `<iframe src="…">` (SharePoint / OneDrive "Copy embed code", YouTube, Vimeo) becomes the address inside src, with HTML entities decoded. Anything else is only trimmed. */
export function videoLink(raw: unknown): string {
  const s = String(raw ?? '').trim(); if (!/<iframe\b/i.test(s)) return s;
  const m = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(s); if (!m) return s;
  return (m[1] ?? m[2] ?? '').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').trim();
}
/** Direct video files play in a <video>; YouTube / Vimeo / Google Drive links are turned into their embed address; any other web link is tried in a frame. */
export function videoSrc(raw: string | null | undefined): VideoSrc | null {
  const url = videoLink(raw); if (!/^https?:\/\//i.test(url)) return null;
  let u: URL; try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (FILE.test(u.pathname)) return { kind: 'file', src: url, open: url };
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] || null;
  else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{6,})/); if (m) id = m[1]; }
  }
  if (id && /^[\w-]{6,}$/.test(id)) return { kind: 'embed', src: `https://www.youtube-nocookie.com/embed/${id}`, open: url };
  if (host === 'vimeo.com') { const m = u.pathname.match(/^\/(?:video\/)?(\d+)/); if (m) return { kind: 'embed', src: `https://player.vimeo.com/video/${m[1]}`, open: url }; }
  if (host === 'player.vimeo.com') return { kind: 'embed', src: url, open: url };
  if (host === 'drive.google.com') { const m = u.pathname.match(/^\/file\/d\/([\w-]+)/); if (m) return { kind: 'embed', src: `https://drive.google.com/file/d/${m[1]}/preview`, open: url }; }
  /* SharePoint / OneDrive: a normal share link ("/:v:/g/personal/...", 1drv.ms) refuses to be shown in another page ("refused to connect"). Only the address of the Embed code (…/_layouts/15/embed.aspx?UniqueId=…) can be framed. */
  if (/(^|\.)sharepoint\.com$/.test(host) || host === 'onedrive.live.com' || host === '1drv.ms') {
    const framable = /\/_layouts\/15\/embed\.aspx$/i.test(u.pathname) || (host === 'onedrive.live.com' && /^\/embed\b/i.test(u.pathname));
    if (framable) return { kind: 'embed', src: url, open: url };
    /* A video share link (/:v:/g/ = Anyone, /:v:/s/ = site, /:v:/r/ = named people) with download=1 redirects to the file itself, which a <video> can stream.
       Only "Anyone with the link" works for everybody; the page falls back to the new-tab card when the browser cannot play it. */
    const kindOf = /^\/:v:\/([a-z])\//i.exec(u.pathname)?.[1]?.toLowerCase();
    if (kindOf) { const f = new URL(url); f.searchParams.set('download', '1');
      const note = kindOf === 'r' ? 'This link is limited to named people, so it cannot play inside the portal. In OneDrive choose Share > Anyone with the link > Can view, copy the new link and paste it as the video link.' : 'The video could not be played inside the portal. Check that the link is set to "Anyone with the link - Can view" and that the company allows it; otherwise use the button below.';
      return { kind: 'file', src: f.toString(), open: url, note }; }
    return { kind: 'external', src: url, open: url, note: 'To play it on this page, open the video in SharePoint, choose Share > Embed, and paste the address that appears after src= (it contains /_layouts/15/embed.aspx) as the video link.' };
  }
  if (NO_FRAME.test(host)) return { kind: 'external', src: url, open: url };
  return { kind: 'embed', src: url, open: url };
}
