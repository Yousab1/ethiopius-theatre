import React from 'react';
import { useTheatre } from '../context/TheatreContext';

export default function Footer() {
  const { schoolInfo } = useTheatre();

  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <strong className="footer-title">{schoolInfo.name}</strong>
          <p className="footer-tagline">{schoolInfo.tagline}</p>
        </div>

        <div className="footer-divider" />

        <div className="footer-bottom">
          <div className="footer-rights">
            جميع الحقوق محفوظة © {new Date().getFullYear()}
          </div>

          <div className="footer-credit" dir="ltr">
            <span>Designed and developed by</span>
            <a
              href="https://www.linkedin.com/in/yousab-said-149688271"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-author-link"
            >
              Yousab Said
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}