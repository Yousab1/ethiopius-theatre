import React, { useState, useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useTheatre } from '../context/TheatreContext';

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { schoolInfo, currentUser, logoutUser } = useTheatre();
  const isAdmin = currentUser?.role === 'admin';

  return (
    <header onClick={(e) => { if (e.target.closest('a')) setMobileMenuOpen(false); }} className={`site-header ${mobileMenuOpen ? 'eth-menu-open' : ''}`}>
      
<style>{`
  .eth-burger-btn {
    display: none;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(212, 175, 55, 0.5);
    color: #f5d77f;
    border-radius: 8px;
    width: 38px;
    height: 36px;
    font-size: 1.2rem;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
  }
  @media (max-width: 767px) {
    .site-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .eth-burger-btn {
      display: inline-flex;
      order: 99;
      margin-inline-start: auto;
    }
    .site-header nav,
    .site-header .nav-links,
    .site-header .header-nav {
      display: none;
      order: 100;
      width: 100%;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      padding: 12px;
      margin-top: 8px;
      background: rgba(16, 14, 22, 0.98);
      border: 1px solid rgba(212, 175, 55, 0.25);
      border-radius: 12px;
    }
    .site-header.eth-menu-open nav,
    .site-header.eth-menu-open .nav-links,
    .site-header.eth-menu-open .header-nav {
      display: flex;
    }
    .site-header.eth-menu-open nav a,
    .site-header.eth-menu-open .nav-links a,
    .site-header.eth-menu-open .header-nav a {
      padding: 10px 14px;
      border-radius: 8px;
      display: block;
    }
    .site-header.eth-menu-open nav a:hover,
    .site-header.eth-menu-open .nav-links a:hover,
    .site-header.eth-menu-open .header-nav a:hover {
      background: rgba(212, 175, 55, 0.12);
    }
  }
`}</style>
      <button type="button" className="eth-burger-btn" aria-label="القائمة" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen((v) => !v)}>{mobileMenuOpen ? '\u00D7' : '\u2261'}</button>
      <div className="container nav-inner">
        <Link to="/" className="brand-logo"><img src="/DOC-20260921-WA0004.png" alt="شعار مدرسة إثوبيوس للمسرح" className="navbar-logo" /><span className="navbar-brand-text">{schoolInfo?.name || 'إثوبيوس — مدرسة المسرح'}</span></Link>

        <nav className="nav-links" aria-label="التنقل الرئيسي">
          <NavLink to="/" end>الرئيسية</NavLink>
          <NavLink to="/about">عنّا</NavLink>
          <NavLink to="/productions">العروض الحالية</NavLink>
          <NavLink to="/our-works">عروضنا</NavLink>
          <NavLink to="/gallery">المعرض</NavLink>
          <NavLink to="/contact">تواصل معنا</NavLink>
        </nav>

        <div className="nav-actions">
          {currentUser ? (
            <>
              <span className="nav-user-badge">{currentUser.name}</span>
              {isAdmin && (
                <Link to="/admin" className="btn btn-sm btn-gold">
                  الداشبورد
                </Link>
              )}
              <button type="button" onClick={logoutUser} className="btn btn-sm btn-outline">
                خروج
              </button>
            </>
          ) : (
            <Link to="/auth" className="btn btn-sm btn-gold">
              دخول / حساب
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
