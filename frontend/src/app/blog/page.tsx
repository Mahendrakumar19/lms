'use client';

import { useState, useMemo, useEffect } from 'react';
import { Calendar, Search, User, Clock, X, BookOpen } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import { adminApi } from '@/services/api';

interface BlogPost {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  date: string;
  author: string;
  tags: string[];
  readTime: string;
  category: 'exam' | 'strategy' | 'career';
}

const POSTS: BlogPost[] = [
  {
    id: 'jee-main-topper-interview',
    title: "JEE Main Topper Interview: Rahul Mehta's Success Journey",
    excerpt: 'Learn from the national topper about his study strategy, time management, and mock test approach.',
    content:
      'Consistent mock testing under timed conditions, weekly error analysis, and focusing on high-weightage fundamentals formed the core of Rahul’s preparation. He emphasizes reviewing every incorrect answer within 24 hours and keeping revision notes concise for the final 30 days.',
    date: '2024-10-15',
    author: 'NG-LMS Team',
    tags: ['JEE Main', 'Topper Interview', 'Strategy'],
    readTime: '8 min read',
    category: 'exam',
  },
  {
    id: 'neet-section-wise-strategy',
    title: 'NEET Section-Wise Strategy for Maximum Marks',
    excerpt: 'A detailed guide on how to approach each section of NEET to optimize your score.',
    content:
      'Start with Biology to build confidence and secure high-accuracy marks early. Reserve structured blocks for Chemistry and Physics numericals, and never spend more than 2 minutes stuck on a single question during the first pass.',
    date: '2024-10-10',
    author: 'Dr. Priya Sharma',
    tags: ['NEET', 'Strategy', 'Tips'],
    readTime: '6 min read',
    category: 'strategy',
  },
  {
    id: 'mock-test-analogy',
    title: 'Why Mock Tests Are Your Best Learning Tool',
    excerpt: 'Understanding the science behind mock tests and how to use them effectively for exam prep.',
    content:
      'Active recall under realistic exam pressure dramatically improves long-term retention compared to passive re-reading. Taking AI-proctored mocks also trains stamina, reduces exam anxiety, and surfaces subtle pacing issues.',
    date: '2024-10-08',
    author: 'Amit Singh',
    tags: ['Mock Tests', 'Study Tips', 'Analysis'],
    readTime: '5 min read',
    category: 'strategy',
  },
  {
    id: 'gate-score-percentile',
    title: 'Understanding GATE Score vs Percentile: A Complete Guide',
    excerpt: 'Learn how GATE scores are calculated and how percentile ranks work for admission planning.',
    content:
      'Your raw score is normalized across multi-session papers before computing the official GATE score out of 1000. Percentile reflects the percentage of candidates who scored equal to or below you in that paper.',
    date: '2024-10-05',
    author: 'Dr. Rajesh Kumar',
    tags: ['GATE', 'Admission', 'Guide'],
    readTime: '7 min read',
    category: 'career',
  },
  {
    id: 'upskilling-working-professionals',
    title: 'How Working Professionals Build High-Growth Skills in 4 Hours a Week',
    excerpt: 'A practical framework for balancing full-time work with continuous learning and certifications.',
    content:
      'Schedule two 90-minute focus blocks on weekdays and one hands-on project session on weekends. Pick outcome-driven courses with verifiable certificates and immediately apply one concept at work each week.',
    date: '2024-10-01',
    author: 'NG-LMS Team',
    tags: ['Career', 'Working Pros', 'Upskilling'],
    readTime: '5 min read',
    category: 'career',
  },
  {
    id: 'time-management-jee',
    title: 'Mastering Time Management for 3-Hour Competitive Exams',
    excerpt: 'Proven techniques to manage your time effectively during high-stakes exams.',
    content:
      'Use a two-pass strategy: answer all confident questions first, mark medium ones for review, and revisit hard problems only in the final 30 minutes. Practice this exact pacing in every mock test.',
    date: '2024-09-28',
    author: 'Dr. Neha Patel',
    tags: ['JEE Main', 'Time Management', 'Strategy'],
    readTime: '6 min read',
    category: 'strategy',
  },
];

export default function BlogPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<'all' | 'exam' | 'strategy' | 'career'>('all');
  const [selectedPost, setSelectedPost] = useState<BlogPost | null>(null);
  const [cmsPosts, setCmsPosts] = useState<BlogPost[] | null>(null);

  useEffect(() => {
    adminApi.getWebsiteCms()
      .then((res) => {
        if (res?.success && Array.isArray(res.data?.blogPosts) && res.data.blogPosts.length > 0) {
          setCmsPosts(res.data.blogPosts);
        }
      })
      .catch(() => {});
  }, []);

  const allPosts = cmsPosts || POSTS;

  const filteredPosts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allPosts.filter((post) => {
      const matchesCat = filter === 'all' || post.category === filter;
      const matchesSearch =
        !q ||
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        (post.tags || []).some((t) => t.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [allPosts, searchTerm, filter]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-14">
        <div className="text-center mb-10">
          <h1 className="font-heading text-4xl font-extrabold text-slate-900 mb-3">
            Insights, Guides &amp; Stories
          </h1>
          <p className="text-slate-600 text-sm max-w-2xl mx-auto">
            Practical exam strategies, career advice for working professionals, and stories from top educators.
          </p>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-8 max-w-2xl mx-auto">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search articles, topics, or tags..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as any)}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Categories</option>
            <option value="exam">Exam Prep</option>
            <option value="strategy">Study Strategy</option>
            <option value="career">Career &amp; Upskilling</option>
          </select>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-14 text-center">
            <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No articles match your search</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPosts.map((post) => (
              <button
                key={post.id}
                onClick={() => setSelectedPost(post)}
                className="text-left group bg-white rounded-2xl border border-slate-200 hover:border-blue-300 shadow-xs hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-36 bg-gradient-to-br from-blue-600/10 to-indigo-600/10 flex items-center justify-center">
                    <BookOpen className="w-10 h-10 text-blue-600/50" />
                  </div>
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mb-3">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {post.author}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {new Date(post.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {post.readTime}
                      </span>
                    </div>
                    <h2 className="font-heading font-bold text-slate-900 text-base mb-2 group-hover:text-blue-600 transition-colors">
                      {post.title}
                    </h2>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-4">
                      {post.excerpt}
                    </p>
                  </div>
                </div>
                <div className="px-5 pb-5 flex flex-wrap gap-1.5">
                  {post.tags.map((tag) => (
                    <span key={tag} className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-medium">
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Article Reader Modal */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-600">{selectedPost.category}</span>
              <button
                onClick={() => setSelectedPost(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Close article"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <h2 className="font-heading text-2xl font-extrabold text-slate-900">{selectedPost.title}</h2>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span>By {selectedPost.author}</span>
                <span>{new Date(selectedPost.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
                <span>{selectedPost.readTime}</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{selectedPost.excerpt}</p>
              <p className="text-sm text-slate-700 leading-relaxed">{selectedPost.content}</p>
              <div className="flex flex-wrap gap-2 pt-2">
                {selectedPost.tags.map((tag) => (
                  <span key={tag} className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-medium">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <SiteFooter />
    </div>
  );
}
