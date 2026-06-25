import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import styled from "styled-components";
import backgroundImage from "../assets/background.jpg";
import { resetPassword } from "../api/authApi";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setMessage("❌ Invalid or missing reset token. Please request a new password reset.");
    }
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    if (!token) {
      setMessage("❌ Invalid reset token. Please request a new password reset.");
      return;
    }

    if (!newPassword || !confirmPassword) {
      setMessage("❌ Please fill in all fields");
      return;
    }

    if (newPassword.length < 6) {
      setMessage("❌ Password must be at least 6 characters long");
      return;
    }

    if (newPassword !== confirmPassword) {
      setMessage("❌ Passwords do not match");
      return;
    }

    setIsLoading(true);

    try {
      const res = await resetPassword({ token, newPassword });
      
      if (res.data && res.data.message) {
        setMessage("✅ " + res.data.message);
        setTimeout(() => {
          navigate("/");
        }, 2000);
      }
    } catch (err) {
      console.error(err);
      setMessage("❌ Error: " + (err.response?.data?.error || err.message || "Failed to reset password. The link may have expired."));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PageWrapper>
      <Container>
        <FormContainer>
          <Title>Reset Password</Title>
          {!token ? (
            <Message style={{ color: "#ef4444" }}>
              ❌ Invalid or missing reset token. Please request a new password reset.
            </Message>
          ) : (
            <Form onSubmit={handleSubmit}>
              <FormGroup>
                <Label>New Password</Label>
                <PasswordWrapper>
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter new password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={6}
                    style={{ paddingRight: "60px" }}
                  />
                  <ShowPasswordButton
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </ShowPasswordButton>
                </PasswordWrapper>
              </FormGroup>

              <FormGroup>
                <Label>Confirm Password</Label>
                <PasswordWrapper>
                  <Input
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                    style={{ paddingRight: "60px" }}
                  />
                  <ShowPasswordButton
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? "Hide" : "Show"}
                  </ShowPasswordButton>
                </PasswordWrapper>
              </FormGroup>

              {message && (
                <Message style={{ 
                  color: message.startsWith("✅") ? "#16a34a" : "#ef4444",
                  marginTop: "1rem"
                }}>
                  {message}
                </Message>
              )}

              <Button type="submit" disabled={isLoading}>
                {isLoading ? "Resetting..." : "Reset Password"}
              </Button>

              <BackToLoginLink onClick={() => navigate("/")}>
                Back to Login
              </BackToLoginLink>
            </Form>
          )}
        </FormContainer>

        <Overlay>
          <OverlayContent>
            <WelcomeTitle>Reset Your Password</WelcomeTitle>
            <Subtitle>Enter your new password to regain access to your account</Subtitle>
          </OverlayContent>
        </Overlay>
      </Container>
    </PageWrapper>
  );
}

/* ---------------- STYLED COMPONENTS ---------------- */
const PageWrapper = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: url(${backgroundImage}) no-repeat center center;
    background-size: cover;
    filter: blur(2px);
    opacity: 0.8;
    z-index: 0;
  }
`;

const Container = styled.div`
  display: flex;
  width: 1200px;
  max-width: 95%;
  background: rgba(255, 255, 255, 0.4);
  backdrop-filter: blur(12px);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.15);
  position: relative;
  z-index: 1;
`;

const FormContainer = styled.div`
  flex: 1;
  padding: 4rem 3rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  position: relative;
  min-width: 0;
`;

const Title = styled.h2`
  margin-bottom: 2rem;
  font-size: 2rem;
  font-weight: bold;
  color: #ff416c;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  width: 100%;
  max-width: 400px;
`;

const FormGroup = styled.div`
  width: 100%;
`;

const Label = styled.label`
  display: block;
  margin-bottom: 0.5rem;
  font-weight: 600;
  color: #1e3a8a;
  font-size: 0.95rem;
`;

const Input = styled.input`
  background: #eee;
  border: 2px solid #e2e8f0;
  padding: 18px 20px;
  border-radius: 6px;
  font-size: 1.15rem;
  width: 100%;
  box-sizing: border-box;
  color: #334155;
  &:focus {
    outline: none;
    border-color: #3b82f6;
  }
`;

const PasswordWrapper = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
`;

const ShowPasswordButton = styled.button`
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  cursor: pointer;
  font-weight: bold;
  color: #ff416c;
  z-index: 10;
`;

const Button = styled.button`
  margin-top: 0.5rem;
  width: 100%;
  padding: 16px 0px;
  border: none;
  border-radius: 25px;
  background: #ff4b2b;
  color: white;
  font-weight: bold;
  font-size: 1.2rem;
  cursor: pointer;
  transition: all 0.3s ease;
  &:hover:not(:disabled) {
    background: #e8431d;
  }
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const Message = styled.p`
  margin-top: 1rem;
  font-weight: bold;
  text-align: center;
`;

const BackToLoginLink = styled.button`
  margin-top: 1rem;
  background: transparent;
  border: none;
  color: #3b82f6;
  cursor: pointer;
  text-decoration: underline;
  font-size: 0.95rem;
  &:hover {
    color: #1e40af;
  }
`;

const Overlay = styled.div`
  flex: 1;
  background: linear-gradient(to right, #ff4b2b, #ff416c);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 4rem 3rem;
`;

const OverlayContent = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const WelcomeTitle = styled.h1`
  font-size: 2.4rem;
  font-weight: bold;
  margin-bottom: 0.3rem;
`;

const Subtitle = styled.p`
  font-size: 0.95rem;
  opacity: 0.9;
  margin-bottom: 1.2rem;
`;











