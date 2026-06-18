import React, { useState, useMemo } from 'react';
import { X, Calendar, Clock, User, BookOpen, MessageSquare } from 'lucide-react';
import { COURSES } from '../constants/options';

const SessionUpdateModal = ({ closeSessionModal, handleSaveSession, faculty, students }) => {
  const [facultyId, setFacultyId] = useState('');
  const [course, setCourse] = useState(COURSES[0]);
  const [batchSlot, setBatchSlot] = useState('');
  const [topicsCovered, setTopicsCovered] = useState('');
  const [date, setDueDate] = useState(new Date().toISOString().split('T')[0]);

  // Compute operational batch slot options based on active items currently mapped to students
  const activeStudentBatchSlots = useMemo(() => {
    const slots = new Set();
    students.forEach(s => {
      if (s.status === 'Active' && s.batchFrom && s.batchTo) {
        slots.add(`${s.batchFrom} - ${s.batchTo}`);
      }
    });
    return ['Select Batch Time Slot', ...Array.from(slots)];
  }, [students]);

  const onSubmit = (e) => {
    e.preventDefault();
    if (!facultyId) {
      alert("Please select the conducting faculty member.");
      return;
    }
    if (!batchSlot || batchSlot.includes('Select')) {
      alert("Please assign a valid running batch time slot.");
      return;
    }

    const matchedFaculty = faculty.find(f => f.id === facultyId);

    handleSaveSession({
      facultyId,
      facultyName: matchedFaculty ? matchedFaculty.name : 'Unknown Instructor',
      course,
      batchSlot,
      topicsCovered,
      date: new Date(date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    });
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-150">
        
        {/* Modal Header */}
        <div className="p-6 border-b border-gray-200 dark:border-gray-800 flex justify-between items-center bg-white dark:bg-gray-950">
          <div>
            <h3 className="text-xl font-black tracking-tight uppercase">Log Daily Classroom Update</h3>
            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-0.5">Curriculum Progression Ledger</p>
          </div>
          <button onClick={closeSessionModal} className="p-2.5 bg-gray-100 hover:bg-red-500/20 text-gray-400 hover:text-red-500 rounded-xl transition-all">
            <X size={18} />
          </button>
        </div>

        {/* Form Core */}
        <form onSubmit={onSubmit} className="p-6 space-y-4 text-xs">
          
          {/* Faculty Selector drop */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1 flex items-center gap-1">
              <User size={12}/> Conducting Faculty / Teacher
            </label>
            <select
              value={facultyId}
              onChange={e => setFacultyId(e.target.value)}
              className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 font-bold outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              required
            >
              <option value="">Choose Instructor</option>
              {faculty.map(f => <option key={f.id} value={f.id}>{f.name} ({f.designation})</option>)}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Target Course Select drop */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1 flex items-center gap-1">
                <BookOpen size={12}/> Syllabus Course Stream
              </label>
              <select
                value={course}
                onChange={e => setCourse(e.target.value)}
                className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 font-bold outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {COURSES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Session Date Selector */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1 flex items-center gap-1">
                <Calendar size={12}/> Session Date
              </label>
              <input 
                required
                type="date"
                value={date}
                onChange={e => setDueDate(e.target.value)}
                className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 font-bold outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Target Active Batch Timings Drop Selector */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1 flex items-center gap-1">
              <Clock size={12}/> Target Batch Timing Slot
            </label>
            <select
              value={batchSlot}
              onChange={e => setBatchSlot(e.target.value)}
              className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 font-bold outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              required
            >
              {activeStudentBatchSlots.map((slot, i) => (
                <option key={i} value={slot.includes('Select') ? '' : slot} disabled={i === 0}>
                  {slot}
                </option>
              ))}
            </select>
          </div>

          {/* Topics Covered Box Textarea */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1 flex items-center gap-1">
              <MessageSquare size={12}/> Summary of Topics / Practical Labs Covered
            </label>
            <textarea
              required
              value={topicsCovered}
              onChange={e => setTopicsCovered(e.target.value)}
              placeholder="e.g. Cleared theoretical templates in C++ Hybrid Inheritance. Executed practical labs coding parameters vectors..."
              className="w-full bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl px-4 py-3 outline-none h-24 resize-none font-semibold focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Confirmation Action Button */}
          <button type="submit" className="w-full bg-indigo-600 py-4 rounded-xl font-black uppercase tracking-widest text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-500 transition-all pt-3">
            Publish Class Update Log
          </button>

        </form>
      </div>
    </div>
  );
};

export default SessionUpdateModal;