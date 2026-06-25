// AdminFooter.jsx
import React from "react";
import "./styles/adminFooter.css";

export default function AdminFooter({ isCollapsed }) {
  return (
    <footer className={`admin-footer ${isCollapsed ? "collapsed" : ""}`}>
      <div className="footer-content">
        <p>© {new Date().getFullYear()} Thescap DBMS. Team A.B.B. All rights reserved.</p>
      </div>
    </footer>
  );
}
