import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { signOut, sendEmailVerification } from 'firebase/auth';
import { BookOpen, CalendarDays, Download, FileText, LogOut, UserRound, IndianRupee, ClipboardList, RefreshCw, Menu, PanelLeftClose, PanelLeftOpen, Sun, Moon, GraduationCap } from 'lucide-react';
import { auth, db, appId } from '../config/firebase';
import { formatCourseNames, getCourseNames } from '../utils/courseHelpers';
import { buildCertificateHtml } from '../utils/certificateTemplate';
import { buildReceiptHtml, printReceipt } from '../utils/receiptTemplate';

const dataCollection = name => collection(db, 'artifacts', appId, 'public', 'data', name);

const StudentPortal = ({ user }) => {
  const [student, setStudent] = useState(null);
  const [loadingStudent, setLoadingStudent] = useState(true);
  const [studentError, setStudentError] = useState('');
  const [attendance, setAttendance] = useState([]);
  const [fees, setFees] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [activeTab, setActiveTab] = useState('profile');
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [submissionMessage, setSubmissionMessage] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!user?.email || !user.emailVerified) {
      setLoadingStudent(false);
      return undefined;
    }
    setLoadingStudent(true);
    const studentQuery = query(dataCollection('students'), where('email', '==', user.email.toLowerCase()));
    return onSnapshot(studentQuery, snapshot => {
      if (snapshot.size === 1) {
        const studentDoc = snapshot.docs[0];
        setStudent({ id: studentDoc.id, ...studentDoc.data() });
        setStudentError('');
      } else {
        setStudent(null);
        setStudentError(snapshot.empty
          ? 'This email is not linked to a student profile yet. Contact the institute to update your registered email.'
          : 'More than one student profile uses this email. Contact the institute to resolve the duplicate records.');
      }
      setLoadingStudent(false);
    }, error => {
      console.error('Student profile load failed:', error);
      setStudentError('Could not load your student profile. Please try again later.');
      setLoadingStudent(false);
    });
  }, [user?.email, user?.emailVerified]);

  useEffect(() => {
    if (!student) return undefined;
    const stops = [];
    const listen = (collectionName, setter, ordering = null) => {
      const recordsQuery = query(dataCollection(collectionName), where('studentId', '==', student.id));
      stops.push(onSnapshot(recordsQuery, snapshot => {
        let records = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
        if (ordering) records = records.sort(ordering);
        setter(records);
      }, error => console.error(`${collectionName} portal sync failed:`, error)));
    };
    listen('student_attendance', setAttendance, (a, b) => b.date.localeCompare(a.date));
    listen('fees', setFees, (a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    listen('student_session_logs', setSessions, (a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    listen('assignment_submissions', setSubmissions, (a, b) => (b.submittedAt?.seconds || 0) - (a.submittedAt?.seconds || 0));
    stops.push(onSnapshot(dataCollection('portal_assignments'), snapshot => {
      setAssignments(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
        .filter(item => getCourseNames(student).includes(item.course))
        .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || ''))));
    }, error => console.error('Portal assignment sync failed:', error)));
    return () => stops.forEach(stop => stop());
  }, [student]);

  const tabs = [
    ['profile', 'Profile', UserRound],
    ['attendance', 'Attendance', CalendarDays],
    ['receipts', 'Receipts', IndianRupee],
    ['sessions', 'Session logs', BookOpen],
    ['assignments', 'Assignments', ClipboardList]
  ];
  const assignedCourses = useMemo(() => formatCourseNames(student), [student]);
  const attendanceSummary = useMemo(() => {
    const countedDays = attendance.filter(record => record.status && record.status !== 'Cancelled');
    const presentDays = countedDays.filter(record => record.status === 'Present').length;
    return { presentDays, totalDays: countedDays.length, percentage: countedDays.length ? Math.round((presentDays / countedDays.length) * 100) : 0 };
  }, [attendance]);
  const paymentSummary = useMemo(() => {
    const totalFee = Number(student?.totalFee) || 15000;
    const discount = Number(student?.discount) || 0;
    const totalPayable = Math.max(0, totalFee - discount);
    const paid = fees.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
    const balance = Math.max(0, totalPayable - paid);
    return { totalFee, discount, totalPayable, paid, balance, isPaid: student?.feesStatus === 'Paid' || balance === 0 };
  }, [student, fees]);
  const formatCurrency = amount => `₹${amount.toLocaleString('en-IN')}`;

  const toggleTheme = () => setTheme(current => current === 'dark' ? 'light' : 'dark');
  const selectTab = id => {
    setActiveTab(id);
    setMobileSidebarOpen(false);
  };

  const downloadReceipt = payment => {
    const receiptHtml = buildReceiptHtml(student, fees, payment);
    if (!printReceipt(receiptHtml)) {
      setSubmissionMessage('Could not open the receipt for printing. Please try again.');
    }
  };

  const downloadCertificate = () => {
    const certificateBlob = new Blob([buildCertificateHtml(student)], { type: 'text/html' });
    const certificateUrl = URL.createObjectURL(certificateBlob);
    const certificateWindow = window.open(certificateUrl, '_blank');
    if (!certificateWindow) {
      URL.revokeObjectURL(certificateUrl);
      setSubmissionMessage('Allow pop-ups to open your certificate, then print or save it as a PDF.');
      return;
    }
    window.setTimeout(() => URL.revokeObjectURL(certificateUrl), 60_000);
  };

  const submitAssignment = async assignment => {
    const response = (drafts[assignment.id] || '').trim();
    if (!response) {
      setSubmissionMessage('Add your response or a link before submitting.');
      return;
    }
    const submissionId = `${assignment.id}_${student.id}`;
    setSavingId(assignment.id);
    setSubmissionMessage('');
    try {
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'assignment_submissions', submissionId), {
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        studentId: student.id,
        studentEmail: user.email.toLowerCase(),
        studentName: student.name,
        course: assignment.course,
        response,
        submittedAt: serverTimestamp()
      });
      setSubmissionMessage('Assignment submitted successfully. You can update your response until the deadline.');
    } catch (error) {
      console.error('Assignment submission failed:', error);
      setSubmissionMessage('Could not submit this assignment. Check your connection and try again.');
    } finally {
      setSavingId('');
    }
  };

  const refreshVerification = async () => {
    await user.reload();
    window.location.reload();
  };

  if (!user.emailVerified) return <main className="grid min-h-screen place-items-center bg-gray-50 p-6 dark:bg-gray-950"><section className="max-w-lg rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-xl dark:border-gray-800 dark:bg-gray-900"><MailIcon /><h1 className="mt-4 text-2xl font-black">Verify your email</h1><p className="mt-2 text-sm text-gray-500">Verify {user.email} using the link we sent before accessing student records.</p><div className="mt-6 flex flex-col gap-3"><button onClick={async () => { try { await sendEmailVerification(user); } catch (error) { console.error(error); } }} className="rounded-xl bg-indigo-600 px-4 py-3 font-bold text-white">Resend verification email</button><button onClick={refreshVerification} className="rounded-xl border border-gray-200 px-4 py-3 font-bold dark:border-gray-700">I verified my email</button><button onClick={() => signOut(auth)} className="text-sm font-semibold text-gray-500">Sign out</button></div></section></main>;

  if (loadingStudent) return <main className="grid min-h-screen place-items-center bg-gray-50 dark:bg-gray-950"><p className="font-bold text-indigo-600">Loading student portal…</p></main>;
  if (!student) return <main className="grid min-h-screen place-items-center bg-gray-50 p-6 dark:bg-gray-950"><section className="max-w-lg rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-xl dark:border-gray-800 dark:bg-gray-900"><h1 className="text-2xl font-black">Student profile not found</h1><p className="mt-3 text-sm text-gray-500">{studentError}</p><button onClick={() => signOut(auth)} className="mt-6 rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white">Sign out</button></section></main>;

  return (
    <main className="flex min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-white">
      {mobileSidebarOpen && <button aria-label="Close navigation" onClick={() => setMobileSidebarOpen(false)} className="fixed inset-0 z-30 bg-gray-950/50 md:hidden" />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-gray-200 bg-white transition-transform duration-200 dark:border-gray-800 dark:bg-gray-950 md:sticky md:top-0 md:h-screen md:translate-x-0 ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarOpen ? 'md:w-72' : 'md:w-0 md:overflow-hidden md:border-r-0'}`}>
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-gray-100 px-5 dark:border-gray-800"><BookOpen className="shrink-0 text-indigo-600" /><div className="min-w-0"><p className="truncate text-[10px] font-black uppercase tracking-wider text-indigo-600">H.B.INSTITUTE</p><p className="font-black">Student Portal</p></div></div>
        <div className="m-4 rounded-2xl border border-gray-100 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900"><div className="flex items-center gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><UserRound size={20} /></div><div className="min-w-0"><p className="truncate font-bold">{student.name || 'Student'}</p><p className="truncate text-xs text-gray-500">{user.email}</p></div></div><div className="mt-3 flex items-center gap-2 text-xs font-semibold text-gray-500"><GraduationCap size={15} className="text-indigo-500" /><span className="truncate">{assignedCourses || 'Course not assigned'}</span></div><div className="mt-3 border-t border-gray-200 pt-3 dark:border-gray-700"><p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Payment status</p><p className={`mt-1 text-sm font-black ${paymentSummary.isPaid ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>{paymentSummary.isPaid ? 'Paid' : `Due: ${formatCurrency(paymentSummary.balance)}`}</p></div></div>
        <nav aria-label="Student portal sections" className="flex-1 space-y-1 overflow-y-auto px-3">{tabs.map(([id, label, Icon]) => <button key={id} aria-current={activeTab === id ? 'page' : undefined} onClick={() => selectTab(id)} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-bold ${activeTab === id ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-900'}`}><Icon size={18} />{label}</button>)}</nav>
        <div className="space-y-2 border-t border-gray-100 p-3 dark:border-gray-800"><button onClick={toggleTheme} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-900">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}{theme === 'dark' ? 'Light theme' : 'Dark theme'}</button><button onClick={() => signOut(auth)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-900"><LogOut size={18} />Sign out</button></div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-gray-200 bg-white/95 px-3 backdrop-blur dark:border-gray-800 dark:bg-gray-950/95 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3"><button aria-label="Toggle navigation" onClick={() => { if (window.matchMedia('(min-width: 768px)').matches) setSidebarOpen(open => !open); else setMobileSidebarOpen(true); }} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-900"><span className="hidden md:block">{sidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}</span><span className="md:hidden"><Menu size={20} /></span></button><div className="min-w-0"><p className="truncate text-[9px] font-black uppercase tracking-[.12em] text-indigo-600 sm:text-xs sm:tracking-[.2em]">H.B.INSTITUTE - THE TRAINING CENTER</p><h1 className="text-base font-black sm:text-lg">{tabs.find(([id]) => id === activeTab)?.[1]}</h1></div></div>
        <button onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-900">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
      </header>
      <div className="mx-auto w-full max-w-6xl px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
        {activeTab === 'attendance' && <section className="mb-4 grid gap-3 sm:grid-cols-2"><article className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 dark:border-indigo-900 dark:bg-indigo-950/40"><p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">Attendance percentage</p><p className="mt-1 text-3xl font-black text-indigo-700 dark:text-indigo-200">{attendanceSummary.percentage}%</p><p className="mt-1 text-xs text-indigo-600 dark:text-indigo-300">{attendanceSummary.presentDays} present out of {attendanceSummary.totalDays} total days</p></article><article className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"><p className="text-sm font-semibold text-gray-500">Attendance days</p><p className="mt-1 text-3xl font-black">{attendanceSummary.presentDays}<span className="text-lg font-semibold text-gray-400"> / {attendanceSummary.totalDays}</span></p><p className="mt-1 text-xs text-gray-500">Present / total marked days</p></article></section>}

        {activeTab === 'profile' && <><section className="mb-4 flex flex-col gap-4 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 dark:border-indigo-900 dark:from-indigo-950/50 dark:to-gray-900"><div className="flex min-w-0 items-center gap-4"><div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-indigo-600 text-white"><UserRound size={26} /></div><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">Student profile</p><h2 className="break-words text-xl font-black sm:text-2xl">{student.name}</h2><p className="break-all text-sm text-gray-500">{user.email}</p></div></div><div className="sm:text-right"><p className="text-sm font-semibold text-gray-500">Attendance</p><p className="text-2xl font-black text-indigo-700 dark:text-indigo-300">{attendanceSummary.percentage}%</p><p className="text-xs text-gray-500">{attendanceSummary.presentDays} present / {attendanceSummary.totalDays} total days</p></div></section><section className="rounded-2xl border border-gray-200 bg-white p-4 sm:rounded-3xl sm:p-6 dark:border-gray-800 dark:bg-gray-900"><div className="flex items-center gap-3"><UserRound className="text-indigo-600" /><div><h2 className="text-xl font-black">My details</h2><p className="text-sm text-gray-500">Your institute registration details</p></div></div><dl className="mt-5 grid gap-3 sm:mt-6 sm:grid-cols-2 sm:gap-4">{[['Name', student.name], ['Email', student.email], ['Mobile', student.mobile], ['Courses', assignedCourses], ['Status', student.status], ['Batch', student.batchFrom && student.batchTo ? `${student.batchFrom} – ${student.batchTo}` : 'Not assigned'], ['Joining date', student.joiningDate?.toDate ? student.joiningDate.toDate().toLocaleDateString('en-IN') : '—']].map(([label, value]) => <div key={label} className="min-w-0 rounded-2xl bg-gray-50 p-4 dark:bg-gray-950"><dt className="text-xs font-bold uppercase tracking-wider text-gray-500">{label}</dt><dd className="mt-1 break-words font-semibold">{value || '—'}</dd></div>)}</dl></section></>}

        {activeTab === 'attendance' && <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:rounded-3xl sm:p-6 dark:border-gray-800 dark:bg-gray-900"><h2 className="text-xl font-black">Attendance records</h2><div className="mt-4"><div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[30rem] text-left text-sm"><thead className="text-xs uppercase text-gray-500"><tr><th className="py-3 pr-4">Date</th><th className="pr-4">Course</th><th>Status</th></tr></thead><tbody>{attendance.map(record => <tr key={record.id} className="border-t border-gray-100 dark:border-gray-800"><td className="py-3 pr-4">{record.date}</td><td className="pr-4">{record.course || assignedCourses}</td><td>{record.status || '—'}</td></tr>)}</tbody></table></div><div className="space-y-2 md:hidden">{attendance.map(record => <article key={record.id} className="rounded-xl border border-gray-100 p-3 dark:border-gray-800"><div className="flex items-start justify-between gap-3"><p className="font-semibold">{record.date}</p><span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{record.status || '—'}</span></div><p className="mt-1 break-words text-sm text-gray-500">{record.course || assignedCourses}</p></article>)}</div>{!attendance.length && <p className="py-8 text-center text-sm text-gray-500">No attendance records are available yet.</p>}</div></section>}

        {activeTab === 'receipts' && <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:rounded-3xl sm:p-6 dark:border-gray-800 dark:bg-gray-900"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black">Payment receipts</h2><p className="mt-1 text-sm text-gray-500">Fee payment status</p></div><span className={`rounded-full px-3 py-1.5 text-sm font-black ${paymentSummary.isPaid ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300' : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'}`}>{paymentSummary.isPaid ? 'Paid' : `Due: ${formatCurrency(paymentSummary.balance)}`}</span></div><div className="mt-4 grid gap-3 rounded-2xl bg-gray-50 p-4 text-sm sm:grid-cols-3 dark:bg-gray-950"><div><p className="text-xs font-semibold text-gray-500">Total payable</p><p className="mt-1 font-bold">{formatCurrency(paymentSummary.totalPayable)}</p></div><div><p className="text-xs font-semibold text-gray-500">Amount paid</p><p className="mt-1 font-bold text-green-600 dark:text-green-400">{formatCurrency(paymentSummary.paid)}</p></div><div><p className="text-xs font-semibold text-gray-500">Balance due</p><p className={`mt-1 font-bold ${paymentSummary.balance ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>{formatCurrency(paymentSummary.balance)}</p></div></div><div className="mt-4 space-y-3">{fees.map(payment => <article key={payment.id} className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-gray-100 p-4 sm:flex-row sm:items-center dark:border-gray-800"><div><p className="font-bold">{formatCurrency(Number(payment.amount || 0))}</p><p className="text-sm text-gray-500">{payment.date || 'Date unavailable'} · {payment.mode || 'Payment'}</p></div><button onClick={() => downloadReceipt(payment)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white"><Download size={16} /> Download receipt</button></article>)}{!fees.length && <p className="py-8 text-center text-sm text-gray-500">No payment receipts are available yet.</p>}</div></section>}

        {activeTab === 'sessions' && <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:rounded-3xl sm:p-6 dark:border-gray-800 dark:bg-gray-900"><h2 className="text-xl font-black">Session logs</h2><div className="mt-4 space-y-3">{sessions.map(session => <article key={session.id} className="rounded-2xl border border-gray-100 p-4 dark:border-gray-800"><div className="flex flex-col justify-between gap-1 sm:flex-row sm:flex-wrap sm:gap-2"><p className="break-words font-bold">{session.course}</p><p className="text-sm text-gray-500">{session.date}</p></div><p className="mt-1 break-words text-xs text-gray-500">{session.batchSlot} · {session.facultyName}</p><p className="mt-3 break-words text-sm">{session.topicsCovered}</p></article>)}{!sessions.length && <p className="py-8 text-center text-sm text-gray-500">No session logs are available yet.</p>}</div></section>}

        {activeTab === 'assignments' && <section className="space-y-4"><div><h2 className="text-xl font-black">Assignments</h2><p className="text-sm text-gray-500">View instructions and submit a response or link.</p></div>{submissionMessage && <p role="status" className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">{submissionMessage}</p>}{assignments.map(assignment => { const existing = submissions.find(item => item.assignmentId === assignment.id); return <article key={assignment.id} className="rounded-2xl border border-gray-200 bg-white p-4 sm:rounded-3xl sm:p-5 dark:border-gray-800 dark:bg-gray-900"><div className="flex flex-col justify-between gap-2 sm:flex-row sm:flex-wrap"><h3 className="break-words text-lg font-black">{assignment.title}</h3><span className="w-fit rounded-lg bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">{assignment.course}</span></div><p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-600 dark:text-gray-300">{assignment.description}</p><p className="mt-3 text-xs font-bold text-gray-500">Due: {assignment.dueDate || 'No deadline'}</p>{existing && <p className="mt-3 text-xs font-bold text-green-600">Submitted {existing.submittedAt?.toDate ? existing.submittedAt.toDate().toLocaleString('en-IN') : 'successfully'}</p>}<textarea value={drafts[assignment.id] ?? existing?.response ?? ''} onChange={event => setDrafts(current => ({ ...current, [assignment.id]: event.target.value }))} placeholder="Write your answer or paste a document link" rows={3} className="mt-4 w-full rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-950" /><button disabled={savingId === assignment.id} onClick={() => submitAssignment(assignment)} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{savingId === assignment.id ? <RefreshCw size={15} className="animate-spin" /> : <FileText size={15} />}{existing ? 'Update submission' : 'Submit assignment'}</button></article>; })}{!assignments.length && <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-500 dark:bg-gray-900">No assignments are available for your courses.</div>}</section>}

        {student.status === 'Completed' && <div className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/30"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold text-green-800 dark:text-green-200">Course completed</p><p className="text-sm text-green-700 dark:text-green-300">Your completion certificate is available.</p></div><button onClick={downloadCertificate} className="flex items-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-bold text-white"><Download size={16} /> Download certificate (PDF)</button></div></div>}
      </div>
      </div>
    </main>
  );
};

const MailIcon = () => <BookOpen className="mx-auto text-indigo-600" size={38} />;

export default StudentPortal;
