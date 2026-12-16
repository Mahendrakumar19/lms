'use client';

import { useState, useEffect } from 'react';
import { Eye, Plus, Trash2, Save, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { adminApi } from '@/services/api';
import WebsiteArticleBody from '@/components/WebsiteArticleBody';
import { starterArticles } from '@/services/websiteArticles';
import {
  Container,
  Card,
  Button,
  Input,
  Textarea,
  Alert,
  LoadingState,
  PageHeader,
  Tabs,
  Modal,
} from '@/components/ui/design-system';

interface BlogPost {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  imageUrl: string;
  tags: string[];
  format: 'text' | 'html';
  author: string;
  category: 'exam' | 'strategy' | 'career';
  readTime: string;
  date: string;
}

interface WebsiteCmsData {
  branding: {
    siteName: string;
    tagline: string;
    supportEmail: string;
    city: string;
  };
  home: {
    heroHeadline: string;
    heroHighlight: string;
    heroSubtext: string;
    statLearners: string;
    statCourses: string;
    statCenters: string;
    statUptime: string;
  };
  about: {
    heroTitle: string;
    heroSubtitle: string;
    mission: string;
    vision: string;
  };
  blogPosts: BlogPost[];
}

const DEFAULT_CMS: WebsiteCmsData = {
  branding: {
    siteName: 'NG-LMS',
    tagline: 'Learn • Certify • Grow',
    supportEmail: 'support@ng-lms.in',
    city: 'New Delhi, India',
  },
  home: {
    heroHeadline: 'Master Exams & Build Skills',
    heroHighlight: 'Without Limits',
    heroSubtext:
      'Prepare for JEE, NEET, GATE, CAT, UPSC or learn job-ready skills with live classes, AI-proctored mock exams, and verified certificates.',
    statLearners: '25,000+',
    statCourses: '120+',
    statCenters: '50+',
    statUptime: '99.9%',
  },
  about: {
    heroTitle: 'Empowering Learners & Organizations Across India',
    heroSubtitle:
      'NG-LMS is a unified learning and examination platform built for competitive exam aspirants, working professionals, universities, and enterprise teams.',
    mission:
      'To make high-quality exam preparation, career upskilling, and fair online assessment accessible to every learner and institution across India.',
    vision:
      'An India where every student and working professional has access to world-class education, verified certifications, and fair assessments.',
  },
  blogPosts: [],
};

export default function AdminWebsiteCmsPage() {
  const [cms, setCms] = useState<WebsiteCmsData>(DEFAULT_CMS);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'publish'>();
  const [revision, setRevision] = useState<string | null>(null);
  const [saved, setSaved] = useState<WebsiteCmsData>();
  const [preview, setPreview] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [activeTab, setActiveTab] = useState<'home' | 'about' | 'blog' | 'branding'>('home');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await adminApi.getWebsiteDraft();
        const content = data.content;
        const snapshot = {
          branding: { ...DEFAULT_CMS.branding, ...content?.branding },
          home: { ...DEFAULT_CMS.home, ...content?.home },
          about: { ...DEFAULT_CMS.about, ...content?.about },
          blogPosts: !data.revision && (!content || content.useStarterArticles)
            ? starterArticles.map(post => ({ ...post, imageUrl: post.imageUrl ?? '', format: 'text' as const }))
            : content?.blogPosts ?? [],
        };
        setCms(snapshot);
        setSaved(snapshot);
        setRevision(data.revision);
      } catch (e: any) {
        setError(e.message || 'Failed to load Website CMS');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleSave = async () => {
    setBusy('save');
    setError(null);
    setMessage(null);
    try {
      const { data } = await adminApi.saveWebsiteDraft(cms, revision);
      setRevision(data.revision);
      setSaved(cms);
      setMessage('Draft saved. The public website is unchanged.');
    } catch (e: any) {
      setError(e.message || 'Failed to save Website CMS');
    } finally {
      setBusy(undefined);
    }
  };

  const handlePublish = async () => {
    if (!revision || cms !== saved || busy) return;
    setBusy('publish');
    setError(null);
    setMessage(null);
    try {
      await adminApi.publishWebsiteDraft(revision);
      setMessage('Website published.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish the website.');
    } finally {
      setBusy(undefined);
      setConfirmPublish(false);
    }
  };

  const addBlogPost = () => {
    const newPost: BlogPost = {
      id: `article-${crypto.randomUUID()}`,
      imageUrl: '',
      tags: [],
      format: 'text',
      title: 'New Article Title',
      excerpt: 'Short summary shown on the blog card...',
      content: 'Write the full article content here...',
      author: 'NG-LMS Team',
      category: 'strategy',
      readTime: '5 min read',
      date: new Date().toISOString().split('T')[0],
    };
    setCms({ ...cms, blogPosts: [newPost, ...cms.blogPosts] });
  };

  const updatePost = (index: number, patch: Partial<BlogPost>) => {
    const updated = cms.blogPosts.map((p, i) => (i === index ? { ...p, ...patch } : p));
    setCms({ ...cms, blogPosts: updated });
  };

  const removePost = (index: number) => {
    setCms({ ...cms, blogPosts: cms.blogPosts.filter((_, i) => i !== index) });
  };

  if (loading) {
    return (
      <Container>
        <LoadingState message="Loading Website CMS..." size="lg" />
      </Container>
    );
  }

  return (
    <Container size="xl" className="space-y-6">
      <PageHeader
        title="Website CMS"
        description="Edit the platform’s public Home, About, Blog, and footer content."
        action={
          <div className="flex items-center gap-2">
            <Link
              href="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View Website <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <Button type="button" variant="secondary" size="sm" onClick={() => setPreview(true)} disabled={!saved}>
              <Eye className="size-4" /> Preview
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={handleSave} loading={busy === 'save'} disabled={!saved || !!busy}>
              <Save className="size-4" /> Save draft
            </Button>
            <Button type="button" size="sm" onClick={() => setConfirmPublish(true)} disabled={!revision || cms !== saved || !!busy}>
              Publish
            </Button>
          </div>
        }
      />

      {message && <Alert variant="success">{message}</Alert>}
      {error && (
        <Alert variant="danger" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {saved && <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as typeof activeTab)}
        variant="line"
        items={[
          {
            key: 'home',
            label: 'Home Page',
            children: (
              <Card className="mt-4 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Input
                    label="Hero Headline"
                    value={cms.home.heroHeadline}
                    onChange={(e) => setCms({ ...cms, home: { ...cms.home, heroHeadline: e.target.value } })}
                  />
                  <Input
                    label="Hero Highlight"
                    value={cms.home.heroHighlight}
                    onChange={(e) => setCms({ ...cms, home: { ...cms.home, heroHighlight: e.target.value } })}
                  />
                </div>
                <Textarea
                  label="Hero Subtext"
                  value={cms.home.heroSubtext}
                  onChange={(e) => setCms({ ...cms, home: { ...cms.home, heroSubtext: e.target.value } })}
                />
                <div className="grid sm:grid-cols-4 gap-4 pt-2">
                  <Input
                    label="Active Learners"
                    value={cms.home.statLearners}
                    onChange={(e) => setCms({ ...cms, home: { ...cms.home, statLearners: e.target.value } })}
                  />
                  <Input
                    label="Courses & Tracks"
                    value={cms.home.statCourses}
                    onChange={(e) => setCms({ ...cms, home: { ...cms.home, statCourses: e.target.value } })}
                  />
                  <Input
                    label="Partner Centers"
                    value={cms.home.statCenters}
                    onChange={(e) => setCms({ ...cms, home: { ...cms.home, statCenters: e.target.value } })}
                  />
                  <Input
                    label="Exam Uptime"
                    value={cms.home.statUptime}
                    onChange={(e) => setCms({ ...cms, home: { ...cms.home, statUptime: e.target.value } })}
                  />
                </div>
              </Card>
            ),
          },
          {
            key: 'about',
            label: 'About Page',
            children: (
              <Card className="mt-4 space-y-4">
                <Input
                  label="About Hero Title"
                  value={cms.about.heroTitle}
                  onChange={(e) => setCms({ ...cms, about: { ...cms.about, heroTitle: e.target.value } })}
                />
                <Textarea
                  label="About Hero Subtitle"
                  value={cms.about.heroSubtitle}
                  onChange={(e) => setCms({ ...cms, about: { ...cms.about, heroSubtitle: e.target.value } })}
                />
                <Textarea
                  label="Mission Statement"
                  value={cms.about.mission}
                  onChange={(e) => setCms({ ...cms, about: { ...cms.about, mission: e.target.value } })}
                />
                <Textarea
                  label="Vision Statement"
                  value={cms.about.vision}
                  onChange={(e) => setCms({ ...cms, about: { ...cms.about, vision: e.target.value } })}
                />
              </Card>
            ),
          },
          {
            key: 'blog',
            label: `Blog Posts (${cms.blogPosts.length})`,
            children: (
              <div className="space-y-4 mt-4">
                <div className="flex justify-between items-center">
                  <p className="text-xs text-slate-500">
                    Changes to articles go live after publishing.
                  </p>
                  <Button variant="primary" size="sm" onClick={addBlogPost}>
                    <Plus className="w-4 h-4 mr-1.5" />
                    Add Article
                  </Button>
                </div>
                {cms.blogPosts.map((post, idx) => (
                  <Card key={post.id} className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-slate-400">ARTICLE #{idx + 1}</span>
                      <Button variant="danger" size="xs" onClick={() => removePost(idx)}>
                        <Trash2 className="w-3.5 h-3.5 mr-1" />
                        Remove
                      </Button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <Input
                        label="Title"
                        value={post.title}
                        onChange={(e) => updatePost(idx, { title: e.target.value })}
                      />
                      <Input
                        label="Author"
                        value={post.author}
                        onChange={(e) => updatePost(idx, { author: e.target.value })}
                      />
                    </div>
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-black mb-1.5">Category</label>
                        <select
                          value={post.category}
                          onChange={(e) => updatePost(idx, { category: e.target.value as any })}
                          className="w-full rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm"
                        >
                          <option value="exam">Exam Prep</option>
                          <option value="strategy">Study Strategy</option>
                          <option value="career">Career &amp; Upskilling</option>
                        </select>
                      </div>
                      <Input
                        label="Read Time"
                        value={post.readTime}
                        onChange={(e) => updatePost(idx, { readTime: e.target.value })}
                      />
                      <Input
                        label="Date"
                        type="date"
                        value={post.date}
                        onChange={(e) => updatePost(idx, { date: e.target.value })}
                      />
                    </div>
                    <Input
                      label="Excerpt"
                      value={post.excerpt}
                      onChange={(e) => updatePost(idx, { excerpt: e.target.value })}
                    />
                    <Input label="Cover image URL" type="url" value={post.imageUrl} onChange={(e) => updatePost(idx, { imageUrl: e.target.value })} />
                    <Input label="Tags (comma separated)" defaultValue={post.tags.join(', ')}
                      onChange={(e) => updatePost(idx, { tags: e.target.value.split(',').map(tag => tag.trim()).filter(Boolean) })} />
                    <Textarea
                      label={post.format === 'html' ? 'Article content (HTML)' : 'Article content'}
                      value={post.content}
                      onChange={(e) => updatePost(idx, { content: e.target.value })}
                    />
                  </Card>
                ))}
              </div>
            ),
          },
          {
            key: 'branding',
            label: 'Branding & Contact',
            children: (
              <Card className="mt-4 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <Input
                    label="Site Name"
                    value={cms.branding.siteName}
                    onChange={(e) => setCms({ ...cms, branding: { ...cms.branding, siteName: e.target.value } })}
                  />
                  <Input
                    label="Tagline"
                    value={cms.branding.tagline}
                    onChange={(e) => setCms({ ...cms, branding: { ...cms.branding, tagline: e.target.value } })}
                  />
                  <Input
                    label="Support Email"
                    value={cms.branding.supportEmail}
                    onChange={(e) => setCms({ ...cms, branding: { ...cms.branding, supportEmail: e.target.value } })}
                  />
                  <Input
                    label="City / Location"
                    value={cms.branding.city}
                    onChange={(e) => setCms({ ...cms, branding: { ...cms.branding, city: e.target.value } })}
                  />
                </div>
              </Card>
            ),
          },
        ]}
      />}
      <Modal open={preview} onClose={() => setPreview(false)} title="Website preview" description="Preview of your current edits." size="full">
        <div className="space-y-5">
          <section className="rounded-2xl bg-slate-950 p-5 text-white">
            <h3 className="text-white">{cms.home.heroHeadline} <span className="text-indigo-200">{cms.home.heroHighlight}</span></h3>
            <p className="mt-2">{cms.home.heroSubtext}</p>
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Object.entries({ Learners: cms.home.statLearners, Courses: cms.home.statCourses, Centers: cms.home.statCenters, Uptime: cms.home.statUptime }).map(([label, value]) =>
                <div key={label}><dt className="text-indigo-200">{label}</dt><dd>{value}</dd></div>)}
            </dl>
          </section>
          <Card className="space-y-2">
            <h3>{cms.about.heroTitle}</h3>
            <p>{cms.about.heroSubtitle}</p>
            <h4>Mission</h4><p>{cms.about.mission}</p>
            <h4>Vision</h4><p>{cms.about.vision}</p>
          </Card>
          <Card className="space-y-3">
            <h3>Blog</h3>
            {cms.blogPosts.length === 0 && <p>No articles.</p>}
            {cms.blogPosts.map(post => <details key={post.id} className="border-t border-slate-200 pt-3">
              <summary className="cursor-pointer font-semibold">{post.title || 'Untitled article'}</summary>
              <p className="mt-2 text-slate-600">{[post.author, post.category, post.date, post.readTime].filter(Boolean).join(' · ')}</p>
              {post.imageUrl && /^https?:\/\//i.test(post.imageUrl) && <img src={post.imageUrl} alt="" className="mt-2 max-h-48 rounded-lg object-contain" />}
              <p className="my-2">{post.excerpt}</p>
              <WebsiteArticleBody content={post.content} format={post.format} />
            </details>)}
          </Card>
          <Card><h3>{cms.branding.siteName}</h3><p>{cms.branding.tagline}</p><p>{cms.branding.supportEmail} · {cms.branding.city}</p></Card>
        </div>
      </Modal>
      <Modal open={confirmPublish} onClose={() => { if (!busy) setConfirmPublish(false); }} title="Publish website" size="sm">
        <p>This replaces the live Home, About, Blog, and footer content with your saved draft.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmPublish(false)} disabled={!!busy}>Cancel</Button>
          <Button onClick={handlePublish} loading={busy === 'publish'}>Publish website</Button>
        </div>
      </Modal>
    </Container>
  );
}
