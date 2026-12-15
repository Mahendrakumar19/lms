'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BookOpen, Clock, Search, ArrowRight, RotateCcw } from 'lucide-react';
import SiteHeader from '@/components/layout/SiteHeader';
import SiteFooter from '@/components/layout/SiteFooter';
import ShapeWaves from '@/components/ShapeWaves';
import { lmsApi } from '@/services/api';

interface Course {
  id: string;
  title: string;
  description?: string;
  type: string;
  duration?: string;
  price?: number;
  discountedPrice?: number | null;
  thumbnailUrl?: string | null;
  badge?: string | null;
  enrollments?: number;
}

const TYPE_LABELS: Record<string, string> = {
  course: 'Course',
  exam: 'Exam',
  entrance_exam: 'Entrance Exam',
  test_series: 'Test Series',
};

function CoursesCatalogInner() {
  const searchParams = useSearchParams();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price_low' | 'price_high'>('newest');

  useEffect(() => {
    const q = searchParams.get('q');
    const type = searchParams.get('type');
    if (q !== null) setSearchTerm(q);
    if (type) setTypeFilter(type);
  }, [searchParams]);

  const loadCourses = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await lmsApi.getCourses(false);
      if (res?.success && Array.isArray(res.data)) {
        setCourses(res.data);
      } else {
        setError(res?.error || 'Failed to load courses');
      }
    } catch (e: any) {
      setError(e.message || 'Unable to reach course catalog API');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
  }, []);

  const filteredCourses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = courses.filter((course) => {
      const matchesType = typeFilter === 'all' || course.type === typeFilter;
      const matchesSearch =
        !q ||
        course.title.toLowerCase().includes(q) ||
        (course.description || '').toLowerCase().includes(q) ||
        (TYPE_LABELS[course.type] || course.type).toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });

    const getEffectivePrice = (c: Course) => {
      const p = Number(c.price || 0);
      const d = c.discountedPrice != null ? Number(c.discountedPrice) : null;
      return d != null && d < p ? d : p;
    };

    if (sortBy === 'price_low') {
      return [...list].sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    }
    if (sortBy === 'price_high') {
      return [...list].sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    }
    return list;
  }, [courses, searchTerm, typeFilter, sortBy]);

  const clearFilters = () => {
    setSearchTerm('');
    setTypeFilter('all');
    setSortBy('newest');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <SiteHeader />

      {/* Banner */}
      <section className="relative overflow-hidden bg-slate-900 text-white py-12 px-6">
        <div className="absolute inset-0 opacity-45 pointer-events-none">
          <ShapeWaves
            text="</>"
            backgroundColor="#0f172a"
            color="#3b82f6"
            hoverColor="#93c5fd"
            glow={0.35}
            onError={() => {}}
          />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-300 mb-2">Live Catalog</p>
          <h1 className="font-heading text-3xl sm:text-4xl font-extrabold text-white mb-2">
            Explore Courses &amp; Exam Programs
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Discover courses for students, working professionals, and test series — all updated live from the NG-LMS CMS.
          </p>
        </div>
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10">
        {/* Search & Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-8 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by title, topic, or exam..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Types</option>
            <option value="course">Courses</option>
            <option value="exam">Exams</option>
            <option value="entrance_exam">Entrance Exams</option>
            <option value="test_series">Test Series</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="newest">Sort: Newest</option>
            <option value="price_low">Price: Low to High</option>
            <option value="price_high">Price: High to Low</option>
          </select>
          {(searchTerm || typeFilter !== 'all') && (
            <button
              onClick={clearFilters}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>

        {/* Results Count */}
        {!loading && !error && (
          <p className="text-xs font-medium text-slate-500 mb-5">
            Showing <span className="font-bold text-slate-900">{filteredCourses.length}</span>{' '}
            {filteredCourses.length === 1 ? 'program' : 'programs'}
          </p>
        )}

        {/* Loading State */}
        {loading && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-72 bg-white rounded-2xl border border-slate-200 animate-pulse" />
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="bg-white rounded-2xl border border-rose-200 p-10 text-center">
            <p className="text-sm font-semibold text-rose-700 mb-2">Unable to load courses</p>
            <p className="text-xs text-slate-500 mb-5">{error}</p>
            <button
              onClick={loadCourses}
              className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
            >
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && filteredCourses.length === 0 && (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 text-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
              <BookOpen className="w-7 h-7" />
            </div>
            <h3 className="font-heading font-bold text-slate-800 text-base mb-1">No matching courses found</h3>
            <p className="text-xs text-slate-500 mb-5">
              {searchTerm || typeFilter !== 'all'
                ? 'Try adjusting your search or filter criteria.'
                : 'No published courses yet. Create and publish one in the Admin CMS.'}
            </p>
            {(searchTerm || typeFilter !== 'all') && (
              <button
                onClick={clearFilters}
                className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
              >
                Show All Courses
              </button>
            )}
          </div>
        )}

        {/* Courses Grid */}
        {!loading && !error && filteredCourses.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => {
              const price = Number(course.price || 0);
              const discounted = course.discountedPrice != null ? Number(course.discountedPrice) : null;
              const hasDiscount = discounted != null && discounted < price;
              return (
                <Link
                  key={course.id}
                  href={`/courses/${course.id}`}
                  className="group bg-white rounded-2xl border border-slate-200 hover:border-blue-300 shadow-xs hover:shadow-lg transition-all overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="h-40 bg-gradient-to-br from-blue-600/10 to-indigo-600/10 relative flex items-center justify-center overflow-hidden">
                      {course.thumbnailUrl ? (
                        <img src={course.thumbnailUrl} alt={course.title} className="w-full h-full object-cover" />
                      ) : (
                        <BookOpen className="w-10 h-10 text-blue-600/50" />
                      )}
                      <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-white/95 text-slate-800 text-[10px] font-bold shadow-xs">
                        {course.badge || TYPE_LABELS[course.type] || course.type}
                      </span>
                    </div>

                    <div className="p-5">
                      <h2 className="font-heading font-bold text-slate-900 text-base mb-2 group-hover:text-blue-600 transition-colors line-clamp-2">
                        {course.title}
                      </h2>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-4">
                        {course.description || 'Structured learning program with verified certificate.'}
                      </p>
                      <div className="flex items-center gap-4 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {course.duration || 'Self-paced'}
                        </span>
                        <span className="text-emerald-600 font-medium">✓ Certificate</span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Fee</span>
                      <div className="text-sm font-bold text-slate-900">
                        {price > 0 ? (
                          hasDiscount ? (
                            <>
                              ₹{discounted!.toLocaleString()}{' '}
                              <span className="text-xs text-slate-400 line-through font-normal">
                                ₹{price.toLocaleString()}
                              </span>
                            </>
                          ) : (
                            `₹${price.toLocaleString()}`
                          )
                        ) : (
                          <span className="text-emerald-600">Free</span>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold group-hover:bg-blue-700 transition-colors">
                      View Details
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}

export default function CoursesCatalogPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <CoursesCatalogInner />
    </Suspense>
  );
}
