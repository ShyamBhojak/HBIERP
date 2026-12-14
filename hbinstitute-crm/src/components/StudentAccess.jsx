import React, { useState } from 'react';
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { ArrowLeft, BookOpen, LockKeyhole, Mail } from 'lucide-react';
import { auth } from '../config/firebase';

const StudentAccess = ({ onBack }) => {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
            <p className="mt-1 text-sm text-gray-500">Use the email address registered with the institute.</p>
          </div>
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

export default StudentAccess;
