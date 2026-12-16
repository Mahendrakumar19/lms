import { z } from 'zod';

export const publishedCmsKey = 'website.cms';
export const draftCmsKey = 'website.cms.draft';

const text = z.string().max(5000);
const article = z.object({
  id: z.string().min(1).max(200),
  title: text,
  excerpt: text,
  content: z.string().max(100000),
  imageUrl: z.string().max(2048).refine(value => !value || /^https?:\/\//i.test(value)),
  author: text,
  category: z.enum(['exam', 'strategy', 'career']),
  readTime: text,
  date: z.string().max(50),
  tags: z.array(z.string().max(100)).max(30),
  format: z.enum(['text', 'html']),
});

export const websiteCmsSchema = z.object({
  branding: z.object({ siteName: text, tagline: text, supportEmail: text, city: text }),
  home: z.object({
    heroHeadline: text, heroHighlight: text, heroSubtext: text,
    statLearners: text, statCourses: text, statCenters: text, statUptime: text,
  }),
  about: z.object({ heroTitle: text, heroSubtitle: text, mission: text, vision: text }),
  blogPosts: z.array(article).max(500).refine(posts => new Set(posts.map(post => post.id)).size === posts.length, 'Article IDs must be unique'),
});

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function fields(value: unknown) {
  return Object.fromEntries(Object.entries(record(value)).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

export function normalizeWebsiteCms(value: unknown) {
  if (!value) return null;
  const source = record(value);
  const posts = [];
  const ids = new Set<string>();
  const seen = new Set<string>();
  for (const [key, defaultFormat] of [['blogPosts', 'text'], ['blogs', 'html']] as const) {
    const collection = source[key];
    if (!Array.isArray(collection)) continue;
    for (const item of collection) {
      const post = record(item);
      if (!Object.keys(post).length) continue;
      const strings = fields(post);
      const category = strings.category === 'exam' || strings.category === 'career' ? strings.category : 'strategy';
      const candidate = {
        id: strings.id || '',
        title: strings.title || '',
        excerpt: strings.excerpt || '',
        content: strings.content || '',
        imageUrl: /^https?:\/\//i.test(strings.imageUrl || '') ? strings.imageUrl : '',
        author: strings.author || '',
        category,
        readTime: strings.readTime || '',
        date: strings.date || '',
        tags: Array.isArray(post.tags) ? post.tags.filter((tag): tag is string => typeof tag === 'string') : [],
        format: strings.format === 'html' || strings.format === 'text' ? strings.format : defaultFormat,
      };
      const fingerprint = JSON.stringify(candidate);
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      const base = candidate.id || `legacy-${key}-${posts.length + 1}`;
      let id = base;
      for (let suffix = 2; ids.has(id); suffix++) id = `${base}-${suffix}`;
      ids.add(id);
      posts.push({ ...candidate, id });
    }
  }
  return {
    branding: fields(source.branding), home: fields(source.home), about: fields(source.about), blogPosts: posts,
    useStarterArticles: source.schemaVersion !== 1 && posts.length === 0,
  };
}
