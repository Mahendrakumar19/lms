export interface BlogPost {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  date: string;
  author: string;
  tags: string[];
  imageUrl?: string;
  format?: 'text' | 'html';
  readTime: string;
  category: 'exam' | 'strategy' | 'career';
}

export const starterArticles: BlogPost[] = [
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
