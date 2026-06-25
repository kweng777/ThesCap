import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import UnifiedLogin from "./pages/UnifiedLogin.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import StudentPanel from "./pages/student/StudentPanel.jsx";
import FacultyPanel from "./pages/faculty/FacultyPanel.jsx";
import EncoderPanel from "./pages/encoder/EncoderPanel.jsx";
import AdminPanel from "./pages/admin/AdminPanel.jsx";
import AddAccount from "./pages/admin/AddAccount.jsx";

function App() {
  return (
    <Router>
      <Routes>
        {/* Unified Login */}
        <Route path="/" element={<UnifiedLogin />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Panels */}
        <Route path="/student/panel" element={<StudentPanel />} />
        <Route path="/faculty/panel" element={<FacultyPanel />} />
        <Route path="/encoder/panel" element={<EncoderPanel />} />
        <Route path="/admin/panel" element={<AdminPanel />} />
        <Route path="/admin/add-account" element={<AddAccount />} />

        {/* Catch-all 404 */}
        <Route path="*" element={<h1>404 - Page Not Found</h1>} />
      </Routes>
    </Router>
  );
}

export default App;
