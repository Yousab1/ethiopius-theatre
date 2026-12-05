import { useEffect } from 'react';
import { useTheatre } from '../context/TheatreContext';

const defaultTiles = [
  { id: 'def-1', cls: 'gallery-one', label: 'من على الخشبة', description: '', image: '' },
  { id: 'def-2', cls: 'gallery-two', label: 'لحظات التحضير', description: '', image: '' },
  { id: 'def-3', cls: 'gallery-three', label: 'خلف الستار', description: '', image: '' },
  { id: 'def-4', cls: 'gallery-four', label: 'فريق العمل', description: '', image: '' },
  { id: 'def-5', cls: 'gallery-five', label: 'إضاءة ومشهد', description: '', image: '' },
  { id: 'def-6', cls: 'gallery-six', label: 'ذكريات العرض', description: '', image: '' },
];

function parseGalleryItems(rawBody) {
  if (!rawBody) return [];
  const marker = '<!--ETHIOPIUS_GALLERY_JSON:';
  const endMarker = ':ETHIOPIUS_GALLERY_JSON-->';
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

function stripGalleryBlock(rawBody) {
  if (!rawBody) return '';
  const marker = '<!--ETHIOPIUS_GALLERY_JSON:';
  const endMarker = ':ETHIOPIUS_GALLERY_JSON-->';
  const s = rawBody.indexOf(marker);
  const e = rawBody.indexOf(endMarker);
  if (s === -1 || e === -1) return rawBody.trim();
  return (rawBody.slice(0, s) + rawBody.slice(e + endMarker.length)).trim();
}

export default function GalleryPage() {
  const { pagesContent } = useTheatre();
  const pageData = pagesContent?.gallery || {};

  const customItems = parseGalleryItems(pageData.body || '');
  const cleanBody = stripGalleryBlock(pageData.body || '');
  const itemsToRender = customItems.length > 0 ? customItems : defaultTiles;

  useEffect(() => {
    document.title = `${pageData.title || 'معرض الصور'} | إثوبيوس`;
  }, [pageData.title]);

  return (
    <main className="container page-content">
      <section className="page-hero">
        <span className="eyebrow">ذكريات لا تنتهي</span>
        <h1 className="section-title">{pageData.title || 'معرض الصور'}</h1>
        <p className="lead-text">
          {pageData.subtitle || 'لحظات من التدريبات والكواليس والعروض.'}
        </p>
      </section>

      <section className="section-wrap">
        {cleanBody && (
          <p className="body-text" style={{ whiteSpace: 'pre-line', marginBottom: 18 }}>
            {cleanBody}
          </p>
        )}

        <div className="cards-grid">
          {itemsToRender.map((item, idx) => (
            <article key={item.id || `gal-${idx}`} className="prod-card">
              {item.image ? (
                <div className="prod-card-media" style={{ height: 240 }}>
                  <img
                    src={item.image}
                    alt={item.label || item.title || 'صورة المعرض'}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              ) : (
                <div
                  className={`gallery-tile ${item.cls || ''}`}
                  style={{ minHeight: 190, borderRadius: 12 }}
                >
                  <span>{item.label || item.title || 'لقطة'}</span>
                </div>
              )}
              <div className="prod-card-body">
                <h3>{item.label || item.title || 'لقطة من العرض'}</h3>
                {item.description && (
                  <p className="prod-desc">{item.description}</p>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
