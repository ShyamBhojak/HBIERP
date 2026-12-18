import React, { useState } from 'react';
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { ArrowLeft, BookOpen, LockKeyhole, Mail } from 'lucide-react';
import { auth, db, googleProvider, appId } from '../config/firebase';

const StudentAccess = ({ onBack, googleAccountError = '' }) => {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signInWithGoogle = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithPopup(auth, googleProvider);
      const studentMatches = await getDocs(query(
        collection(db, 'artifacts', appId, 'public', 'data', 'students'),
        where('email', '==', credential.user.email.toLowerCase())
      ));
      if (studentMatches.size !== 1) {
        await signOut(auth);
        setError(studentMatches.size > 1
          ? 'More than one student profile uses this email. Contact the institute to resolve the duplicate records.'
          : 'This Google account is not linked to a student profile. Sign in with your registered Google account or contact the institute.');
      }
    } catch (authError) {
      console.error('Student Google sign-in failed:', authError);
      setError(authError.code === 'auth/popup-closed-by-user'
        ? 'Sign-in was cancelled. Please try again.'
        : 'Could not sign in with Google. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const cleanEmail = email.trim().toLowerCase();
    try {
      if (mode === 'register') {
        const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await sendEmailVerification(credential.user);
        await signOut(auth);
        setMode('login');
        setPassword('');
        setMessage('Check your email and verify your address before signing in.');
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, cleanEmail);
        setMessage('If an account exists for that address, a password reset link has been sent.');
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (authError) {
      console.error('Student authentication failed:', authError);
      const messages = {
        'auth/email-already-in-use': 'An account already exists. Sign in or reset its password.',
        'auth/invalid-credential': 'Email or password is incorrect.',
        'auth/weak-password': 'Use a password with at least 6 characters.',
        'auth/too-many-requests': 'Too many attempts. Wait a little and try again.',
        'auth/operation-not-allowed': 'Student email and password sign-in is not enabled in Firebase Authentication.'
      };
      setError(messages[authError.code] || 'Could not complete sign-in. Check the email and password and try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'register' ? 'Create student account' : mode === 'reset' ? 'Reset password' : 'Student sign in';

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10 text-gray-900 dark:bg-gray-950 dark:text-white">
      <div className="mx-auto max-w-md overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-xl dark:border-gray-800 dark:bg-gray-900">
        <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 p-8 text-center text-white">
          <BookOpen size={42} className="mx-auto mb-3" />
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-100">H.B. Institute</p>
          <h1 className="mt-2 text-2xl font-black">Student Portal</h1>
        </div>
        <form onSubmit={submit} className="space-y-5 p-7">
          <div>
            <h2 className="text-xl font-black">{title}</h2>
            <p className="mt-1 text-sm text-gray-500">Use the Google account or email address registered with the institute.</p>
          </div>
          {mode === 'login' && <><button disabled={busy} type="button" onClick={signInWithGoogle} className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 font-bold text-gray-800 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-950 dark:text-white dark:hover:bg-gray-800"><GoogleMark />{busy ? 'Connecting to Google…' : 'Continue with Google'}</button><div className="flex items-center gap-3 text-xs font-semibold uppercase text-gray-400"><span className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />or use email and password<span className="h-px flex-1 bg-gray-200 dark:bg-gray-700" /></div></>}
          {googleAccountError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{googleAccountError}</p>}
          <label className="block space-y-2 text-xs font-bold uppercase tracking-wider text-gray-500">
            Email address
            <span className="relative block">
              <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2" />
              <input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm font-medium normal-case tracking-normal text-gray-900 outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-950 dark:text-white" placeholder="student@example.com" />
            </span>
          </label>
          {mode !== 'reset' && <label className="block space-y-2 text-xs font-bold uppercase tracking-wider text-gray-500">
            Password
            <span className="relative block">
              <LockKeyhole size={16} className="absolute left-4 top-1/2 -translate-y-1/2" />
              <input required minLength={6} type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3 pl-11 pr-4 text-sm font-medium normal-case tracking-normal text-gray-900 outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-950 dark:text-white" placeholder="At least 6 characters" />
            </span>
          </label>}
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
          {message && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950/40 dark:text-green-300">{message}</p>}
          <button disabled={busy} type="submit" className="w-full rounded-xl bg-indigo-600 py-3.5 font-bold text-white hover:bg-indigo-500 disabled:opacity-60">{busy ? 'Please wait…' : title}</button>
          {mode === 'login' && <button type="button" onClick={() => { setMode('reset'); setError(''); setMessage(''); }} className="w-full text-sm font-semibold text-indigo-600">Forgot password?</button>}
          {mode === 'login' && <button type="button" onClick={() => { setMode('register'); setError(''); setMessage(''); }} className="w-full text-sm font-semibold text-gray-500">First time here? Create an account</button>}
          {mode !== 'login' && <button type="button" onClick={() => { setMode('login'); setError(''); setMessage(''); }} className="w-full text-sm font-semibold text-indigo-600">Back to sign in</button>}
          <button type="button" onClick={onBack} className="flex w-full items-center justify-center gap-2 border-t border-gray-100 pt-4 text-sm font-semibold text-gray-500 dark:border-gray-800"><ArrowLeft size={15} /> Institute staff sign in</button>
        </form>
      </div>
    </main>
  );
};

const GoogleMark = () => (
  <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

export default StudentAccess;
