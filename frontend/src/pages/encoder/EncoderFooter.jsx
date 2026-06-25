import React from "react";
import "./styles/encoderFooter.css";

export default function EncoderFooter({ isCollapsed }) {
  return (
    <footer className={`encoder-footer ${isCollapsed ? "collapsed" : ""}`}>
      <div className="footer-content">
        <p>© {new Date().getFullYear()} Thescap DBMS. Team A.B.B. All rights reserved.</p>
      </div>
    </footer>
  );
}
