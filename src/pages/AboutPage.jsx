import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';

export default function AboutPage() {
  const { pagesContent } = useTheatre();
  const pageData = pagesContent?.about || {};

  useEffect(() => {
    document.title = `${pageData.title || 'عن إثوبيوس'} | مدرسة المسرح`;
  }, [pageData.title]);

  return (
    <main className="container page-content">
      <section className="page-hero">
        <span className="eyebrow">من نحن</span>
        <h1 className="section-title">{pageData.title || 'عن إثوبيوس'}</h1>
        <p className="lead-text">
          {pageData.subtitle || 'المسرح مساحة للموهبة، والإيمان، والحكايات التي تترك أثرًا.'}
        </p>
      </section>

      <section className="section-wrap about-page">
        <div className="about-photo large" />
        <div>
          <span className="eyebrow">رسالتنا</span>
          <h2>نؤمن بقوة الحكاية</h2>
          <p className="body-text" style={{ whiteSpace: 'pre-line' }}>
            {pageData.body ||
              'مدرسة إثوبيوس للمسرح مساحة تجمع أصحاب المواهب والشغف، وتساعدهم على اكتشاف قدراتهم وتطويرها من خلال العمل الجماعي والتدريب وتقديم العروض المسرحية.\n\nنطمح إلى تقديم فن يحمل رسالة، يفتح بابًا للتفكير، ويصنع لحظات صادقة بين الخشبة والجمهور.'}
          </p>
          <div className="values values-page" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', margin: '18px 0' }}>
            <span>✧ <small>تنمية المواهب</small></span>
            <span>▣ <small>إنتاج عروض مسرحية</small></span>
            <span>♡ <small>بيئة إبداعية آمنة</small></span>
          </div>
          <Link className="btn btn-outline" to="/our-works">اكتشف أعمالنا</Link>
        </div>
      </section>
    </main>
  );
}