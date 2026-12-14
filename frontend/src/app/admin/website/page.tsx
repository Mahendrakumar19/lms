'use client';

import { useState, useEffect } from 'react';
import { Plus, Trash2, Save, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { adminApi } from '@/services/api';
import RichTextEditor from '@/components/RichTextEditor';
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
} from '@/components/ui/design-system';

interface BlogPost {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  imageUrl?: string;
  author: string;
  category: 'exam' | 'strategy' | 'career';
  readTime: string;
  date: string;
}

interface WebsiteCmsData {
  blogs?: BlogPost[];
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
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'home' | 'about' | 'blog' | 'branding'>('home');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await adminApi.getWebsiteCms();
        if (res?.success && res.data) {
          setCms({
            branding: { ...DEFAULT_CMS.branding, ...(res.data.branding || {}) },
            home: { ...DEFAULT_CMS.home, ...(res.data.home || {}) },
            about: { ...DEFAULT_CMS.about, ...(res.data.about || {}) },
            blogPosts: Array.isArray(res.data.blogPosts) ? res.data.blogPosts : [],
          });
        }
      } catch (e: any) {
        setError(e.message || 'Failed to load Website CMS');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await adminApi.updateWebsiteCms(cms);
      if (res?.success) {
        setMessage('Website CMS saved! Changes are live on the public website.');
        setTimeout(() => setMessage(null), 4000);
      } else {
        setError(res?.error || 'Failed to save');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to save Website CMS');
    } finally {
      setSaving(false);
    }
  };

  const addBlogPost = () => {
    const newPost: BlogPost = {
      id: `post-${Date.now()}`,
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
        description="Control your public website content (Home, About, Blog, Branding) dynamically."
        action={
          <div className="flex items-center gap-2">
            <Link
              href="/"
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View Website <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <Button variant="primary" size="sm" onClick={handleSave} loading={saving}>
              <Save className="w-4 h-4 mr-1.5" />
              Save All Changes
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

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as any)}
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
                    When empty, the public Blog page shows default starter articles. Add posts here to override dynamically.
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
                    <Textarea
                      label="Full Content"
                      value={post.content}
                      onChange={(e) => updatePost(idx, { content: e.target.value })}
                    />
                  </Card>
                ))}
              </div>
            ),
          },
          {
            key: 'blogs',
            label: `Blogs (${cms.blogs?.length || 0})`,
            children: (
              <div className="mt-4 space-y-4">
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      setCms({
                        ...cms,
                        blogs: [
                          {
                            id: `blog-${Date.now()}`,
                            title: 'New Blog Post',
                            excerpt: '',
                            content: '',
                            imageUrl: '',
                            author: 'Editorial Team',
                            category: 'strategy',
                            readTime: '5 min read',
                            date: new Date().toISOString().split('T')[0],
                          },
                          ...(cms.blogs || []),
                        ],
                      })
                    }
                  >
                    <Plus className="w-4 h-4 mr-1.5" />
                    Add Blog Post
                  </Button>
                </div>

                {(cms.blogs || []).map((blog, idx) => (
                  <Card key={blog.id || idx} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-800">
                        {blog.title || `Blog #${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCms({
                            ...cms,
                            blogs: (cms.blogs || []).filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                      <Input
                        label="Title"
                        value={blog.title}
                        onChange={(e) => {
                          const updated = [...(cms.blogs || [])];
                          updated[idx] = { ...blog, title: e.target.value };
                          setCms({ ...cms, blogs: updated });
                        }}
                      />
                      <Input
                        label="Cover Image URL"
                        placeholder="https://..."
                        value={blog.imageUrl || ''}
                        onChange={(e) => {
                          const updated = [...(cms.blogs || [])];
                          updated[idx] = { ...blog, imageUrl: e.target.value };
                          setCms({ ...cms, blogs: updated });
                        }}
                      />
                      <Input
                        label="Author"
                        value={blog.author}
                        onChange={(e) => {
                          const updated = [...(cms.blogs || [])];
                          updated[idx] = { ...blog, author: e.target.value };
                          setCms({ ...cms, blogs: updated });
                        }}
                      />
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                          <select
                            value={blog.category}
                            onChange={(e) => {
                              const updated = [...(cms.blogs || [])];
                              updated[idx] = { ...blog, category: e.target.value as BlogPost['category'] };
                              setCms({ ...cms, blogs: updated });
                            }}
                            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                          >
                            <option value="exam">Exam</option>
                            <option value="strategy">Strategy</option>
                            <option value="career">Career</option>
                          </select>
                        </div>
                        <Input
                          label="Read Time"
                          value={blog.readTime}
                          onChange={(e) => {
                            const updated = [...(cms.blogs || [])];
                            updated[idx] = { ...blog, readTime: e.target.value };
                            setCms({ ...cms, blogs: updated });
                          }}
                        />
                      </div>
                    </div>

                    <Textarea
                      label="Short Excerpt"
                      value={blog.excerpt}
                      onChange={(e) => {
                        const updated = [...(cms.blogs || [])];
                        updated[idx] = { ...blog, excerpt: e.target.value };
                        setCms({ ...cms, blogs: updated });
                      }}
                    />

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Article Content (Rich Text)
                      </label>
                      <RichTextEditor
                        value={blog.content || ''}
                        onChange={(html) => {
                          const updated = [...(cms.blogs || [])];
                          updated[idx] = { ...blog, content: html };
                          setCms({ ...cms, blogs: updated });
                        }}
                      />
                    </div>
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
      />
    </Container>
  );
}
