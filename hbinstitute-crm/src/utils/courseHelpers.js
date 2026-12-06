export const getCourseNames = (record) => {
  if (Array.isArray(record?.courses) && record.courses.length) {
    return [...new Set(record.courses.filter(course => typeof course === 'string' && course.trim()))];
  }
  return typeof record?.course === 'string' && record.course.trim() ? [record.course] : [];
};

export const formatCourseNames = (record) => getCourseNames(record).join(', ');
