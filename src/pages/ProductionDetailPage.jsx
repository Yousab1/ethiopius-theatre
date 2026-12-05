import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';
import { initialProductions } from '../data/productionsData';

export default function ProductionDetailPage() {
  const { id } = useParams();
  const { productions } = useTheatre();

  const sourceList = productions && productions.length > 0 ? productions : initialProductions;
  const production = sourceList.find((p) => p.id === id) || sourceList[0];

  if (!production) {
    return (
      <main className="container page-content">
        <div className="card-box">
          <h2>العرض غير متاح</h2>
          <Link to="/productions" className="btn btn-gold" style={{ marginTop: 12 }}>
            العودة إلى العروض
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="container page-content">
      <div className="card-box">
        <Link to="/productions" className="link-muted">← العودة للعروض</Link>
        <h1 style={{ marginTop: 10 }}>{production.title}</h1>
        <p className="prod-meta">
          {production.venue} • {production.date} • سعر المقعد: {production.price} ج.م
        </p>

        {production.image && (
          <img
            src={production.image}
            alt={production.title}
            className="prod-detail-img"
            style={{ width: '100%', maxHeight: 420, objectFit: 'cover', borderRadius: 12, margin: '16px 0' }}
          />
        )}

        <p className="muted-text" style={{ lineHeight: 1.8 }}>
          {production.description || 'عرض مسرحي من إنتاج إثوبيوس — مدرسة المسرح.'}
        </p>

        <div className="hero-actions" style={{ marginTop: 20 }}>
          <Link to={`/booking/${production.id}`} className="btn btn-gold">
            احجز مقاعدك الآن
          </Link>
          <Link to="/productions" className="btn btn-outline">
            كل العروض
          </Link>
        </div>
      </div>
    </main>
  );
}