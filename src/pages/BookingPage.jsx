import React, { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';
import SeatMap, { formatSeatLabel } from '../components/SeatMap';

export default function BookingPage() {
  const { id } = useParams();
  const { productions, currentUser, createBooking } = useTheatre();

  const production = useMemo(
    () => productions.find((p) => p.id === id) || productions[0],
    [productions, id]
  );

  const [selectedSeats, setSelectedSeats] = useState([]);
  const [customerName, setCustomerName] = useState(currentUser?.name || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [lastBooking, setLastBooking] = useState(null);

  if (!production) {
    return (
      <main className="container page-content">
        <div className="card-box"><h2>لا يوجد عرض متاح</h2></div>
      </main>
    );
  }

  const handleToggleSeat = (code) => {
    setFeedback(null);
    setSelectedSeats((prev) =>
      prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      setFeedback({ type: 'error', text: 'سجّل دخولك بالبريد الإلكتروني وكلمة المرور أولًا لإتمام الحجز.' });
      return;
    }

    const res = await createBooking({
      productionId: production.id,
      customerName: customerName || currentUser.name,
      customerPhone,
      selectedSeats
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }

    setLastBooking(res.booking);
    setSelectedSeats([]);
    setFeedback({
      type: 'success',
      text: 'تم تسجيل الحجز في قاعدة البيانات! الكراسي أصبحت بلون موف بانتظار تأكيد الدفع.'
    });
  };

  const totalPrice = selectedSeats.length * (Number(production.price) || 0);

  return (
    <main className="container page-content">
      <div className="booking-header-card">
        <Link to="/productions" className="link-muted">← العودة للعروض</Link>
        <h1>{production.title}</h1>
        <p className="prod-meta">
          {production.venue} • {production.date} • سعر المقعد: {production.price} ج.م
        </p>
      </div>

      <div className="booking-layout">
        <section className="card-box">
          <h2>اختر كراسيك</h2>
          <SeatMap
            rows={production.seatConfig?.rows || 5}
            cols={production.seatConfig?.cols || 8}
            blockedSeats={production.seatConfig?.blockedSeats || []}
            seatsStatus={production.seatsStatus || {}}
            selectedSeats={selectedSeats}
            onToggleSeat={handleToggleSeat}
          />
        </section>

        <aside className="card-box">
          <h2>ملخص الحجز</h2>

          {!currentUser ? (
            <div className="alert-box alert-error">
              يجب تسجيل الدخول بحسابك (إيميل + باسورد) قبل الحجز عشان يظهر إيميلك في الحجز.
              <div style={{ marginTop: 10 }}>
                <Link to="/auth" className="btn btn-sm btn-gold">تسجيل الدخول / إنشاء حساب</Link>
              </div>
            </div>
          ) : (
            <p className="muted-text">
              الحجز باسم الحساب: <strong>{currentUser.email}</strong>
            </p>
          )}

          <div className="selected-list">
            <strong>الكراسي المحددة ({selectedSeats.length}):</strong>
            {selectedSeats.length === 0 ? (
              <p className="muted-text">اختر كرسيًا أخضر أو أكثر.</p>
            ) : (
              <div className="chips-wrap">
                {selectedSeats.map((s) => (
                  <span key={s} className="seat-chip">{formatSeatLabel(s)}</span>
                ))}
              </div>
            )}
          </div>

          <div className="total-row">
            <span>الإجمالي:</span>
            <strong>{totalPrice} ج.م</strong>
          </div>

          <form onSubmit={handleSubmit} className="form-stack">
            <label>
              الاسم الكامل
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
            </label>
            <label>
              رقم الهاتف
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                required
              />
            </label>

            {feedback && (
              <div className={`alert-box ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
                {feedback.text}
              </div>
            )}

            <button type="submit" className="btn btn-gold full-width">
              تأكيد الحجز (موف)
            </button>
          </form>

          {lastBooking && (
            <div className="receipt-box">
              <strong>تم تسجيل الحجز #{lastBooking.id}</strong>
              <p>الإيميل: {lastBooking.customerEmail}</p>
              <p>الكراسي: {lastBooking.seats.map(formatSeatLabel).join(' ، ')}</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
