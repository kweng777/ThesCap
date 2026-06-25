// Admin shell theme bootstrapping (optional import point if needed)
import { useEffect } from 'react';

export default function AdminAppThemeBoot() {
  useEffect(() => {
    const stored = localStorage.getItem('theme');
    if (stored) {
      document.body.dataset.theme = stored;
    }
  }, []);
  return null;
}


