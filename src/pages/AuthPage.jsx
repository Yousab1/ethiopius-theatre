import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';

export default function AuthPage() {
  const { loginUser, registerUser, currentUser } = useTheatre();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);
    const res =
      mode === 'register'
        ? await registerUser({ name, email, password })
        : await loginUser({ email, password });

    if (!res.ok) {
      setMessage({ type: 'error', text: res.message || 'تعذر إتمام العملية.' });
      return;
    }

    if (res.user?.role === 'admin') {
      navigate('/admin');
    } else {
      navigate('/productions');
    }
  };

  return (
    <main className="container page-content">
      <div className="card-box login-card">
        <h1>{mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}</h1>
        <p className="muted-text">
          سجّل بالبريد الإلكتروني وكلمة المرور ليتم ربط حجزك بحسابك وإيميلك في قاعدة بيانات SQL.
        </p>

        {currentUser && (
          <div className="alert-box alert-success">
            أنت مسجل دخول الآن باسم <strong>{currentUser.name}</strong> ({currentUser.email}).
          </div>
        )}

        <div className="hero-actions" style={{ marginBottom: 16 }}>
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`btn btn-sm ${mode === 'login' ? 'btn-gold' : 'btn-outline'}`}
          >
            تسجيل دخول
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`btn btn-sm ${mode === 'register' ? 'btn-gold' : 'btn-outline'}`}
          >
            حساب جديد
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-stack">
          {mode === 'register' && (
            <label>
              الاسم الكامل
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
          )}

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

          {message && (
            <div className={`alert-box ${message.type === 'error' ? 'alert-error' : 'alert-success'}`}>
              {message.text}
            </div>
          )}

          <button type="submit" className="btn btn-gold full-width">
            {mode === 'login' ? 'دخول' : 'إنشاء الحساب'}
          </button>
        </form>
      </div>
    </main>
  );
}