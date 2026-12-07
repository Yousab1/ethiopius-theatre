import React from 'react';
import { Link } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';
import { initialProductions } from '../data/productionsData';

export default function ProductionsPage() {
  const { productions } = useTheatre();
  const sourceList = productions && productions.length > 0 ? productions : initialProductions;

  const currentProductions = sourceList.filter((p) => p.status !== 'archive');

  return (
    <main className="container page-content">
      <section className="section-head">
        <div>
          <span className="eyebrow">احجز تذكرتك الآن</span>
          <h1 className="section-title">العروض الحالية</h1>
          <p className="muted-text">
            اختر العرض المتاح حاليًا وادخل لخريطة الكراسي لتأكيد حجزك.
          </p>
        </div>
        <Link to="/our-works" className="btn btn-sm btn-outline">
          شاهد عروضنا السابقة ←
        </Link>
      </section>

      <section className="cards-grid">
        {currentProductions.map((prod) => (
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
      </section>
    </main>
  );
}