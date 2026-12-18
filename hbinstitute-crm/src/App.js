/* global __initial_auth_token */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { collection, addDoc, onSnapshot, updateDoc, deleteDoc, doc, serverTimestamp, deleteField, Timestamp, writeBatch, setDoc, getDocs, query, where } from 'firebase/firestore';
import { onAuthStateChanged, signInWithCustomToken, signInWithPopup, signOut } from 'firebase/auth';
import { BookOpen, Menu, Sun, Moon, Download, Plus } from 'lucide-react';

import { auth, db, googleProvider, appId } from './config/firebase';
import { COURSES, PLATFORMS } from './constants/options';
import { getCurrentMonthYear, formatLongDate, exportToCSV } from './utils/helpers';
import { getCourseNames } from './utils/courseHelpers';

import Sidebar from './components/Sidebar';
import LeadModal from './components/LeadModal';
import StudentModal from './components/StudentModal';
import DashboardView from './views/DashboardView';
import InquiriesView from './views/InquiriesView';
import StudentsView from './views/StudentsView';
import AttendanceView from './views/AttendanceView';
import FeesView from './views/FeesView';
import ConvertLeadModal from './components/ConvertLeadModal';
import BatchesView from './views/BatchesView';
import FacultyView from './views/FacultyView';
import FacultyModal from './components/FacultyModal';
import AssignmentsView from './views/AssignmentsView';
import AssignmentModal from './components/AssignmentModal';
import SessionUpdatesView from './views/SessionUpdatesView';
import SessionUpdateModal from './components/SessionUpdateModal';
import CoursesView from './views/CoursesView';
import StudentAccess from './components/StudentAccess';
import StudentPortal from './views/StudentPortal';

const awaitFirestoreWrite = (writeRequest) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => {
    const error = new Error('Firestore has not acknowledged this write after 20 seconds. Check the project quota and retry; student creates reuse the same record ID.');
    error.code = 'app/write-timeout';
    reject(error);
  }, 20000);
  writeRequest.then(value => { clearTimeout(timeout); resolve(value); }, error => { clearTimeout(timeout); reject(error); });
});

const App = () => {
  const currentMonth = getCurrentMonthYear();
  const [user, setUser] = useState(null);
  const [registeredStudentAccount, setRegisteredStudentAccount] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [loginMode, setLoginMode] = useState('staff');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [leads, setLeads] = useState([]);
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState(() => COURSES.map((name, order) => ({ id: `default-${order}`, name, active: true, order })));
  const [courseError, setCourseError] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('Active');
  const [studentViewMode, setStudentViewMode] = useState('grid');
  const [editingStudent, setEditingStudent] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingLead, setIsAddingLead] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [courseFilter] = useState('All');
  const [globalMonth, setGlobalMonth] = useState(currentMonth);
  const [attendance, setAttendance] = useState([]);
  const [fees, setFees] = useState([]);
  const [conversionLead, setConversionLead] = useState(null);
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [faculty, setFaculty] = useState([]);
  const [isAddingFaculty, setIsAddingFaculty] = useState(false);
  const [editingFaculty, setEditingFaculty] = useState(null);
  const [newFaculty, setNewFaculty] = useState({ name: '', mobile: '', email: '', designation: '', subjects: [] });
  const [assignments, setAssignments] = useState([]);
  const [assignmentSubmissions, setAssignmentSubmissions] = useState([]);
  const [isAddingAssignment, setIsAddingAssignment] = useState(false);
  const [sessionUpdates, setSessionUpdates] = useState([]);
  const [isAddingSession, setIsAddingSession] = useState(false);
  const [editingSession, setEditingSession] = useState(null);
  const [currentSessionData, setCurrentSessionData] = useState({ facultyId: '', course: '', batchSlot: '', topicsCovered: '', date: '' });
  const isGoogleAccount = Boolean(user?.providerData?.some(provider => provider.providerId === 'google.com'));
  const isStudentAccount = Boolean(user?.providerData?.some(provider => provider.providerId === 'password')) || registeredStudentAccount;

  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = (e) => {
    e.preventDefault();
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  const activeCourses = useMemo(() => courses
    .filter(course => course.active)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    .map(course => course.name), [courses]);

  const [newLead, setNewLead] = useState({ name: '', course: '', courses: [], phone: '', priority: 'Medium', remarks: '', source: PLATFORMS[0] });
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [studentSaveError, setStudentSaveError] = useState('');
  const [isSavingStudent, setIsSavingStudent] = useState(false);
  const pendingStudentId = useRef(null);
  const [newStudent, setNewStudent] = useState({ name: '', mobile: '', email: '', course: '', courses: [], batchFrom: '', batchTo: '', joiningDate: '', status: 'Active', totalFee: '', discount: '', assignedFacultyIds: [], assignedFacultyNames: [] });

  const resetStudentForm = () => setNewStudent({
    name: '', mobile: '', email: '', course: '', courses: [], batchFrom: '', batchTo: '', joiningDate: '',
    status: 'Active', totalFee: '', discount: '', assignedFacultyIds: [], assignedFacultyNames: []
  });

  const closeStudentModal = () => {
    setShowStudentModal(false);
    setEditingStudent(null);
    setStudentSaveError('');
    setIsSavingStudent(false);
    resetStudentForm();
  };

  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        }
      } catch (error) {
        console.error(error);
        setAuthError('Could not restore your sign-in session. Please sign in again.');
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      let isRegisteredStudent = false;
      if (u?.providerData?.some(provider => provider.providerId === 'google.com') && u.email) {
        try {
          const students = await getDocs(query(
            collection(db, 'artifacts', appId, 'public', 'data', 'students'),
            where('email', '==', u.email.toLowerCase())
          ));
          isRegisteredStudent = students.size === 1;
        } catch (error) {
          console.error('Student Google account lookup failed:', error);
        }
      }
      if (auth.currentUser?.uid !== u?.uid) return;
      setRegisteredStudentAccount(isRegisteredStudent);
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || isStudentAccount) return;
    const leadsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'leads');
    return onSnapshot(leadsCollection, (snapshot) => {
      const leadsData = snapshot.docs.map(doc => {
        const data = doc.data();
        const dateObj = data.createdAt?.toDate ? data.createdAt.toDate() : new Date();
        const dayName = dateObj.toLocaleDateString('en-GB', { weekday: 'long' });
        return {
          id: doc.id, ...data,
          date: formatLongDate(dateObj), day: dayName,
          month: dateObj.toLocaleString('default', { month: 'long', year: 'numeric' }),
          rawDate: dateObj
        };
      });
      setLeads(leadsData.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    }, (err) => console.error(err));
  }, [user, isStudentAccount]);

  useEffect(() => {
    if (!user || isStudentAccount) return;
    const studentsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'students');
    return onSnapshot(studentsCollection, (snapshot) => {
      setStudents(snapshot.docs.map(doc => {
        const data = doc.data();
        const parseStatusDate = (dateStr) => {
          if (!dateStr) return null;
          let cleanStr = dateStr.replace(/\s+/g, ' ').replace(/,+/g, '');
          let parsed = new Date(cleanStr);
          if (!isNaN(parsed.getTime())) return parsed;
          cleanStr = cleanStr.replace(/-/g, ' ');
          parsed = new Date(cleanStr);
          return !isNaN(parsed.getTime()) ? parsed : null;
        };

        let month = '';
        if (data.statusHistory && data.status && data.statusHistory[data.status]) {
          const statusDate = parseStatusDate(data.statusHistory[data.status]);
          if (statusDate) month = statusDate.toLocaleString('default', { month: 'long', year: 'numeric' });
        }
        if (!month && data.joiningDate?.seconds) {
          const date = new Date(data.joiningDate.seconds * 1000);
          month = date.toLocaleString('default', { month: 'long', year: 'numeric' });
        }
        return { id: doc.id, ...data, month };
      }));
    }, (err) => console.error(err));
  }, [user, isStudentAccount]);

  useEffect(() => {
    if (!user || isStudentAccount) return;
    const coursesCollection = collection(db, 'artifacts', appId, 'public', 'data', 'courses');
    return onSnapshot(coursesCollection, async (snapshot) => {
      if (snapshot.empty) {
        const seedBatch = writeBatch(db);
        COURSES.forEach((name, order) => {
          seedBatch.set(doc(db, 'artifacts', appId, 'public', 'data', 'courses', `default-${order}`), {
            name, active: true, order, createdAt: serverTimestamp()
          });
        });
        try {
          await seedBatch.commit();
          setCourseError('');
        } catch (error) {
          console.error('Course catalog initialization failed:', error);
          setCourseError('Could not initialize the course catalog. Check your Firestore access and try again.');
        }
        return;
      }
      setCourses(snapshot.docs.map(courseDoc => ({
        id: courseDoc.id,
        name: String(courseDoc.data().name || '').trim(),
        active: courseDoc.data().active !== false,
        order: Number(courseDoc.data().order) || 0
      })).filter(course => course.name).sort((a, b) => a.order - b.order));
      setCourseError('');
    }, (error) => {
      console.error('Course catalog sync failed:', error);
      setCourseError('Could not load the course catalog. Showing the starter courses until the connection is restored.');
    });
  }, [user, isStudentAccount]);

  const handleAddCourse = async (name) => {
    const cleanName = name.trim();
    if (courses.some(course => course.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
      setCourseError('A course with that name already exists. Restore it from archived courses or choose another name.');
      return false;
    }
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'courses'), {
        name: cleanName,
        active: true,
        order: courses.reduce((max, course) => Math.max(max, course.order ?? 0), -1) + 1,
        createdAt: serverTimestamp()
      });
      setCourseError('');
      return true;
    } catch (error) {
      console.error('Course creation failed:', error);
      setCourseError('Could not add this course. Check your connection and try again.');
      return false;
    }
  };

  const handleRenameCourse = async (courseId, name) => {
    const cleanName = name.trim();
    if (courses.some(course => course.id !== courseId && course.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
      setCourseError('A course with that name already exists.');
      return false;
    }
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'courses', courseId), { name: cleanName, updatedAt: serverTimestamp() });
      setCourseError('');
      return true;
    } catch (error) {
      console.error('Course rename failed:', error);
      setCourseError('Could not rename this course. Check your connection and try again.');
      return false;
    }
  };

  const handleToggleCourse = async (course) => {
    if (course.active && courses.filter(item => item.active).length <= 1) {
      setCourseError('At least one course must remain active.');
      return;
    }
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'courses', course.id), { active: !course.active, updatedAt: serverTimestamp() });
      setCourseError('');
    } catch (error) {
      console.error('Course archive update failed:', error);
      setCourseError('Could not update this course. Check your connection and try again.');
    }
  };

  useEffect(() => {
    if (!user || isStudentAccount) return;
    const attendanceCollection = collection(db, 'artifacts', appId, 'public', 'data', 'attendance');
    return onSnapshot(attendanceCollection, async (snapshot) => {
      setAttendance(snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })));
    }, (err) => console.error(err));
  }, [user, isStudentAccount]);

  useEffect(() => {
    if (!user || isStudentAccount) return;
    const feesCollection = collection(db, 'artifacts', appId, 'public', 'data', 'fees');
    return onSnapshot(feesCollection, (snapshot) => {
      setFees(snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })));
    }, (err) => console.error(err));
  }, [user, isStudentAccount]);

  const saveAttendance = async (dailyKey, payload) => {
    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'attendance', dailyKey);
      await updateDoc(docRef, payload).catch(async (err) => {
        if (err.code === 'not-found') {
          const { setDoc } = await import('firebase/firestore');
          await setDoc(docRef, payload);
        } else {
          throw err;
        }
      });
      const records = payload.records || {};
      const batch = writeBatch(db);
      Object.entries(records).forEach(([studentId, status]) => {
        const student = students.find(item => item.id === studentId);
        if (!student) return;
        const mirrorRef = doc(db, 'artifacts', appId, 'public', 'data', 'student_attendance', `${dailyKey}_${studentId}`);
        if (!status) batch.delete(mirrorRef);
        else batch.set(mirrorRef, { studentId, studentEmail: student.email || '', date: payload.date || dailyKey, status, course: getCourseNames(student).join(', ') });
      });
      await batch.commit();
    } catch (e) {
      console.error("Attendance writing matrix error:", e);
    }
  };

  const saveFeePayment = async (txId, payload) => {
    try {
      const { setDoc } = await import('firebase/firestore');
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'fees', txId);
      await setDoc(docRef, payload);
    } catch (e) {
      console.error("Fees transaction sync error:", e);
    }

  };
  const handleSaveLead = async (e) => {
    e.preventDefault();
    const selectedCourses = getCourseNames(newLead);
    if (!selectedCourses.length) {
      window.alert('Please select at least one course.');
      return;
    }
    const leadData = { ...newLead, courses: selectedCourses, course: selectedCourses[0] };
    try {
      if (editingLead) {
        const pDoc = doc(db, 'artifacts', appId, 'public', 'data', 'leads', editingLead);
        await updateDoc(pDoc, leadData);
      } else {
        const leadsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'leads');
        await addDoc(leadsCollection, { ...leadData, status: ['Inquiry'], createdAt: serverTimestamp(), userId: user.uid });
      }
      closeLeadModal();
    } catch (e) {
      console.error('Inquiry save failed:', e);
      window.alert('Could not save this inquiry. Please check your connection and try again.');
    }
  };

  const saveStudent = async () => {
    setStudentSaveError('');
    const selectedCourses = getCourseNames(newStudent);
    if (!newStudent.name?.trim() || !newStudent.mobile?.trim() || !newStudent.email?.trim() || !selectedCourses.length || !newStudent.joiningDate) {
      setStudentSaveError('Please complete the student name, mobile, registered email, course, and joining date.');
      return;
    }
    const studentData = { ...newStudent, email: newStudent.email.trim().toLowerCase(), courses: selectedCourses, course: selectedCourses[0] };
    const joiningDate = new Date(`${newStudent.joiningDate}T00:00:00`);
    if (Number.isNaN(joiningDate.getTime())) {
      setStudentSaveError('Please enter a valid joining date.');
      return;
    }
    if (isSavingStudent) return;
    setIsSavingStudent(true);
    try {
      const studentsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'students');
      let savedStudentId = editingStudent;
      let savedMonth = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
      const existingStudent = students.find(student => student.id === editingStudent);
      const statusChanged = !editingStudent || existingStudent?.status !== (newStudent.status || 'Active');
      const statusDateLabel = new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      if (editingStudent) {
        const studentDoc = doc(db, 'artifacts', appId, 'public', 'data', 'students', editingStudent);
        const updates = {
          ...studentData, joiningDate: Timestamp.fromDate(joiningDate), assignedFacultyIds: newStudent.assignedFacultyIds || [],
          assignedFacultyNames: newStudent.assignedFacultyNames || []
        };

        if (existingStudent && existingStudent.status !== newStudent.status) {
          updates.statusUpdatedAt = serverTimestamp();
          savedMonth = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
          updates.statusHistory = {
            ...(existingStudent.statusHistory || {}),
            [newStudent.status]: statusDateLabel
          };
        } else savedMonth = existingStudent?.month || savedMonth;
        await awaitFirestoreWrite(updateDoc(studentDoc, updates));
      } else {
        const submissionKey = JSON.stringify({ studentData, joiningDate: joiningDate.toISOString() });
        if (pendingStudentId.current?.submissionKey !== submissionKey) {
          pendingStudentId.current = { submissionKey, id: doc(studentsCollection).id };
        }
        savedStudentId = pendingStudentId.current.id;
        const writeRequest = setDoc(doc(studentsCollection, savedStudentId), {
          ...studentData, joiningDate: Timestamp.fromDate(joiningDate),
          createdAt: serverTimestamp(), status: newStudent.status || 'Active', statusUpdatedAt: serverTimestamp(),
          statusHistory: { [newStudent.status || 'Active']: statusDateLabel }
        });
        await awaitFirestoreWrite(writeRequest);
      }
      const savedStudent = {
        ...students.find(student => student.id === savedStudentId),
        ...studentData,
        id: savedStudentId,
        joiningDate: Timestamp.fromDate(joiningDate),
        status: newStudent.status || 'Active',
        statusHistory: {
          ...(existingStudent?.statusHistory || {}),
          ...(statusChanged ? { [newStudent.status || 'Active']: statusDateLabel } : {})
        },
        month: savedMonth
      };
      setStudents(current => [savedStudent, ...current.filter(student => student.id !== savedStudentId)]);
      setStudentSearch('');
      setGlobalMonth('All');
      setSelectedStatus(savedStudent.status);
      setActiveTab('students');
      pendingStudentId.current = null;
      closeStudentModal();
    } catch (e) {
      console.error('Student save failed:', e);
      const reason = e?.code ? `${e.code}: ${e.message || 'request rejected'}` : (e?.message || 'Unknown error');
      setStudentSaveError(`Could not save this student to Firestore. The form is still open so you can correct the issue and retry. ${reason}`);
    } finally {
      setIsSavingStudent(false);
    }
  };

  const startEdit = (lead) => {
    setEditingLead(lead.id);
    const leadCourses = getCourseNames(lead);
    setNewLead({ name: lead.name, course: leadCourses[0] || '', courses: leadCourses, phone: lead.phone, priority: lead.priority, remarks: lead.remarks || '', source: lead.platform || lead.source });
    setIsAddingLead(true);
  };

  const closeLeadModal = () => {
    setIsAddingLead(false);
    setEditingLead(null);
    setNewLead({ name: '', course: '', courses: [], phone: '', priority: 'Medium', remarks: '', source: PLATFORMS[0] });
  };

  const editStudent = (student) => {
    setEditingStudent(student.id);
    setNewStudent({
      name: student.name || '', mobile: student.mobile || '', email: student.email || '', course: getCourseNames(student)[0] || '', courses: getCourseNames(student), batchTo: student.batchTo || '', batchFrom: student.batchFrom || '', status: student.status || 'Active', totalFee: student.totalFee || '', discount: student.discount || '',
      joiningDate: student.joiningDate?.seconds ? new Date(student.joiningDate.seconds * 1000).toISOString().split('T')[0] : '',
      assignedFacultyIds: student.assignedFacultyIds || [], // <-- Array Safe
      assignedFacultyNames: student.assignedFacultyNames || [] // <-- Array Safe
    });
    setShowStudentModal(true);
  };

  const deleteStudent = async (id) => {
    if (!window.confirm('Are you sure you want to delete this student record? This will reset their inquiry conversion status.')) return;

    try {
      const studentToRemoval = students.find(s => s.id === id);
      const studentRef = doc(db, 'artifacts', appId, 'public', 'data', 'students', id);
      await deleteDoc(studentRef);
      setStudents(current => current.filter(student => student.id !== id));
      if (studentToRemoval && studentToRemoval.leadId) {
        const originalLead = leads.find(l => l.id === studentToRemoval.leadId);
        if (originalLead) {
          const currentStatuses = Array.isArray(originalLead.status) ? originalLead.status : [originalLead.status];
          const restoredStatuses = currentStatuses.filter(st => st !== 'Converted');
          const leadDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'leads', studentToRemoval.leadId);
          try {
            await updateDoc(leadDocRef, {
              status: restoredStatuses,
              convertedAt: deleteField(),
              [`statusHistory.Converted`]: deleteField()
            });
          } catch (leadError) {
            console.error('Student deleted, but the related inquiry status could not be restored:', leadError);
          }
        }
      }
      alert("Student profile removed successfully. Inquiry conversion trigger has been reset!");
    } catch (e) {
      console.error("Student deletion transaction failed:", e);
      const reason = e?.code ? `${e.code}: ${e.message || 'request rejected'}` : (e?.message || 'Unknown error');
      window.alert(`Could not delete this student from Firestore.\n\n${reason}`);
    }
  };

  const convertToStudent = (lead) => {
    // Open the confirmation modal instead of pushing to database instantly
    setConversionLead(lead);
    setIsConvertModalOpen(true);
  };

  const handleExecuteConversion = async (additionalDetails) => {
    if (!conversionLead) return;

    try {
      const studentId = String(conversionLead.id); // Unique student ID based on lead ID and timestamp
      const parsedDate = new Date(`${additionalDetails.joiningDate}T00:00:00`);
      if (!additionalDetails.joiningDate || Number.isNaN(parsedDate.getTime())) {
        window.alert('Please enter a valid joining date before converting this inquiry.');
        return;
      }
      const targetMonth = parsedDate.toLocaleString('default', { month: 'long', year: 'numeric' });

      const cleanFee = String(additionalDetails.totalFee || '0').replace(/[^0-9]/g, '');
      const cleanDiscount = String(additionalDetails.discount || '0').replace(/[^0-9]/g, '');

      const leadMobileNumber = conversionLead.mobile || conversionLead.phone || conversionLead.contact || 'N/A';

      // 1. Compile the student registration profile payload
      const studentPayload = {
        id: studentId,
        leadId: String(conversionLead.id),
        name: String(conversionLead.name),
        mobile: String(leadMobileNumber),
        email: String(additionalDetails.email || conversionLead.email || '').trim().toLowerCase(),
        course: getCourseNames(conversionLead)[0] || 'N/A',
        courses: getCourseNames(conversionLead),
        status: 'Active',
        month: String(targetMonth),
        totalFee: Number(cleanFee) || 0,
        discount: Number(cleanDiscount) || 0,
        batchFrom: String(additionalDetails.batchFrom || 'Not Assigned'),
        batchTo: String(additionalDetails.batchTo || 'Not Assigned'),
        joiningDate: Timestamp.fromDate(parsedDate),
        createdAt: serverTimestamp(),
        assignedFacultyIds: additionalDetails.assignedFacultyIds || [],
        assignedFacultyNames: additionalDetails.assignedFacultyNames || [],
        statusHistory: {
          Active: parsedDate.toLocaleDateString('en-US', {
            year: 'numeric', month: 'short', day: 'numeric'
          }) + ' at 00:00:00 UTC'
        }
      };

      // 2. Write the new student file tracking document
      // 3. FIX: Read your current array list structure safely
      const currentStatuses = Array.isArray(conversionLead.status) ? conversionLead.status : [conversionLead.status];

      // Prevent duplicate appending if the user clicks convert multiple times
      const updatedStatuses = currentStatuses.includes('Converted')
        ? currentStatuses
        : [...currentStatuses, 'Converted'];

      const logDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

      // 4. Update the existing lead document cleanly without erasing other statuses
      const leadDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'leads', conversionLead.id);
      const batch = writeBatch(db);
      batch.set(doc(db, 'artifacts', appId, 'public', 'data', 'students', studentId), studentPayload);
      batch.update(leadDocRef, {
        status: updatedStatuses,
        convertedAt: serverTimestamp(),
        [`statusHistory.Converted`]: logDate // Write execution timestamp history directly to history map log
      });
      await batch.commit();

      alert(`Success! ${conversionLead.name} converted to an active enrolled student.`);
      setIsConvertModalOpen(false);
      setConversionLead(null);
    } catch (e) {
      console.error("Critical Firestore Pipeline Exception Log:", e);
      window.alert("Could not complete the conversion. No changes were saved; please try again.");
    }
  };
  
  const deleteLead = async (id) => {
    if (window.confirm("Are you sure you want to delete this inquiry?")) {
      try { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'leads', id)); } catch (e) { console.error(e); }
    }
  };

  const updateLeadStatus = async (leadId, currentStatuses = [], clickedStatus) => {
    try {
      const statusArray = Array.isArray(currentStatuses) ? currentStatuses : [currentStatuses];
      let updatedStatuses;
      const updates = {};
      const logDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

      if (statusArray.includes(clickedStatus)) {
        // 1. If clicking a status that is ALREADY active, remove it
        updatedStatuses = statusArray.filter(st => st !== clickedStatus);
        updates[`statusHistory.${clickedStatus}`] = deleteField();

        // Safety synchronization: If manually removing 'Enrolled', also strip 'Converted' tags
        if (clickedStatus === 'Enrolled') {
          updatedStatuses = updatedStatuses.filter(st => st !== 'Converted');
          updates[`statusHistory.Converted`] = deleteField();
          updates.convertedAt = deleteField();
        }
      } else {
        // 2. If activating a NEW status badge
        updatedStatuses = [...statusArray, clickedStatus];
        updates[`statusHistory.${clickedStatus}`] = logDate;

        // FIX: If re-activating 'Enrolled' for an inquiry that isn't currently converted,
        // force-clear any old leftover historical 'Converted' keys from previous deleted records.
        if (clickedStatus === 'Enrolled' && !statusArray.includes('Converted')) {
          updates[`statusHistory.Converted`] = deleteField();
          updates.convertedAt = deleteField();
        }
      }

      updates.status = updatedStatuses;
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'leads', leadId), updates);
    } catch (e) {
      console.error("Inquiry status history patch sync exception:", e);
    }
  };

  const updateLeadRemarks = async (leadId, val) => {
    try { await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'leads', leadId), { remarks: val }); } catch (e) { console.error(e); }
  };

  const toggleStatusFilter = (status) => {
    setSelectedStatuses(prev => prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status]);
  };

  const filteredLeads = useMemo(() => {
    return leads.filter(l => {
      const matchesSearch = l.name?.toLowerCase().includes(searchQuery.toLowerCase()) || l.phone?.includes(searchQuery) || getCourseNames(l).join(', ').toLowerCase().includes(searchQuery.toLowerCase());
      const matchesMonth = globalMonth === 'All' || l.month === globalMonth;
      const leadStatusArray = Array.isArray(l.status) ? l.status : [l.status];

      // REVISED FILTER LOGIC: If no specific filter button row is active, show everything.
      // If a filter button is clicked, match that specific status option properly.
      const matchesStatus = selectedStatuses.length === 0 || selectedStatuses.some(s => leadStatusArray.includes(s));
      const matchesCourse = courseFilter === 'All' || getCourseNames(l).includes(courseFilter);

      return matchesSearch && matchesMonth && matchesStatus && matchesCourse;
    });
  }, [leads, searchQuery, globalMonth, selectedStatuses, courseFilter]);

  const filteredStudents = useMemo(() => {
    return students.filter(student => {
      const search = studentSearch.toLowerCase();
      const matchesSearch = student.name?.toLowerCase().includes(search) || student.mobile?.toLowerCase().includes(search) || getCourseNames(student).join(', ').toLowerCase().includes(search) || student.batchFrom?.toLowerCase().includes(search) || student.batchTo?.toLowerCase().includes(search) || student.status?.toLowerCase().includes(search);
      const matchesStudentMonth = globalMonth === 'All' ? true : student.month === globalMonth;
      const matchesStatus = selectedStatus === '' ? true : student.status === selectedStatus;
      return matchesSearch && matchesStudentMonth && matchesStatus;
    });
  }, [students, studentSearch, globalMonth, selectedStatus]);

  const studentsTimelineEvents = useMemo(() => {
    const events = [];
    filteredStudents.forEach((student) => {
      // 1. Inquiry Generation Event (Base of the timeline)
      if (student.leadId) {
        // We find the original lead to get the inquiry date
        const originalLead = leads.find(l => l.id === student.leadId);
        const inquiryDate = originalLead?.rawDate || (student.createdAt?.toDate ? student.createdAt.toDate() : null);

        if (inquiryDate) {
          events.push({
            id: `${student.id}-inquiry`,
            studentId: student.id,
            studentName: student.name,
            course: getCourseNames(student).join(', '),
            mobile: student.mobile,
            type: 'Inquiry Generated',
            date: inquiryDate,
            dateStr: inquiryDate.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
            color: 'bg-orange-500' // Distinct color for initial inquiry
          });
        }
      }

      // 2. Enrollment / Joining Event
      if (student.joiningDate?.seconds) {
        const jDate = new Date(student.joiningDate.seconds * 1000);
        events.push({
          id: `${student.id}-join`,
          studentId: student.id,
          studentName: student.name,
          course: getCourseNames(student).join(', '),
          mobile: student.mobile,
          type: 'Enrolled / Joined',
          date: jDate,
          dateStr: jDate.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
          color: 'bg-green-500'
        });
      }

      // 3. Status History Updates (Follow-ups, Completion, etc.)
      if (student.statusHistory) {
        Object.entries(student.statusHistory).forEach(([status, rawDateStr]) => {
          let eventDate = new Date();
          if (rawDateStr) {
            let cleanStr = rawDateStr.replace(/\s+/g, ' ').replace(/,+/g, '');
            let parsed = new Date(cleanStr);
            if (!isNaN(parsed.getTime())) eventDate = parsed;
            else {
              cleanStr = cleanStr.replace(/-/g, ' ');
              parsed = new Date(cleanStr);
              if (!isNaN(parsed.getTime())) eventDate = parsed;
            }
          }

          let color = status === 'Active' ? 'bg-green-500' :
            status === 'Completed' ? 'bg-blue-500' :
              status === 'Dropped' ? 'bg-red-500' :
                status === 'Placed' ? 'bg-purple-500' : 'bg-gray-500';

          // Only add if it's not the exact same as enrollment to avoid duplicate dots
          events.push({
            id: `${student.id}-${status}`,
            studentId: student.id,
            studentName: student.name,
            course: getCourseNames(student).join(', '),
            mobile: student.mobile,
            type: `Status: ${status}`,
            date: eventDate,
            dateStr: rawDateStr,
            color
          });
        });
      }
    });

    // Sort all events globally so inquiry shows at the bottom (oldest) and updates at top (newest)
    return events.sort((a, b) => b.date - a.date);
  }, [filteredStudents, leads]); // Added leads to dependencies

  const monthOptions = useMemo(() => ['All', ...new Set(leads.map(l => l.month))], [leads]);
  const studentMonthOptions = useMemo(() => ['All', ...new Set(students.map(s => s.month).filter(Boolean))], [students]);

  const stats = useMemo(() => {
    const filteredForStats = leads.filter(l => globalMonth === 'All' || l.month === globalMonth);
    const getStatusArray = (lead) => Array.isArray(lead.status) ? lead.status : [lead.status];
    return {
      total: filteredForStats.length,
      enrolled: filteredForStats.filter(l => getStatusArray(l).includes('Enrolled')).length,
      visited: filteredForStats.filter(l => getStatusArray(l).includes('Visited')).length,
      closed: filteredForStats.filter(l => getStatusArray(l).includes('Closed')).length,
      conversion: filteredForStats.length ? ((filteredForStats.filter(l => getStatusArray(l).includes('Enrolled')).length / filteredForStats.length) * 100).toFixed(1) : 0
    };
  }, [leads, globalMonth]);

  const handleExport = () => {
    if (activeTab === 'leads') exportToCSV(filteredLeads, 'HB_Inquiries');
    else if (activeTab === 'students') exportToCSV(filteredStudents, 'HB_Students');
    else alert("Nothing to export.");
  };
  useEffect(() => {
    if (!user || isStudentAccount) return;
    const facultyCollection = collection(db, 'artifacts', appId, 'public', 'data', 'faculty');
    return onSnapshot(facultyCollection, (snapshot) => {
      setFaculty(snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })));
    }, (err) => console.error("Faculty Sync Error:", err));
  }, [user, isStudentAccount]);
  const handleSaveFaculty = async (e) => {
    e.preventDefault();
    try {
      const { doc, addDoc, collection } = await import('firebase/firestore');
      if (editingFaculty) {
        const facDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'faculty', editingFaculty);
        await updateDoc(facDocRef, { ...newFaculty });
      } else {
        const facultyCollection = collection(db, 'artifacts', appId, 'public', 'data', 'faculty');
        await addDoc(facultyCollection, {
          ...newFaculty,
          createdAt: serverTimestamp()
        });
      }
      closeFacultyModal();
    } catch (err) {
      console.error("Faculty operational execution matrix crash:", err);
    }
  };

  const startEditFaculty = (member) => {
    setEditingFaculty(member.id);
    setNewFaculty({
      name: member.name || '',
      mobile: member.mobile || '',
      email: member.email || '',
      designation: member.designation || '',
      photoUrl: member.photoUrl || '', // <-- ADD THIS LINE
      subjects: member.subjects || []
    });
    setIsAddingFaculty(true);
  };

  const deleteFaculty = async (id) => {
    if (!window.confirm("Are you sure you want to permanently remove this instructor account file?")) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'faculty', id));
    } catch (err) {
      console.error(err);
    }
  };

  const closeFacultyModal = () => {
    setIsAddingFaculty(false);
    setEditingFaculty(null);
    setNewFaculty({ name: '', mobile: '', email: '', designation: '', photoUrl: '', subjects: [] });
  };

  // Assignment Section Useffect for firebase snapshot
  useEffect(() => {
    if (!user || isStudentAccount) return;
    const assignmentsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'assignments');
    return onSnapshot(assignmentsCollection, async (snapshot) => {
      setAssignments(snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })));
    }, (err) => console.error("Assignment Stream Exception Fail:", err));
  }, [user, isStudentAccount]);

  useEffect(() => {
    if (!user || isStudentAccount) return;
    const submissionsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'assignment_submissions');
    return onSnapshot(submissionsCollection, snapshot => setAssignmentSubmissions(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))), error => console.error('Assignment submissions sync failed:', error));
  }, [user, isStudentAccount]);

  // Assignment Save Handler
  const handleSaveAssignment = async (assignmentPayload) => {
    try {
      const assignmentsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'assignments');
      const created = await addDoc(assignmentsCollection, {
        ...assignmentPayload,
        createdAt: serverTimestamp()
      });
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'portal_assignments', created.id), {
        title: assignmentPayload.title, description: assignmentPayload.description || '', course: assignmentPayload.course,
        dueDate: assignmentPayload.dueDate || '', createdAt: serverTimestamp()
      });
      setIsAddingAssignment(false);
    } catch (e) {
      console.error("Critical Assignment Write Exception logged:", e);
    }
  };

  const updateSubmissionStatus = async (assignmentId, studentId, nextStatus) => {
    try {
      const assignmentDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'assignments', assignmentId);
      await updateDoc(assignmentDocRef, {
        [`submissions.${studentId}`]: nextStatus
      });
    } catch (e) {
      console.error("Submission Status Patch Sync Failed:", e);
    }
  };

  const deleteAssignment = async (id) => {
    if (!window.confirm("Are you sure you want to completely archive and remove this assignment task record?")) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'assignments', id));
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'portal_assignments', id));
    } catch (e) {
      console.error(e);
    }
  };

  // SESSION UPDATES SECTION
  // FIRESTORE LISTENER FOR SESSION UPDATES
  useEffect(() => {
    if (!user || isStudentAccount) return;
    const sessionsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'session_updates');
    return onSnapshot(sessionsCollection, (snapshot) => {
      setSessionUpdates(snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    }, (err) => console.error("Session Update Sync Fallback Fail:", err));
  }, [user, isStudentAccount]);

  // HANDLNG SESSION UPDATE CREATION
  const handleSaveSessionUpdate = async (sessionPayload) => {
    try {
      const { collection, addDoc, doc, updateDoc, serverTimestamp } = await import('firebase/firestore');
      let sessionId = editingSession;

      if (editingSession) {
        const sessionDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'session_updates', editingSession);
        await updateDoc(sessionDocRef, {
          facultyId: sessionPayload.facultyId,
          facultyName: sessionPayload.facultyName,
          course: sessionPayload.course,
          batchSlot: sessionPayload.batchSlot,
          topicsCovered: sessionPayload.topicsCovered,
          date: sessionPayload.date,
          assignedStudentIds: sessionPayload.assignedStudentIds || [],
          assignedStudentNames: sessionPayload.assignedStudentNames || []
        });
      } else {
        const sessionsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'session_updates');
        const created = await addDoc(sessionsCollection, {
          ...sessionPayload,
          createdAt: serverTimestamp()
        });
        sessionId = created.id;
      }
      const oldLogs = await import('firebase/firestore').then(({ getDocs, query, where }) => getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', 'student_session_logs'), where('sessionId', '==', sessionId))));
      const mirrorBatch = writeBatch(db);
      oldLogs.docs.forEach(item => mirrorBatch.delete(item.ref));
      (sessionPayload.assignedStudentIds || []).forEach(studentId => {
        const student = students.find(item => item.id === studentId);
        if (!student) return;
        mirrorBatch.set(doc(db, 'artifacts', appId, 'public', 'data', 'student_session_logs', `${sessionId}_${studentId}`), {
          sessionId, studentId, studentEmail: student.email || '', course: sessionPayload.course || '',
          batchSlot: sessionPayload.batchSlot || '', topicsCovered: sessionPayload.topicsCovered || '',
          facultyName: sessionPayload.facultyName || '', date: sessionPayload.date || ''
        });
      });
      await mirrorBatch.commit();
      closeSessionModal();
    } catch (err) {
      console.error("Critical session updates execution failure:", err);
    }
  };

  // HANDLING SESSION UPDATE EDITING
  const startEditSession = (session) => {
    setEditingSession(session.id);
    // Inside your startEditSession handler in App.js:
    setCurrentSessionData({
      facultyId: session.facultyId || '',
      course: session.course || '',
      batchSlot: session.batchSlot || '',
      topicsCovered: session.topicsCovered || '',
      date: session.date || '',
      assignedStudentIds: session.assignedStudentIds || [], // Array Init
      assignedStudentNames: session.assignedStudentNames || [] // Array Init
    });

    // Inside your closeSessionModal handler in App.js:
    // setCurrentSessionData({ facultyId: '', course: '', batchSlot: '', topicsCovered: '', date: '', assignedStudentIds: [], assignedStudentNames: [] });
    setIsAddingSession(true);
  };

  const closeSessionModal = () => {
    setIsAddingSession(false);
    setEditingSession(null);
    setCurrentSessionData({ facultyId: '', course: '', batchSlot: '', topicsCovered: '', date: '' });
  };
  // HANDLING SESSION UPDATE DELETION

  const deleteSessionUpdate = async (id) => {
    if (!window.confirm("Are you sure you want to remove this session entry log from the archive timeline?")) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'session_updates', id));
      const { getDocs, query, where } = await import('firebase/firestore');
      const logs = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', 'student_session_logs'), where('sessionId', '==', id)));
      const batch = writeBatch(db);
      logs.docs.forEach(item => batch.delete(item.ref));
      await batch.commit();
    } catch (e) {
      console.error(e);
    }
  };



  if (authLoading) return <div className="h-screen bg-white dark:bg-gray-950 flex items-center justify-center text-indigo-500 font-bold">Initializing CRM...</div>;

  if (user && isStudentAccount) return <StudentPortal user={user} />;
  if (user && isGoogleAccount && loginMode === 'student') return <StudentAccess googleAccountError="This Google account is not linked to exactly one student profile. Sign in with the Google account registered with the institute, or contact the institute to update your profile." onBack={() => { signOut(auth); setLoginMode('staff'); setAuthError(''); }} />;
  if (!user && loginMode === 'student') return <StudentAccess onBack={() => { setLoginMode('staff'); setAuthError(''); }} />;

  if (!user) return (
    <div className="h-screen bg-white dark:bg-gray-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl shadow-2xl overflow-hidden">
        <div className="p-10 text-center bg-gradient-to-br from-indigo-600 to-indigo-800">
          <BookOpen className="text-white mx-auto mb-4" size={56} />
          <h1 className="text-2xl font-bold text-white tracking-tight">H.B.INSTITUTE - THE TRAINING CENTER CRM</h1>
          <p className="text-indigo-100 text-sm mt-1 opacity-80 uppercase tracking-widest font-semibold">Admin Gateway</p>
        </div>
        <div className="p-10 space-y-6 text-center">
          <p className="text-gray-400 text-sm">Please sign in with your Institute Google Account to manage leads and inquiries.</p>
          {authError && <p role="alert" className="text-sm text-red-500">{authError}</p>}
          <button onClick={async () => {
            setAuthError('');
            try { await signInWithPopup(auth, googleProvider); }
            catch (error) {
              console.error('Google sign-in failed:', error);
              setAuthError(error.code === 'auth/popup-closed-by-user' ? 'Sign-in was cancelled. Please try again.' : 'Sign-in failed. Check your connection and try again.');
            }
          }} className="w-full bg-white text-black py-4 rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-gray-200 transition-all">
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            <span>Sign in with Google</span>
          </button>
          <button type="button" onClick={() => { setLoginMode('student'); setAuthError(''); }} className="w-full rounded-2xl border border-gray-200 py-3.5 font-bold text-indigo-600 transition-colors hover:bg-indigo-50 dark:border-gray-700 dark:hover:bg-gray-800">Student portal sign in</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh min-h-0 bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-gray-100 overflow-hidden font-sans">
      <aside className={`hidden md:flex flex-col h-screen bg-white dark:bg-gray-950 border-r border-gray-200 dark:border-gray-800 transition-all duration-300 ${isCollapsed ? 'w-24' : 'w-72'}`}>
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} isCollapsed={isCollapsed} setIsCollapsed={setIsCollapsed} setIsMobileMenuOpen={setIsMobileMenuOpen} user={user} />
      </aside>

      <div className={`fixed inset-0 z-50 bg-black/80 transition-opacity md:hidden ${isMobileMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={() => setIsMobileMenuOpen(false)}>
        <aside className={`w-72 h-screen flex flex-col bg-white dark:bg-gray-950 transition-transform ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} isCollapsed={isCollapsed} setIsCollapsed={setIsCollapsed} setIsMobileMenuOpen={setIsMobileMenuOpen} user={user} />
        </aside>
      </div>

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-20 border-b flex items-center justify-between px-6 bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800/50 backdrop-blur-xl shrink-0">
          <div className="flex items-center gap-4">
            <button className="md:hidden p-2 text-gray-400" onClick={() => setIsMobileMenuOpen(true)}><Menu /></button>
            <h2 className="text-xl font-black uppercase tracking-widest">{activeTab}</h2>
          </div>
          <div className="flex items-center gap-3">
            {['leads', 'students'].includes(activeTab) && (
              <>
                <button onClick={handleExport} className="hidden sm:flex items-center gap-2 bg-gray-50 dark:bg-gray-900 hover:bg-gray-700 px-4 py-2.5 rounded-xl text-xs font-bold border border-gray-700 transition-colors"><Download size={16} />Export</button>
                <button onClick={() => {
                  if (activeTab === 'leads') {
                    setNewLead(current => ({ ...current, course: '', courses: [] }));
                    setIsAddingLead(true);
                  }
                  else { resetStudentForm(); setShowStudentModal(true); }
                }} className={`${activeTab === 'leads' ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-green-600 hover:bg-green-500'} p-3 sm:px-6 sm:py-2.5 rounded-xl flex items-center gap-2`}><Plus size={20} /><span className="hidden sm:inline font-bold text-sm">{activeTab === 'leads' ? 'New Inquiry' : 'Add Student'}</span></button>
              </>
            )}
            <button onClick={toggleTheme} className="p-3 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 transition-all">{theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}</button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          {activeTab === 'dashboard' && <DashboardView stats={stats} globalMonth={globalMonth} setGlobalMonth={setGlobalMonth} monthOptions={monthOptions} students={students} setSelectedStatuses={setSelectedStatuses} setActiveTab={setActiveTab} setSelectedStatus={setSelectedStatus} />}
          {activeTab === 'courses' && <CoursesView courses={courses} onAdd={handleAddCourse} onRename={handleRenameCourse} onToggleActive={handleToggleCourse} error={courseError} />}
          {activeTab === 'leads' && <InquiriesView searchQuery={searchQuery} setSearchQuery={setSearchQuery} globalMonth={globalMonth} setGlobalMonth={setGlobalMonth} monthOptions={monthOptions} selectedStatuses={selectedStatuses} toggleStatusFilter={toggleStatusFilter} filteredLeads={filteredLeads} startEdit={startEdit} deleteLead={deleteLead} convertToStudent={convertToStudent} updateLeadStatus={updateLeadStatus} updateLeadRemarks={updateLeadRemarks} />}
          {activeTab === 'students' && <StudentsView studentSearch={studentSearch} setStudentSearch={setStudentSearch} globalMonth={globalMonth} setGlobalMonth={setGlobalMonth} studentMonthOptions={studentMonthOptions} studentViewMode={studentViewMode} setStudentViewMode={setStudentViewMode} selectedStatus={selectedStatus} setSelectedStatus={setSelectedStatus} filteredStudents={filteredStudents} studentsTimelineEvents={studentsTimelineEvents} editStudent={editStudent} deleteStudent={deleteStudent} students={students} leads={leads} attendanceRecords={attendance} feesRecords={fees} />}
          {activeTab === 'attendance' && <AttendanceView students={students} attendanceRecords={attendance} saveAttendance={saveAttendance} />}
          {activeTab === 'fees' && <FeesView students={students} feesRecords={fees} saveFeePayment={saveFeePayment} globalMonth={globalMonth} />}
          {activeTab === 'batches' && <BatchesView students={students} />}
          {activeTab === 'faculty' && <FacultyView faculty={faculty} editFaculty={startEditFaculty} deleteFaculty={deleteFaculty} setIsAddingFaculty={setIsAddingFaculty} students={students} />}
          {activeTab === 'assignments' && <AssignmentsView assignments={assignments} submissions={assignmentSubmissions} students={students} deleteAssignment={deleteAssignment} setIsAddingAssignment={setIsAddingAssignment} updateSubmissionStatus={updateSubmissionStatus} />}
          {activeTab === 'session-updates' && <SessionUpdatesView sessionUpdates={sessionUpdates} faculty={faculty} setIsAddingSession={setIsAddingSession} deleteSessionUpdate={deleteSessionUpdate} startEditSession={startEditSession} />}
        </div>
      </main>

      {isAddingLead && <LeadModal editingLead={editingLead} closeLeadModal={closeLeadModal} handleSaveLead={handleSaveLead} newLead={newLead} setNewLead={setNewLead} courses={activeCourses} />}
      {showStudentModal && <StudentModal editingStudent={editingStudent} closeStudentModal={closeStudentModal} newStudent={newStudent} setNewStudent={setNewStudent} saveStudent={saveStudent} faculty={faculty} courses={activeCourses} saveError={studentSaveError} isSaving={isSavingStudent} />}
      {/* Target rendering injection overlays hooks inside App.js */}
      <ConvertLeadModal
        isOpen={isConvertModalOpen}
        onClose={() => { setIsConvertModalOpen(false); setConversionLead(null); }}
        lead={conversionLead}
        onConfirm={handleExecuteConversion}
        faculty={faculty} // <-- Ensure this is passed
      />
      {isAddingFaculty && <FacultyModal editingFaculty={editingFaculty} closeFacultyModal={closeFacultyModal} handleSaveFaculty={handleSaveFaculty} newFaculty={newFaculty} setNewFaculty={setNewFaculty} />}
      {isAddingAssignment && <AssignmentModal closeAssignmentModal={() => setIsAddingAssignment(false)} handleSaveAssignment={handleSaveAssignment} courses={activeCourses} />}
      {isAddingSession && (
        <SessionUpdateModal
          closeSessionModal={closeSessionModal}
          handleSaveSession={handleSaveSessionUpdate}
          faculty={faculty}
          students={students}
          courses={activeCourses}
          editingSession={editingSession}
          currentSessionData={currentSessionData}
          setCurrentSessionData={setCurrentSessionData}
        />
      )}
    </div>
  );
};

export default App;
