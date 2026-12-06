import React, { useState } from 'react';
import { Archive, BookOpen, Check, Pencil, Plus, RotateCcw, X } from 'lucide-react';

const CoursesView = ({ courses, onAdd, onRename, onToggleActive, error }) => {
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const visibleCourses = courses
    .filter(course => showArchived || course.active)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const submit = async (event) => {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const saved = editingId ? await onRename(editingId, cleanName) : await onAdd(cleanName);
    if (saved) {
      setName('');
      setEditingId(null);
    }
  };

  const startEdit = (course) => {
    setName(course.name);
    setEditingId(course.id);
  };

  const cancelEdit = () => {
    setName('');
    setEditingId(null);
  };

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-500">Academic setup</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight">Courses</h1>
          <p className="mt-2 text-sm text-gray-500">Manage the courses available in inquiry, student, assignment, and session forms.</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-semibold dark:border-gray-800 dark:bg-gray-900">
          <span className="text-2xl font-black text-indigo-600">{courses.filter(course => course.active).length}</span>
          <span className="ml-2 text-gray-500">active courses</span>
        </div>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:flex-row dark:border-gray-800 dark:bg-gray-900">
        <label htmlFor="course-name" className="sr-only">Course name</label>
        <input
          id="course-name"
          required
          maxLength={100}
          value={name}
          onChange={event => setName(event.target.value)}
          placeholder="Enter a course name"
          className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-700 dark:bg-gray-950"
        />
        <div className="flex gap-2">
          {editingId && <button type="button" onClick={cancelEdit} className="flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 font-bold text-gray-600 dark:border-gray-700 dark:text-gray-300"><X size={16} /> Cancel</button>}
          <button type="submit" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white hover:bg-indigo-500 sm:flex-none">
            {editingId ? <Check size={17} /> : <Plus size={18} />}
            {editingId ? 'Save course' : 'Add course'}
          </button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <h2 className="font-black">Course catalog</h2>
          <button type="button" onClick={() => setShowArchived(value => !value)} className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            {showArchived ? 'Hide archived' : 'Show archived'}
          </button>
        </div>
        {visibleCourses.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">No courses here yet. Add a course above.</div>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {visibleCourses.map(course => (
              <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${course.active ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800'}`}><BookOpen size={19} /></span>
                  <div className="min-w-0">
                    <p className="truncate font-bold">{course.name}</p>
                    <p className="text-xs text-gray-500">{course.active ? 'Available in forms' : 'Archived · existing records are kept'}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => startEdit(course)} aria-label={`Edit ${course.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-indigo-600 dark:hover:bg-gray-800"><Pencil size={17} /></button>
                  <button type="button" onClick={() => onToggleActive(course)} aria-label={course.active ? `Archive ${course.name}` : `Restore ${course.name}`} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-indigo-600 dark:hover:bg-gray-800">
                    {course.active ? <Archive size={17} /> : <RotateCcw size={17} />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs leading-relaxed text-gray-500">Renaming a course updates the catalog and future selections. Existing inquiry, student, assignment, and session records keep the course name saved with them.</p>
    </section>
  );
};

export default CoursesView;
