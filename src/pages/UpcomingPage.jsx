import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export default function UpcomingPage() {
  useEffect(() => {
    document.title = 'العرض القادم | إثوبيوس';
  }, []);

  return (
    <>
      <section className="page-hero compact">
        <p className="eyebrow">قريبًا على الخشبة</p>
        <h1>العرض القادم</h1>
        <p>استعدوا لعمل مسرحي جديد يحمل رسالة أمل ومحبة.</p>
      </section>
      <section className="section-wrap upcoming-detail">
        <div className="show-poster poster-cross">
          <span className="poster-kicker">إثوبيوس تقدم</span>
          <strong>درب الصليب</strong>
          <span>2027</span>
        </div>
        <div>
          <p className="eyebrow">إنتاج 2027</p>
          <h2>درب الصليب 2027</h2>
          <p className="lead">رحلة إيمانية مليئة بالمحبة والتضحية… حكاية تلمس القلب وتترك أثرًا لا يُنسى.</p>
          <div className="detail-list">
            <p><strong>الموعد المتوقع:</strong> أبريل 2027 (سيتم تحديد الأيام والمواعيد بدقة قريبًا)</p>
            <p><strong>المكان:</strong> كنيسة السيدة العذراء مريم — بطريق بيجام</p>
            <p><strong>التصنيف:</strong> عرض مسرحي روحي</p>
          </div>
          <div className="hero-actions">
            <Link className="btn btn-red" to="/booking?show=darb">سجّل اهتمامك الآن ✦</Link>
            <Link className="text-link" to="/productions">تصفح أعمالنا السابقة ←</Link>
          </div>
        </div>
      </section>
    </>
  );
}
