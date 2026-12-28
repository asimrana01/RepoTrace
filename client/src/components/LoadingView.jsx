import { useEffect, useState } from 'react';

const DELAY_MS = 300;

export default function LoadingView() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) {
    return (
      <section className="content-column" aria-busy="true" aria-live="polite">
        <span className="sr-only">Checking your session</span>
      </section>
    );
  }

  return (
    <section className="content-column" aria-busy="true" aria-live="polite">
      <span className="sr-only">Checking your session</span>
      <div className="skeleton skeleton-heading" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton skeleton-button" />
      <div className="skeleton skeleton-caption" />
    </section>
  );
}
