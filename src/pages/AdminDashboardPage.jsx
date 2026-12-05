import React, { useState } from 'react';
import { useTheatre } from '../context/TheatreContext';
import SeatMap, { formatSeatLabel } from '../components/SeatMap';

export default function AdminDashboardPage() {
  const {
    productions,
    bookings,
    usersList,
    schoolInfo,
    pagesContent,
    messages,
    currentUser,
    loginUser,
    logoutUser,
    addProduction,
    updateProductionSeatsConfig,
    deleteProduction,
    confirmBookingPayment,
    cancelBooking,
    setUserRoleByEmail,
    deleteUserById,
    saveSchoolInfo,
    updatePageContent,
    markMessageRead,
    deleteContactMessage
  } = useTheatre();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');

  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [date, setDate] = useState('');
  const [price, setPrice] = useState(150);
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('');
  const [rows, setRows] = useState(5);
  const [cols, setCols] = useState(8);
  const [statusMsg, setStatusMsg] = useState('');

  const [selectedProdId, setSelectedProdId] = useState(productions[0]?.id || '');
  const activeProd = productions.find((p) => p.id === selectedProdId) || productions[0];
  const [editRows, setEditRows] = useState(activeProd?.seatConfig?.rows || 5);
  const [editCols, setEditCols] = useState(activeProd?.seatConfig?.cols || 8);

  const [roleEmail, setRoleEmail] = useState('');
  const [roleValue, setRoleValue] = useState('admin');

  const [infoForm, setInfoForm] = useState(schoolInfo);

  const handleFeedback = (fb) => {
    if (!fb) return;
    setStatusMsg(typeof fb === 'string' ? fb : fb.text || '');
  };

  if (!currentUser || currentUser.role !== 'admin') {
    const handleAdminLogin = async (e) => {
      e.preventDefault();
      setAuthMsg('');
      const res = await loginUser({ email, password });
      if (!res.ok) {
        setAuthMsg(res.message || 'بيانات الدخول غير صحيحة.');
        return;
      }
      if (res.user?.role !== 'admin') {
        setAuthMsg('هذا الحساب مسجل كمستخدم عادي وليس له صلاحية دخول الداشبورد.');
      }
    };

    return (
      <main className="container page-content">
        <div className="card-box login-card">
          <h1>تسجيل دخول الأدمن</h1>
          <p className="muted-text">
            أدخل البريد الإلكتروني وكلمة المرور لحساب يمتلك صلاحية الأدمن في قاعدة بيانات SQL.
          </p>

          <form onSubmit={handleAdminLogin} className="form-stack">
            <label>
              البريد الإلكتروني
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              كلمة المرور
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>

            {authMsg && <div className="alert-box alert-error">{authMsg}</div>}

            <button type="submit" className="btn btn-gold full-width">
              دخول الداشبورد
            </button>
          </form>
        </div>
      </main>
    );
  }

  const handleCreateProd = async (e) => {
    e.preventDefault();
    const res = await addProduction({ title, venue, date, price, description, image, rows, cols });
    if (res.ok) {
      setTitle('');
      setVenue('');
      setDate('');
      setDescription('');
      setImage('');
      setStatusMsg('تم إضافة العرض وكراسي المسرح في قاعدة البيانات SQL.');
    } else {
      setStatusMsg(res.message || 'تعذر إضافة العرض.');
    }
  };

  const handleSaveSeats = async (e) => {
    e.preventDefault();
    if (!activeProd) return;
    await updateProductionSeatsConfig(activeProd.id, editRows, editCols);
    setStatusMsg(`تم تحديث كراسي "${activeProd.title}".`);
  };

  const handleRoleSubmit = async (e) => {
    e.preventDefault();
    const res = await setUserRoleByEmail(roleEmail, roleValue);
    setStatusMsg(res.ok ? 'تم تحديث صلاحية المستخدم بنجاح.' : res.message);
    if (res.ok) setRoleEmail('');
  };

  
  const handleDeleteUser = async (u) => {
    if (!u || !u.id) return;
    const res = await deleteUserById(u.id);
    setStatusMsg(res && res.ok ? `تم حذف الحساب ${u.email || ''} بنجاح.` : ((res && res.message) || 'تعذر حذف المستخدم.'));
  };

  const handleInfoSave = async (e) => {
    e.preventDefault();
    await saveSchoolInfo(infoForm);
    setStatusMsg('تم حفظ بيانات المدرسة.');
  };

  return (
    <main className="container page-content">
      <div className="admin-topbar">
        <div>
          <h1>لوحة تحكم الأدمن (SQL)</h1>
          <p className="muted-text">مرحبًا {currentUser.email}</p>
        </div>
        <button type="button" onClick={logoutUser} className="btn btn-outline">
          تسجيل الخروج
        </button>
      </div>

      {statusMsg && <div className="alert-box alert-success">{statusMsg}</div>}

      <section className="card-box section-block">
        <h2>الحجوزات وتأكيد الدفع (موف ← أحمر)</h2>
        <div className="table-responsive">
          <table className="admin-table">
            <thead>
              <tr>
                <th>العرض</th>
                <th>الاسم</th>
                <th>إيميل الحاجز</th>
                <th>الهاتف</th>
                <th>الكراسي</th>
                <th>الإجمالي</th>
                <th>الحالة</th>
                <th>إجراء</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((bk) => (
                <tr key={bk.id}>
                  <td>{bk.productionTitle}</td>
                  <td>{bk.customerName}</td>
                  <td>{bk.customerEmail}</td>
                  <td>{bk.customerPhone}</td>
                  <td>{(bk.seats || []).map(formatSeatLabel).join(' ، ')}</td>
                  <td>{bk.totalAmount} ج.م</td>
                  <td>
                    {bk.status === 'paid' && <span className="status-pill pill-red">مؤكد (أحمر)</span>}
                    {bk.status === 'pending' && <span className="status-pill pill-purple">محجوز (موف)</span>}
                    {bk.status === 'cancelled' && <span className="status-pill pill-muted">ملغي (أخضر)</span>}
                  </td>
                  <td className="actions-cell">
                    {bk.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => confirmBookingPayment(bk.id)}
                        className="btn btn-sm btn-red"
                      >
                        تأكيد الدفع
                      </button>
                    )}
                    {bk.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => cancelBooking(bk.id)}
                        className="btn btn-sm btn-outline"
                      >
                        إلغاء
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <MessagesInboxSection
        messages={messages}
        markMessageRead={markMessageRead}
        deleteContactMessage={deleteContactMessage}
      />

      <CurrentProductionsManagerSection productions={productions} setFeedback={handleFeedback} />

      <GalleryManagerSection pagesContent={pagesContent} updatePageContent={updatePageContent} setFeedback={handleFeedback} />

      <PageEditorSection
        pagesContent={pagesContent}
        updatePageContent={updatePageContent}
        setFeedback={handleFeedback}
      />

      <section className="card-box section-block">
        <h2>إضافة عرض جديد وتصميم كراسيه</h2>
        <form onSubmit={handleCreateProd} className="admin-grid-form">
          <label>
            اسم العرض
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label>
            المسرح / القاعة
            <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} required />
          </label>
          <label>
            الموعد
            <input type="text" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            سعر المقعد (ج.م)
            <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label>
            عدد الصفوف
            <input type="number" min="1" max="20" value={rows} onChange={(e) => setRows(e.target.value)} />
          </label>
          <label>
            عدد الكراسي في الصف
            <input type="number" min="1" max="24" value={cols} onChange={(e) => setCols(e.target.value)} />
          </label>
          <div className="full-span" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label>صورة العرض من الجهاز (اختياري)</label>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="file" accept="image/*" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  try {
                    const token = localStorage.getItem('ethiopius_sql_token') || '';
                    const res = await fetch('http://localhost:4000/api/upload', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                      body: JSON.stringify({ fileName: file.name, dataUrl: reader.result })
                    });
                    const data = await res.json();
                    if (!res.ok || !data.url) throw new Error(data.error || 'فشل رفع الصورة');
                    setImage(data.url);
                  } catch (err) {
                    console.error(err);
                  }
                };
                reader.readAsDataURL(file);
              }} />
              {image && (<button type="button" className="btn btn-outline" onClick={() => setImage('')}>إزالة الصورة</button>)}
            </div>
            {image && (<img src={image} alt="معاينة صورة العرض" style={{ width: '180px', height: '110px', objectFit: 'cover', borderRadius: '8px' }} />)}
          </div>
          <label className="full-span">
            الوصف
            <textarea rows="2" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div className="full-span">
            <SeatMap rows={Number(rows) || 1} cols={Number(cols) || 1} readOnly />
          </div>
          <div className="full-span">
            <button type="submit" className="btn btn-gold">حفظ العرض</button>
          </div>
        </form>
      </section>

      {activeProd && (
        <section className="card-box section-block">
          <h2>تعديل كراسي عرض قائم</h2>
          <div className="inline-controls">
            <label>
              اختر العرض:
              <select
                value={activeProd.id}
                onChange={(e) => {
                  setSelectedProdId(e.target.value);
                  const found = productions.find((p) => p.id === e.target.value);
                  if (found) {
                    setEditRows(found.seatConfig?.rows || 5);
                    setEditCols(found.seatConfig?.cols || 8);
                  }
                }}
              >
                {productions.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => deleteProduction(activeProd.id)}
              className="btn btn-sm btn-outline"
            >
              حذف العرض
            </button>
          </div>

          <form onSubmit={handleSaveSeats} className="inline-controls" style={{ marginTop: 12 }}>
            <label>
              الصفوف:
              <input type="number" min="1" max="20" value={editRows} onChange={(e) => setEditRows(e.target.value)} />
            </label>
            <label>
              الكراسي في الصف:
              <input type="number" min="1" max="24" value={editCols} onChange={(e) => setEditCols(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-gold">تحديث الكراسي</button>
          </form>

          <div style={{ marginTop: 14 }}>
            <SeatMap
              rows={Number(editRows) || 1}
              cols={Number(editCols) || 1}
              seatsStatus={activeProd.seatsStatus || {}}
              readOnly
            />
          </div>
        </section>
      )}

      <section className="card-box section-block">
        <h2>إدارة صلاحيات المستخدمين (تعيين أدمن / مدير المدرسة)</h2>
        <form onSubmit={handleRoleSubmit} className="inline-controls">
          <label>
            بريد مستخدم مسجل:
            <input
              type="email"
              value={roleEmail}
              onChange={(e) => setRoleEmail(e.target.value)}
              required
            />
          </label>
          <label>
            الدور:
            <select value={roleValue} onChange={(e) => setRoleValue(e.target.value)}>
              <option value="admin">admin (أدمن / مدير مدرسة)</option>
              <option value="user">user (مستخدم عادي)</option>
            </select>
          </label>
          <button type="submit" className="btn btn-gold">تطبيق الصلاحية</button>
        </form>

        <div className="table-responsive" style={{ marginTop: 16 }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>الاسم</th>
                <th>البريد الإلكتروني</th>
                <th>الصلاحية</th>
              </tr>
            </thead>
            <tbody>
              {usersList.map((u) => {
                const isProtected =
                  String(u.email || '').toLowerCase() === 'admin@ethiopius.theatre' ||
                  String(u.id) === String(currentUser?.id || '');
                return (
                  <tr key={u.id}>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                    <td style={{ textAlign: 'center', width: 84 }}>
                      {!isProtected ? (
                        <button
                          type="button"
                          title="حذف الحساب"
                          onClick={() => handleDeleteUser(u)}
                          style={{
                            background: 'rgba(255, 90, 90, 0.08)',
                            border: '1px solid rgba(255, 90, 90, 0.5)',
                            color: '#ff6b6b',
                            borderRadius: 6,
                            padding: '3px 10px',
                            cursor: 'pointer',
                            fontWeight: 700,
                            fontSize: '0.82rem'
                          }}
                        >
                          حذف
                        </button>
                      ) : (
                        <span style={{ opacity: 0.4 }}>-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card-box section-block">
        <h2>بيانات المدرسة</h2>
        <form onSubmit={handleInfoSave} className="form-stack">
          <label>
            اسم المدرسة
            <input
              type="text"
              value={infoForm.name}
              onChange={(e) => setInfoForm({ ...infoForm, name: e.target.value })}
            />
          </label>
          <label>
            نبذة المدرسة
            <textarea
              rows="2"
              value={infoForm.aboutText}
              onChange={(e) => setInfoForm({ ...infoForm, aboutText: e.target.value })}
            />
          </label>
          <button type="submit" className="btn btn-gold">حفظ البيانات</button>
        </form>
      </section>
    </main>
  );
}

function ImageUploadField({ label = 'اختر صورة من الجهاز', onUploaded, setFeedback }) {
  const inputRef = React.useRef(null);
  const [uploading, setUploading] = React.useState(false);
  const [pickedName, setPickedName] = React.useState('');

  const handleFileChange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setPickedName(file.name);
    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة من الجهاز.'));
        reader.readAsDataURL(file);
      });

      const token = localStorage.getItem('ethiopius_sql_token') || '';
      const res = await fetch('http://localhost:4000/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ dataUrl, fileName: file.name })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.message || 'فشل رفع الصورة على السيرفر.');
      }
      onUploaded(data.url);
      setFeedback?.(`تم رفع الصورة "${file.name}" بنجاح.`);
    } catch (err) {
      setFeedback?.(err.message || 'حدث خطأ أثناء رفع الصورة.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />
      <button
        type="button"
        className="btn btn-sm btn-outline"
        disabled={uploading}
        onClick={() => inputRef.current && inputRef.current.click()}
      >
        {uploading ? 'جاري الرفع...' : label}
      </button>
      <span className="muted-text" style={{ fontSize: '0.85rem' }}>
        {pickedName ? `الملف المختار: ${pickedName}` : 'لم يتم اختيار ملف بعد'}
      </span>
    </div>
  );
}

function CurrentProductionsManagerSection({ productions, setFeedback }) {
  const list = Array.isArray(productions) ? productions : [];
  const [selectedId, setSelectedId] = React.useState(list[0]?.id || '');
  const current = list.find((item) => item.id === selectedId) || list[0] || null;

  const [title, setTitle] = React.useState(current?.title || '');
  const [venue, setVenue] = React.useState(current?.venue || '');
  const [date, setDate] = React.useState(current?.date || '');
  const [price, setPrice] = React.useState(current?.price ?? 0);
  const [description, setDescription] = React.useState(current?.description || '');
  const [image, setImage] = React.useState(current?.image || '');
  const [uploadingImg, setUploadingImg] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!current && list[0]) {
      setSelectedId(list[0].id);
      return;
    }
    if (current) {
      setTitle(current.title || '');
      setVenue(current.venue || '');
      setDate(current.date || '');
      setPrice(current.price ?? 0);
      setDescription(current.description || '');
      setImage(current.image || '');
    }
  }, [selectedId, productions]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
        reader.readAsDataURL(file);
      });
      const token = localStorage.getItem('ethiopius_sql_token') || '';
      const res = await fetch('http://localhost:4000/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ dataUrl, fileName: file.name })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.url) throw new Error(data.message || 'فشل رفع الصورة.');
      setImage(data.url);
      setFeedback?.('تم رفع صورة العرض بنجاح.');
    } catch (err) {
      setFeedback?.(err.message || 'حدث خطأ أثناء رفع الصورة.');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!current) return;
    setSaving(true);
    try {
      const token = localStorage.getItem('ethiopius_sql_token') || '';
      const res = await fetch(`http://localhost:4000/api/admin/productions/${current.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          title,
          venue,
          date,
          price: Number(price) || 0,
          description,
          image
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'تعذر حفظ تعديل العرض.');
      setFeedback?.('تم تحديث العرض بنجاح. حدّث الصفحة (Ctrl + F5) لمشاهدة التعديل في العروض الحالية.');
    } catch (err) {
      setFeedback?.(err.message || 'حدث خطأ أثناء تحديث العرض.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!current) return;
    setSaving(true);
    try {
      const token = localStorage.getItem('ethiopius_sql_token') || '';
      const res = await fetch(`http://localhost:4000/api/admin/productions/${current.id}`, {
        method: 'DELETE',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'تعذر حذف العرض.');
      setFeedback?.('تم حذف العرض بنجاح.');
    } catch (err) {
      setFeedback?.(err.message || 'حدث خطأ أثناء حذف العرض.');
    } finally {
      setSaving(false);
    }
  };

  if (!current) return null;

  return (
    <section className="card-box section-block">
      <h2>تعديل أو حذف عرض حالي (العروض الحالية)</h2>
      <form onSubmit={handleUpdate} className="admin-grid-form">
        <label className="full-span">
          اختر العرض المراد تعديله أو حذفه
          <select value={current.id} onChange={(e) => setSelectedId(e.target.value)}>
            {list.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </label>

        <label>
          اسم العرض
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>

        <label>
          المسرح / القاعة
          <input type="text" value={venue} onChange={(e) => setVenue(e.target.value)} required />
        </label>

        <label>
          الموعد
          <input type="text" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>

        <label>
          السعر (ج.م)
          <input type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>

        <label className="full-span">
          تغيير الصورة من الجهاز (أو إزالة الصورة)
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
            <ImageUploadField label="اختيار صورة العرض" onUploaded={(url) => setImage(url)} setFeedback={setFeedback} />
            {image && (
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setImage('')}
              >
                إزالة الصورة
              </button>
            )}
          </div>
        </label>

        {image && (
          <div className="full-span">
            <img
              src={image}
              alt={title}
              style={{ maxWidth: 220, maxHeight: 140, objectFit: 'cover', borderRadius: 10 }}
            />
          </div>
        )}

        <label className="full-span">
          الوصف
          <textarea rows="2" value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>

        <div className="full-span" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-gold" disabled={saving || uploadingImg}>
            {saving ? 'جاري الحفظ...' : 'حفظ تعديلات العرض'}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleDelete}
            disabled={saving || uploadingImg}
          >
            حذف هذا العرض
          </button>
        </div>
      </form>
    </section>
  );
}

function GalleryManagerSection({ pagesContent, updatePageContent, setFeedback }) {
  const galleryData = pagesContent?.gallery || { title: 'معرض الصور', subtitle: '', body: '' };
  const rawBody = galleryData.body || '';

  const parseItems = (txt) => {
    const sTag = '<!--ETHIOPIUS_GALLERY_JSON:';
    const eTag = ':ETHIOPIUS_GALLERY_JSON-->';
    const s = txt.indexOf(sTag);
    const e = txt.indexOf(eTag);
    if (s === -1 || e === -1) return [];
    try {
      const arr = JSON.parse(txt.slice(s + sTag.length, e));
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  };

  const stripBlock = (txt) => {
    const sTag = '<!--ETHIOPIUS_GALLERY_JSON:';
    const eTag = ':ETHIOPIUS_GALLERY_JSON-->';
    const s = txt.indexOf(sTag);
    const e = txt.indexOf(eTag);
    if (s === -1 || e === -1) return txt.trim();
    return (txt.slice(0, s) + txt.slice(e + eTag.length)).trim();
  };

  const buildBody = (cleanText, items) => {
    const base = (cleanText || '').trim();
    if (!items || items.length === 0) return base;
    return `${base}\n\n<!--ETHIOPIUS_GALLERY_JSON:${JSON.stringify(items)}:ETHIOPIUS_GALLERY_JSON-->`.trim();
  };

  const items = parseItems(rawBody);
  const cleanText = stripBlock(rawBody);

  const [label, setLabel] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [imgUrl, setImgUrl] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [localMsg, setLocalMsg] = React.useState('');

  const notify = (msg) => {
    setLocalMsg(msg);
    setFeedback?.(msg);
  };

  const handleAdd = async () => {
    setLocalMsg('');
    if (!imgUrl.trim() && !label.trim()) {
      notify('اختر صورة من الجهاز أو اكتب عنوانًا للصورة أولًا.');
      return;
    }
    setSaving(true);
    try {
      const nextItems = [
        {
          id: 'gal-' + Date.now(),
          label: label.trim() || 'لقطة من العرض',
          description: desc.trim(),
          image: imgUrl.trim()
        },
        ...items
      ];
      const result = await updatePageContent('gallery', {
        title: galleryData.title || 'معرض الصور',
        subtitle: galleryData.subtitle || 'لحظات من التدريبات والكواليس والعروض.',
        body: buildBody(cleanText, nextItems)
      });
      if (result && result.ok === false) {
        throw new Error(result.message || 'تعذر حفظ المعرض في قاعدة البيانات.');
      }
      setLabel('');
      setDesc('');
      setImgUrl('');
      notify('تمت إضافة الصورة وحفظها في معرض الصور بنجاح.');
    } catch (err) {
      notify(err.message || 'تعذر حفظ صورة المعرض.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (id) => {
    setLocalMsg('');
    setSaving(true);
    try {
      const nextItems = items.filter((x) => x.id !== id);
      const result = await updatePageContent('gallery', {
        title: galleryData.title || 'معرض الصور',
        subtitle: galleryData.subtitle || 'لحظات من التدريبات والكواليس والعروض.',
        body: buildBody(cleanText, nextItems)
      });
      if (result && result.ok === false) {
        throw new Error(result.message || 'تعذر حذف الصورة من المعرض.');
      }
      notify('تم حذف الصورة من معرض الصور.');
    } catch (err) {
      notify(err.message || 'تعذر حذف الصورة.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card-box section-block">
      <h2>إدارة معرض الصور (رفع صور من الجهاز)</h2>
      <div className="admin-grid-form">
        <label>
          عنوان / تصنيف الصورة
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="مثال: من على الخشبة أو خلف الستار"
          />
        </label>

        <label>
          اختر الصورة من الجهاز
          <ImageUploadField
            label="اختيار صورة للمعرض"
            onUploaded={(url) => {
              setImgUrl(url);
              setLocalMsg('تم رفع الصورة بنجاح، اضغط "إضافة الصورة للمعرض" للحفظ.');
            }}
            setFeedback={notify}
          />
        </label>

        <label className="full-span">
          وصف مختصر (اختياري)
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="تفاصيل قصيرة عن اللقطة..."
          />
        </label>
      </div>

      {imgUrl && (
        <div style={{ marginTop: 10 }}>
          <img
            src={imgUrl}
            alt="معاينة صورة المعرض"
            style={{ maxWidth: 220, maxHeight: 140, objectFit: 'cover', borderRadius: 10 }}
          />
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn btn-gold"
          onClick={handleAdd}
          disabled={saving}
        >
          {saving ? 'جاري الحفظ...' : 'إضافة الصورة للمعرض'}
        </button>
      </div>

      {localMsg && (
        <p style={{ marginTop: 10, color: '#f6e7b2', fontWeight: 600 }}>
          {localMsg}
        </p>
      )}

      {items.length > 0 && (
        <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
          {items.map((it) => (
            <div
              key={it.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {it.image && (
                  <img
                    src={it.image}
                    alt={it.label}
                    style={{ width: 64, height: 46, objectFit: 'cover', borderRadius: 6 }}
                  />
                )}
                <div>
                  <strong>{it.label}</strong>
                  {it.description && <div className="muted-text" style={{ fontSize: '0.85rem' }}>{it.description}</div>}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => handleRemove(it.id)}
                disabled={saving}
              >
                حذف
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
function PageEditorSection({ pagesContent, updatePageContent, setFeedback }) {
  const defaultPagesList = [
    { slug: 'home', label: 'الرئيسية' },
    { slug: 'about', label: 'عن إثوبيوس' },
    { slug: 'productions', label: 'العروض الحالية' },
    { slug: 'our-works', label: 'عروضنا' },
    { slug: 'gallery', label: 'معرض الصور' },
    { slug: 'contact', label: 'تواصل معنا' }
  ];

  const [selectedSlug, setSelectedSlug] = React.useState('our-works');
  const currentData = pagesContent?.[selectedSlug] || { title: '', subtitle: '', body: '' };

  const [title, setTitle] = React.useState(currentData.title || '');
  const [subtitle, setSubtitle] = React.useState(currentData.subtitle || '');
  const [body, setBody] = React.useState(currentData.body || '');
  const [saving, setSaving] = React.useState(false);

  const [archiveTitle, setArchiveTitle] = React.useState('');
  const [archiveDesc, setArchiveDesc] = React.useState('');
  const [archiveImg, setArchiveImg] = React.useState('');
  const [uploadingArchiveImg, setUploadingArchiveImg] = React.useState(false);

  const parseArchiveItems = (rawBody) => {
    if (!rawBody) return [];
    const startTag = '<!--ETHIOPIUS_WORKS_JSON:';
    const endTag = ':ETHIOPIUS_WORKS_JSON-->';
    const s = rawBody.indexOf(startTag);
    const e = rawBody.indexOf(endTag);
    if (s === -1 || e === -1) return [];
    try {
      const parsed = JSON.parse(rawBody.slice(s + startTag.length, e));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const stripArchiveBlock = (rawBody) => {
    if (!rawBody) return '';
    const startTag = '<!--ETHIOPIUS_WORKS_JSON:';
    const endTag = ':ETHIOPIUS_WORKS_JSON-->';
    const s = rawBody.indexOf(startTag);
    const e = rawBody.indexOf(endTag);
    if (s === -1 || e === -1) return rawBody.trim();
    return (rawBody.slice(0, s) + rawBody.slice(e + endTag.length)).trim();
  };

  const composeBodyWithArchive = (cleanText, items) => {
    const baseText = (cleanText || '').trim();
    if (!items || items.length === 0) return baseText;
    return `${baseText}\n\n<!--ETHIOPIUS_WORKS_JSON:${JSON.stringify(items)}:ETHIOPIUS_WORKS_JSON-->`.trim();
  };

  const archiveItems = parseArchiveItems(currentData.body || '');
  const visibleBodyText = selectedSlug === 'our-works' ? stripArchiveBlock(body) : body;

  React.useEffect(() => {
    const data = pagesContent?.[selectedSlug] || { title: '', subtitle: '', body: '' };
    setTitle(data.title || '');
    setSubtitle(data.subtitle || '');
    setBody(selectedSlug === 'our-works' ? stripArchiveBlock(data.body || '') : (data.body || ''));
  }, [selectedSlug, pagesContent]);

  const handleArchiveFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingArchiveImg(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
        reader.readAsDataURL(file);
      });
      const token =
        localStorage.getItem('ethiopius_sql_token') || '';
      const res = await fetch('http://localhost:4000/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ dataUrl, fileName: file.name })
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.url) {
        throw new Error(data.message || 'فشل رفع الصورة.');
      }
      setArchiveImg(data.url);
      setFeedback?.('تم رفع صورة العرض القديم بنجاح.');
    } catch (err) {
      setFeedback?.(err.message || 'حدث خطأ أثناء رفع الصورة.');
    } finally {
      setUploadingArchiveImg(false);
      e.target.value = '';
    }
  };

  const handleAddArchiveWork = async () => {
    if (!archiveTitle.trim()) {
      setFeedback?.('يرجى إدخال اسم العرض القديم أولًا.');
      return;
    }
    setSaving(true);
    try {
      const existingItems = parseArchiveItems(currentData.body || '');
      const nextItems = [
        {
          id: 'arch-' + Date.now(),
          title: archiveTitle.trim(),
          description: archiveDesc.trim(),
          image: archiveImg.trim()
        },
        ...existingItems
      ];
      const nextBody = composeBodyWithArchive(visibleBodyText, nextItems);
      await updatePageContent('our-works', { title, subtitle, body: nextBody });
      setArchiveTitle('');
      setArchiveDesc('');
      setArchiveImg('');
      setFeedback?.('تمت إضافة العرض القديم وحفظه في صفحة عروضنا.');
    } catch (err) {
      setFeedback?.(err.message || 'تعذر حفظ العرض القديم.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArchiveWork = async (idToRemove) => {
    setSaving(true);
    try {
      const existingItems = parseArchiveItems(currentData.body || '');
      const nextItems = existingItems.filter((item) => item.id !== idToRemove);
      const nextBody = composeBodyWithArchive(visibleBodyText, nextItems);
      await updatePageContent('our-works', { title, subtitle, body: nextBody });
      setFeedback?.('تم حذف العرض القديم من صفحة عروضنا.');
    } catch (err) {
      setFeedback?.(err.message || 'تعذر حذف العرض القديم.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const finalBody =
        selectedSlug === 'our-works'
          ? composeBodyWithArchive(visibleBodyText, parseArchiveItems(currentData.body || ''))
          : body;
      await updatePageContent(selectedSlug, { title, subtitle, body: finalBody });
      setFeedback?.('تم حفظ محتوى الصفحة بنجاح.');
    } catch (err) {
      setFeedback?.(err.message || 'تعذر حفظ محتوى الصفحة.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card-box section-block">
      <h2>تعديل محتوى الصفحات</h2>
      <form onSubmit={handleSave} className="admin-grid-form">
        <label className="full-span">
          اختر الصفحة المراد تعديلها
          <select value={selectedSlug} onChange={(e) => setSelectedSlug(e.target.value)}>
            {defaultPagesList.map((pg) => (
              <option key={pg.slug} value={pg.slug}>
                {pg.label}
              </option>
            ))}
          </select>
        </label>

        <label className="full-span">
          عنوان الصفحة
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>

        <label className="full-span">
          العنوان الفرعي / نبذة قصيرة
          <input type="text" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </label>

        <label className="full-span">
          النص التفصيلي للصفحة
          <textarea rows="4" value={visibleBodyText} onChange={(e) => setBody(e.target.value)} />
        </label>

        {selectedSlug === 'our-works' && (
          <div
            className="full-span"
            style={{
              marginTop: 8,
              padding: 16,
              borderRadius: 12,
              border: '1px solid rgba(212, 175, 55, 0.35)',
              background: 'rgba(15, 11, 18, 0.75)'
            }}
          >
            <h3 style={{ marginTop: 0, marginBottom: 12, color: '#f6e7b2' }}>
              إضافة عرض قديم إلى صفحة عروضنا
            </h3>

            <div className="admin-grid-form">
              <label>
                اسم العرض القديم
                <input
                  type="text"
                  value={archiveTitle}
                  onChange={(e) => setArchiveTitle(e.target.value)}
                  placeholder="مثال: مسرحية كذا"
                />
              </label>

              <label>
                رفع صورة العرض من الجهاز
                <ImageUploadField label="اختيار صورة العرض القديم" onUploaded={(url) => setArchiveImg(url)} setFeedback={setFeedback} />
              </label>

              <label className="full-span">
                نبذة / وصف العرض القديم
                <textarea
                  rows="2"
                  value={archiveDesc}
                  onChange={(e) => setArchiveDesc(e.target.value)}
                  placeholder="اكتب نبذة مختصرة عن العرض..."
                />
              </label>
            </div>

            {uploadingArchiveImg && <p className="muted-text">جاري رفع الصورة...</p>}

            {archiveImg && (
              <div style={{ marginTop: 10 }}>
                <img
                  src={archiveImg}
                  alt="معاينة صورة العرض القديم"
                  style={{
                    maxWidth: 220,
                    maxHeight: 140,
                    objectFit: 'cover',
                    borderRadius: 10,
                    border: '1px solid rgba(212,175,55,0.4)'
                  }}
                />
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-gold"
                onClick={handleAddArchiveWork}
                disabled={saving || uploadingArchiveImg}
              >
                إضافة العرض وحفظ الصفحة
              </button>
            </div>

            {archiveItems.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <p style={{ marginBottom: 8, fontWeight: 600 }}>العروض القديمة المضافة ({archiveItems.length}):</p>
                <div style={{ display: 'grid', gap: 10 }}>
                  {archiveItems.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: 10,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.08)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {item.image && (
                          <img
                            src={item.image}
                            alt={item.title}
                            style={{ width: 64, height: 46, objectFit: 'cover', borderRadius: 6 }}
                          />
                        )}
                        <div>
                          <strong>{item.title}</strong>
                          {item.description && (
                            <div className="muted-text" style={{ fontSize: '0.85rem' }}>
                              {item.description}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => handleDeleteArchiveWork(item.id)}
                        disabled={saving}
                      >
                        حذف
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="full-span">
          <button type="submit" className="btn btn-gold" disabled={saving || uploadingArchiveImg}>
            {saving ? 'جاري الحفظ...' : 'حفظ تعديلات الصفحة'}
          </button>
        </div>
      </form>
    </section>
  );
}
function MessagesInboxSection({ messages, markMessageRead, deleteContactMessage }) {
  return (
    <section className="card-box section-block">
      <h2>رسائل الزوار ({messages?.length || 0})</h2>
      {!messages || messages.length === 0 ? (
        <p className="muted-text">لا توجد رسائل واردة حتى الآن.</p>
      ) : (
        <div className="table-responsive">
          <table className="admin-table">
            <thead>
              <tr>
                <th>الحالة</th>
                <th>الاسم</th>
                <th>البريد</th>
                <th>الموضوع</th>
                <th>الرسالة</th>
                <th>التاريخ</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {messages.map((msg) => (
                <tr key={msg.id}>
                  <td>
                    <span className={`status-pill ${msg.is_read ? 'pill-muted' : 'pill-purple'}`}>
                      {msg.is_read ? 'مقروءة' : 'جديدة'}
                    </span>
                  </td>
                  <td>{msg.name}</td>
                  <td>{msg.email}</td>
                  <td>{msg.subject}</td>
                  <td style={{ maxWidth: 280, whiteSpace: 'pre-wrap' }}>{msg.message}</td>
                  <td>{new Date(msg.created_at).toLocaleDateString('ar-EG')}</td>
                  <td className="actions-cell">
                    {!msg.is_read && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => markMessageRead(msg.id)}
                      >
                        تمت القراءة
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-red"
                      onClick={() => deleteContactMessage(msg.id)}
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}




