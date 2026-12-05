import React from 'react';
import { Link } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';
import { initialProductions } from '../data/productionsData';


function extractGalleryFromPage(pageObj) {
  const raw = (pageObj && (pageObj.body || pageObj.subtitle || '')) || '';
  const marker = '<!--ETHIOPIUS_GALLERY_JSON:';
  const start = raw.indexOf(marker);
  if (start !== -1) {
    const end = raw.indexOf('-->', start + marker.length);
    if (end !== -1) {
      try {
        const parsed = JSON.parse(raw.slice(start + marker.length, end).trim());
        if (Array.isArray(parsed)) return parsed;
      } catch {}
    }
  }
  return [];
}

export default function HomePage() {
  const { productions, schoolInfo, pagesContent } = useTheatre();
  const list = productions && productions.length > 0 ? productions : initialProductions;
  const currentList = list.filter((p) => p.status !== 'archive');
  const galleryItems = extractGalleryFromPage(pagesContent?.gallery);

  return (
    <main className="page-content home-flow">
      {/* يبدأ مباشرة بالعروض الحالية */}
      <section id="productions-section" className="container home-section">
        <div className="section-head">
          <div>
            <span className="eyebrow">العروض المسرحية</span>
            <h1 className="section-title">العروض الحالية</h1>
          </div>
          <Link to="/productions" className="btn btn-sm btn-outline">
            كل العروض الحالية ←
          </Link>
        </div>

        <div className="cards-grid">
          {currentList.map((prod) => (
            <article key={prod.id} className="prod-card">
              {prod.image && (
                <div className="prod-card-media">
                  <img src={prod.image} alt={prod.title} />
                </div>
              )}
              <div className="prod-card-body">
                <h3>{prod.title}</h3>
                <p className="prod-meta">
                  {prod.venue} • {prod.date}
                </p>
                <p className="prod-desc">{prod.description}</p>
                <div className="prod-card-footer">
                  <span className="price-tag">{prod.price} ج.م</span>
                  <div className="card-btns">
                    <Link to={`/productions/${prod.id}`} className="btn btn-sm btn-outline">
                      التفاصيل
                    </Link>
                    <Link to={`/booking/${prod.id}`} className="btn btn-sm btn-gold">
                      احجز مقعدك
                    </Link>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* يكمل بالسكرول: عنّا */}
      <section id="about-section" className="container home-section soft-band">
        <div className="two-col-grid">
          <div>
            <span className="eyebrow">عن المدرسة</span>
            <h2 className="section-title">{schoolInfo?.name || 'إثوبيوس — مدرسة المسرح'}</h2>
            <p className="lead-text">
              {schoolInfo?.tagline || 'حيث تتنفس الخشبة وتُصاغ الحكايات بحضور كامل'}
            </p>
            <p className="body-text">
              {schoolInfo?.aboutText ||
                'مدرسة مسرحية تجمع أصحاب المواهب والشغف، وتساعدهم على اكتشاف قدراتهم وتطويرها من خلال العمل الجماعي والتدريب وتقديم العروض المسرحية.'}
            </p>
            <Link to="/about" className="btn btn-gold" style={{ marginTop: 14 }}>
              اقرأ المزيد عنّا
            </Link>
          </div>
          <div className="highlight-box">
            <h3>رسالتنا على الخشبة</h3>
            <p>
              نؤمن بقوة الحكاية وصناعة لحظات صادقة بين الممثل والجمهور في فضاء تدريبي وإنتاجي متكامل.
            </p>
          </div>
        </div>
      </section>

      {/* المعرض */}
      <section id="gallery-section" className="container home-section soft-band">
        <div className="section-head">
          <div>
            <span className="eyebrow">لقطات من الكواليس</span>
            <h2 className="section-title">معرض الصور</h2>
          </div>
          <Link to="/gallery" className="btn btn-sm btn-outline">
            فتح المعرض ←
          </Link>
        </div>
        <div className="gallery-preview-grid">
          {(galleryItems.length > 0 ? galleryItems : list.filter((x) => x.image)).slice(0, 6).map((item, idx) => {
            const imgSrc = item.image || item.url || item.src;
            if (!imgSrc) return null;
            return (
              <div key={item.id || idx} className="gallery-tile">
                <img src={imgSrc} alt={item.title || item.caption || '\u0644\u0642\u0637\u0629 \u0645\u0646 \u0627\u0644\u0645\u0639\u0631\u0636'} />
              </div>
            );
          })}
        </div>
      </section>

      {/* تواصل معنا */}
      <section id="contact-section" className="container home-section">
        <div className="contact-banner">
          <div>
            <span className="eyebrow">تواصل معنا</span>
            <h2 className="section-title">هل لديك استفسار أو ترغب في الانضمام؟</h2>
            <p className="body-text">
              فريق إثوبيوس جاهز للرد على استفسارات الجمهور والطلاب والفرق المسرحية.
            </p>
          </div>
          <Link to="/contact" className="btn btn-gold">
            انتقل لصفحة التواصل
          </Link>
        </div>
      </section>
    </main>
  );
}