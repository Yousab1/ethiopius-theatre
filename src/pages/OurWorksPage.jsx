import React, { useEffect } from 'react';
import { useTheatre } from '../context/TheatreContext';
import { initialProductions } from '../data/productionsData';

function parseJsonBlock(rawBody, marker, endMarker) {
  if (!rawBody) return [];
  const s = rawBody.indexOf(marker);
  const e = rawBody.indexOf(endMarker);
  if (s === -1 || e === -1) return [];
  try {
    const parsed = JSON.parse(rawBody.slice(s + marker.length, e));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function stripJsonBlock(rawBody, marker, endMarker) {
  if (!rawBody) return '';
  const s = rawBody.indexOf(marker);
  const e = rawBody.indexOf(endMarker);
  if (s === -1 || e === -1) return rawBody.trim();
  return (rawBody.slice(0, s) + rawBody.slice(e + endMarker.length)).trim();
}

export default function OurWorksPage() {
  const { productions, pagesContent } = useTheatre();
  const pageData = pagesContent?.['our-works'] || {};

  const savedWorks = parseJsonBlock(
    pageData.body || '',
    '<!--ETHIOPIUS_WORKS_JSON:',
    ':ETHIOPIUS_WORKS_JSON-->'
  );
  const cleanIntro = stripJsonBlock(
    pageData.body || '',
    '<!--ETHIOPIUS_WORKS_JSON:',
    ':ETHIOPIUS_WORKS_JSON-->'
  );

  const fallbackWorks = productions && productions.length > 0 ? productions : initialProductions;
  const works = savedWorks.length > 0 ? [...savedWorks, ...fallbackWorks] : fallbackWorks;

  useEffect(() => {
    document.title = `${pageData.title || 'عروضنا'} | إثوبيوس`;
  }, [pageData.title]);

  return (
    <main className="container page-content">
      <section className="section-head">
        <div>
          <span className="eyebrow">أرشيف المدرسة</span>
          <h1 className="section-title">{pageData.title || 'عروضنا'}</h1>
          <p className="muted-text">
            {pageData.subtitle || 'مختارات من عروض وإنتاجات مدرسة إثوبيوس المسرحية.'}
          </p>
          {cleanIntro && (
            <p className="body-text" style={{ whiteSpace: 'pre-line', marginTop: 10 }}>
              {cleanIntro}
            </p>
          )}
        </div>
      </section>

      <section className="cards-grid">
        {works.map((work, idx) => (
          <article key={work.id || `work-${idx}`} className="prod-card">
            {work.image && (
              <div className="prod-card-media">
                <img src={work.image} alt={work.title} />
              </div>
            )}
            <div className="prod-card-body">
              <h3>{work.title}</h3>
              {work.description && <p className="prod-desc">{work.description}</p>}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
