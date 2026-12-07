import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TheatreProvider, useTheatre } from './context/TheatreContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import ProductionsPage from './pages/ProductionsPage';
import OurWorksPage from './pages/OurWorksPage';
import GalleryPage from './pages/GalleryPage';
import ContactPage from './pages/ContactPage';
import ProductionDetailPage from './pages/ProductionDetailPage';
import BookingPage from './pages/BookingPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AuthPage from './pages/AuthPage';

function AdminRoute({ children }) {
  const { currentUser, authReady } = useTheatre();
  if (!authReady) {
    return <main className="container page-content"><p className="muted-text">جارٍ التحقق من الحساب…</p></main>;
  }
  if (!currentUser) {
    return <Navigate to="/auth" replace />;
  }
  if (currentUser.role !== 'admin') {
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  return (
    <TheatreProvider>
      <BrowserRouter>
        <ScrollToTop />
        <div className="site-shell">
          <Navbar />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/productions" element={<ProductionsPage />} />
            <Route path="/our-works" element={<OurWorksPage />} />
            <Route path="/gallery" element={<GalleryPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/productions/:id" element={<ProductionDetailPage />} />
            <Route path="/booking/:id" element={<BookingPage />} />
            <Route path="/booking" element={<BookingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route path="*" element={<HomePage />} />
          </Routes>
          <Footer />
        </div>
      </BrowserRouter>
    </TheatreProvider>
  );
}