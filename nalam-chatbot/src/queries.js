const { readOnlyQuery } = require('./db');

async function findStudents(name, limit = 8) {
  const term = `%${String(name).trim().replace(/[%_]/g, '')}%`;
  const result = await readOnlyQuery(
    `SELECT s.id, s.student_id, s.full_name, s.course_id, s.batch_id,
            s.admission_date, s.status, c.course_name, b.batch_name
       FROM students s
       LEFT JOIN courses c ON c.id=s.course_id
       LEFT JOIN batches b ON b.id=s.batch_id
      WHERE s.status <> 'discontinued'
        AND (s.full_name ILIKE $1 OR s.student_id ILIKE $1)
      ORDER BY CASE WHEN LOWER(s.full_name)=LOWER($2) OR LOWER(s.student_id)=LOWER($2) THEN 0 ELSE 1 END,
               s.full_name
      LIMIT $3`,
    [term, String(name).trim(), limit]
  );
  return result.rows;
}

async function getStudentDetails(studentId) {
  const result = await readOnlyQuery(
    `SELECT s.student_id, s.full_name, s.admission_date, s.status,
            c.course_name, b.batch_name
       FROM students s
       LEFT JOIN courses c ON c.id=s.course_id
       LEFT JOIN batches b ON b.id=s.batch_id
      WHERE s.id=$1 LIMIT 1`,
    [studentId]
  );
  return result.rows[0] || null;
}

async function getStudentFeeSummary(studentId) {
  const result = await readOnlyQuery(
    `SELECT
       COALESCE(SUM(GREATEST(COALESCE(e.total_fee,0)-COALESCE(e.discount,0),0)),0)::numeric AS payable_total,
       COALESCE(SUM(COALESCE(paid.paid_total,0)),0)::numeric AS paid_total,
       COALESCE(SUM(GREATEST(COALESCE(e.total_fee,0)-COALESCE(e.discount,0)-COALESCE(paid.paid_total,0),0)),0)::numeric AS pending_total,
       COALESCE(SUM(COALESCE(month_paid.paid_this_month,0)),0)::numeric AS paid_this_month
     FROM enrollments e
     LEFT JOIN LATERAL (
       SELECT COALESCE(SUM(p.amount),0) AS paid_total
         FROM payments p
        WHERE p.enrollment_id=e.id AND p.status='verified'
     ) paid ON TRUE
     LEFT JOIN LATERAL (
       SELECT COALESCE(SUM(p.amount),0) AS paid_this_month
         FROM payments p
        WHERE p.enrollment_id=e.id AND p.status='verified'
          AND p.payment_date >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date
          AND p.payment_date < (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') + INTERVAL '1 month')::date
     ) month_paid ON TRUE
     WHERE e.student_id=$1 AND e.status='approved'`,
    [studentId]
  );
  return result.rows[0];
}

async function listStudents(limit = 40) {
  const result = await readOnlyQuery(
    `SELECT s.student_id, s.full_name, c.course_name, b.batch_name, s.status
       FROM students s
       LEFT JOIN courses c ON c.id=s.course_id
       LEFT JOIN batches b ON b.id=s.batch_id
      WHERE s.status <> 'discontinued'
      ORDER BY s.full_name LIMIT $1`,
    [limit]
  );
  return result.rows;
}

async function countStudents() {
  const result = await readOnlyQuery(
    `SELECT COUNT(*)::int AS total FROM students WHERE status <> 'discontinued'`
  );
  return result.rows[0].total;
}

async function listCourses() {
  const result = await readOnlyQuery(
    `SELECT c.course_name, c.duration, c.fee_amount::numeric AS fee_amount,
            c.is_free, c.status, COUNT(DISTINCT s.id)::int AS student_count
       FROM courses c
       LEFT JOIN students s ON s.course_id=c.id AND s.status <> 'discontinued'
      WHERE c.status='active'
      GROUP BY c.id
      ORDER BY c.course_name LIMIT 100`
  );
  return result.rows;
}

async function pendingFeeStudents(limit = 40) {
  const result = await readOnlyQuery(
    `SELECT s.student_id, s.full_name, c.course_name,
            SUM(GREATEST(COALESCE(e.total_fee,0)-COALESCE(e.discount,0)-COALESCE(paid.paid_total,0),0))::numeric AS pending_amount
       FROM enrollments e
       JOIN students s ON s.id=e.student_id
       LEFT JOIN courses c ON c.id=e.course_id
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(p.amount),0) AS paid_total
           FROM payments p WHERE p.enrollment_id=e.id AND p.status='verified'
       ) paid ON TRUE
      WHERE e.status='approved' AND s.status <> 'discontinued'
      GROUP BY s.id, s.student_id, s.full_name, c.course_name
     HAVING SUM(GREATEST(COALESCE(e.total_fee,0)-COALESCE(e.discount,0)-COALESCE(paid.paid_total,0),0)) > 0
      ORDER BY pending_amount DESC, s.full_name LIMIT $1`,
    [limit]
  );
  return result.rows;
}

async function monthlyCollection() {
  const result = await readOnlyQuery(
    `SELECT COALESCE(SUM(p.amount),0)::numeric AS amount,
            COUNT(*)::int AS payment_count
       FROM payments p
      WHERE p.status='verified'
        AND COALESCE(p.payment_type, 'course_fee')='course_fee'
        AND p.payment_date >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date
        AND p.payment_date < (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') + INTERVAL '1 month')::date`
  );
  return result.rows[0];
}

module.exports = {
  findStudents, getStudentDetails, getStudentFeeSummary,
  listStudents, countStudents, listCourses, pendingFeeStudents, monthlyCollection
};
