import { useState } from 'react';
import { useAuth } from '../../context/auth-context';
import { saveUser, validatePostalCode } from '../../services/userService';
import type { AuthState } from './shared';
import { logger } from '../../utils/logger';

/**
 * Formularios de acceso (login, registro, recuperación y nueva contraseña).
 * Estado y handlers compartidos por RecoveryScreen, LoginScreen y RegisterScreen.
 */
export function useAuthForms() {
  const { login, loginWithGoogle, resetPassword, updatePassword, clearRecoveryMode } = useAuth();
  const [authState, setAuthState] = useState<AuthState>('login');
  // Login Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); // phone acts as password
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // "¿Olvidaste tu contraseña?" → envío de email de recuperación
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotState, setForgotState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [forgotError, setForgotError] = useState<string | null>(null);

  // Contraseña nueva tras abrir un enlace de recuperación (PASSWORD_RECOVERY)
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  // Register Form State
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regTerms, setRegTerms] = useState(false);
  const [regSuccess, setRegSuccess] = useState(false);

  // Google Login handler
  const handleGoogleLogin = async () => {
    setAuthError(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error && err.message ? err.message : 'Error al iniciar sesión con Google.');
      setLoading(false);
    }
  };

  // Login handler
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!navigator.onLine) {
      setAuthError('Sin conexión a internet. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }
    setLoading(true);
    try {
      const errMsg = await login(email, password);
      if (errMsg) setAuthError(errMsg);
    } catch (err) {
      setAuthError('Error de autenticación. Intente de nuevo.');
      logger.error(err);
    } finally {
      setLoading(false);
    }
  };

  // "¿Olvidaste tu contraseña?" → enviar email de recuperación
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    if (!navigator.onLine) {
      setForgotState('error');
      setForgotError('Sin conexión a internet. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }
    setForgotState('sending');
    try {
      await resetPassword(forgotEmail.trim());
      setForgotState('sent');
    } catch (err) {
      setForgotState('error');
      setForgotError(err instanceof Error && err.message ? err.message : 'No se pudo enviar el enlace. Inténtalo de nuevo.');
    }
  };

  // Tras abrir el enlace de recuperación: fijar la contraseña nueva
  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (newPassword.length < 6) {
      setAuthError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      await updatePassword(newPassword);
      clearRecoveryMode();
      setNewPassword('');
      setNewPasswordConfirm('');
      setPassword('');
      setAuthState('login');
      setAuthError('Contraseña actualizada. Ya puedes iniciar sesión con ella.');
    } catch (err) {
      setAuthError(err instanceof Error && err.message ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setLoading(false);
    }
  };

  // Register handler
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (regPassword !== regConfirmPassword) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }
    if (!regTerms) {
      setAuthError('Debe aceptar los términos de servicio.');
      return;
    }
    if (!validatePostalCode(regPostalCode)) {
      setAuthError('Introduce un código postal español válido (5 dígitos).');
      return;
    }
    if (!navigator.onLine) {
      setAuthError('Sin conexión a internet. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }

    setLoading(true);
    try {
      await saveUser({
        name: regName,
        email: regEmail,
        phone: '', 
        postalCode: regPostalCode,
        language: 'es',
      }, regPassword);
      setRegSuccess(true);
      setTimeout(() => {
        setAuthState('login');
        setEmail(regEmail);
        setPassword(regPassword);
        setRegSuccess(false);
        setRegName('');
        setRegEmail('');
        setRegPostalCode('');
        setRegPassword('');
        setRegConfirmPassword('');
        setAuthError(null);
      }, 2000);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setAuthError(err.message || 'Error al crear la cuenta.');
      } else {
        setAuthError('Error al crear la cuenta.');
      }
      logger.error(err);
    } finally {
      setLoading(false);
    }
  };

  return {
    authState,
    setAuthState,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    authError,
    setAuthError,
    loading,
    setLoading,
    showForgot,
    setShowForgot,
    forgotEmail,
    setForgotEmail,
    forgotState,
    setForgotState,
    forgotError,
    setForgotError,
    newPassword,
    setNewPassword,
    newPasswordConfirm,
    setNewPasswordConfirm,
    regName,
    setRegName,
    regEmail,
    setRegEmail,
    regPostalCode,
    setRegPostalCode,
    regPassword,
    setRegPassword,
    regConfirmPassword,
    setRegConfirmPassword,
    regTerms,
    setRegTerms,
    regSuccess,
    setRegSuccess,
    handleGoogleLogin,
    handleLoginSubmit,
    handleForgotSubmit,
    handleRecoverySubmit,
    handleRegisterSubmit,
  };
}
