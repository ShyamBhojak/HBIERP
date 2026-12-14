import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { signOut, sendEmailVerification } from 'firebase/auth';
import { BookOpen, CalendarDays, Download, FileText, LogOut, UserRound, IndianRupee, ClipboardList, RefreshCw } from 'lucide-react';
import { auth, db, appId } from '../config/firebase';
import { formatCourseNames, getCourseNames } from '../utils/courseHelpers';

const dataCollection = name => collection(db, 'artifacts', appId, 'public', 'data', name);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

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

  const openPrintable = (title, body) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setSubmissionMessage('Allow pop-ups to open the printable document, then choose Save as PDF.');
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;color:#172033;margin:36px}h1{color:#4338ca}section{border:1px solid #cbd5e1;border-radius:12px;padding:20px;margin-top:20px}.brand{font-weight:bold;letter-spacing:.12em;color:#64748b}@media print{button{display:none}}</style></head><body><p class="brand">H.B. INSTITUTE</p>${body}<button onclick="window.print()">Print / Save as PDF</button><script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
    printWindow.document.close();
  };

  const downloadReceipt = payment => {
    openPrintable(`Receipt_${student.name}_${payment.date || ''}`, `<h1>Payment receipt</h1><section><p><b>Student:</b> ${escapeHtml(student.name)}</p><p><b>Receipt ID:</b> ${escapeHtml(payment.id)}</p><p><b>Course:</b> ${escapeHtml(assignedCourses)}</p><p><b>Date:</b> ${escapeHtml(payment.date || '—')}</p><p><b>Payment mode:</b> ${escapeHtml(payment.mode || '—')}</p><p><b>Amount:</b> ₹${Number(payment.amount || 0).toLocaleString('en-IN')}</p><p><b>Remarks:</b> ${escapeHtml(payment.remarks || '—')}</p></section>`);
  };

  const downloadCertificate = () => {
    const certificateId = `HB-${student.id.slice(-8).toUpperCase()}`;
    openPrintable(`Certificate_${student.name}`, `<div style="border:8px double #4338ca;padding:52px;text-align:center;margin-top:24px"><p style="letter-spacing:.25em;color:#64748b">CERTIFICATE OF COMPLETION</p><h1 style="font-size:36px;color:#172033">${escapeHtml(student.name)}</h1><p>has successfully completed</p><h2>${escapeHtml(assignedCourses)}</h2><p>H.B. Institute</p><p>Certificate ID: ${certificateId}</p></div>`);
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
    <main className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-white">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/95 px-4 py-4 backdrop-blur dark:border-gray-800 dark:bg-gray-950/95 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-3"><BookOpen className="text-indigo-600" /><div><p className="text-xs font-black uppercase tracking-[.2em] text-indigo-600">H.B. Institute</p><h1 className="font-black">Student Portal</h1></div></div>
          <div className="flex items-center gap-3"><span className="hidden text-sm text-gray-500 sm:block">{user.email}</span><button onClick={() => signOut(auth)} className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold dark:border-gray-700"><LogOut size={16} /> Sign out</button></div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
        <nav className="mb-6 flex gap-2 overflow-x-auto pb-1">{tabs.map(([id, label, Icon]) => <button key={id} onClick={() => setActiveTab(id)} className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold ${activeTab === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 dark:bg-gray-900 dark:text-gray-300'}`}><Icon size={17} />{label}</button>)}</nav>

        {activeTab === 'profile' && <section className="rounded-3xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"><div className="flex items-center gap-3"><UserRound className="text-indigo-600" /><div><h2 className="text-xl font-black">My profile</h2><p className="text-sm text-gray-500">Your institute registration details</p></div></div><dl className="mt-6 grid gap-4 sm:grid-cols-2">{[['Name', student.name], ['Email', student.email], ['Mobile', student.mobile], ['Courses', assignedCourses], ['Status', student.status], ['Batch', student.batchFrom && student.batchTo ? `${student.batchFrom} – ${student.batchTo}` : 'Not assigned'], ['Joining date', student.joiningDate?.toDate ? student.joiningDate.toDate().toLocaleDateString('en-IN') : '—']].map(([label, value]) => <div key={label} className="rounded-2xl bg-gray-50 p-4 dark:bg-gray-950"><dt className="text-xs font-bold uppercase tracking-wider text-gray-500">{label}</dt><dd className="mt-1 font-semibold">{value || '—'}</dd></div>)}</dl></section>}

        {activeTab === 'attendance' && <section className="rounded-3xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"><h2 className="text-xl font-black">Attendance records</h2><div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase text-gray-500"><tr><th className="py-3">Date</th><th>Course</th><th>Status</th></tr></thead><tbody>{attendance.map(record => <tr key={record.id} className="border-t border-gray-100 dark:border-gray-800"><td className="py-3">{record.date}</td><td>{record.course || assignedCourses}</td><td>{record.status || '—'}</td></tr>)}</tbody></table>{!attendance.length && <p className="py-8 text-center text-sm text-gray-500">No attendance records are available yet.</p>}</div></section>}

        {activeTab === 'receipts' && <section className="rounded-3xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"><h2 className="text-xl font-black">Payment receipts</h2><div className="mt-4 space-y-3">{fees.map(payment => <article key={payment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 p-4 dark:border-gray-800"><div><p className="font-bold">₹{Number(payment.amount || 0).toLocaleString('en-IN')}</p><p className="text-sm text-gray-500">{payment.date || 'Date unavailable'} · {payment.mode || 'Payment'}</p></div><button onClick={() => downloadReceipt(payment)} className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white"><Download size={16} /> Download receipt</button></article>)}{!fees.length && <p className="py-8 text-center text-sm text-gray-500">No payment receipts are available yet.</p>}</div></section>}

        {activeTab === 'sessions' && <section className="rounded-3xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900"><h2 className="text-xl font-black">Session logs</h2><div className="mt-4 space-y-3">{sessions.map(session => <article key={session.id} className="rounded-2xl border border-gray-100 p-4 dark:border-gray-800"><div className="flex flex-wrap justify-between gap-2"><p className="font-bold">{session.course}</p><p className="text-sm text-gray-500">{session.date}</p></div><p className="mt-1 text-xs text-gray-500">{session.batchSlot} · {session.facultyName}</p><p className="mt-3 text-sm">{session.topicsCovered}</p></article>)}{!sessions.length && <p className="py-8 text-center text-sm text-gray-500">No session logs are available yet.</p>}</div></section>}

        {activeTab === 'assignments' && <section className="space-y-4"><div><h2 className="text-xl font-black">Assignments</h2><p className="text-sm text-gray-500">View instructions and submit a response or link.</p></div>{submissionMessage && <p role="status" className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">{submissionMessage}</p>}{assignments.map(assignment => { const existing = submissions.find(item => item.assignmentId === assignment.id); return <article key={assignment.id} className="rounded-3xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-lg font-black">{assignment.title}</h3><span className="rounded-lg bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">{assignment.course}</span></div><p className="mt-2 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">{assignment.description}</p><p className="mt-3 text-xs font-bold text-gray-500">Due: {assignment.dueDate || 'No deadline'}</p>{existing && <p className="mt-3 text-xs font-bold text-green-600">Submitted {existing.submittedAt?.toDate ? existing.submittedAt.toDate().toLocaleString('en-IN') : 'successfully'}</p>}<textarea value={drafts[assignment.id] ?? existing?.response ?? ''} onChange={event => setDrafts(current => ({ ...current, [assignment.id]: event.target.value }))} placeholder="Write your answer or paste a document link" rows={3} className="mt-4 w-full rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-950" /><button disabled={savingId === assignment.id} onClick={() => submitAssignment(assignment)} className="mt-3 flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{savingId === assignment.id ? <RefreshCw size={15} className="animate-spin" /> : <FileText size={15} />}{existing ? 'Update submission' : 'Submit assignment'}</button></article>; })}{!assignments.length && <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-500 dark:bg-gray-900">No assignments are available for your courses.</div>}</section>}

        {student.status === 'Completed' && <div className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/30"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold text-green-800 dark:text-green-200">Course completed</p><p className="text-sm text-green-700 dark:text-green-300">Your completion certificate is available.</p></div><button onClick={downloadCertificate} className="flex items-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-bold text-white"><Download size={16} /> Download certificate (PDF)</button></div></div>}
      </div>
    </main>
  );
};

const MailIcon = () => <BookOpen className="mx-auto text-indigo-600" size={38} />;

export default StudentPortal;
