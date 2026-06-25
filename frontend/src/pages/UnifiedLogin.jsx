import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import backgroundImage from "../assets/background.jpg";
import thescapLogo from "../assets/thescap.png";
import { unifiedLogin, unifiedSignup, forgotPassword } from "../api/authApi";
import { getAllPrograms } from "../api/programApi";
import axios from "axios";
import API from "../api/api";

export default function UnifiedLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showSignupModal, setShowSignupModal] = useState(false);
  const [showForgotPasswordModal, setShowForgotPasswordModal] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("");
  const [forgotPasswordMessage, setForgotPasswordMessage] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [selectedSignupRole, setSelectedSignupRole] = useState("");
  const [programOptions, setProgramOptions] = useState([]);
  const [signupFormData, setSignupFormData] = useState({
    firstName: "",
    lastName: "",
    studentId: "",
    program: "",
    studentEmail: "",
    email: "",
    username: "",
    password: ""
  });
  const navigate = useNavigate();

  // Load saved username and password on component mount if remember me was previously checked
  useEffect(() => {
    const savedRememberMe = localStorage.getItem("rememberMe") === "true";
    const savedUsername = localStorage.getItem("savedUsername");
    const savedPassword = localStorage.getItem("savedPassword");
    
    if (savedRememberMe && savedUsername) {
      setRememberMe(true);
      setUsername(savedUsername);
      if (savedPassword) {
        setPassword(savedPassword);
      }
    }
  }, []);

  // Clear signup form data when signup modal opens or role changes
  useEffect(() => {
    if (showSignupModal && selectedSignupRole) {
      // Clear form data when opening signup modal with a selected role
      setSignupFormData({
        firstName: "",
        lastName: "",
        studentId: "",
        program: "",
        studentEmail: "",
        email: "",
        username: "",
        password: ""
      });
    }
  }, [showSignupModal, selectedSignupRole]);

  // Handle remember me checkbox change
  const handleRememberMeChange = (checked) => {
    setRememberMe(checked);
    if (!checked) {
      // Clear saved username and password if remember me is unchecked
      localStorage.removeItem("rememberMe");
      localStorage.removeItem("savedUsername");
      localStorage.removeItem("savedPassword");
    }
  };

  // Handle forgot password
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setForgotPasswordMessage("");

    const input = forgotPasswordEmail.trim();
    if (!input) {
      setForgotPasswordMessage("❌ Please enter your email or username");
      return;
    }

    // Detect if input is an email (contains @) or username
    const isEmail = input.includes("@");
    const requestData = isEmail 
      ? { email: input }
      : { username: input };

    try {
      const res = await forgotPassword(requestData);
      
      if (res.data && res.data.message) {
        setForgotPasswordMessage("✅ " + res.data.message);
      } else {
        setForgotPasswordMessage("✅ Password reset instructions have been sent to your email if the account exists.");
      }
      
      // Clear the form after a delay
      setTimeout(() => {
        setForgotPasswordEmail("");
        setForgotPasswordMessage("");
        setShowForgotPasswordModal(false);
      }, 3000);
    } catch (err) {
      console.error(err);
      // Show user-friendly message even if account doesn't exist (security best practice)
      setForgotPasswordMessage("Password reset instructions have been sent.");
      setTimeout(() => {
        setForgotPasswordEmail("");
        setForgotPasswordMessage("");
        setShowForgotPasswordModal(false);
      }, 3000);
    }
  };

  // Fetch programs when signup modal opens
  useEffect(() => {
    if (showSignupModal) {
      const fetchPrograms = async () => {
        try {
          // Use axios directly to avoid any token interceptor issues for public endpoint
          // Use the same baseURL as the API configuration
          const baseURL = "http://192.168.254.107:5000/api/programs";
          console.log("Fetching programs from:", baseURL);
          const res = await axios.get(baseURL);
          console.log("Programs API response:", res);
          
          if (res.data && res.data.success && res.data.programs && Array.isArray(res.data.programs)) {
            const dbPrograms = res.data.programs.map(p => ({
              name: p.program_name,
              description: p.program_description || p.program_name
            }));
            console.log("Setting program options:", dbPrograms);
            setProgramOptions(dbPrograms);
          } else {
            console.warn("Programs response structure unexpected:", res.data);
            console.warn("Success:", res.data?.success);
            console.warn("Programs array:", res.data?.programs);
            setProgramOptions([]);
          }
        } catch (err) {
          console.error("Failed to fetch programs:", err);
          console.error("Error status:", err.response?.status);
          console.error("Error data:", err.response?.data);
          console.error("Error message:", err.message);
          // Set empty array on error so dropdown still works
          setProgramOptions([]);
        }
      };
      fetchPrograms();
    }
  }, [showSignupModal]);

  // ✅ log every login reliably
  const logLogin = async (userId, role, fullName) => {
    try {
      await API.post("/account-logs", {
        user_id: userId,
        action: "Login",
        details: `${role.charAt(0).toUpperCase() + role.slice(1)} (${fullName}) logged in.`,
      });
    } catch (err) {
      console.error("⚠️ Failed to log login action:", err);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      const res = await unifiedLogin({ username, password });
      const { token, role, user } = res.data;
      
      // Preserve programOptions before clearing localStorage
      const preservedProgramOptions = localStorage.getItem("programOptions");
      
      localStorage.clear();
      
      // Restore programOptions after clearing
      if (preservedProgramOptions) {
        localStorage.setItem("programOptions", preservedProgramOptions);
      }

      // Save token and user info
      localStorage.setItem("token", token);
      localStorage.setItem(`${role}Id`, user.userId);
      localStorage.setItem("role", role);
      localStorage.setItem(`${role}Id`, user.userId);
      localStorage.setItem(`${role}FullName`, `${user.firstName} ${user.lastName}`);
      localStorage.setItem(`${role}ProfilePic`, user.profile_pic || "");
      localStorage.setItem("userId", user.userId);

      const currentUser = {
        id: user.userId,
        role,
        fullName: `${user.firstName} ${user.lastName}`,
        profile_pic: user.profile_pic || "",
      };
      sessionStorage.setItem("currentUser", JSON.stringify(currentUser));
      localStorage.setItem("currentUser", JSON.stringify(currentUser));

 

     

      // ✅ log login
      await logLogin(user.userId, role, `${user.firstName} ${user.lastName}`);

      // Handle remember me functionality
      if (rememberMe) {
        localStorage.setItem("rememberMe", "true");
        localStorage.setItem("savedUsername", username);
        localStorage.setItem("savedPassword", password);
      } else {
        localStorage.removeItem("rememberMe");
        localStorage.removeItem("savedUsername");
        localStorage.removeItem("savedPassword");
      }

      // Route by role
      if (role === "student") navigate("/student/panel");
      else if (role === "faculty") navigate("/faculty/panel");
      else if (role === "encoder") navigate("/encoder/panel");
      else if (role === "admin") navigate("/admin/panel");
      else alert("Unknown role");

      setMessage("✅ Login successful!");
      setUsername("");
      setPassword("");
    } catch (err) {
      console.error(err);
      setMessage("❌ Error: " + (err.response?.data?.error || err.message));
    }
  };

  return (
    <PageWrapper>
      <Container>
        {/* LEFT: Login Form or Signup Form */}
        <FormContainer>
          {!showSignupModal ? (
            <>
              <Title>Login</Title>
              <Form onSubmit={handleLogin} autoComplete="off">
                <LoginUsernameWrapper>
                  <UsernameIcon src="/username.png" alt="Username" />
                  <LoginInput
                    type="text"
                    placeholder="Username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    autoComplete="username"
                  />
                </LoginUsernameWrapper>
                <LoginPasswordWrapper>
                  <PasswordIcon src="/password.png" alt="Password" />
                  <LoginInput
                    type={showPassword ? "text" : "password"}
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                  />
                  <ShowPasswordButton
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </ShowPasswordButton>
                </LoginPasswordWrapper>
                <LoginOptionsRow>
                  <RememberMeContainer>
                    <RememberMeCheckbox
                      type="checkbox"
                      id="rememberMe"
                      checked={rememberMe}
                      onChange={(e) => handleRememberMeChange(e.target.checked)}
                    />
                    <RememberMeLabel htmlFor="rememberMe">Remember me</RememberMeLabel>
                  </RememberMeContainer>
                  <ForgotPasswordLink 
                    href="#" 
                    onClick={(e) => {
                      e.preventDefault();
                      setShowForgotPasswordModal(true);
                      setForgotPasswordEmail("");
                      setForgotPasswordMessage("");
                    }}
                  >
                    Forgot password?
                  </ForgotPasswordLink>
                </LoginOptionsRow>
                {message && <Message>{message}</Message>}
                <Button type="submit">LOGIN</Button>
              </Form>
            </>
          ) : !selectedSignupRole ? (
            <RoleSelectionContainer>
              <Title>Sign Up</Title>
                  <RoleSelection>
                    <StudentRoleButton onClick={() => setSelectedSignupRole("student")}>
                      Student
                    </StudentRoleButton>
                    <FacultyRoleButton onClick={() => setSelectedSignupRole("faculty")}>
                      Faculty
                    </FacultyRoleButton>
                  </RoleSelection>
            </RoleSelectionContainer>
          ) : selectedSignupRole === "student" ? (
            <StudentSignupForm
              formData={signupFormData}
              setFormData={setSignupFormData}
              programOptions={programOptions}
              onClose={() => {
                setShowSignupModal(false);
                setSelectedSignupRole("");
                setSignupFormData({
                  firstName: "",
                  lastName: "",
                  studentId: "",
                  program: "",
                  studentEmail: "",
                  email: "",
                  username: "",
                  password: ""
                });
              }}
              onSuccess={() => {
                setShowSignupModal(false);
                setSelectedSignupRole("");
                setSignupFormData({
                  firstName: "",
                  lastName: "",
                  studentId: "",
                  program: "",
                  studentEmail: "",
                  email: "",
                  username: "",
                  password: ""
                });
              }}
            />
          ) : (
            <FacultySignupForm
              formData={signupFormData}
              setFormData={setSignupFormData}
              programOptions={programOptions}
              onClose={() => {
                setShowSignupModal(false);
                setSelectedSignupRole("");
                setSignupFormData({
                  firstName: "",
                  lastName: "",
                  studentId: "",
                  program: "",
                  studentEmail: "",
                  email: "",
                  username: "",
                  password: ""
                });
              }}
              onSuccess={() => {
                setShowSignupModal(false);
                setSelectedSignupRole("");
                setSignupFormData({
                  firstName: "",
                  lastName: "",
                  studentId: "",
                  program: "",
                  studentEmail: "",
                  email: "",
                  username: "",
                  password: ""
                });
              }}
            />
          )}
        </FormContainer>

        {/* RIGHT: Overlay - Welcome or Slogan */}
        <Overlay>
          {!showSignupModal ? (
            <OverlayContent>
              <Logo src={thescapLogo} alt="ThesCap Logo" />
              <WelcomeTitle>Welcome To ThesCap</WelcomeTitle>
              <Subtitle>Get started to see where your research idea stands</Subtitle>
              <SignupButton onClick={() => setShowSignupModal(true)}>
                Sign Up
              </SignupButton>
            </OverlayContent>
          ) : (
            <OverlayContent>
              <WelcomeTitle>Empower Your Research Journey</WelcomeTitle>
              <Subtitle>Join our community of researchers and innovators</Subtitle>
              <LoginButtonOverlay onClick={() => {
                setShowSignupModal(false);
                setSelectedSignupRole("");
                setSignupFormData({
                  firstName: "",
                  lastName: "",
                  studentId: "",
                  program: "",
                  studentEmail: "",
                  email: "",
                  username: "",
                  password: ""
                });
              }}>
                Login
              </LoginButtonOverlay>
            </OverlayContent>
          )}
        </Overlay>
      </Container>

      {/* Forgot Password Modal */}
      {showForgotPasswordModal && (
        <ModalOverlay onClick={() => {
          setShowForgotPasswordModal(false);
          setForgotPasswordEmail("");
          setForgotPasswordMessage("");
        }}>
          <ForgotPasswordModalContent onClick={(e) => e.stopPropagation()}>
            <CloseButton 
              onClick={() => {
                setShowForgotPasswordModal(false);
                setForgotPasswordEmail("");
                setForgotPasswordMessage("");
              }}
            >
              ×
            </CloseButton>
            <ModalTitle>Forgot Password</ModalTitle>
            <ForgotPasswordForm onSubmit={handleForgotPassword}>
              <ForgotPasswordText>
                Enter your email or username and we'll send you instructions to reset your password.
              </ForgotPasswordText>
              <Input
                type="text"
                placeholder="Email or Username"
                value={forgotPasswordEmail}
                onChange={(e) => setForgotPasswordEmail(e.target.value)}
                required
              />
              {forgotPasswordMessage && (
                <Message style={{ marginTop: "1rem", marginBottom: "0" }}>
                  {forgotPasswordMessage}
                </Message>
              )}
              <Button type="submit" style={{ marginTop: "1.5rem" }}>
                Send Reset Instructions
              </Button>
            </ForgotPasswordForm>
          </ForgotPasswordModalContent>
        </ModalOverlay>
      )}
    </PageWrapper>
  );
}

/* ---------------- STYLED COMPONENTS ---------------- */
const PageWrapper = styled.div`
  min-height: 100vh;
  display: flex; align-items: center; justify-content: center;
  position: relative;
  &::before {
    content: '';
    position: absolute; top: 0; left: 0;
    width: 100%; height: 100%;
    background: url(${backgroundImage}) no-repeat center center;
    background-size: cover;
    filter: blur(7px); opacity: 0.8; z-index: 0;
  }
`;

const Container = styled.div`
  display: flex;
  width: 1200px; max-width: 95%;
  background: rgba(255,255,255,0.4);
  backdrop-filter: blur(12px);
  border-radius: 12px; overflow: hidden;
  box-shadow: 0 12px 28px rgba(0,0,0,0.15);
  position: relative; z-index: 1;
`;

const Overlay = styled.div`
  flex: 1; background: rgba(26, 57, 134, 0.8);
  color: #fff; display: flex; align-items: center; justify-content: center;
  text-align: center; padding: 4rem 3rem;
`;

const OverlayContent = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const WelcomeTitle = styled.h1`
  font-size: 2.4rem;
  font-weight: bold;
  margin-bottom: -0.10rem;
`;

const Subtitle = styled.p`
  font-size: 1.1rem;
  opacity: 0.9;
`;

const CardsRow = styled.div`
  display: flex;
  gap: 1rem;
`;

const CredentialCard = styled.div`
  background: rgba(255, 255, 255, 0.15);
  backdrop-filter: blur(4px);
  border-radius: 10px;
  padding: 0.9rem 1.2rem;
  text-align: center;
  flex: 1;
`;

const CardLabel = styled.h3`
  font-size: 1.2rem;
  font-weight: 700;
  margin-bottom: 0.5rem;
`;

const FormatCode = styled.p`
  font-size: 1.05rem;
  opacity: 0.95;
  margin-bottom: 0.5rem;
  line-height: 1.4;
`;

const Example = styled.p`
  font-size: 1.05rem;
  opacity: 0.85;
  span {
    font-family: monospace;
    background: rgba(0, 0, 0, 0.25);
    padding: 3px 8px;
    border-radius: 4px;
    font-weight: 600;
  }
`;

const FormContainer = styled.div`
  flex: 1; padding: 4rem 3rem;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  position: relative;
  min-width: 0;
`;

const Title = styled.h2`
  margin-bottom: 2rem; font-size: 2rem; font-weight: bold;
  color: #1f315f;
`;

const Form = styled.form`
  display: flex; flex-direction: column; gap: 1.5rem; width: 100%;
`;

const Input = styled.input`
  background: #eee; border: 2px solid #e2e8f0; padding: 18px 20px;
  border-radius: 6px; font-size: 1.15rem; width: 100%;
  box-sizing: border-box;
  color: #334155;
  min-width: 0;
  &:focus {
    outline: none;
    border-color: #3b82f6;
  }
`;

const LoginUsernameWrapper = styled.div`
  position: relative; display: flex; align-items: center; width: 80%;
  max-width: 400px;
  align-self: center;
`;

const UsernameIcon = styled.img`
  position: absolute;
  left: 15px;
  width: 20px;
  height: 20px;
  z-index: 1;
  pointer-events: none;
  object-fit: contain;
`;

const LoginInput = styled.input`
  background: #eee; border: 2px solid #e2e8f0; padding: 18px 20px 18px 50px;
  border-radius: 6px; font-size: 1.15rem; width: 100%;
  box-sizing: border-box;
  color: #334155;
  min-width: 0;
  &:focus {
    outline: none;
    border-color: #3b82f6;
  }
`;

const PasswordWrapper = styled.div`
  position: relative; display: flex; align-items: center; width: 100%;
`;

const PasswordIcon = styled.img`
  position: absolute;
  left: 15px;
  width: 20px;
  height: 20px;
  z-index: 1;
  pointer-events: none;
  object-fit: contain;
`;

const LoginPasswordWrapper = styled.div`
  position: relative; display: flex; align-items: center; width: 80%;
  max-width: 400px;
  align-self: center;
  
  ${LoginInput} {
    padding-right: 60px;
    padding-left: 50px;
    width: 100%;
  }
`;

const ShowPasswordButton = styled.button`
  position: absolute; right: 10px; top: 50%;
  transform: translateY(-50%);
  background: transparent; border: none;
  cursor: pointer; font-weight: bold; color: #1f315f;
  z-index: 10;
`;

const Button = styled.button`
  margin-top: 0.5rem; width: 60%; padding: 16px 0px; align-self: center;
  border: none; border-radius: 25px;
  background: #1f315f; color: white; font-weight: bold;
  font-size: 1.2rem; cursor: pointer; transition: all 0.3s ease;
  &:hover { background: #fff; color: #1f315f; }
`;

const Message = styled.p`
  margin-top: 1rem;
  color: ${(props) => (props.children.startsWith("✅") ? "#16a34a" : "#ef4444")};
  font-weight: bold; text-align: center;
`;

const LoginOptionsRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 80%;
  max-width: 400px;
  margin-top: 0.5rem;
  margin-bottom: 0.5rem;
  align-self: center;
`;

const RememberMeContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
`;

const RememberMeCheckbox = styled.input`
  width: 18px;
  height: 18px;
  cursor: pointer;
  accent-color: #3b82f6;
`;

const RememberMeLabel = styled.label`
  font-size: 1.05rem;
  color: #1f315f;
  cursor: pointer;
  user-select: none;
`;

const ForgotPasswordLink = styled.a`
  font-size: 1.05rem;
  color: #1f315f;
  text-decoration: none;
  cursor: pointer;
  &:hover {
    text-decoration: underline;
  }
`;

const SignupButton = styled.button`
  margin-top: 0.1rem;
  padding: 14px 40px;
  border: 2px solid white;
  border-radius: 25px;
  background: white;
  color: #1f315f;
  font-weight: bold;
  font-size: 1.1rem;
  cursor: pointer;
  transition: all 0.3s ease;
  &:hover {
    background: white;
    transform: translateY(-2px);
  }
`;

const ModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3000;
  backdrop-filter: blur(4px);
`;

const ModalContent = styled.div`
  background: white;
  border-radius: 16px;
  padding: 2.5rem;
  width: 90%;
  max-width: 500px;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.3);
  position: relative;
`;

const ModalTitle = styled.h2`
  font-size: 1.8rem;
  font-weight: bold;
  margin-bottom: 1.5rem;
  text-align: center;
  color: #1e3a8a;
`;

const ForgotPasswordModalContent = styled(ModalContent)`
  max-width: 450px;
`;

const ForgotPasswordForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
`;

const ForgotPasswordText = styled.p`
  color: #64748b;
  font-size: 0.95rem;
  text-align: center;
  margin-bottom: 0.5rem;
  line-height: 1.5;
`;

const RoleSelection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-top: 1.5rem;
`;

const RoleButton = styled.button`
  padding: 1rem 2rem;
  border: 2px solid white;
  border-radius: 25px;
  background: rgba(255, 255, 255, 0.15);
  color: white;
  font-weight: 600;
  font-size: 1.1rem;
  cursor: pointer;
  transition: all 0.3s ease;
  backdrop-filter: blur(4px);
  &:hover {
    background: rgba(255, 255, 255, 0.3);
    transform: translateY(-2px);
  }
`;

const StudentRoleButton = styled(RoleButton)`
  background: #1f315f;
  color: white;
  &:hover {
    background: #fff;
    color: #1f315f;
  }
`;

const FacultyRoleButton = styled(RoleButton)`
  background: #1f315f;
  color: white;
  &:hover {
    background: #fff;
    color: #1f315f;
  }
`;

// Student Signup Form Component
function StudentSignupForm({ formData, setFormData, programOptions, onClose, onSuccess }) {
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleStudentIdChange = (e) => {
    let value = e.target.value.replace(/[^0-9-]/g, '');
    if (value.length <= 4) {
      setFormData(prev => ({ ...prev, studentId: value }));
    } else if (value.length === 5 && !value.includes('-')) {
      setFormData(prev => ({ ...prev, studentId: value.slice(0, 4) + '-' + value.slice(4) }));
    } else if (value.length <= 9) {
      const parts = value.split('-');
      if (parts.length === 2 && parts[1].length <= 4) {
        setFormData(prev => ({ ...prev, studentId: value }));
      } else if (parts.length === 1 && value.length > 4) {
        setFormData(prev => ({ ...prev, studentId: value.slice(0, 4) + '-' + value.slice(4, 8) }));
      }
    }
  };

  const generateUsername = () => {
    const { firstName, lastName, studentId } = formData;
    if (firstName && lastName && studentId) {
      const firstParts = firstName.trim().split(" ");
      const initials = firstParts.map((name) => name[0].toUpperCase()).join("");
      return `${initials}${lastName.toLowerCase()}@${studentId}`;
    }
    return "";
  };

  // Auto-suggest username (but user can edit it)
  useEffect(() => {
    // Only auto-generate if ALL required fields are filled AND username/password are empty
    if (formData.firstName && formData.lastName && formData.studentId && !formData.username && !formData.password) {
      const suggestedUsername = generateUsername();
      if (suggestedUsername) {
        setFormData(prev => ({ ...prev, username: suggestedUsername, password: suggestedUsername }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.firstName, formData.lastName, formData.studentId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    const studentIdPattern = /^\d{4}-\d{4}$/;
    if (!studentIdPattern.test(formData.studentId)) {
      setMessage("❌ Student ID must be in format 0000-0000 (e.g., 2022-2020)");
      return;
    }

    try {
      const res = await unifiedSignup({
        role: "student",
        firstName: formData.firstName,
        lastName: formData.lastName,
        studentId: formData.studentId,
        studentEmail: formData.studentEmail,
        program: formData.program,
        username: formData.username,
        password: formData.password
      });

      if (res.data && res.data.message) {
        setMessage("✅ " + res.data.message);
        // Clear username and password immediately after successful signup
        setFormData(prev => ({ ...prev, username: "", password: "" }));
        setTimeout(() => {
          if (res.data.status === "approved") {
            alert("Welcome! Thank you for signing up. You can now log in to your account.");
          } else {
            alert("Thank you for signing up! Your account registration is currently under review by our administrators. Please check your email for further details. We will notify you once your account status has been updated.");
          }
          onSuccess(); // This will reset form and go back to login
        }, 1000);
      }
    } catch (err) {
      console.error(err);
      setMessage("❌ Error: " + (err.response?.data?.error || err.message));
    }
  };

  return (
    <>
      <Title>Student Sign Up</Title>
      <CloseButton onClick={onClose}>×</CloseButton>
      <SignupForm onSubmit={handleSubmit}>
        <TwoColumnLayout>
          {/* LEFT COLUMN */}
          <FormColumn>
            <FormGroup>
              <Label>First Name</Label>
              <Input
                type="text"
                value={formData.firstName}
                onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Student ID Number</Label>
              <Input
                type="text"
                value={formData.studentId}
                onChange={handleStudentIdChange}
                placeholder="0000-0000"
                maxLength={9}
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Username</Label>
              <Input
                type="text"
                value={formData.username || ""}
                onChange={(e) => setFormData(prev => ({ ...prev, username: e.target.value }))}
                required
                autoComplete="off"
                key={`student-username-${formData.firstName}-${formData.lastName}`}
              />
            </FormGroup>
          </FormColumn>

          {/* RIGHT COLUMN */}
          <FormColumn>
            <FormGroup>
              <Label>Last Name</Label>
              <Input
                type="text"
                value={formData.lastName}
                onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Student Email</Label>
              <Input
                type="email"
                value={formData.studentEmail}
                onChange={(e) => setFormData(prev => ({ ...prev, studentEmail: e.target.value }))}
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Password</Label>
              <PasswordWrapper>
                <Input
                  type={showPassword ? "text" : "password"}
                  value={formData.password || ""}
                  onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                  required
                  style={{ paddingRight: "60px" }}
                  autoComplete="new-password"
                  key={`student-password-${formData.firstName}-${formData.lastName}`}
                />
                <ShowPasswordButton
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? "Hide" : "Show"}
                </ShowPasswordButton>
              </PasswordWrapper>
            </FormGroup>
          </FormColumn>
        </TwoColumnLayout>
        
        {/* Program row that spans both columns */}
        <ProgramRow>
          <FormGroup>
            <Label>Program</Label>
            <Select
              value={formData.program}
              onChange={(e) => setFormData(prev => ({ ...prev, program: e.target.value }))}
              required
            >
              <option value="">Select Program</option>
              {programOptions && programOptions.length > 0 ? (
                programOptions.map((prog) => (
                  <option key={prog.name} value={prog.name}>
                    {prog.name}
                  </option>
                ))
              ) : (
                <option value="" disabled>No programs available</option>
              )}
            </Select>
          </FormGroup>
        </ProgramRow>
        
        {message && <Message>{message}</Message>}
        <SignupButtonWrapper>
          <Button type="submit">SIGN UP</Button>
        </SignupButtonWrapper>
      </SignupForm>
    </>
  );
}

// Faculty Signup Form Component
function FacultySignupForm({ formData, setFormData, programOptions, onClose, onSuccess }) {
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const generateUsername = () => {
    const { firstName, lastName, email } = formData;
    if (firstName && lastName && email) {
      const firstParts = firstName.trim().split(" ");
      const initials = firstParts.map((name) => name[0].toUpperCase()).join("");
      return `${initials}${lastName.toLowerCase()}@${email}`;
    }
    return "";
  };

  // Auto-suggest username (but user can edit it)
  useEffect(() => {
    // Only auto-generate if ALL required fields are filled AND username/password are empty
    if (formData.firstName && formData.lastName && formData.email && !formData.username && !formData.password) {
      const suggestedUsername = generateUsername();
      if (suggestedUsername) {
        setFormData(prev => ({ ...prev, username: suggestedUsername, password: suggestedUsername }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.firstName, formData.lastName, formData.email]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    try {
      const res = await unifiedSignup({
        role: "faculty",
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        program: formData.program,
        username: formData.username,
        password: formData.password
      });

      if (res.data && res.data.message) {
        setMessage("✅ " + res.data.message);
        // Clear username and password immediately after successful signup
        setFormData(prev => ({ ...prev, username: "", password: "" }));
        setTimeout(() => {
          if (res.data.status === "approved") {
            alert("Welcome! Your account has been successfully created. You can now log in to your account.");
          } else {
            alert("Thank you for signing up! Your account registration is currently under review by our administrators. Please check your email for further details. We will notify you once your account status has been updated.");
          }
          onSuccess(); // This will reset form and go back to login
        }, 1000);
      }
    } catch (err) {
      console.error(err);
      setMessage("❌ Error: " + (err.response?.data?.error || err.message));
    }
  };

  return (
    <>
      <Title>Faculty Sign Up</Title>
      <CloseButton onClick={onClose}>×</CloseButton>
      <SignupForm onSubmit={handleSubmit}>
        <TwoColumnLayout>
          {/* LEFT COLUMN */}
          <FormColumn>
            <FormGroup>
              <Label>First Name</Label>
              <Input
                type="text"
                value={formData.firstName}
                onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Email</Label>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                placeholder="example@dorsu.edu.ph"
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Username</Label>
              <Input
                type="text"
                value={formData.username || ""}
                onChange={(e) => setFormData(prev => ({ ...prev, username: e.target.value }))}
                required
                autoComplete="off"
                key={`faculty-username-${formData.firstName}-${formData.lastName}`}
              />
            </FormGroup>
          </FormColumn>

          {/* RIGHT COLUMN */}
          <FormColumn>
            <FormGroup>
              <Label>Last Name</Label>
              <Input
                type="text"
                value={formData.lastName}
                onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                required
              />
            </FormGroup>
            <FormGroup>
              <Label>Program</Label>
              <Select
                value={formData.program}
                onChange={(e) => setFormData(prev => ({ ...prev, program: e.target.value }))}
                required
              >
                <option value="">Select Program</option>
                {programOptions && programOptions.length > 0 ? (
                  programOptions.map((prog) => (
                    <option key={prog.name} value={prog.name}>
                      {prog.name}
                    </option>
                  ))
                ) : (
                  <option value="" disabled>No programs available</option>
                )}
              </Select>
            </FormGroup>
            <FormGroup>
              <Label>Password</Label>
              <PasswordWrapper>
                <Input
                  type={showPassword ? "text" : "password"}
                  value={formData.password || ""}
                  onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                  required
                  style={{ paddingRight: "60px" }}
                  autoComplete="new-password"
                  key={`faculty-password-${formData.firstName}-${formData.lastName}`}
                />
                <ShowPasswordButton
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? "Hide" : "Show"}
                </ShowPasswordButton>
              </PasswordWrapper>
            </FormGroup>
          </FormColumn>
        </TwoColumnLayout>
        {message && <Message>{message}</Message>}
        <SignupButtonWrapper>
          <Button type="submit">SIGN UP</Button>
        </SignupButtonWrapper>
      </SignupForm>
    </>
  );
}

const TwoColumnLayout = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2rem;
  width: 100%;
  margin-bottom: 1.5rem;

  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
`;

const FormColumn = styled.div`
  display: flex;
  flex-direction: column;
`;

const FormGroup = styled.div`
  margin-bottom: 1.2rem;
  width: 100%;
`;

const ProgramRow = styled.div`
  width: 100%;
  margin-bottom: 1.2rem;
  display: flex;
  justify-content: flex-start;
  
  ${FormGroup} {
    width: 100%;
    max-width: 100%;
  }
`;

const Label = styled.label`
  display: block;
  margin-bottom: 0.5rem;
  font-weight: 600;
  color: #1e3a8a;
  font-size: 0.95rem;
`;

const Select = styled.select`
  width: 100%;
  padding: 18px 20px;
  border: 2px solid #e2e8f0;
  border-radius: 6px;
  font-size: 1.15rem;
  background: #eee;
  cursor: pointer;
  color: #334155;
  box-sizing: border-box;
  min-width: 0;
  &:focus {
    outline: none;
    border-color: #3b82f6;
  }
`;

const SmallText = styled.small`
  display: block;
  margin-top: 0.25rem;
  color: #64748b;
  font-size: 0.85rem;
`;

const RoleSelectionContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
`;

const SignupForm = styled.form`
  display: flex;
  flex-direction: column;
  width: 100%;
  position: relative;
`;

const CloseButton = styled.button`
  position: absolute;
  top: 0;
  left: 0;
  background: none;
  border: none;
  font-size: 32px;
  color: #64748b;
  cursor: pointer;
  line-height: 1;
  padding: 0;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.2s ease;
  &:hover {
    color: #1e3a8a;
  }
`;

const SignupButtonWrapper = styled.div`
  display: flex;
  justify-content: center;
  margin-top: 1rem;
`;

const LoginButtonOverlay = styled.button`
  margin-top: 2rem;
  padding: 14px 40px;
  border: 2px solid white;
  border-radius: 25px;
  background: #fff;
  color: #1f315f;
  font-weight: bold;
  font-size: 1.1rem;
  cursor: pointer;
  transition: all 0.3s ease;
  &:hover {
    background: #1f315f;
    transform: translateY(-2px);
    color: white;
  }
`;
const Logo = styled.img`
  width: 220px;
  height: auto;
  margin-bottom: 1rem;
  object-fit: contain;
`;