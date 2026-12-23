import test from 'node:test';
import assert from 'node:assert/strict';
import { videoSrc } from '../lib/video.ts';

test('video links: files, YouTube, Vimeo, Drive, others, invalid', () => {
  assert.deepEqual(videoSrc('https://x.com/a/b.MP4?token=1'), { kind: 'file', src: 'https://x.com/a/b.MP4?token=1', open: 'https://x.com/a/b.MP4?token=1' });
  assert.equal(videoSrc('https://www.youtube.com/watch?v=abcDEF12345&t=3')!.src, 'https://www.youtube-nocookie.com/embed/abcDEF12345');
  assert.equal(videoSrc('https://youtu.be/abcDEF12345')!.src, 'https://www.youtube-nocookie.com/embed/abcDEF12345');
  assert.equal(videoSrc('https://www.youtube.com/shorts/abcDEF12345')!.src, 'https://www.youtube-nocookie.com/embed/abcDEF12345');
  assert.equal(videoSrc('https://vimeo.com/123456')!.src, 'https://player.vimeo.com/video/123456');
  assert.equal(videoSrc('https://drive.google.com/file/d/AbC_1-x/view?usp=sharing')!.src, 'https://drive.google.com/file/d/AbC_1-x/preview');
  assert.equal(videoSrc('https://ecg.sharepoint.com/sites/bim/video')!.kind, 'external');   // a SharePoint page refuses to be framed
  assert.equal(videoSrc('https://acc.autodesk.com/docs/files/projects/1?folderUrn=x')!.kind, 'external');
  assert.equal(videoSrc('https://construction.autodesk.com/a')!.kind, 'external');
  assert.equal(videoSrc('https://notautodesk.com/a')!.kind, 'embed');
  for (const bad of ['', null, undefined, 'javascript:alert(1)', 'file:///c/a.mp4', '\\\\ecg-server\\share\\a.mp4', 'not a url']) assert.equal(videoSrc(bad as any), null, String(bad));
});

test('SharePoint / OneDrive: share links open in a new tab, the Embed address plays in the frame', () => {
  const share = 'https://dorschholding-my.sharepoint.com/:v:/g/personal/a_ecgsa_com/EabcDEF?e=xyz&nav=eyJ';
  const v = videoSrc(share)!; assert.equal(v.kind, 'file'); assert.equal(v.open, share); assert.equal(new URL(v.src).searchParams.get('download'), '1'); assert.equal(new URL(v.src).searchParams.get('e'), 'xyz'); assert.match(v.note ?? '', /Anyone with the link/);   // streamed through download=1; the page falls back to the new-tab card on error
  const doc = videoSrc('https://dorschholding-my.sharepoint.com/:w:/g/personal/a_ecgsa_com/Edoc?e=1')!; assert.equal(doc.kind, 'external'); assert.match(doc.note ?? '', /Share > Embed/);
  const emb = 'https://dorschholding-my.sharepoint.com/personal/a_ecgsa_com/_layouts/15/embed.aspx?UniqueId=1111&embed=%7B%7D';
  assert.equal(videoSrc(emb)!.kind, 'embed'); assert.equal(videoSrc(emb)!.src, emb);
  assert.equal(videoSrc('https://1drv.ms/v/s!Abc')!.kind, 'external'); assert.equal(videoSrc('https://onedrive.live.com/embed?cid=1&resid=2')!.kind, 'embed');
  assert.equal(videoSrc('https://x.sharepoint.com/sites/a/Shared%20Documents/lesson.mp4')!.kind, 'file');   // a direct .mp4 link is still tried in a <video>
});

test('SharePoint video links: every /:v:/ type is tried inline, named-people links get a clear hint', () => {
  const g = videoSrc('https://x-my.sharepoint.com/:v:/g/personal/a_b_com/Eid?e=1')!; assert.equal(g.kind, 'file'); assert.match(g.note ?? '', /Anyone with the link/);
  const r = videoSrc('https://x-my.sharepoint.com/:v:/r/personal/a_b_com/Documents/Session%2008.mp4?csf=1&e=1')!;   // ends in .mp4: played directly, as before
  assert.equal(r.kind, 'file');
  const r2 = videoSrc('https://x-my.sharepoint.com/:v:/r/personal/a_b_com/Eid?e=1')!; assert.equal(r2.kind, 'file'); assert.match(r2.note ?? '', /named people/); assert.equal(new URL(r2.src).searchParams.get('download'), '1');
  assert.equal(videoSrc('https://x-my.sharepoint.com/:w:/g/personal/a_b_com/Edoc')!.kind, 'external');
});

import { videoLink } from '../lib/video.ts';
test('a pasted <iframe> embed code becomes its src address', () => {
  const code = '<iframe src="https://dorschholding-my.sharepoint.com/personal/a_ecgsa_com/_layouts/15/embed.aspx?UniqueId=fbeef89c-903e&amp;embed=%7B%22ust%22%3Atrue%7D&amp;referrer=StreamWebApp" width="640" height="360" frameborder="0" scrolling="no" allowfullscreen title="Session 08 - Copy Monitor.mp4"></iframe>';
  const u = videoLink(code); assert.equal(u, 'https://dorschholding-my.sharepoint.com/personal/a_ecgsa_com/_layouts/15/embed.aspx?UniqueId=fbeef89c-903e&embed=%7B%22ust%22%3Atrue%7D&referrer=StreamWebApp');
  assert.equal(videoSrc(code)!.kind, 'embed'); assert.equal(videoSrc(code)!.src, u);
  assert.equal(videoLink("  https://youtu.be/abc  "), 'https://youtu.be/abc'); assert.equal(videoLink('<iframe></iframe>'), '<iframe></iframe>'); assert.equal(videoLink(null), '');
});
