import React, { useState } from 'react';
import { useTheatre } from '../context/TheatreContext';

export default function ContactPage() {
  const { schoolInfo, pagesContent, sendContactMessage } = useTheatre();
  const pageData = pagesContent?.contact || {};

  const [formState, setFormState] = useState({
    name: '',
    email: '',
    subject: '',
    message: ''
  });
  const [statusMsg, setStatusMsg] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormState((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      await sendContactMessage(formState);
      setStatusMsg({
        type: 'success',
        text: 'تم إرسال رسالتك بنجاح، وسيتواصل معك فريق مدرسة إثوبيوس في أقرب وقت.'
      });
      setFormState({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.message || 'تعذر إرسال الرسالة، حاول مرة أخرى.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="page-container">
      <section className="page-section">
        <div className="page-header">
          <span className="eyebrow">{schoolInfo?.name || 'إثوبيوس — مدرسة المسرح'}</span>
          <h1>{pageData.title || 'تواصل معنا'}</h1>
          <p className="subtitle">
            {pageData.subtitle || schoolInfo?.tagline || 'يسعدنا تواصلك معنا للاستفسارات والعروض والبرامج المسرحية.'}
          </p>
        </div>

        <form className="form-card contact-form-stacked" id="contactForm" onSubmit={handleSubmit}>
          <h2>ابعت رسالتك</h2>

          <label>
            الاسم
            <input
              required
              type="text"
              name="name"
              placeholder="اسمك"
              value={formState.name}
              onChange={handleChange}
            />
          </label>

          <label>
            البريد الإلكتروني
            <input
              required
              type="email"
              name="email"
              placeholder="name@example.com"
              value={formState.email}
              onChange={handleChange}
            />
          </label>

          <label>
            موضوع الرسالة
            <input
              required
              type="text"
              name="subject"
              placeholder="موضوع الرسالة"
              value={formState.subject}
              onChange={handleChange}
            />
          </label>

          <label>
            رسالتك
            <textarea
              required
              name="message"
              placeholder="اكتب رسالتك هنا..."
              value={formState.message}
              onChange={handleChange}
            />
          </label>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'جاري الإرسال...' : 'إرسال الرسالة'}
          </button>

          {statusMsg && (
            <div
              className={`alert-box ${statusMsg.type === 'success' ? 'alert-success' : 'alert-error'}`}
              style={{ marginTop: 12 }}
              role="status"
            >
              {statusMsg.text}
            </div>
          )}
        </form>
      </section>
    </main>
  );
}