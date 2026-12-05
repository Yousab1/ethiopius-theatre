export const DEFAULT_ADMIN_EMAILS = ['admin@ethiopius.theatre'];

export const initialProductions = [
  {
    id: 'prod-1',
    title: 'ليلة في الكواليس',
    venue: 'المسرح الرئيسي — قاعة إثوبيوس الكبرى',
    date: 'الجمعة 18 ديسمبر 2026 — 8:00 م',
    price: 150,
    status: 'current',
    description:
      'عرض مسرحي تفاعلي يغوص في عالم الممثلين خلف الستار وبين الإضاءة والظلال.',
    image:
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
    seatConfig: { rows: 6, cols: 10, blockedSeats: [] },
    seatsStatus: { 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' }
  },
  {
    id: 'prod-2',
    title: 'أصداء الخشبة',
    venue: 'مسرح الاستوديو — البلاك بوكس',
    date: 'السبت 26 ديسمبر 2026 — 7:00 م',
    price: 120,
    status: 'current',
    description:
      'تجربة درامية حميمة تجمع بين الأداء الجسدي والسرد الشعري على خشبة مسرح دائرية مصغرة.',
    image:
      'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
    seatConfig: { rows: 4, cols: 8, blockedSeats: [] },
    seatsStatus: { 'R1-C1': 'paid', 'R1-C2': 'paid' }
  },
  {
    id: 'arch-1',
    title: 'حكايات من ستارة قديمة',
    venue: 'قاعة إثوبيوس',
    date: 'إنتاج سابق',
    price: 0,
    status: 'archive',
    description:
      'عمل مسرحي استعاد مشاهد كلاسيكية ومعاصرة من تدريبات دفعات المدرسة على مدار الموسم الماضي.',
    image:
      'https://images.unsplash.com/photo-1514306191717-452ec28c7814?auto=format&fit=crop&w=900&q=80',
    seatConfig: { rows: 4, cols: 6, blockedSeats: [] },
    seatsStatus: {}
  },
  {
    id: 'arch-2',
    title: 'ظلال على الخشبة',
    venue: 'المسرح التجريبي',
    date: 'إنتاج سابق',
    price: 0,
    status: 'archive',
    description:
      'عرض حركي وبصري اعتمد على الجسد والإضاءة المعمارية لتقديم قصة إنسانية مكثفة.',
    image:
      'https://images.unsplash.com/photo-1524368535928-5b5e00ddc76b?auto=format&fit=crop&w=900&q=80',
    seatConfig: { rows: 4, cols: 6, blockedSeats: [] },
    seatsStatus: {}
  }
];

export const initialBookings = [];