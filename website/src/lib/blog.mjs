// Shared by the blog index and post pages.
export const formatDate = (d) => new Date(d).toLocaleDateString('en', { dateStyle: 'long', timeZone: 'UTC' });
export const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
// ~230 words a minute; code fences count as words too, which is close enough for a label
export const readingTime = (body = '') => `${Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 230))} min read`;
export const byDate = (a, b) => new Date(b.data.date).valueOf() - new Date(a.data.date).valueOf();
