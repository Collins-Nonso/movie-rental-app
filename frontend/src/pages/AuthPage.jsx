import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LoaderCircle, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import Brand, {BrandMark} from '../components/Brand.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../auth/AuthProvider.jsx';
import { homeFor } from '../auth/session.js';
import { errorMessage } from '../api/client.js';

const initial = {
  firstName: '', lastName: '', email: '', phone: '',
  password: '', confirmPassword: '',
};

export default function AuthPage({ mode }) {
  const registering = mode === 'register';
  const { signIn, register } = useAuth();
  const navigate = useNavigate();
  const [fields, setFields] = useState(initial);
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function change(event) {
    const { name, value } = event.target;
    setFields(old => ({ ...old, [name]: value }));
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    if (registering && fields.password !== fields.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      if (registering) {
        await register({ ...fields,
          firstName: fields.firstName.trim(), lastName: fields.lastName.trim(),
          email: fields.email.trim().toLowerCase() });
        toast.success('Account created. You can now sign in.');
        navigate('/login', { replace: true });
      } else {
        const user = await signIn(fields.email.trim().toLowerCase(), fields.password);
        toast.success('Signed in successfully.');
        navigate(homeFor(user.role), { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function input(name, caption, options = {}) {
    return <label className="field" htmlFor={name}>
      <span>{caption}</span>
      <input id={name} name={name} value={fields[name]} onChange={change}
        disabled={submitting} required {...options} />
    </label>;
  }

  return <main className="auth-shell">
    <section className="auth-art">
      <Brand dark />
      <div className="auth-art-content">
        <div className="cinema-mark" aria-hidden="true"><BrandMark size={76}/></div>
        <h1>Movies, rentals<br />and payments.<br /><span>One workspace.</span></h1>
        <p>Manage your movie rental business and your account in one place.</p>
      </div>
      <div className="auth-art-footer"><ShieldCheck size={17} /> Secure account access</div>
    </section>
    <section className="auth-form-panel">
      <div className="auth-theme-row"><div className="mobile-brand"><Brand /></div><ThemeToggle showLabel/></div>
      <div className="auth-form-wrap">
        <div className="auth-heading">
          <h2>{registering ? 'Create your account' : 'Welcome back'}</h2>
          <p>{registering ? 'Register as a customer.' : 'Sign in to your Movie Shop account.'}</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          {registering && <div className="form-pair">
            {input('firstName', 'First name', { autoComplete: 'given-name', maxLength: 50 })}
            {input('lastName', 'Last name', { autoComplete: 'family-name', maxLength: 50 })}
          </div>}
          {input('email', 'Email address', {
            type: 'email', autoComplete: 'email', placeholder: 'you@example.com', maxLength: 254,
          })}
          {registering && input('phone', 'Phone number (optional)', {
            type: 'tel', autoComplete: 'tel', required: false, placeholder: '+234…',
          })}
          <label className="field" htmlFor="password">
            <span>Password</span>
            <div className="password-field">
              <input id="password" name="password" type={visible ? 'text' : 'password'}
                autoComplete={registering ? 'new-password' : 'current-password'}
                value={fields.password} onChange={change} disabled={submitting}
                minLength={registering ? 12 : undefined} required
                placeholder={registering ? 'At least 12 characters' : 'Enter your password'} />
              <button type="button" className="password-toggle"
                aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(v => !v)}>
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {registering && input('confirmPassword', 'Confirm password', {
            type: visible ? 'text' : 'password', autoComplete: 'new-password', minLength: 12,
          })}
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button primary auth-submit" type="submit" disabled={submitting}>
            {submitting ? <><LoaderCircle size={18} className="animate-spin" /> Please wait…</>
              : <>{registering ? 'Create account' : 'Sign in'}<ArrowRight size={18} /></>}
          </button>
        </form>
        <p className="auth-switch">
          {registering ? 'Already have an account?' : 'New to Movie Shop?'}{' '}
          <Link to={registering ? '/login' : '/register'}>
            {registering ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </div>
      <footer className="auth-footer">Movie Shop · Secure access</footer>
    </section>
  </main>;
}
