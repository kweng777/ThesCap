import React from "react";
import "./styles/facultyFooter.css";

export default function FacultyFooter({ isCollapsed }) {
  return (
    <footer className={`faculty-footer ${isCollapsed ? "collapsed" : ""}`}>
      <div className="footer-content">
        <p>© {new Date().getFullYear()} Thescap DBMS. Team A.B.B . All rights reserved.</p>
      </div>
    </footer>
  );
}
