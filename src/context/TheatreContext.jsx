import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const API_URL = '/api';
const TOKEN_KEY = 'ethiopius_sql_token';

const TheatreContext = createContext(null);

export function TheatreProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [currentUser, setCurrentUser] = useState(null);
  const [authReady, setAuthReady] = useState(() => !localStorage.getItem(TOKEN_KEY));
  const [productions, setProductions] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [pagesContent, setPagesContent] = useState({});
  const [messages, setMessages] = useState([]);
  const [schoolInfo, setSchoolInfo] = useState({
    name: 'إثوبيوس — مدرسة المسرح',
    tagline: 'حيث تتنفس الخشبة وتُصاغ الحكايات بحضور كامل',
    aboutText:
      'إثوبيوس مدرسة مسرحية متخصصة في إعداد الممثل والمخرج وصنّاع العرض المسرحي، وتفتح أبواب عروضها للجمهور بحجز مقاعد مرن لكل مسرح وعرض.'
  });
  const [serverError, setServerError] = useState('');

  const loadSiteData = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/site-data`);
      const data = await res.json();
      if (data.ok) {
        setSchoolInfo(data.schoolInfo);
        setProductions(data.productions || []);
        setServerError('');
      }

      const pagesRes = await fetch(`${API_URL}/pages`);
      if (pagesRes.ok) {
        const pagesData = await pagesRes.json();
        setPagesContent((pagesData && pagesData.pages) || {});
      }
    } catch {
      setServerError('سيرفر قاعدة البيانات غير شغال حاليًا، حاول بعد قليل.');
    }
  }, []);

  const loadMe = useCallback(async (activeToken) => {
    if (!activeToken) {
      setCurrentUser(null);
      setAuthReady(true);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${activeToken}` }
      });
      const data = await res.json();
      if (data.ok) {
        setCurrentUser(data.user);
      } else {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
        setCurrentUser(null);
      }
    } catch {
      setCurrentUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  const loadAdminOverview = useCallback(async (activeToken) => {
    if (!activeToken) return;
    try {
      const authHeaders = { Authorization: `Bearer ${activeToken}` };
      const [res, msgRes] = await Promise.all([
        fetch(`${API_URL}/admin/overview`, { headers: authHeaders }),
        fetch(`${API_URL}/messages`, { headers: authHeaders })
      ]);
      const data = await res.json();
      if (data.ok) {
        setBookings(data.bookings || []);
        setUsersList(data.users || []);
      }
      if (msgRes.ok) {
        const msgData = await msgRes.json();
        setMessages(Array.isArray(msgData) ? msgData : []);
      }
    } catch {
      // تجاهل خطأ الجلب المؤقت
    }
  }, []);

  useEffect(() => {
    loadSiteData();
  }, [loadSiteData]);

  useEffect(() => {
    loadMe(token);
  }, [token, loadMe]);

  useEffect(() => {
    if (token && currentUser && currentUser.role === 'admin') {
      loadAdminOverview(token);
    } else {
      setBookings([]);
      setUsersList([]);
      setMessages([]);
    }
  }, [token, currentUser, loadAdminOverview]);

  const registerUser = async ({ name, email, password }) => {
    const res = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password })
    });
    const data = await res.json();
    if (data.ok && data.token) {
      localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setCurrentUser(data.user);
    }
    return data;
  };

  const loginUser = async ({ email, password }) => {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (data.ok && data.token) {
      localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setCurrentUser(data.user);
    }
    return data;
  };

  const logoutUser = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setCurrentUser(null);
  };

  const createBooking = async ({ productionId, customerName, customerPhone, selectedSeats }) => {
    const res = await fetch(`${API_URL}/bookings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ productionId, customerName, customerPhone, selectedSeats })
    });
    const data = await res.json();
    if (data.ok) {
      await loadSiteData();
      if (currentUser?.role === 'admin') {
        await loadAdminOverview(token);
      }
    }
    return data;
  };

  const addProduction = async (prodData) => {
    const res = await fetch(`${API_URL}/admin/productions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(prodData)
    });
    const data = await res.json();
    if (data.ok) {
      await loadSiteData();
    }
    return data;
  };

  
  const updateProduction = async (productionId, prodData) => {
    const res = await fetch(`${API_URL}/admin/productions/${encodeURIComponent(productionId)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(prodData)
    });
    const data = await res.json();
    if (data.ok) {
      await loadSiteData();
      if (token) await loadAdminOverview(token);
    }
    return data;
  };

  const updateProductionSeatsConfig = async (productionId, rows, cols) => {
    const res = await fetch(`${API_URL}/admin/productions/${productionId}/seats`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ rows, cols })
    });
    const data = await res.json();
    if (data.ok) await loadSiteData();
    return data;
  };

  const deleteProduction = async (productionId) => {
    const res = await fetch(`${API_URL}/admin/productions/${productionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.ok) {
      await loadSiteData();
      await loadAdminOverview(token);
    }
    return data;
  };

  const confirmBookingPayment = async (bookingId) => {
    const res = await fetch(`${API_URL}/admin/bookings/${bookingId}/confirm-payment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.ok) {
      await loadSiteData();
      await loadAdminOverview(token);
    }
  };

  const cancelBooking = async (bookingId) => {
    const res = await fetch(`${API_URL}/admin/bookings/${bookingId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.ok) {
      await loadSiteData();
      await loadAdminOverview(token);
    }
  };

  const setUserRoleByEmail = async (email, role) => {
    const res = await fetch(`${API_URL}/admin/users/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ email, role })
    });
    const data = await res.json();
    if (data.ok) await loadAdminOverview(token);
    return data;
  };

  
  const deleteUserById = async (userId) => {
    const res = await fetch(`${API_URL}/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    const data = await res.json();
    if (data.ok) {
      if (token) await loadAdminOverview(token);
      await loadSiteData();
    }
    return data;
  };

  const saveSchoolInfo = async (nextInfo) => {
    setSchoolInfo(nextInfo);
    await fetch(`${API_URL}/admin/school-info`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(nextInfo)
    });
  };

  const updatePageContent = async (slug, payload) => {
    const cleanSlug = String(slug || '').trim();
    const nextPayload = {
      title: payload?.title ?? '',
      subtitle: payload?.subtitle ?? '',
      body: payload?.body ?? ''
    };
    const res = await fetch(`${API_URL}/pages/${encodeURIComponent(cleanSlug)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(nextPayload)
    });
    const rawText = await res.text();
    let data = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error('استجابة السيرفر غير صالحة (ليست JSON). أعد تشغيل السيرفر على المنفذ 4000.');
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || 'تعذر حفظ تعديلات الصفحة.');
    }
    const savedObj = data.page || (data.slug ? data : nextPayload);
    setPagesContent((prev) => ({
      ...(prev || {}),
      [cleanSlug]: { ...((prev && prev[cleanSlug]) || {}), ...savedObj }
    }));
    return { ok: true, page: savedObj };
  };

  const sendContactMessage = async (payload) => {
    const res = await fetch(`${API_URL}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'تعذر إرسال الرسالة');
    }
    setMessages((prev) => [data, ...prev]);
    return data;
  };

  const markMessageRead = async (id) => {
    const res = await fetch(`${API_URL}/messages/${id}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      const updated = await res.json();
      setMessages((prev) => prev.map((m) => (m.id === id ? updated : m)));
    }
  };

  const deleteContactMessage = async (id) => {
    const res = await fetch(`${API_URL}/messages/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== id));
    }
  };

  return (
    <TheatreContext.Provider
      value={{
        productions,
        bookings,
        usersList,
        pagesContent,
        messages,
        schoolInfo,
        currentUser,
        authReady,
        serverError,
        registerUser,
        loginUser,
        logoutUser,
        createBooking,
        addProduction,
        updateProduction,
        updateProductionSeatsConfig,
        deleteProduction,
        confirmBookingPayment,
        cancelBooking,
        setUserRoleByEmail,
        deleteUserById,
        saveSchoolInfo,
        updatePageContent,
        sendContactMessage,
        markMessageRead,
        deleteContactMessage,
        refreshAll: async () => {
          await loadSiteData();
          if (currentUser?.role === 'admin') await loadAdminOverview(token);
        }
      }}
    >
      {children}
    </TheatreContext.Provider>
  );
}

export function useTheatre() {
  return useContext(TheatreContext);
}
